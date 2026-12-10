import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { claimSyncSlot, getSpotifyCooldownSeconds, releaseSyncSlot } from "@/core/concurrency/coordinator";
import { buildCatalogSeed } from "@/core/enrichment/normalizer";
import { isReauthError, SpotifyApiError, SpotifyRateLimitedError, type LibraryEntry } from "@/core/spotify";
import { reauthResponse, requireSession, spotifyClientForUser } from "@/lib/api/guards";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export const maxDuration = 60;

const LIKED_LIMIT = 50;
const PLAYLIST_LIMIT = 100;

const BodySchema = z.discriminatedUnion("kind", [
  z.object({ jobId: z.uuid(), kind: z.literal("liked"), offset: z.number().int().min(0) }),
  z.object({
    jobId: z.uuid(),
    kind: z.literal("playlist"),
    playlistId: z.uuid(),
    snapshotId: z.string().nullable().optional(),
    offset: z.number().int().min(0),
  }),
  z.object({ jobId: z.uuid(), kind: z.literal("finish") }),
]);

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export async function POST(request: NextRequest) {
  const auth = await requireSession();
  if ("response" in auth) return auth.response;
  const { uid } = auth.session;

  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });
  const body = parsed.data;

  const db = createSupabaseServiceRoleClient();
  const { data: job } = await db.from("sync_jobs").select("*").eq("id", body.jobId).eq("user_id", uid).maybeSingle();
  if (!job) return NextResponse.json({ error: "job_not_found" }, { status: 404 });

  if (body.kind === "finish") {
    await db.from("sync_jobs").update({ processed_items: job.total_items }).eq("id", job.id);
    await releaseSyncSlot(job.id, "completed");
    return NextResponse.json({ status: "completed", processedItems: job.total_items, totalItems: job.total_items });
  }

  try {
    const claim = await claimSyncSlot(job.id);
    if (claim.status !== "running") {
      return NextResponse.json({
        status: claim.status,
        queuePosition: claim.queuePosition,
        processedItems: job.processed_items,
        totalItems: job.total_items,
      });
    }

    const cooldown = await getSpotifyCooldownSeconds();
    if (cooldown > 0) {
      return NextResponse.json({ status: "rate_limited", retryAfterSeconds: cooldown });
    }

    const client = spotifyClientForUser(uid);
    let spotifyPlaylistId: string | null = null;
    let playlistTrackCount = 0;

    if (body.kind === "playlist") {
      const { data: pl } = await db
        .from("playlists")
        .select("spotify_playlist_id, track_count")
        .eq("id", body.playlistId)
        .eq("user_id", uid)
        .maybeSingle();
      if (!pl) return NextResponse.json({ error: "playlist_not_found" }, { status: 404 });
      spotifyPlaylistId = pl.spotify_playlist_id;
      playlistTrackCount = pl.track_count;
    }

    let entries: LibraryEntry[] = [];
    let rawCount = 0;
    let total = 0;
    let skippedPlaylist = false;

    try {
      const page =
        body.kind === "liked"
          ? await client.getLikedPage(body.offset, LIKED_LIMIT)
          : await client.getPlaylistItemsPage(spotifyPlaylistId as string, body.offset, PLAYLIST_LIMIT);
      entries = page.items;
      rawCount = page.rawCount;
      total = page.total;
    } catch (error) {
      if (body.kind === "playlist" && error instanceof SpotifyApiError && (error.status === 403 || error.status === 404)) {
        skippedPlaylist = true;
      } else {
        throw error;
      }
    }

    if (!skippedPlaylist) {
      // Idempotent playlist replacement: wipe stale playlist rows once at offset 0
      if (body.kind === "playlist" && body.offset === 0) {
        await db.from("user_library_items").delete().eq("user_id", uid).eq("playlist_id", body.playlistId);
      } else if (body.kind === "playlist" && rawCount > 0) {
        await db
          .from("user_library_items")
          .delete()
          .eq("user_id", uid)
          .eq("playlist_id", body.playlistId)
          .gte("position", body.offset)
          .lt("position", body.offset + rawCount);
      }

      if (entries.length > 0) {
        // Insert new tracks into global catalog without overwriting already-enriched rows
        const seeds = new Map(entries.map((e) => [e.track.id, buildCatalogSeed(e.track)]));
        for (const part of chunk([...seeds.values()], 200)) {
          const { error } = await db
            .from("tracks_catalog")
            .upsert(part, { onConflict: "spotify_track_id", ignoreDuplicates: true });
          if (error) throw new Error("catalog_upsert_failed");
        }

        if (body.kind === "liked") {
          // Deduplicate within page in case Spotify pagination shifts mid-sync
          const uniqueLiked = new Map(entries.map((e) => [e.track.id, e]));
          const ids = [...uniqueLiked.keys()];
          await db.from("user_library_items").delete().eq("user_id", uid).eq("source_type", "liked").in("spotify_track_id", ids);
          const { error } = await db.from("user_library_items").insert(
            [...uniqueLiked.values()].map((e) => ({
              user_id: uid,
              source_type: "liked" as const,
              playlist_id: null,
              spotify_track_id: e.track.id,
              added_by: null,
              added_at: e.addedAt,
              position: e.position,
            })),
          );
          if (error) throw new Error("items_insert_failed");
        } else {
          // Guard against duplicate (track_id, position) within the same chunk
          const uniquePos = new Map(entries.map((e) => [`${e.track.id}:${e.position}`, e]));
          const { error } = await db.from("user_library_items").insert(
            [...uniquePos.values()].map((e) => ({
              user_id: uid,
              source_type: "playlist" as const,
              playlist_id: body.playlistId,
              spotify_track_id: e.track.id,
              added_by: e.addedBy,
              added_at: e.addedAt,
              position: e.position,
            })),
          );
          if (error) throw new Error("items_insert_failed");
        }
      }
    }

    const advance = skippedPlaylist ? Math.max(0, playlistTrackCount - body.offset) : rawCount;
    const nextOffset = body.offset + advance;
    const stepDone = skippedPlaylist || rawCount === 0 || nextOffset >= total;

    if (stepDone && !skippedPlaylist) {
      if (body.kind === "liked") {
        await db
          .from("user_library_items")
          .delete()
          .eq("user_id", uid)
          .eq("source_type", "liked")
          .lt("created_at", job.created_at);
      } else {
        await db
          .from("user_library_items")
          .delete()
          .eq("user_id", uid)
          .eq("playlist_id", body.playlistId)
          .gte("position", total);
        await db
          .from("playlists")
          .update({
            snapshot_id: body.snapshotId ?? null,
            track_count: total,
            last_synced_at: new Date().toISOString(),
          })
          .eq("id", body.playlistId)
          .eq("user_id", uid);
      }
    }

    const processed = Math.min(job.total_items, job.processed_items + advance);
    await db
      .from("sync_jobs")
      .update({ processed_items: processed, cursor_offset: nextOffset, heartbeat_at: new Date().toISOString() })
      .eq("id", job.id);

    return NextResponse.json({
      status: "running",
      stepDone,
      skippedPlaylist,
      nextOffset,
      processedItems: processed,
      totalItems: job.total_items,
      batchAddedCount: entries.length,
      syncedPlaylistId: body.kind === "playlist" && stepDone ? body.playlistId : null,
      syncedPlaylistTrackCount: body.kind === "playlist" && stepDone ? total : null,
    });
  } catch (error) {
    if (isReauthError(error)) {
      await releaseSyncSlot(job.id, "paused");
      return reauthResponse();
    }
    if (error instanceof SpotifyRateLimitedError) {
      return NextResponse.json({ status: "rate_limited", retryAfterSeconds: error.retryAfterSeconds });
    }
    await releaseSyncSlot(job.id, "paused", "step_failed").catch(() => undefined);
    return NextResponse.json({ error: "sync_step_failed" }, { status: 500 });
  }
}
