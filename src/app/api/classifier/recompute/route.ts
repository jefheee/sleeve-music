import { NextResponse, type NextRequest } from "next/server";
import { requireSession } from "@/lib/api/guards";
import { computeUserClassification } from "@/lib/classifier/run";

export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const auth = await requireSession();
  if ("response" in auth) return auth.response;

  const body = (await request.json().catch(() => ({}))) as { mode?: string };
  const mode: "fast" | "full" = body.mode === "fast" ? "fast" : "full";

  try {
    const result = await computeUserClassification(auth.session.uid, {
      persistProfiles: true,
      mode,
    });
    return NextResponse.json({
      mode,
      recomputedPlaylists: result.profiles.length,
      counts: result.counts,
      orphansPreview: result.orphanRecommendations.slice(0, 40),
      outliers: mode === "full" ? result.outliers : undefined,
      clusters: mode === "full" ? result.clusters : undefined,
    });
  } catch {
    return NextResponse.json({ error: "recompute_failed" }, { status: 500 });
  }
}
