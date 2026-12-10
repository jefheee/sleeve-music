import { NextResponse, type NextRequest } from "next/server";
import { requireSession } from "@/lib/api/guards";
import { computeUserClassification } from "@/lib/classifier/run";

export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const auth = await requireSession();
  if ("response" in auth) return auth.response;

  const params = request.nextUrl.searchParams;
  const confidenceFilter = params.get("confidence") ?? "all";
  const mode: "fast" | "full" = params.get("mode") === "fast" ? "fast" : "full";
  const offset = Math.max(0, Number(params.get("offset") ?? "0") || 0);
  const limit = Math.min(100, Math.max(1, Number(params.get("limit") ?? "40") || 40));

  try {
    const result = await computeUserClassification(auth.session.uid, {
      persistProfiles: false,
      mode,
    });

    const filteredOrphans = result.orphanRecommendations.filter((item) => {
      if (confidenceFilter === "high") return !item.needsEnrichment && item.bestConfidence === "high";
      if (confidenceFilter === "doubt") return !item.needsEnrichment && item.bestConfidence === "doubt";
      if (confidenceFilter === "unmatched") return !item.needsEnrichment && item.bestConfidence === "low";
      return true;
    });

    return NextResponse.json({
      counts: result.counts,
      orphans: {
        total: filteredOrphans.length,
        offset,
        limit,
        items: filteredOrphans.slice(offset, offset + limit),
      },
      outliers: result.outliers,
      clusters: result.clusters,
    });
  } catch {
    return NextResponse.json({ error: "recommendations_failed" }, { status: 500 });
  }
}
