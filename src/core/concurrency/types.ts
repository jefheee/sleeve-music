export const PRESENCE_CHANNEL = "sleeve:online";
export const HEARTBEAT_TIMEOUT_SECONDS = 60;
export const SPOTIFY_MAX_CONCURRENT_SYNCS = 3;

export type SlotStatus = "running" | "queued" | "paused" | "completed" | "failed";

export interface SlotClaim {
  status: SlotStatus;
  /** 0 when running; 1-based position in the cooperative queue when queued. */
  queuePosition: number;
}

export type SlotReleaseStatus = "completed" | "paused" | "failed";
