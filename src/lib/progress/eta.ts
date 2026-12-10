import type { Locale } from "@/lib/locale/dict";

export interface EtaState {
  emaRatePerSec: number | null;
  samples: number;
}

export interface EtaEstimate {
  ratePerSec: number | null;
  etaSeconds: number | null;
}

const DEFAULT_ALPHA = 0.3;

export function createEtaState(): EtaState {
  return { emaRatePerSec: null, samples: 0 };
}

/**
 * Updates Exponential Moving Average (EMA) throughput rate (items/sec)
 * from a completed batch and computes smoothed remaining ETA in seconds.
 */
export function updateEtaEstimate(
  prev: EtaState,
  batchItems: number,
  batchDurationMs: number,
  remainingItems: number,
  alpha = DEFAULT_ALPHA,
): { next: EtaState; estimate: EtaEstimate } {
  if (batchItems <= 0 || batchDurationMs <= 0) {
    const eta =
      prev.emaRatePerSec && prev.emaRatePerSec > 0 && remainingItems > 0
        ? Math.ceil(remainingItems / prev.emaRatePerSec)
        : null;
    return {
      next: prev,
      estimate: { ratePerSec: prev.emaRatePerSec, etaSeconds: eta },
    };
  }

  const instantRate = batchItems / (batchDurationMs / 1000);
  const emaRate =
    prev.emaRatePerSec === null
      ? instantRate
      : alpha * instantRate + (1 - alpha) * prev.emaRatePerSec;

  const etaSeconds =
    remainingItems <= 0
      ? 0
      : emaRate > 0
        ? Math.max(1, Math.ceil(remainingItems / emaRate))
        : null;

  return {
    next: { emaRatePerSec: emaRate, samples: prev.samples + 1 },
    estimate: {
      ratePerSec: Number(emaRate.toFixed(1)),
      etaSeconds,
    },
  };
}

export function formatEtaLabel(
  etaSeconds: number | null,
  locale: Locale,
): string | null {
  if (etaSeconds === null || !Number.isFinite(etaSeconds)) return null;
  if (etaSeconds <= 0) return locale === "pt-BR" ? "concluindo..." : "finishing...";

  const mins = Math.floor(etaSeconds / 60);
  const secs = etaSeconds % 60;
  const suffix = locale === "pt-BR" ? "restantes" : "left";

  if (mins === 0) return `~${secs}s ${suffix}`;
  if (secs === 0) return `~${mins}m ${suffix}`;
  return `~${mins}m ${secs}s ${suffix}`;
}
