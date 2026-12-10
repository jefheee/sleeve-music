import { NextResponse, type NextRequest } from "next/server";
import { normalizeArtist } from "@/core/enrichment/normalizer";
import { resolveTaxonomy } from "@/core/enrichment/taxonomy";
import { isReauthError, SpotifyRateLimitedError } from "@/core/spotify";
import { reauthResponse, requireSession, spotifyClientForUser } from "@/lib/api/guards";
import type { Json } from "@/lib/supabase/database.types";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const auth = await requireSession();
  if ("response" in auth) return auth.response;
  const { uid, spid } = auth.session;

  const body = (await request.json().catch(() => ({}))) as { forceFullResync?: boolean };
  const forceFullResync = body.forceFullResync === true;

  const db = createSupabaseServiceRoleClient();
  const client = spotifyClientForUser(uid);

  try {
    const [spotifyPlaylists, likedTotal, topArtists, followedArtists] = await Promise.all([
      client.listAllPlaylists(),
      client.getLikedTotal(),
      client.getTopArtists(50),
      client.getFollowedArtists(50),
    ]);

    // Immediately hydrate tracks_catalog with official genres from Top & Followed Artists
    const artistGenresMap = new Map<string, string[]>();
    for (const artist of [...topArtists, ...followedArtists]) {
      if (!artist.genres || artist.genres.length === 0) continue;
      const norm = normalizeArtist(artist.name);
      if (!norm) continue;
      const existing = artistGenresMap.get(norm) ?? [];
      artistGenresMap.set(norm, [...new Set([...existing, ...artist.genres])]);
    }

    if (artistGenresMap.size > 0) {
      const artistNorms = [...artistGenresMap.keys()];
      const { data: matchingTracks } = await db
        .from("tracks_catalog")
        .select("spotify_track_id, title, title_norm, artist_norm, script_detected, origin_country, macro_genres_json")
        .in("artist_norm", artistNorms)
        .limit(400);

      const hydrateRows = [];
      for (const tr of matchingTracks ?? []) {
        const existingMacros = Array.isArray(tr.macro_genres_json) ? tr.macro_genres_json : [];
        if (existingMacros.length > 0) continue;
        const rawGenres = artistGenresMap.get(tr.artist_norm) ?? [];
        if (rawGenres.length === 0) continue;
        const tax = resolveTaxonomy(rawGenres, tr.script_detected, tr.origin_country);
        if (tax.macroGenres.length === 0) continue;
        hydrateRows.push({
          spotify_track_id: tr.spotify_track_id,
          title: tr.title,
          title_norm: tr.title_norm,
          artist_norm: tr.artist_norm,
          macro_genres_json: tax.macroGenres as unknown as Json,
          micro_genres_json: tax.microGenres as unknown as Json,
        });
      }
      if (hydrateRows.length > 0) {
        await db.from("tracks_catalog").upsert(hydrateRows, { onConflict: "spotify_track_id" });
      }
    }

    const { data: existingRows } = await db
      .from("playlists")
      .select("spotify_playlist_id, snapshot_id")
      .eq("user_id", uid);
    const existingSnapshots = new Map((existingRows ?? []).map((r) => [r.spotify_playlist_id, r.snapshot_id]));

    if (spotifyPlaylists.length > 0) {
      const { error } = await db.from("playlists").upsert(
        spotifyPlaylists.map((p) => ({
          user_id: uid,
          spotify_playlist_id: p.id,
          name: p.name,
          description: p.description,
          image_url: p.imageUrl,
          track_count: p.trackCount,
          is_owned: p.ownerId === spid,
          is_collaborative: p.isCollaborative,
        })),
        { onConflict: "user_id,spotify_playlist_id" },
      );
      if (error) throw new Error("Failed to upsert playlists.");
    }

    // Drop playlists that no longer exist on Spotify (cascades their items).
    const liveIds = new Set(spotifyPlaylists.map((p) => p.id));
    const stale = [...existingSnapshots.keys()].filter((id) => !liveIds.has(id));
    if (stale.length > 0) {
      await db.from("playlists").delete().eq("user_id", uid).in("spotify_playlist_id", stale);
    }

    const { data: rows } = await db
      .from("playlists")
      .select("id, spotify_playlist_id, name, track_count, snapshot_id")
      .eq("user_id", uid);
    const dbBySpotify = new Map((rows ?? []).map((r) => [r.spotify_playlist_id, r]));

    const toSync: { id: string; spotifyId: string; name: string; trackCount: number; snapshotId: string | null }[] = [];
    let skippedUnchanged = 0;

    for (const p of spotifyPlaylists) {
      const row = dbBySpotify.get(p.id);
      if (!row) continue;
      const unchanged = !forceFullResync && row.snapshot_id !== null && row.snapshot_id === p.snapshotId;
      if (unchanged) {
        skippedUnchanged += 1;
        continue;
      }
      if (p.trackCount === 0) {
        await db.from("user_library_items").delete().eq("user_id", uid).eq("playlist_id", row.id);
        await db
          .from("playlists")
          .update({ snapshot_id: p.snapshotId, last_synced_at: new Date().toISOString() })
          .eq("id", row.id);
        continue;
      }
      toSync.push({ id: row.id, spotifyId: p.id, name: p.name, trackCount: p.trackCount, snapshotId: p.snapshotId });
    }

    const totalItems = likedTotal + toSync.reduce((sum, p) => sum + p.trackCount, 0);

    const { data: active } = await db
      .from("sync_jobs")
      .select("*")
      .eq("user_id", uid)
      .eq("job_type", "library_sync")
      .in("status", ["queued", "running", "paused"])
      .maybeSingle();

    let job = active;
    let likedOffset = 0;
    if (job) {
      likedOffset = forceFullResync ? 0 : Math.min(job.processed_items, likedTotal);
      const { data: updated } = await db
        .from("sync_jobs")
        .update({
          total_items: totalItems,
          processed_items: likedOffset,
          cursor_offset: likedOffset,
          status: job.status === "running" ? "running" : "queued",
          error_message: null,
        })
        .eq("id", job.id)
        .select("*")
        .single();
      job = updated ?? job;
    } else {
      const { data: created, error } = await db
        .from("sync_jobs")
        .insert({ user_id: uid, job_type: "library_sync", status: "queued", total_items: totalItems })
        .select("*")
        .single();
      if (error || !created) throw new Error("Failed to create sync job.");
      job = created;
    }

    return NextResponse.json({
      jobId: job.id,
      status: job.status,
      resumed: Boolean(active) && !forceFullResync,
      likedTotal,
      likedOffset,
      playlistsToSync: toSync,
      skippedUnchangedCount: skippedUnchanged,
      totalItems,
      processedItems: job.processed_items,
      hydratedTopArtistsCount: artistGenresMap.size,
    });
  } catch (error) {
    if (isReauthError(error)) return reauthResponse();
    if (error instanceof SpotifyRateLimitedError) {
      return NextResponse.json({ error: "rate_limited", retryAfterSeconds: error.retryAfterSeconds }, { status: 429 });
    }
    return NextResponse.json({ error: "sync_start_failed" }, { status: 500 });
  }
}
