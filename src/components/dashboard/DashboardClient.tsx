"use client";

import { motion } from "framer-motion";
import {
  AlertTriangle,
  Archive,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Disc3,
  Download,
  LogOut,
  Pause,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ConfidenceBadge,
  LocaleToggle,
  TactileButton,
  ThemeToggle,
} from "@/components/ui";
import { BRAND } from "@/config/brand";
import type {
  OrphanClusterProposal,
  PlaylistOutlier,
  TrackRecommendation,
} from "@/core/classifier/types";
import { useLocale } from "@/lib/locale/LocaleProvider";
import { HIFI_SPRING } from "@/lib/motion";
import { useActivePresence } from "@/lib/realtime/useActivePresence";
import { cn } from "@/lib/utils";
import { ImportCsvModal } from "./ImportCsvModal";

export interface DashboardProfile {
  id: string;
  spotifyUserId: string | null;
  displayName: string | null;
  avatarUrl: string | null;
}

interface DiagnosticsPayload {
  summary: {
    likedCount: number;
    orphanCount: number;
    exactDuplicateCount: number;
    semanticDuplicateCount: number;
    playlistCount: number;
    monitoredPlaylistCount: number;
  };
  playlists: {
    id: string;
    name: string;
    imageUrl: string | null;
    trackCount: number;
    excludedFromAuto: boolean;
    isOwned: boolean;
    duplicateCount: number;
    lastSyncedAt: string | null;
  }[];
  duplicateGroups: {
    playlistId: string;
    playlistName: string;
    exact: { trackId: string; title: string; artists: string; count: number }[];
    similar: {
      titleNorm: string;
      trackIds: string[];
      title: string;
      artists: string;
      count: number;
    }[];
  }[];
}

interface EnrichStatusPayload {
  totalUserTracks: number;
  completeCount: number;
  partialCount: number;
  pendingCount: number;
  failedCount: number;
  orphanPendingCount: number;
  activeProviders: {
    reccobeats: boolean;
    lastfm: boolean;
    musicbrainz: boolean;
    deezer: boolean;
    itunes: boolean;
  };
}

interface OrphanRecItem {
  spotifyTrackId: string;
  title: string;
  artists: string;
  scriptDetected: string;
  originCountry: string | null;
  bpm: number | null;
  macroGenres: string[];
  microGenres: string[];
  topRecommendations: TrackRecommendation[];
  bestConfidence: "high" | "doubt" | "low";
  bestScore: number;
}

interface RecommendationsPayload {
  counts: {
    totalOrphans: number;
    highConfidence: number;
    doubt: number;
    unmatched: number;
    totalOutliers: number;
    totalClusters: number;
  };
  orphans: {
    total: number;
    offset: number;
    limit: number;
    items: OrphanRecItem[];
  };
  outliers: PlaylistOutlier[];
  clusters: OrphanClusterProposal[];
}

interface SyncJobState {
  id: string;
  status: "queued" | "running" | "paused" | "completed" | "failed";
  totalItems: number;
  processedItems: number;
  queuePosition: number;
}

type DashboardTab = "playlists" | "orphans" | "outliers" | "clusters" | "duplicates";
type ConfidenceFilter = "all" | "high" | "doubt" | "unmatched";

const VU_BARS = 24;
const ORPHAN_PAGE_SIZE = 40;

