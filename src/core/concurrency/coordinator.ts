import "server-only";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";
import type { SlotClaim, SlotReleaseStatus, SlotStatus } from "./types";

/**
 * Atomically claims (or queues) a Spotify sync slot for a job.
 * Dead workers (heartbeat > 60s) are reaped inside the SQL function.
 */
export async function claimSyncSlot(jobId: string): Promise<SlotClaim> {
  const db = createSupabaseServiceRoleClient();
  const { data, error } = await db.rpc("sleeve_claim_sync_slot", { p_job_id: jobId });
  if (error) throw new Error("Failed to claim sync slot.");
  const result = data as { status?: SlotStatus; queue_position?: number } | null;
  return { status: result?.status ?? "failed", queuePosition: result?.queue_position ?? 0 };
}

export async function releaseSyncSlot(jobId: string, status: SlotReleaseStatus, errorMessage?: string): Promise<void> {
  const db = createSupabaseServiceRoleClient();
  const { error } = await db.rpc("sleeve_release_sync_slot", { p_job_id: jobId, p_status: status });
  if (error) throw new Error("Failed to release sync slot.");
  if (errorMessage) {
    await db.from("sync_jobs").update({ error_message: errorMessage }).eq("id", jobId);
  }
}

export async function recordSpotifyRetryAfter(seconds: number): Promise<void> {
  const db = createSupabaseServiceRoleClient();
  await db
    .from("api_rate_limits")
    .update({ retry_after_at: new Date(Date.now() + seconds * 1000).toISOString() })
    .eq("provider", "spotify");
}

/** Seconds left on a global Spotify cooldown, or 0. */
export async function getSpotifyCooldownSeconds(): Promise<number> {
  const db = createSupabaseServiceRoleClient();
  const { data } = await db.from("api_rate_limits").select("retry_after_at").eq("provider", "spotify").maybeSingle();
  if (!data?.retry_after_at) return 0;
  const left = Math.ceil((new Date(data.retry_after_at).getTime() - Date.now()) / 1000);
  return left > 0 ? left : 0;
}
