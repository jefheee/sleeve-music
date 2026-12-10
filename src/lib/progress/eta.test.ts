import { describe, expect, it } from "vitest";
import {
  createEtaState,
  formatEtaLabel,
  updateEtaEstimate,
} from "./eta";

describe("EMA Throughput & Smoothed ETA Calculator", () => {
  it("smooths throughput spikes using EMA and computes accurate remaining seconds", () => {
    let state = createEtaState();

    // Batch 1: 35 items in 1000ms -> 35 items/s, 140 remaining -> 4s
    const r1 = updateEtaEstimate(state, 35, 1000, 140);
    state = r1.next;
    expect(r1.estimate.ratePerSec).toBe(35);
    expect(r1.estimate.etaSeconds).toBe(4);

    // Batch 2: slower batch (35 items in 3500ms -> 10 items/s), smoothed by alpha=0.3
    // EMA = 0.3 * 10 + 0.7 * 35 = 27.5 items/s
    const r2 = updateEtaEstimate(state, 35, 3500, 105);
    expect(r2.estimate.ratePerSec).toBe(27.5);
    expect(r2.estimate.etaSeconds).toBe(4);
  });

  it("formats ETA labels cleanly in PT-BR and EN-US", () => {
    expect(formatEtaLabel(14, "pt-BR")).toBe("~14s restantes");
    expect(formatEtaLabel(80, "pt-BR")).toBe("~1m 20s restantes");
    expect(formatEtaLabel(14, "en-US")).toBe("~14s left");
    expect(formatEtaLabel(120, "en-US")).toBe("~2m left");
    expect(formatEtaLabel(0, "pt-BR")).toBe("concluindo...");
    expect(formatEtaLabel(null, "en-US")).toBeNull();
  });
});