const SCRIPT_ABBR: Record<string, string> = {
  latin: "LAT",
  cyrillic: "CYR",
  cjk: "CJK",
  arabic: "ARA",
  mixed: "MIX",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function DashboardClient({ profile }: { profile: DashboardProfile }) {
  const { locale, t } = useLocale();
  const router = useRouter();
  const onlineCount = useActivePresence(profile.id);

  const [diagnostics, setDiagnostics] = useState<DiagnosticsPayload | null>(null);
  const [enrichStatus, setEnrichStatus] = useState<EnrichStatusPayload | null>(null);
  const [recommendations, setRecommendations] = useState<RecommendationsPayload | null>(null);
  const [loadingDiag, setLoadingDiag] = useState(true);

  const [activeTab, setActiveTab] = useState<DashboardTab>("playlists");
  const [confidenceFilter, setConfidenceFilter] = useState<ConfidenceFilter>("all");
  const [orphanLimit, setOrphanLimit] = useState(ORPHAN_PAGE_SIZE);
  const [expandedClusters, setExpandedClusters] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [importOpen, setImportOpen] = useState(false);

  const [job, setJob] = useState<SyncJobState | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [skippedCacheCount, setSkippedCacheCount] = useState<number | null>(null);
  const [cooldownSec, setCooldownSec] = useState<number>(0);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [reauthNeeded, setReauthNeeded] = useState(false);

  const [isEnriching, setIsEnriching] = useState(false);
  const [isRecomputing, setIsRecomputing] = useState(false);
  const [enrichNotice, setEnrichNotice] = useState<string | null>(null);

  const pauseSyncRef = useRef(false);
  const pauseEnrichRef = useRef(false);

  const fetchDiagnostics = useCallback(async () => {
    try {
      const res = await fetch("/api/library/diagnostics", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/");
        return;
      }
      if (res.ok) {
        setDiagnostics((await res.json()) as DiagnosticsPayload);
      }
    } finally {
      setLoadingDiag(false);
    }
  }, [router]);

  const fetchSyncStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/sync/status", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { job: SyncJobState | null };
      if (data.job) setJob(data.job);
    } catch {
      // ignore transient errors
    }
  }, []);

  const fetchEnrichStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/enrich/status", { cache: "no-store" });
      if (res.ok) {
        setEnrichStatus((await res.json()) as EnrichStatusPayload);
      }
    } catch {
      // ignore transient errors
    }
  }, []);

  const fetchRecommendations = useCallback(
    async (filter: ConfidenceFilter = confidenceFilter, limit: number = orphanLimit) => {
      try {
        const res = await fetch(
          `/api/classifier/recommendations?confidence=${filter}&offset=0&limit=${limit}`,
          { cache: "no-store" },
        );
        if (res.ok) {
          setRecommendations((await res.json()) as RecommendationsPayload);
        }
      } catch {
        // ignore transient errors
      }
    },
    [confidenceFilter, orphanLimit],
  );

  useEffect(() => {
    let active = true;
    const loadAll = async () => {
      await Promise.all([
        fetchDiagnostics(),
        fetchSyncStatus(),
        fetchEnrichStatus(),
        fetchRecommendations("all", ORPHAN_PAGE_SIZE),
      ]);
      if (!active) return;
    };
    void loadAll();
    return () => {
      active = false;
    };
  }, [fetchDiagnostics, fetchSyncStatus, fetchEnrichStatus, fetchRecommendations]);

  // Navigation guard while sync or enrichment is actively running
  useEffect(() => {
    if (!isSyncing && !isEnriching) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = t.dashboard.sync.navGuard;
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isSyncing, isEnriching, t.dashboard.sync.navGuard]);

  const runSync = async () => {
    if (isSyncing) return;
    pauseSyncRef.current = false;
    setIsSyncing(true);
    setReauthNeeded(false);
    setSyncNotice(null);
    setCooldownSec(0);

    try {
      const startRes = await fetch("/api/sync/start", { method: "POST" });
      if (startRes.status === 401) {
        const body = (await startRes.json().catch(() => ({}))) as { code?: string };
        if (body.code === "SPOTIFY_REAUTH_REQUIRED") setReauthNeeded(true);
        else router.replace("/");
        return;
      }
      if (!startRes.ok) {
        setSyncNotice(t.dashboard.sync.errorNotice);
        return;
      }

      const plan = (await startRes.json()) as {
        jobId: string;
        status: SyncJobState["status"];
        likedTotal: number;
        likedOffset: number;
        playlistsToSync: {
          id: string;
          spotifyId: string;
          name: string;
          trackCount: number;
          snapshotId: string | null;
        }[];
        skippedUnchangedCount: number;
        totalItems: number;
        processedItems: number;
      };

      setSkippedCacheCount(plan.skippedUnchangedCount);
      setJob({
        id: plan.jobId,
        status: plan.status,
        totalItems: plan.totalItems,
        processedItems: plan.processedItems,
        queuePosition: 0,
      });

      const runStepLoop = async (
        payloadBuilder: (offset: number) => Record<string, unknown>,
        initialOffset: number,
      ): Promise<boolean> => {
        let offset = initialOffset;
        for (;;) {
          if (pauseSyncRef.current) {
            await fetch("/api/sync/cancel", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ jobId: plan.jobId, mode: "pause" }),
            });
            setJob((prev) => (prev ? { ...prev, status: "paused" } : prev));
            setSyncNotice(t.dashboard.sync.pausedNotice);
            return false;
          }

          const stepRes = await fetch("/api/sync/step", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payloadBuilder(offset)),
          });

          if (stepRes.status === 401) {
            setReauthNeeded(true);
            return false;
          }
          if (!stepRes.ok) {
            setSyncNotice(t.dashboard.sync.errorNotice);
            return false;
          }

          const data = (await stepRes.json()) as {
            status: string;
            queuePosition?: number;
            retryAfterSeconds?: number;
            stepDone?: boolean;
            nextOffset?: number;
            processedItems?: number;
            totalItems?: number;
          };

          if (data.status === "queued") {
            setJob((prev) =>
              prev ? { ...prev, status: "queued", queuePosition: data.queuePosition ?? 1 } : prev,
            );
            await sleep(2500);
            continue;
          }

          if (data.status === "rate_limited") {
            const wait = Math.max(1, data.retryAfterSeconds ?? 3);
            setCooldownSec(wait);
            await sleep(wait * 1000);
            setCooldownSec(0);
            continue;
          }

          setJob((prev) =>
            prev
              ? {
                  ...prev,
                  status: "running",
                  queuePosition: 0,
                  processedItems: data.processedItems ?? prev.processedItems,
                  totalItems: data.totalItems ?? prev.totalItems,
                }
              : prev,
          );

          if (data.stepDone) return true;
          offset = data.nextOffset ?? offset + 50;
        }
      };

      if (plan.likedTotal > 0 && plan.likedOffset < plan.likedTotal) {
        const ok = await runStepLoop(
          (offset) => ({ jobId: plan.jobId, kind: "liked", offset }),
          plan.likedOffset,
        );
        if (!ok) return;
      }

      for (const pl of plan.playlistsToSync) {
        const ok = await runStepLoop(
          (offset) => ({
            jobId: plan.jobId,
            kind: "playlist",
            playlistId: pl.id,
            snapshotId: pl.snapshotId,
            offset,
          }),
          0,
        );
        if (!ok) return;
      }

      await fetch("/api/sync/step", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: plan.jobId, kind: "finish" }),
      });

      setJob((prev) =>
        prev ? { ...prev, status: "completed", processedItems: prev.totalItems, queuePosition: 0 } : prev,
      );
      setSyncNotice(t.dashboard.sync.completedNotice);
      await Promise.all([fetchDiagnostics(), fetchEnrichStatus(), fetchRecommendations()]);
    } catch {
      setSyncNotice(t.dashboard.sync.errorNotice);
    } finally {
      setIsSyncing(false);
    }
  };

  const runEnrichment = async () => {
    if (isEnriching) return;
    pauseEnrichRef.current = false;
    setIsEnriching(true);
    setEnrichNotice(null);

    try {
      for (;;) {
        if (pauseEnrichRef.current) break;
        const res = await fetch("/api/enrich/step", { method: "POST" });
        if (!res.ok) {
          setEnrichNotice(t.dashboard.enrich.errorNotice);
          break;
        }
        const data = (await res.json()) as {
          processed: number;
          remainingPending: number;
          done: boolean;
        };
        await fetchEnrichStatus();
        if (data.done || data.processed === 0) break;
      }
      await fetchRecommendations();
    } catch {
      setEnrichNotice(t.dashboard.enrich.errorNotice);
    } finally {
      setIsEnriching(false);
    }
  };

  const runRecompute = async () => {
    if (isRecomputing) return;
    setIsRecomputing(true);
    setEnrichNotice(null);
    try {
      const res = await fetch("/api/classifier/recompute", { method: "POST" });
      if (res.ok) {
        setEnrichNotice(t.dashboard.enrich.recomputedNotice);
        await fetchRecommendations(confidenceFilter, orphanLimit);
      } else {
        setEnrichNotice(t.dashboard.enrich.errorNotice);
      }
    } finally {
      setIsRecomputing(false);
    }
  };

  const handleFilterChange = (next: ConfidenceFilter) => {
    setConfidenceFilter(next);
    setOrphanLimit(ORPHAN_PAGE_SIZE);
    void fetchRecommendations(next, ORPHAN_PAGE_SIZE);
  };

  const handleLoadMoreOrphans = () => {
    const nextLimit = orphanLimit + ORPHAN_PAGE_SIZE;
    setOrphanLimit(nextLimit);
    void fetchRecommendations(confidenceFilter, nextLimit);
  };

  const toggleClusterExpand = (clusterId: string) => {
    setExpandedClusters((prev) => {
      const next = new Set(prev);
      if (next.has(clusterId)) next.delete(clusterId);
      else next.add(clusterId);
      return next;
    });
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/");
    router.refresh();
  };

  const handleToggleAutoOrg = async (playlistId: string, currentlyExcluded: boolean) => {
    const nextExcluded = !currentlyExcluded;
    setDiagnostics((prev) =>
      prev
        ? {
            ...prev,
            playlists: prev.playlists.map((p) =>
              p.id === playlistId ? { ...p, excludedFromAuto: nextExcluded } : p,
            ),
          }
        : prev,
    );

    const res = await fetch(`/api/playlists/${playlistId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ excludedFromAuto: nextExcluded }),
    });
    if (res.ok) {
      await Promise.all([fetchDiagnostics(), fetchRecommendations()]);
    }
  };

  const filteredPlaylists = useMemo(() => {
    const list = diagnostics?.playlists ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((p) => p.name.toLowerCase().includes(q));
  }, [diagnostics?.playlists, searchQuery]);

  const outliersByPlaylist = useMemo(() => {
    const map = new Map<string, { playlistName: string; items: PlaylistOutlier[] }>();
    for (const o of recommendations?.outliers ?? []) {
      const entry = map.get(o.playlistId) ?? { playlistName: o.playlistName, items: [] };
      entry.items.push(o);
      map.set(o.playlistId, entry);
    }
    return [...map.entries()];
  }, [recommendations?.outliers]);

  const progressRatio =
    job && job.totalItems > 0
      ? Math.min(1, job.processedItems / job.totalItems)
      : job?.status === "completed"
        ? 1
        : 0;
  const filledSyncBars = Math.round(progressRatio * VU_BARS);

  const enrichedDone = (enrichStatus?.completeCount ?? 0) + (enrichStatus?.partialCount ?? 0);
  const enrichTotal = enrichStatus?.totalUserTracks ?? 0;
  const enrichRatio = enrichTotal > 0 ? Math.min(1, enrichedDone / enrichTotal) : 0;
  const filledEnrichBars = Math.round(enrichRatio * VU_BARS);

  const summary = diagnostics?.summary ?? {
    likedCount: 0,
    orphanCount: 0,
    exactDuplicateCount: 0,
    semanticDuplicateCount: 0,
    playlistCount: 0,
    monitoredPlaylistCount: 0,
  };
  const totalDuplicates = summary.exactDuplicateCount + summary.semanticDuplicateCount;
  const counts = recommendations?.counts ?? {
    totalOrphans: summary.orphanCount,
    highConfidence: 0,
    doubt: 0,
    unmatched: 0,
    totalOutliers: 0,
    totalClusters: 0,
  };

  return (
    <div className="flex min-h-screen flex-col bg-bg text-text-primary">
      <header className="sticky top-0 z-20 border-b border-border bg-bg/92 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2">
              <Disc3 className="h-5 w-5 text-signal" strokeWidth={1.75} />
              <span className="font-serif text-2xl tracking-tight">{BRAND.APP_NAME}</span>
            </Link>

            {onlineCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-surface px-2 py-0.5 font-mono text-[11px] tabular-nums text-text-secondary">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                <span>
                  {onlineCount}{" "}
                  {onlineCount === 1 ? t.dashboard.onlineSingular : t.dashboard.onlinePlural}
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-2 rounded-md border border-border bg-surface px-2.5 py-1 sm:flex">
              {profile.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={profile.avatarUrl}
                  alt={profile.displayName ?? "Spotify"}
                  className="h-5 w-5 rounded-full object-cover"
                />
              ) : (
                <span className="h-5 w-5 rounded-full bg-border" />
              )}
              <span className="max-w-32 truncate font-mono text-xs text-text-primary">
                {profile.displayName || profile.spotifyUserId || "Spotify"}
              </span>
            </div>

            <LocaleToggle />
            <ThemeToggle />

            <TactileButton
              variant="ghost"
              size="sm"
              onClick={handleLogout}
              aria-label={t.nav.logout}
              title={t.nav.logout}
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">{t.nav.logout}</span>
            </TactileButton>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 pb-20 sm:px-6 sm:py-8">
        {reauthNeeded && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-signal bg-surface px-4 py-3">
            <div className="flex items-center gap-2.5 text-sm text-text-primary">
              <AlertTriangle className="h-4 w-4 shrink-0 text-signal" strokeWidth={1.75} />
              <span>{t.dashboard.reauthNeeded}</span>
            </div>
            <a
              href="/api/auth/spotify/login"
              className="inline-flex min-h-9 items-center rounded-md border border-signal bg-signal px-3 py-1.5 font-mono text-xs font-medium text-signal-contrast"
            >
              {t.dashboard.reconnect}
            </a>
          </div>
        )}

        {/* Sync + Enrichment Engine Grid */}
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Progressive Sync Block */}
          <section className="hifi-surface-transition flex flex-col justify-between rounded-lg border border-border bg-surface p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="font-mono text-[10px] uppercase tracking-widest text-signal">
                  {t.dashboard.sync.eyebrow}
                </p>
                <h1 className="font-serif text-3xl leading-none tracking-tight">
                  {t.dashboard.sync.title}
                </h1>
              </div>

              {isSyncing ? (
                <TactileButton
                  variant="danger"
                  size="sm"
                  onClick={() => {
                    pauseSyncRef.current = true;
                  }}
                >
                  <Pause className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{t.dashboard.sync.pauseBtn}</span>
                </TactileButton>
              ) : (
                <TactileButton variant="signal" size="sm" onClick={runSync}>
                  <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>
                    {job?.status === "paused"
                      ? t.dashboard.sync.resumeBtn
                      : t.dashboard.sync.startBtn}
                  </span>
                </TactileButton>
              )}
            </div>

            <div className="mt-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums text-text-secondary">
                <span className="truncate">
                  {job?.status === "queued"
                    ? `${t.dashboard.sync.queuedPrefix} #${job.queuePosition}`
                    : cooldownSec > 0
                      ? `${t.dashboard.sync.rateLimitedPrefix} ${cooldownSec}${t.dashboard.sync.secondsShort}`
                      : isSyncing
                        ? t.dashboard.sync.syncingLabel
                        : syncNotice || t.dashboard.sync.emptyHint}
                </span>
                {job && job.totalItems > 0 && (
                  <span className="shrink-0 text-text-primary">
                    {job.processedItems.toLocaleString()} / {job.totalItems.toLocaleString()}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-[3px] rounded-md border border-border bg-bg p-1.5">
                {Array.from({ length: VU_BARS }).map((_, idx) => (
                  <span
                    key={idx}
                    className={cn(
                      "h-3 flex-1 rounded-[1px] transition-colors duration-200",
                      idx < filledSyncBars
                        ? idx >= VU_BARS - 3
                          ? "bg-signal"
                          : "bg-text-primary"
                        : "bg-border",
                    )}
                  />
                ))}
              </div>

              {skippedCacheCount !== null && skippedCacheCount > 0 && (
                <p className="font-mono text-[10px] tabular-nums text-text-secondary">
                  {skippedCacheCount} {t.dashboard.sync.skippedCache}
                </p>
              )}
            </div>
          </section>

          {/* Smart Enrichment & Classifier Block */}
          <section className="hifi-surface-transition flex flex-col justify-between rounded-lg border border-border bg-surface p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <p className="font-mono text-[10px] uppercase tracking-widest text-text-secondary">
                  {t.dashboard.enrich.eyebrow}
                </p>
                <h2 className="font-serif text-3xl leading-none tracking-tight">
                  {t.dashboard.enrich.title}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isEnriching ? (
                  <TactileButton
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      pauseEnrichRef.current = true;
                    }}
                  >
                    <Pause className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>{t.dashboard.enrich.pauseBtn}</span>
                  </TactileButton>
                ) : (
                  <TactileButton
                    variant="primary"
                    size="sm"
                    onClick={runEnrichment}
                    disabled={(enrichStatus?.pendingCount ?? 0) + (enrichStatus?.failedCount ?? 0) === 0}
                  >
                    <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>{t.dashboard.enrich.startBtn}</span>
                  </TactileButton>
                )}

                <TactileButton
                  variant="ghost"
                  size="sm"
                  onClick={runRecompute}
                  disabled={isRecomputing}
                >
                  <Cpu className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>
                    {isRecomputing
                      ? t.dashboard.enrich.recomputingBtn
                      : t.dashboard.enrich.recomputeBtn}
                  </span>
                </TactileButton>
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] tabular-nums text-text-secondary">
                <span className="truncate">
                  {enrichNotice
                    ? enrichNotice
                    : enrichTotal > 0 && enrichedDone >= enrichTotal
                      ? t.dashboard.enrich.allEnriched
                      : `${enrichedDone.toLocaleString()} / ${enrichTotal.toLocaleString()} ${t.dashboard.enrich.progressSuffix}`}
                </span>
                {(enrichStatus?.orphanPendingCount ?? 0) > 0 && (
                  <span className="shrink-0 text-signal">
                    {enrichStatus?.orphanPendingCount} {t.dashboard.enrich.pendingOrphans}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-[3px] rounded-md border border-border bg-bg p-1.5">
                {Array.from({ length: VU_BARS }).map((_, idx) => (
                  <span
                    key={idx}
                    className={cn(
                      "h-3 flex-1 rounded-[1px] transition-colors duration-200",
                      idx < filledEnrichBars
                        ? idx >= VU_BARS - 3
                          ? "bg-signal"
                          : "bg-text-primary"
                        : "bg-border",
                    )}
                  />
                ))}
              </div>

              {enrichStatus && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5 font-mono text-[10px] uppercase tracking-wider">
                  <span className="text-text-secondary">{t.dashboard.enrich.providersLabel}:</span>
                  {(["reccobeats", "musicbrainz", "deezer", "itunes", "lastfm"] as const).map(
                    (prov) => {
                      const active = enrichStatus.activeProviders[prov];
                      return (
                        <span
                          key={prov}
                          className={cn(
                            "rounded-sm border px-1.5 py-0.5",
                            active
                              ? "border-border bg-bg text-text-primary"
                              : "border-border/50 bg-transparent text-text-secondary/50 line-through",
                          )}
                        >
                          {prov}
                        </span>
                      );
                    },
                  )}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* 4 Editorial X-Ray Cards */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="hifi-surface-transition rounded-lg border border-border bg-surface p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-text-secondary">
              {t.dashboard.cards.likedLabel}
            </p>
            <p className="mt-2 font-mono text-3xl font-medium tabular-nums">
              {loadingDiag ? "—" : summary.likedCount.toLocaleString()}
            </p>
          </div>

          <div className="hifi-surface-transition rounded-lg border border-border bg-surface p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-signal">
              {t.dashboard.cards.orphansLabel}
            </p>
            <p className="mt-2 font-mono text-3xl font-medium tabular-nums text-signal">
              {loadingDiag ? "—" : summary.orphanCount.toLocaleString()}
            </p>
          </div>

          <div className="hifi-surface-transition rounded-lg border border-border bg-surface p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-text-secondary">
              {t.dashboard.cards.duplicatesLabel}
            </p>
            <p className="mt-2 font-mono text-3xl font-medium tabular-nums">
              {loadingDiag ? "—" : totalDuplicates.toLocaleString()}
            </p>
            {!loadingDiag && (
              <p className="mt-1 font-mono text-[11px] tabular-nums text-text-secondary">
                {summary.exactDuplicateCount} {t.dashboard.cards.exactShort} ·{" "}
                {summary.semanticDuplicateCount} {t.dashboard.cards.similarShort}
              </p>
            )}
          </div>

          <div className="hifi-surface-transition rounded-lg border border-border bg-surface p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-text-secondary">
              {t.dashboard.cards.playlistsLabel}
            </p>
            <p className="mt-2 font-mono text-3xl font-medium tabular-nums">
              {loadingDiag ? "—" : summary.monitoredPlaylistCount}
              <span className="ml-1.5 text-sm font-normal text-text-secondary">
                {t.dashboard.cards.ofTotal} {summary.playlistCount}
              </span>
            </p>
          </div>
        </section>

        {/* Clean Tabs with Framer Motion layoutId */}
        <section className="space-y-4">
          <div className="flex items-center gap-1 overflow-x-auto border-b border-border">
            {(["playlists", "orphans", "outliers", "clusters", "duplicates"] as DashboardTab[]).map(
              (tab) => {
                const active = activeTab === tab;
                const badge =
                  tab === "playlists"
                    ? summary.playlistCount
                    : tab === "orphans"
                      ? counts.totalOrphans
                      : tab === "outliers"
                        ? counts.totalOutliers
                        : tab === "clusters"
                          ? counts.totalClusters
                          : totalDuplicates;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveTab(tab)}
                    className={cn(
                      "relative flex min-h-11 shrink-0 cursor-pointer items-center gap-2 px-3.5 py-2 text-sm font-medium transition-colors",
                      active ? "text-text-primary" : "text-text-secondary hover:text-text-primary",
                    )}
                  >
                    <span>{t.dashboard.tabs[tab]}</span>
                    <span className="font-mono text-[11px] tabular-nums text-text-secondary">
                      {badge}
                    </span>
                    {active && (
                      <motion.span
                        layoutId="dashboard-tab-indicator"
                        transition={HIFI_SPRING}
                        className="absolute inset-x-0 bottom-0 h-[2px] bg-signal"
                      />
                    )}
                  </button>
                );
              },
            )}
          </div>

          {/* TAB 1: PLAYLISTS */}
          {activeTab === "playlists" && (
            <div className="space-y-4">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1 sm:max-w-sm">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-text-secondary"
                    strokeWidth={1.75}
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t.dashboard.playlists.searchPlaceholder}
                    className="hifi-surface-transition min-h-10 w-full rounded-md border border-border bg-surface py-2 pr-3 pl-9 text-sm text-text-primary placeholder:text-text-secondary focus:border-signal focus:outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href="/api/exportify/export-all"
                    className="hifi-surface-transition inline-flex min-h-10 items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 font-mono text-xs text-text-primary hover:border-text-secondary/70"
                  >
                    <Archive className="h-3.5 w-3.5 text-signal" strokeWidth={1.75} />
                    <span>{t.dashboard.playlists.exportAllZip}</span>
                  </a>

                  <TactileButton variant="ghost" size="sm" onClick={() => setImportOpen(true)}>
                    <Upload className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>{t.dashboard.playlists.importCsv}</span>
                  </TactileButton>
                </div>
              </div>

              {filteredPlaylists.length === 0 ? (
                <p className="rounded-lg border border-border bg-surface px-4 py-8 text-center font-mono text-xs text-text-secondary">
                  {t.dashboard.playlists.empty}
                </p>
              ) : (
                <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface">
                  {filteredPlaylists.map((pl) => (
                    <div
                      key={pl.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-serif text-xl leading-tight">
                            {pl.name}
                          </span>
                          {pl.duplicateCount > 0 && (
                            <span className="shrink-0 rounded-sm border border-signal/50 bg-bg px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-signal">
                              {pl.duplicateCount} {t.dashboard.playlists.dupsShort}
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-xs tabular-nums text-text-secondary">
                          {pl.trackCount} {t.dashboard.playlists.tracksShort}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleAutoOrg(pl.id, pl.excludedFromAuto)}
                          aria-pressed={!pl.excludedFromAuto}
                          className={cn(
                            "hifi-surface-transition inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-sm border px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider",
                            !pl.excludedFromAuto
                              ? "border-text-primary bg-text-primary text-bg"
                              : "border-border bg-bg text-text-secondary",
                          )}
                        >
                          <span
                            className={cn(
                              "h-1.5 w-1.5 rounded-full",
                              !pl.excludedFromAuto ? "bg-signal" : "bg-text-secondary/50",
                            )}
                          />
                          <span>{t.dashboard.playlists.autoOrg}</span>
                        </button>

                        <a
                          href={`/api/exportify/export?playlistId=${encodeURIComponent(pl.id)}`}
                          className="hifi-surface-transition inline-flex min-h-9 items-center gap-1 rounded-sm border border-border bg-bg px-2.5 py-1 font-mono text-[11px] text-text-primary hover:border-text-secondary/70"
                        >
                          <Download className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>{t.dashboard.playlists.exportCsv}</span>
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: ORPHANS WITH 5-SIGNAL RECOMMENDATIONS */}
          {activeTab === "orphans" && (
            <div className="space-y-4">
              <p className="font-mono text-xs text-text-secondary">{t.dashboard.orphans.hint}</p>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["all", `${t.dashboard.orphans.filterAll} (${counts.totalOrphans})`],
                    ["high", `${t.dashboard.orphans.filterHigh} (${counts.highConfidence})`],
                    ["doubt", `${t.dashboard.orphans.filterDoubt} (${counts.doubt})`],
                    ["unmatched", `${t.dashboard.orphans.filterUnmatched} (${counts.unmatched})`],
                  ] as [ConfidenceFilter, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleFilterChange(key)}
                    className={cn(
                      "hifi-surface-transition min-h-9 cursor-pointer rounded-sm border px-3 py-1 font-mono text-xs tabular-nums",
                      confidenceFilter === key
                        ? "border-signal bg-signal text-signal-contrast"
                        : "border-border bg-surface text-text-secondary hover:text-text-primary",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {(recommendations?.orphans.items ?? []).length === 0 ? (
                <p className="rounded-lg border border-border bg-surface px-4 py-8 text-center font-mono text-xs text-text-secondary">
                  {t.dashboard.orphans.empty}
                </p>
              ) : (
                <>
                  <div className="space-y-3">
                    {(recommendations?.orphans.items ?? []).map((item) => {
                      const top1 = item.topRecommendations[0];
                      return (
                        <article
                          key={item.spotifyTrackId}
                          className="hifi-surface-transition rounded-lg border border-border bg-surface p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 flex-1 space-y-1">
                              <h3 className="truncate font-medium text-text-primary">
                                {item.title}
                              </h3>
                              <p className="truncate text-xs text-text-secondary">{item.artists}</p>

                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                {item.macroGenres[0] && (
                                  <span className="rounded-sm bg-text-primary px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-bg">
                                    {item.macroGenres[0]}
                                  </span>
                                )}
                                {item.microGenres.map((mic) => (
                                  <span
                                    key={mic}
                                    className="rounded-sm border border-border bg-bg px-1.5 py-0.5 font-mono text-[10px] text-text-secondary"
                                  >
                                    {mic}
                                  </span>
                                ))}
                                <span className="rounded-sm border border-border bg-bg px-1.5 py-0.5 font-mono text-[10px] uppercase tabular-nums text-text-secondary">
                                  {SCRIPT_ABBR[item.scriptDetected] ?? item.scriptDetected}
                                  {item.originCountry ? ` · ${item.originCountry}` : ""}
                                  {item.bpm ? ` · ${item.bpm} BPM` : ""}
                                </span>
                              </div>
                            </div>

                            {item.bestConfidence === "high" ? (
                              <ConfidenceBadge level="high" />
                            ) : item.bestConfidence === "doubt" ? (
                              <ConfidenceBadge level="doubt" />
                            ) : (
                              <span className="rounded-sm border border-border bg-bg px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-text-secondary">
                                {t.dashboard.orphans.unmatchedBadge}
                              </span>
                            )}
                          </div>

                          {item.topRecommendations.length > 0 && (
                            <div className="mt-3 space-y-2 border-t border-border pt-3">
                              <div className="flex flex-wrap gap-2">
                                {item.topRecommendations.map((rec, idx) => (
                                  <span
                                    key={rec.playlistId}
                                    className={cn(
                                      "inline-flex items-center gap-2 rounded-sm border px-2.5 py-1 text-xs",
                                      idx === 0 && rec.score >= 85
                                        ? "border-signal/60 bg-signal/8 text-text-primary"
                                        : "border-border bg-bg text-text-primary",
                                    )}
                                  >
                                    <span className="font-mono text-[10px] text-text-secondary">
                                      [{idx + 1}]
                                    </span>
                                    <span className="font-serif text-base leading-none">
                                      {rec.playlistName}
                                    </span>
                                    <span className="font-mono text-[11px] tabular-nums text-signal">
                                      {rec.score}%
                                    </span>
                                  </span>
                                ))}
                              </div>

                              {top1 && (
                                <p className="font-mono text-[11px] text-text-secondary">
                                  {top1.explanation[locale]}
                                </p>
                              )}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>

                  {recommendations &&
                    recommendations.orphans.items.length < recommendations.orphans.total && (
                      <div className="flex items-center justify-between pt-2">
                        <span className="font-mono text-xs tabular-nums text-text-secondary">
                          {t.dashboard.orphans.showing} {recommendations.orphans.items.length}{" "}
                          {t.dashboard.orphans.of} {recommendations.orphans.total}
                        </span>
                        <TactileButton variant="ghost" size="sm" onClick={handleLoadMoreOrphans}>
                          {t.dashboard.orphans.loadMore}
                        </TactileButton>
                      </div>
                    )}
                </>
              )}
            </div>
          )}

          {/* TAB 3: OUTLIERS (INTRUSOS) */}
          {activeTab === "outliers" && (
            <div className="space-y-4">
              <p className="font-mono text-xs text-text-secondary">{t.dashboard.outliers.hint}</p>

              {outliersByPlaylist.length === 0 ? (
                <p className="rounded-lg border border-border bg-surface px-4 py-8 text-center font-mono text-xs text-text-secondary">
                  {t.dashboard.outliers.empty}
                </p>
              ) : (
                <div className="space-y-3">
                  {outliersByPlaylist.map(([playlistId, group]) => (
                    <div
                      key={playlistId}
                      className="overflow-hidden rounded-lg border border-border bg-surface"
                    >
                      <div className="flex items-center justify-between border-b border-border bg-bg/60 px-4 py-2.5">
                        <h3 className="font-serif text-xl">{group.playlistName}</h3>
                        <ConfidenceBadge level="outlier" />
                      </div>
                      <div className="divide-y divide-border">
                        {group.items.map((item) => (
                          <div
                            key={`${playlistId}-${item.spotifyTrackId}`}
                            className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="truncate text-sm font-medium">{item.title}</p>
                              <p className="truncate text-xs text-text-secondary">{item.artists}</p>
                              <p className="font-mono text-[11px] text-text-secondary">
                                {item.reason[locale]}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-sm border border-signal/50 bg-bg px-2 py-0.5 font-mono text-[11px] tabular-nums text-signal">
                                {t.dashboard.outliers.currentFit}: {item.currentScore}%
                              </span>
                              {item.suggestedAlternative && (
                                <span className="rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-[11px] tabular-nums text-text-primary">
                                  {t.dashboard.outliers.betterFit}:{" "}
                                  {item.suggestedAlternative.playlistName} (
                                  {item.suggestedAlternative.score}%)
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: CLUSTERS */}
          {activeTab === "clusters" && (
            <div className="space-y-4">
              <p className="font-mono text-xs text-text-secondary">{t.dashboard.clusters.hint}</p>

              {(recommendations?.clusters ?? []).length === 0 ? (
                <p className="rounded-lg border border-border bg-surface px-4 py-8 text-center font-mono text-xs text-text-secondary">
                  {t.dashboard.clusters.empty}
                </p>
              ) : (
                <div className="space-y-3">
                  {(recommendations?.clusters ?? []).map((cluster) => {
                    const expanded = expandedClusters.has(cluster.clusterId);
                    return (
                      <article
                        key={cluster.clusterId}
                        className="overflow-hidden rounded-lg border border-border bg-surface"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                          <div className="space-y-1">
                            <h3 className="font-serif text-2xl leading-tight">
                              {cluster.suggestedName[locale]}
                            </h3>
                            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-text-secondary">
                              <span className="tabular-nums text-text-primary">
                                {cluster.tracks.length} {t.dashboard.clusters.tracksUnit}
                              </span>
                              {cluster.averageBpm && (
                                <span className="tabular-nums">
                                  · {cluster.averageBpm} {t.dashboard.clusters.avgBpm}
                                </span>
                              )}
                              {cluster.topMicroGenres.map((g) => (
                                <span
                                  key={g}
                                  className="rounded-sm border border-border bg-bg px-1.5 py-0.5 text-[10px]"
                                >
                                  {g}
                                </span>
                              ))}
                            </div>
                          </div>

                          <TactileButton
                            variant="ghost"
                            size="sm"
                            onClick={() => toggleClusterExpand(cluster.clusterId)}
                          >
                            {expanded ? (
                              <>
                                <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} />
                                <span>{t.dashboard.clusters.hideTracks}</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} />
                                <span>{t.dashboard.clusters.showTracks}</span>
                              </>
                            )}
                          </TactileButton>
                        </div>

                        {expanded && (
                          <div className="divide-y divide-border border-t border-border bg-bg/50">
                            {cluster.tracks.map((tr) => (
                              <div
                                key={tr.spotifyTrackId}
                                className="flex items-center justify-between gap-3 px-4 py-2 text-xs"
                              >
                                <div className="min-w-0 flex-1">
                                  <p className="truncate font-medium text-text-primary">
                                    {tr.title}
                                  </p>
                                  <p className="truncate text-text-secondary">{tr.artists}</p>
                                </div>
                                <span className="shrink-0 font-mono text-[10px] uppercase tabular-nums text-text-secondary">
                                  {SCRIPT_ABBR[tr.scriptDetected] ?? tr.scriptDetected}
                                  {tr.originCountry ? ` · ${tr.originCountry}` : ""}
                                  {tr.bpm ? ` · ${tr.bpm} BPM` : ""}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 5: DUPLICATES */}
          {activeTab === "duplicates" && (
            <div className="space-y-4">
              <p className="font-mono text-xs text-text-secondary">{t.dashboard.duplicates.hint}</p>

              {(diagnostics?.duplicateGroups ?? []).length === 0 ? (
                <p className="rounded-lg border border-border bg-surface px-4 py-8 text-center font-mono text-xs text-text-secondary">
                  {t.dashboard.duplicates.empty}
                </p>
              ) : (
                <div className="space-y-3">
                  {(diagnostics?.duplicateGroups ?? []).map((group) => (
                    <div
                      key={group.playlistId}
                      className="overflow-hidden rounded-lg border border-border bg-surface"
                    >
                      <div className="flex items-center justify-between border-b border-border bg-bg/60 px-4 py-2.5">
                        <h3 className="font-serif text-xl">{group.playlistName}</h3>
                        <span className="font-mono text-xs tabular-nums text-signal">
                          {group.exact.length + group.similar.length}
                        </span>
                      </div>

                      <div className="divide-y divide-border">
                        {group.exact.map((item) => (
                          <div
                            key={`exact-${item.trackId}`}
                            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium">{item.title}</p>
                              <p className="truncate text-xs text-text-secondary">{item.artists}</p>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="inline-flex items-center gap-1 rounded-sm border border-signal/60 bg-bg px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-signal">
                                <Copy className="h-3 w-3" strokeWidth={1.75} />
                                {t.dashboard.duplicates.exactBadge}
                              </span>
                              <span className="font-mono text-xs tabular-nums text-text-secondary">
                                ×{item.count}
                              </span>
                            </div>
                          </div>
                        ))}

                        {group.similar.map((item) => (
                          <div
                            key={`sim-${item.titleNorm}-${item.trackIds.join("-")}`}
                            className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium">{item.title}</p>
                              <p className="truncate text-xs text-text-secondary">{item.artists}</p>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-text-primary">
                                {t.dashboard.duplicates.similarBadge}
                              </span>
                              <span className="font-mono text-xs tabular-nums text-text-secondary">
                                ×{item.count}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
      </main>

      <ImportCsvModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={() => {
          void fetchDiagnostics();
          void fetchEnrichStatus();
          void fetchRecommendations();
        }}
      />
    </div>
  );
}
