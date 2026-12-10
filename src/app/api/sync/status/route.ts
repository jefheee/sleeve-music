import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api/guards";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

export async function GET() {
  const auth = await requireSession();
  if ("response" in auth) return auth.response;

  const db = createSupabaseServiceRoleClient();
  const { data: job } = await db
    .from("sync_jobs")
    .select("id, status, total_items, processed_items, cursor_offset, queue_position, error_message, updated_at")
    .eq("user_id", auth.session.uid)
    .eq("job_type", "library_sync")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: limit } = await db
    .from("api_rate_limits")
    .select("active_workers, max_concurrent")
    .eq("provider", "spotify")
    .maybeSingle();

  return NextResponse.json({
    job: job
      ? {
          id: job.id,
          status: job.status,
          totalItems: job.total_items,
          processedItems: job.processed_items,
          queuePosition: job.queue_position,
          errorMessage: job.error_message,
          updatedAt: job.updated_at,
        }
      : null,
    activeSyncs: limit?.active_workers ?? 0,
    maxConcurrentSyncs: limit?.max_concurrent ?? 0,
  });
}
