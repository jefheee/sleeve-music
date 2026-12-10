import type {
  ExternalProviderName,
  SyncJobType,
} from "@/lib/supabase/database.types";
import type {
  ActivePresenceSnapshot,
  ConcurrencyCoordinator,
  ProviderPermit,
  SyncJobCheckpoint,
} from "./types";

export const SLEEVE_PRESENCE_CHANNEL = "sleeve:active-sync-presence";

/**
 * Contract stub for multi-user concurrency governance.
 * Coordinates Realtime Presence counts, resumable `sync_jobs` checkpoints,
 * and `api_rate_limits` semaphores across simultaneous users.
 */
export class SupabaseConcurrencyCoordinator implements ConcurrencyCoordinator {
  async getActiveUserCount(): Promise<ActivePresenceSnapshot> {
    return {
      activeUserCount: 0,
      channelName: SLEEVE_PRESENCE_CHANNEL,
      observedAtIso: new Date().toISOString(),
    };
  }

  async enqueueSyncJob(
    userId: string,
    jobType: SyncJobType,
    totalItems: number,
  ): Promise<SyncJobCheckpoint> {
    void userId;
    void jobType;
    void totalItems;
    throw new Error(
      "SupabaseConcurrencyCoordinator.enqueueSyncJob is scheduled for Phase 1.",
    );
  }

  async acquireProviderPermit(
    provider: ExternalProviderName,
  ): Promise<ProviderPermit> {
    void provider;
    throw new Error(
      "SupabaseConcurrencyCoordinator.acquireProviderPermit is scheduled for Phase 1.",
    );
  }
}
