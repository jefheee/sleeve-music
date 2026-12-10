import type {
  ExternalProviderName,
  SyncJobStatus,
  SyncJobType,
} from "@/lib/supabase/database.types";

export interface ActivePresenceSnapshot {
  activeUserCount: number;
  channelName: string;
  observedAtIso: string;
}

export interface SyncJobCheckpoint {
  jobId: string;
  userId: string;
  jobType: SyncJobType;
  status: SyncJobStatus;
  totalItems: number;
  processedItems: number;
  cursorOffset: number;
  queuePosition: number | null;
}

export interface ProviderPermit {
  provider: ExternalProviderName;
  acquiredAtMs: number;
  release: () => Promise<void>;
}

export interface ConcurrencyCoordinator {
  getActiveUserCount(): Promise<ActivePresenceSnapshot>;
  enqueueSyncJob(userId: string, jobType: SyncJobType, totalItems: number): Promise<SyncJobCheckpoint>;
  acquireProviderPermit(provider: ExternalProviderName): Promise<ProviderPermit>;
}
