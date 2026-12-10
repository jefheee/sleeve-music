import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { releaseSyncSlot } from "@/core/concurrency/coordinator";
import { requireSession } from "@/lib/api/guards";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/server";

const BodySchema = z.object({ jobId: z.uuid(), mode: z.enum(["pause", "cancel"]).default("pause") });

export async function POST(request: NextRequest) {
  const auth = await requireSession();
  if ("response" in auth) return auth.response;

  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "invalid_body" }, { status: 400 });

  const db = createSupabaseServiceRoleClient();
  const { data: job } = await db
    .from("sync_jobs")
    .select("id, status")
    .eq("id", parsed.data.jobId)
    .eq("user_id", auth.session.uid)
    .maybeSingle();
  if (!job) return NextResponse.json({ error: "job_not_found" }, { status: 404 });
  if (job.status === "completed" || job.status === "failed") return NextResponse.json({ status: job.status });

  if (parsed.data.mode === "cancel") {
    await releaseSyncSlot(job.id, "failed", "cancelled_by_user");
    return NextResponse.json({ status: "failed" });
  }
  await releaseSyncSlot(job.id, "paused");
  return NextResponse.json({ status: "paused" });
}
