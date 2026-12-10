/**
 * Lightweight concurrency queue + sliding-window rate limiter in pure TypeScript
 * (inspired by freyr-js AsyncQueue & DeezerCore validatorQueue).
 */
export class AsyncQueue {
  private active = 0;
  private readonly pending: Array<() => void> = [];

  constructor(private readonly concurrency: number) {}

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.concurrency) {
      await new Promise<void>((resolve) => this.pending.push(resolve));
    }
    this.active += 1;
    try {
      return await task();
    } finally {
      this.active -= 1;
      const next = this.pending.shift();
      if (next) next();
    }
  }
}

export class SlidingWindowLimiter {
  private readonly timestamps: number[] = [];

  constructor(
    private readonly maxRequests: number,
    private readonly windowMs: number,
  ) {}

  async acquire(): Promise<void> {
    for (;;) {
      const now = Date.now();
      while (this.timestamps.length > 0 && now - this.timestamps[0] >= this.windowMs) {
        this.timestamps.shift();
      }
      if (this.timestamps.length < this.maxRequests) {
        this.timestamps.push(now);
        return;
      }
      const waitMs = Math.max(25, this.windowMs - (now - this.timestamps[0]) + 15);
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
}
