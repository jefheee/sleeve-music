import { NextResponse } from "next/server";
import { requireSession } from "@/lib/api/guards";
import { computeUserClassification } from "@/lib/classifier/run";

export const maxDuration = 60;

export async function POST() {
  const auth = await requireSession();
  if ("response" in auth) return auth.response;

  try {
    const result = await computeUserClassification(auth.session.uid, true);
    return NextResponse.json({
      recomputedPlaylists: result.profiles.length,
      counts: result.counts,
    });
  } catch {
    return NextResponse.json({ error: "recompute_failed" }, { status: 500 });
  }
}
