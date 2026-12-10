import { NextResponse } from "next/server";
import { isReauthError, SpotifyRateLimitedError } from "@/core/spotify";
import { reauthResponse, requireSession, spotifyClientForUser } from "@/lib/api/guards";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export const maxDuration = 60;

export async function POST() {
  const auth = await requireSession();
  if ("response" in auth) return auth.response;
  const { uid, spid } = auth.session;

  const db = createSupabaseServiceRoleClient();
  const client = spotifyClientForUser(uid);

  try {
    const [spotifyPlaylists, likedTotal] = await Promise.all([client.listAllPlaylists(), client.getLikedTotal()]);

    const { data: existingRows } = await db
      .from("playlists")
      .select("spotify_playlist_id, snapshot_id")
      .eq("user_id", uid);
    const existingSnapshots = new Map((existingRows ?? []).map((r) => [r.spotify_playlist_id, r.snapshot_id]));

    // Metadata upsert (snapshot_id is only written once a playlist finishes syncing).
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
    const dbByspotify = new Map((rows ?? []).map((r) => [r.spotify_playlist_id, r]));

    const toSync: { id: string; spotifyId: string; name: string; trackCount: number; snapshotId: string | null }[] = [];
    let skippedUnchanged = 0;

    for (const p of spotifyPlaylists) {
      const row = dbByspotify.get(p.id);
      if (!row) continue;
      const unchanged = row.snapshot_id !== null && row.snapshot_id === p.snapshotId;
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
      likedOffset = Math.min(job.processed_items, likedTotal);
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
      resumed: Boolean(active),
      likedTotal,
      likedOffset,
      playlistsToSync: toSync,
      skippedUnchangedCount: skippedUnchanged,
      totalItems,
      processedItems: job.processed_items,
    });
  } catch (error) {
    if (isReauthError(error)) return reauthResponse();
    if (error instanceof SpotifyRateLimitedError) {
      return NextResponse.json({ error: "rate_limited", retryAfterSeconds: error.retryAfterSeconds }, { status: 429 });
    }
    return NextResponse.json({ error: "sync_start_failed" }, { status: 500 });
  }
}
