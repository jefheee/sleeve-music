"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  Disc3,
  Download,
  Loader2,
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
  FluidProgressBar,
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
import { HIFI_EASE, HIFI_SPRING } from "@/lib/motion";
import {
  createEtaState,
  updateEtaEstimate,
  type EtaEstimate,
} from "@/lib/progress/eta";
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
      matchedTitles?: string[];
      artists: string;
      count: number;
    }[];
  }[];
}

interface EnrichStatusPayload {
  essentialTotal: number;
  essentialCompleted: number;
  orphansTotal: number;
  orphansCompleted: number;
  libraryTotal: number;
  libraryCompleted: number;
  pendingEssential: number;
  pendingFull: number;
  activeProviders: {
    reccobeats: boolean;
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
  needsEnrichment: boolean;
}

interface RecommendationsPayload {
  counts: {
    totalOrphans: number;
    highConfidence: number;
    doubt: number;
    unmatched: number;
    pendingAnalysis: number;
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
type PlaylistSortMode =
  | "tracks_desc"
  | "tracks_asc"
  | "name_asc"
  | "name_desc"
  | "with_dups"
  | "auto_org";

const ORPHAN_PAGE_SIZE = 40;
const PARALLEL_ENRICH_WORKERS = 3;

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
  const [playlistSort, setPlaylistSort] = useState<PlaylistSortMode>("tracks_desc");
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
  const [enrichScope, setEnrichScope] = useState<"essential" | "full">("essential");
  const [isRecomputing, setIsRecomputing] = useState(false);
  const [liveToast, setLiveToast] = useState<string | null>(null);

  const [syncEta, setSyncEta] = useState<EtaEstimate>({ ratePerSec: null, etaSeconds: null });
  const [enrichEta, setEnrichEta] = useState<EtaEstimate>({ ratePerSec: null, etaSeconds: null });

  const pauseSyncRef = useRef(false);
  const pauseEnrichRef = useRef(false);
  const autoStartedRef = useRef(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string) => {
    setLiveToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setLiveToast(null), 2600);
  }, []);

  const fetchDiagnostics = useCallback(async () => {
    try {
      const res = await fetch("/api/library/diagnostics", { cache: "no-store" });
      if (res.status === 401) {
        router.replace("/");
        return null;
      }
      if (res.ok) {
        const data = (await res.json()) as DiagnosticsPayload;
        setDiagnostics(data);
        return data;
      }
      return null;
    } finally {
      setLoadingDiag(false);
    }
  }, [router]);

  const fetchSyncStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/sync/status", { cache: "no-store" });
      if (!res.ok) return null;
      const data = (await res.json()) as { job: SyncJobState | null };
      if (data.job) setJob(data.job);
      return data.job;
    } catch {
      return null;
    }
  }, []);

  const fetchEnrichStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/enrich/status", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as EnrichStatusPayload;
        setEnrichStatus(data);
        return data;
      }
      return null;
    } catch {
      return null;
    }
  }, []);

  const fetchRecommendations = useCallback(
    async (
      filter: ConfidenceFilter = confidenceFilter,
      limit: number = orphanLimit,
      mode: "fast" | "full" = "full",
    ) => {
      try {
        const res = await fetch(
          `/api/classifier/recommendations?confidence=${filter}&offset=0&limit=${limit}&mode=${mode}`,
          { cache: "no-store" },
        );
        if (res.ok) {
          const data = (await res.json()) as RecommendationsPayload;
          setRecommendations(data);
          return data;
        }
        return null;
      } catch {
        return null;
      }
    },
    [confidenceFilter, orphanLimit],
  );

  /**
   * 3-Worker Parallel Enrichment Orchestrator:
   * Launches 3 concurrent client loops calling `/api/enrich/step` (which claims disjoint
   * 40-track batches atomically via SQL `FOR UPDATE SKIP LOCKED`), reaching 15–25+ tracks/s.
   */
  const runEnrichment = useCallback(
    async (scope: "essential" | "full" = "essential") => {
      if (isEnriching) return;
      pauseEnrichRef.current = false;
      setEnrichScope(scope);
      setIsEnriching(true);
      setEnrichEta({ ratePerSec: null, etaSeconds: null });

      let etaState = createEtaState();
      let completedBatches = 0;
      let windowProcessed = 0;
      let windowStart = performance.now();

      const workerLoop = async () => {
        for (;;) {
          if (pauseEnrichRef.current) break;
          const res = await fetch("/api/enrich/step", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ scope }),
          });
          if (!res.ok) {
            showToast(t.dashboard.enrich.errorNotice);
            break;
          }

          const data = (await res.json()) as {
            processed: number;
            done: boolean;
          };

          if (data.processed === 0) break;

          completedBatches += 1;
          windowProcessed += data.processed;

          const statusNow = await fetchEnrichStatus();
          const now = performance.now();
          const remaining =
            scope === "essential"
              ? (statusNow?.pendingEssential ?? 0)
              : (statusNow?.pendingFull ?? 0);

          const updatedEta = updateEtaEstimate(
            etaState,
            windowProcessed,
            Math.max(250, now - windowStart),
            remaining,
          );
          etaState = updatedEta.next;
          setEnrichEta(updatedEta.estimate);
          windowProcessed = 0;
          windowStart = now;

          // Every 3 batches across workers, run fast recompute & live toast
          if (completedBatches % 3 === 0 && remaining > 0) {
            void fetch("/api/classifier/recompute", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ mode: "fast" }),
            }).then(async (r) => {
              if (!r.ok) return;
              await fetchRecommendations(confidenceFilter, orphanLimit, "fast");
              const doneOrphans = statusNow?.orphansCompleted ?? 0;
              showToast(
                `${t.dashboard.pipeline.liveToastPrefix} · ${doneOrphans} ${t.dashboard.pipeline.orphansAnalyzed}`,
              );
            });
          }

          if (data.done || remaining === 0) break;
        }
      };

      try {
        await Promise.all(
          Array.from({ length: PARALLEL_ENRICH_WORKERS }, () => workerLoop()),
        );

        const fullRes = await fetch("/api/classifier/recompute", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "full" }),
        });
        if (fullRes.ok) {
          await fetchRecommendations(confidenceFilter, orphanLimit, "full");
          showToast(t.dashboard.pipeline.liveToastPrefix);
        }
      } catch {
        showToast(t.dashboard.enrich.errorNotice);
      } finally {
        setIsEnriching(false);
      }
    },
    [
      isEnriching,
      fetchEnrichStatus,
      fetchRecommendations,
      confidenceFilter,
      orphanLimit,
      showToast,
      t.dashboard.enrich.errorNotice,
      t.dashboard.pipeline.liveToastPrefix,
      t.dashboard.pipeline.orphansAnalyzed,
    ],
  );

  const runSync = useCallback(
    async (forceFullResync = false) => {
      if (isSyncing) return;
      pauseSyncRef.current = false;
      setIsSyncing(true);
      setReauthNeeded(false);
      setSyncNotice(null);
      setCooldownSec(0);
      setSyncEta({ ratePerSec: null, etaSeconds: null });

      let etaState = createEtaState();

      try {
        const startRes = await fetch("/api/sync/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ forceFullResync }),
        });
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

        let playlistsFinished = 0;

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

            const startedAt = performance.now();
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
              batchAddedCount?: number;
              syncedPlaylistId?: string | null;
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

            const durationMs = performance.now() - startedAt;
            const processed = data.processedItems ?? 0;
            const total = data.totalItems ?? plan.totalItems;
            const updatedEta = updateEtaEstimate(
              etaState,
              Math.max(1, data.batchAddedCount ?? 50),
              durationMs,
              Math.max(0, total - processed),
            );
            etaState = updatedEta.next;
            setSyncEta(updatedEta.estimate);

            setJob((prev) =>
              prev
                ? { ...prev, status: "running", queuePosition: 0, processedItems: processed, totalItems: total }
                : prev,
            );

            if (data.syncedPlaylistId) {
              playlistsFinished += 1;
              if (playlistsFinished % 4 === 0) {
                void fetchDiagnostics();
              }
            }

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

        const [, enrichNow] = await Promise.all([fetchDiagnostics(), fetchEnrichStatus()]);
        setIsSyncing(false);

        if (enrichNow && enrichNow.pendingEssential > 0) {
          void runEnrichment("essential");
        } else {
          await fetchRecommendations(confidenceFilter, orphanLimit, "full");
        }
        return;
      } catch {
        setSyncNotice(t.dashboard.sync.errorNotice);
      } finally {
        setIsSyncing(false);
      }
    },
    [
      isSyncing,
      router,
      fetchDiagnostics,
      fetchEnrichStatus,
      fetchRecommendations,
      runEnrichment,
      confidenceFilter,
      orphanLimit,
      t.dashboard.sync.errorNotice,
      t.dashboard.sync.pausedNotice,
    ],
  );

  // Initial load + Guided Auto-Start on login
  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      const [diag, syncJob, enr] = await Promise.all([
        fetchDiagnostics(),
        fetchSyncStatus(),
        fetchEnrichStatus(),
        fetchRecommendations("all", ORPHAN_PAGE_SIZE, "full"),
      ]);
      if (!active || autoStartedRef.current) return;
      autoStartedRef.current = true;

      const isEmptyLibrary =
        diag !== null && diag.summary.likedCount === 0 && diag.summary.playlistCount === 0;
      const hasPausedSync = syncJob?.status === "paused";

      if (isEmptyLibrary || hasPausedSync) {
        void runSync(false);
      } else if (enr && enr.pendingEssential > 0) {
        void runEnrichment("essential");
      }
    };
    void bootstrap();
    return () => {
      active = false;
    };
  }, [
    fetchDiagnostics,
    fetchSyncStatus,
    fetchEnrichStatus,
    fetchRecommendations,
    runSync,
    runEnrichment,
  ]);

  useEffect(() => {
    if (!isSyncing && !isEnriching) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = t.dashboard.sync.navGuard;
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isSyncing, isEnriching, t.dashboard.sync.navGuard]);

  const runManualRecompute = async () => {
    if (isRecomputing) return;
    setIsRecomputing(true);
    try {
      const res = await fetch("/api/classifier/recompute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "full" }),
      });
      if (res.ok) {
        await fetchRecommendations(confidenceFilter, orphanLimit, "full");
        showToast(t.dashboard.pipeline.liveToastPrefix);
      }
    } finally {
      setIsRecomputing(false);
    }
  };

  const handleFilterChange = (next: ConfidenceFilter) => {
    setConfidenceFilter(next);
    setOrphanLimit(ORPHAN_PAGE_SIZE);
    void fetchRecommendations(next, ORPHAN_PAGE_SIZE, "full");
  };

  const handleLoadMoreOrphans = () => {
    const nextLimit = orphanLimit + ORPHAN_PAGE_SIZE;
    setOrphanLimit(nextLimit);
    void fetchRecommendations(confidenceFilter, nextLimit, "full");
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
    const q = searchQuery.trim().toLowerCase();
    let list = [...(diagnostics?.playlists ?? [])];
    if (q) {
      list = list.filter((p) => p.name.toLowerCase().includes(q));
    }

    if (playlistSort === "with_dups") {
      list = list.filter((p) => p.duplicateCount > 0);
      list.sort((a, b) => b.duplicateCount - a.duplicateCount || b.trackCount - a.trackCount);
    } else if (playlistSort === "auto_org") {
      list = list.filter((p) => !p.excludedFromAuto);
      list.sort((a, b) => b.trackCount - a.trackCount);
    } else if (playlistSort === "tracks_asc") {
      list.sort((a, b) => a.trackCount - b.trackCount || a.name.localeCompare(b.name));
    } else if (playlistSort === "name_asc") {
      list.sort((a, b) => a.name.localeCompare(b.name));
    } else if (playlistSort === "name_desc") {
      list.sort((a, b) => b.name.localeCompare(a.name));
    } else {
      // Default: Most tracks first
      list.sort((a, b) => b.trackCount - a.trackCount || a.name.localeCompare(b.name));
    }

    return list;
  }, [diagnostics?.playlists, searchQuery, playlistSort]);

  const outliersByPlaylist = useMemo(() => {
    const map = new Map<string, { playlistName: string; items: PlaylistOutlier[] }>();
    for (const o of recommendations?.outliers ?? []) {
      const entry = map.get(o.playlistId) ?? { playlistName: o.playlistName, items: [] };
      entry.items.push(o);
      map.set(o.playlistId, entry);
    }
    return [...map.entries()];
  }, [recommendations?.outliers]);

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
    pendingAnalysis: 0,
    totalOutliers: 0,
    totalClusters: 0,
  };

  const essentialReady =
    !isSyncing &&
    !isEnriching &&
    (summary.likedCount > 0 || summary.playlistCount > 0) &&
    (enrichStatus?.pendingEssential ?? 0) === 0;

  const currentStage: 1 | 2 | 3 = isSyncing ? 1 : isEnriching ? 2 : essentialReady ? 3 : 1;

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-bg text-text-primary">
      {/* Ultra-clean Mobile-Safe Header (fits 360px cleanly) */}
      <header className="sticky top-0 z-20 border-b border-border bg-bg/92 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-2">
            <Link href="/" className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <Disc3 className="h-5 w-5 text-signal" strokeWidth={1.75} />
              <span className="font-serif text-xl tracking-tight sm:text-2xl">
                {BRAND.APP_NAME}
              </span>
            </Link>

            {onlineCount > 0 && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-sm border border-border bg-surface px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-text-secondary sm:px-2 sm:text-[11px]">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                <span>{onlineCount}</span>
                <span className="hidden sm:inline">{t.dashboard.onlineSingular}</span>
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <div className="flex items-center gap-1.5 rounded-md border border-border bg-surface px-1.5 py-1 sm:px-2.5">
              {profile.avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={profile.avatarUrl}
                  alt={profile.displayName ?? "Spotify"}
                  className="h-5 w-5 rounded-full object-cover"
                />
              ) : (
                <span className="h-5 w-5 rounded-full bg-signal/25" />
              )}
              <span className="hidden max-w-28 truncate font-mono text-xs text-text-primary sm:inline">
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
              className="px-2 sm:px-2.5"
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">{t.nav.logout}</span>
            </TactileButton>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-3 py-5 pb-24 sm:gap-6 sm:px-6 sm:py-8">
        {reauthNeeded && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-signal bg-surface px-4 py-3">
            <div className="flex items-center gap-2.5 text-sm text-text-primary">
              <AlertTriangle className="h-4 w-4 shrink-0 text-signal" strokeWidth={1.75} />
              <span>{t.dashboard.reauthNeeded}</span>
            </div>
            <a
              href="/api/auth/spotify/login"
              className="inline-flex min-h-10 items-center rounded-md border border-signal bg-signal px-3 py-1.5 font-mono text-xs font-medium text-signal-contrast"
            >
              {t.dashboard.reconnect}
            </a>
          </div>
        )}

        {/* Unified 3-Stage Guided Pipeline Panel */}
        <section className="hifi-surface-transition rounded-lg border border-border bg-surface p-4 sm:p-5">
          {essentialReady ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>{t.dashboard.pipeline.step3Title}</span>
                </div>
                <p className="font-serif text-xl leading-snug sm:text-2xl">
                  {counts.totalOrphans.toLocaleString(locale)}{" "}
                  {t.dashboard.pipeline.orphansAnalyzed} ·{" "}
                  <span className="text-signal">{counts.highConfidence}</span>{" "}
                  {t.dashboard.pipeline.inHighConfidence} ·{" "}
                  {totalDuplicates} {t.dashboard.pipeline.duplicatesFound}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(enrichStatus?.pendingFull ?? 0) > 0 && (
                  <TactileButton
                    variant="ghost"
                    size="sm"
                    onClick={() => void runEnrichment("full")}
                    title={`${enrichStatus?.pendingFull} ${t.dashboard.pipeline.deepenHint}`}
                    className="min-h-[44px] sm:min-h-9"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-signal" strokeWidth={1.75} />
                    <span>{t.dashboard.pipeline.deepenBtn}</span>
                  </TactileButton>
                )}

                <TactileButton
                  variant="ghost"
                  size="sm"
                  onClick={runManualRecompute}
                  disabled={isRecomputing}
                  className="min-h-[44px] sm:min-h-9"
                >
                  <Cpu className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>
                    {isRecomputing
                      ? t.dashboard.pipeline.recomputingBtn
                      : t.dashboard.pipeline.recomputeBtn}
                  </span>
                </TactileButton>

                <TactileButton
                  variant="primary"
                  size="sm"
                  onClick={() => void runSync(true)}
                  className="min-h-[44px] sm:min-h-9"
                >
                  <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>{t.dashboard.pipeline.resyncBtn}</span>
                </TactileButton>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1.5">
                  <p className="font-mono text-[10px] uppercase tracking-widest text-signal">
                    {t.dashboard.pipeline.eyebrow}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px]">
                    {[
                      { num: 1, label: t.dashboard.pipeline.step1Title },
                      { num: 2, label: t.dashboard.pipeline.step2Title },
                      { num: 3, label: t.dashboard.pipeline.step3Title },
                    ].map((s) => (
                      <span
                        key={s.num}
                        className={cn(
                          "rounded-sm border px-2 py-0.5 transition-colors",
                          currentStage === s.num
                            ? "border-signal bg-signal text-signal-contrast font-medium"
                            : currentStage > s.num
                              ? "border-border bg-bg text-text-primary"
                              : "border-border/60 text-text-secondary",
                        )}
                      >
                        {s.label}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {isSyncing ? (
                    <TactileButton
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        pauseSyncRef.current = true;
                      }}
                      className="min-h-[44px] sm:min-h-9"
                    >
                      <Pause className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{t.dashboard.pipeline.pauseBtn}</span>
                    </TactileButton>
                  ) : isEnriching ? (
                    <TactileButton
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        pauseEnrichRef.current = true;
                      }}
                      className="min-h-[44px] sm:min-h-9"
                    >
                      <Pause className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>{t.dashboard.pipeline.pauseBtn}</span>
                    </TactileButton>
                  ) : (
                    <TactileButton
                      variant="signal"
                      size="sm"
                      onClick={() => void runSync(false)}
                      className="min-h-[44px] sm:min-h-9"
                    >
                      <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />
                      <span>
                        {job?.status === "paused"
                          ? t.dashboard.pipeline.resumeBtn
                          : t.dashboard.pipeline.resyncBtn}
                      </span>
                    </TactileButton>
                  )}
                </div>
              </div>

              {isSyncing || (!isEnriching && currentStage === 1) ? (
                <FluidProgressBar
                  current={job?.processedItems ?? 0}
                  total={job?.totalItems ?? 0}
                  unitLabel={t.dashboard.sync.tracksUnit}
                  isActive={isSyncing}
                  ratePerSec={syncEta.ratePerSec}
                  etaSeconds={syncEta.etaSeconds}
                  statusText={
                    job?.status === "queued"
                      ? `${t.dashboard.sync.queuedPrefix} #${job.queuePosition}`
                      : cooldownSec > 0
                        ? `${t.dashboard.sync.rateLimitedPrefix} ${cooldownSec}${t.dashboard.sync.secondsShort}`
                        : isSyncing
                          ? t.dashboard.sync.syncingLabel
                          : syncNotice
                  }
                />
              ) : (
                <FluidProgressBar
                  current={
                    enrichScope === "essential"
                      ? (enrichStatus?.essentialCompleted ?? 0)
                      : (enrichStatus?.libraryCompleted ?? 0)
                  }
                  total={
                    enrichScope === "essential"
                      ? (enrichStatus?.essentialTotal ?? 0)
                      : (enrichStatus?.libraryTotal ?? 0)
                  }
                  unitLabel={t.dashboard.sync.tracksUnit}
                  isActive={isEnriching}
                  ratePerSec={enrichEta.ratePerSec}
                  etaSeconds={enrichEta.etaSeconds}
                  statusText={
                    enrichScope === "essential"
                      ? t.dashboard.enrich.analyzingEssential
                      : t.dashboard.enrich.analyzingFull
                  }
                />
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-wider text-text-secondary">
                <div className="flex items-center gap-1.5">
                  <span>{t.dashboard.pipeline.providersLabel}:</span>
                  {(["reccobeats", "deezer", "itunes"] as const).map((prov) => (
                    <span
                      key={prov}
                      className="rounded-sm border border-border bg-bg px-1.5 py-0.5 text-text-primary"
                    >
                      {prov}
                    </span>
                  ))}
                </div>
                {skippedCacheCount !== null && skippedCacheCount > 0 && (
                  <span className="tabular-nums">
                    {skippedCacheCount} {t.dashboard.sync.skippedCache}
                  </span>
                )}
              </div>
            </div>
          )}
        </section>

        {/* 4 Editorial X-Ray Cards */}
        <section className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
          <div className="hifi-surface-transition rounded-lg border border-border bg-surface p-3.5 sm:p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-text-secondary">
              {t.dashboard.cards.likedLabel}
            </p>
            <p className="mt-1.5 font-mono text-2xl font-medium tabular-nums sm:text-3xl">
              {loadingDiag ? "—" : summary.likedCount.toLocaleString(locale)}
            </p>
          </div>

          <div className="hifi-surface-transition rounded-lg border border-border bg-surface p-3.5 sm:p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-signal">
              {t.dashboard.cards.orphansLabel}
            </p>
            <p className="mt-1.5 font-mono text-2xl font-medium tabular-nums text-signal sm:text-3xl">
              {loadingDiag ? "—" : summary.orphanCount.toLocaleString(locale)}
            </p>
          </div>

          <div className="hifi-surface-transition rounded-lg border border-border bg-surface p-3.5 sm:p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-text-secondary">
              {t.dashboard.cards.duplicatesLabel}
            </p>
            <p className="mt-1.5 font-mono text-2xl font-medium tabular-nums sm:text-3xl">
              {loadingDiag ? "—" : totalDuplicates.toLocaleString(locale)}
            </p>
            {!loadingDiag && (
              <p className="mt-1 truncate font-mono text-[10px] tabular-nums text-text-secondary sm:text-[11px]">
                {summary.exactDuplicateCount} {t.dashboard.cards.exactShort} ·{" "}
                {summary.semanticDuplicateCount} {t.dashboard.cards.similarShort}
              </p>
            )}
          </div>

          <div className="hifi-surface-transition rounded-lg border border-border bg-surface p-3.5 sm:p-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-text-secondary">
              {t.dashboard.cards.playlistsLabel}
            </p>
            <p className="mt-1.5 font-mono text-2xl font-medium tabular-nums sm:text-3xl">
              {loadingDiag ? "—" : summary.monitoredPlaylistCount}
              <span className="ml-1 text-xs font-normal text-text-secondary sm:text-sm">
                {t.dashboard.cards.ofTotal} {summary.playlistCount}
              </span>
            </p>
          </div>
        </section>

        {/* Scrollable Mobile-Safe Tabs Bar */}
        <section className="space-y-4">
          <div className="no-scrollbar flex items-center gap-1 overflow-x-auto border-b border-border">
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
                      "relative flex min-h-[44px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap px-3 py-2 text-sm font-medium transition-colors sm:px-3.5",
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

          {/* TAB 1: PLAYLISTS (sorted by most tracks by default + tactile sort/filter selector) */}
          {activeTab === "playlists" && (
            <div className="space-y-4">
              <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
                <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="relative flex-1 sm:max-w-xs">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-text-secondary"
                      strokeWidth={1.75}
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t.dashboard.playlists.searchPlaceholder}
                      className="hifi-surface-transition min-h-[44px] w-full rounded-md border border-border bg-surface py-2 pr-3 pl-9 text-sm text-text-primary placeholder:text-text-secondary focus:border-signal focus:outline-none sm:min-h-10"
                    />
                  </div>

                  <select
                    value={playlistSort}
                    onChange={(e) => setPlaylistSort(e.target.value as PlaylistSortMode)}
                    aria-label="Sort playlists"
                    className="hifi-surface-transition min-h-[44px] cursor-pointer rounded-md border border-border bg-surface px-3 py-2 font-mono text-xs text-text-primary focus:border-signal focus:outline-none sm:min-h-10"
                  >
                    <option value="tracks_desc">{t.dashboard.playlists.sortMostTracks}</option>
                    <option value="tracks_asc">{t.dashboard.playlists.sortLeastTracks}</option>
                    <option value="name_asc">{t.dashboard.playlists.sortAZ}</option>
                    <option value="name_desc">{t.dashboard.playlists.sortZA}</option>
                    <option value="with_dups">{t.dashboard.playlists.sortWithDups}</option>
                    <option value="auto_org">{t.dashboard.playlists.sortAutoOrg}</option>
                  </select>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href="/api/exportify/export-all"
                    className="hifi-surface-transition inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-border bg-surface px-3 py-1.5 font-mono text-xs text-text-primary hover:border-text-secondary/70 sm:min-h-10"
                  >
                    <Archive className="h-3.5 w-3.5 text-signal" strokeWidth={1.75} />
                    <span>{t.dashboard.playlists.exportAllZip}</span>
                  </a>

                  <TactileButton
                    variant="ghost"
                    size="sm"
                    onClick={() => setImportOpen(true)}
                    className="min-h-[44px] sm:min-h-10"
                  >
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
                      className="flex flex-col gap-2.5 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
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
                        <p className="mt-0.5 font-mono text-xs tabular-nums text-text-secondary">
                          {pl.trackCount} {t.dashboard.playlists.tracksShort}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleAutoOrg(pl.id, pl.excludedFromAuto)}
                          aria-pressed={!pl.excludedFromAuto}
                          className={cn(
                            "hifi-surface-transition inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-sm border px-3 py-1 font-mono text-[11px] uppercase tracking-wider sm:min-h-9 sm:flex-none",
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
                          className="hifi-surface-transition inline-flex min-h-[44px] items-center gap-1 rounded-sm border border-border bg-bg px-3 py-1 font-mono text-[11px] text-text-primary hover:border-text-secondary/70 sm:min-h-9"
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

          {/* TAB 2: ORPHANS */}
          {activeTab === "orphans" && (
            <div className="space-y-4">
              <p className="text-sm text-text-secondary">{t.dashboard.orphans.hint}</p>

              <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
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
                      "hifi-surface-transition min-h-[44px] shrink-0 cursor-pointer whitespace-nowrap rounded-sm border px-3 py-1 font-mono text-xs tabular-nums sm:min-h-9",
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
                        <motion.article
                          key={item.spotifyTrackId}
                          layout
                          transition={{ duration: 0.2, ease: HIFI_EASE }}
                          className="hifi-surface-transition rounded-lg border border-border bg-surface p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2.5">
                            <div className="min-w-0 flex-1 space-y-1">
                              <h3 className="truncate text-base font-medium text-text-primary">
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

                            {item.needsEnrichment ? (
                              <span className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-bg px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-text-secondary">
                                {isEnriching && (
                                  <Loader2 className="h-3 w-3 animate-spin text-signal" />
                                )}
                                <span>{t.dashboard.orphans.waitingEnrichment}</span>
                              </span>
                            ) : item.bestConfidence === "high" ? (
                              <ConfidenceBadge level="high" />
                            ) : item.bestConfidence === "doubt" ? (
                              <ConfidenceBadge level="doubt" />
                            ) : (
                              <span className="rounded-sm border border-border bg-bg px-2 py-1 font-mono text-[10px] uppercase tracking-wider text-text-secondary">
                                {t.dashboard.orphans.unmatchedBadge}
                              </span>
                            )}
                          </div>

                          {!item.needsEnrichment && item.topRecommendations.length > 0 && (
                            <div className="mt-3 space-y-2 border-t border-border pt-3">
                              <div className="flex flex-wrap gap-2">
                                {item.topRecommendations.map((rec, idx) => (
                                  <span
                                    key={rec.playlistId}
                                    className={cn(
                                      "inline-flex items-center gap-2 rounded-sm border px-2.5 py-1.5 text-xs",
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
                        </motion.article>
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
                        <TactileButton
                          variant="ghost"
                          size="sm"
                          onClick={handleLoadMoreOrphans}
                          className="min-h-[44px] sm:min-h-9"
                        >
                          {t.dashboard.orphans.loadMore}
                        </TactileButton>
                      </div>
                    )}
                </>
              )}
            </div>
          )}

          {/* TAB 3: OUTLIERS */}
          {activeTab === "outliers" && (
            <div className="space-y-4">
              <p className="text-sm text-text-secondary">{t.dashboard.outliers.hint}</p>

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
              <p className="text-sm text-text-secondary">{t.dashboard.clusters.hint}</p>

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
                            className="min-h-[44px] sm:min-h-9"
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
                                className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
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

          {/* TAB 5: DUPLICATES WITH CLEAR VERSION DETAILS */}
          {activeTab === "duplicates" && (
            <div className="space-y-4">
              <p className="text-sm text-text-secondary">{t.dashboard.duplicates.hint}</p>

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
                            className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium">{item.title}</p>
                              <p className="truncate text-xs text-text-secondary">{item.artists}</p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1 rounded-sm border border-signal/60 bg-bg px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-signal">
                                <Copy className="h-3 w-3" strokeWidth={1.75} />
                                {t.dashboard.duplicates.exactBadge}
                              </span>
                              <span className="font-mono text-xs tabular-nums text-text-secondary">
                                {item.count} {t.dashboard.duplicates.occurrences}
                              </span>
                            </div>
                          </div>
                        ))}

                        {group.similar.map((item) => (
                          <div
                            key={`sim-${item.titleNorm}-${item.trackIds.join("-")}`}
                            className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <p className="truncate text-sm font-medium">{item.title}</p>
                              {item.matchedTitles &&
                                item.matchedTitles.length > 0 &&
                                item.matchedTitles[0] !== item.title && (
                                  <p className="truncate font-mono text-[11px] text-text-secondary">
                                    ↔ {item.matchedTitles.join(" · ")}
                                  </p>
                                )}
                              <p className="truncate text-xs text-text-secondary">{item.artists}</p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-[10px] text-text-primary">
                                {t.dashboard.duplicates.similarBadge}
                              </span>
                              <span className="font-mono text-xs tabular-nums text-text-secondary">
                                {item.count} {t.dashboard.duplicates.occurrences}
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

      <AnimatePresence>
        {liveToast && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.2, ease: HIFI_EASE }}
            role="status"
            aria-live="polite"
            className="fixed right-4 bottom-4 z-40 rounded-md border border-border bg-text-primary px-3.5 py-2 font-mono text-xs text-bg shadow-lg"
          >
            {liveToast}
          </motion.div>
        )}
      </AnimatePresence>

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
