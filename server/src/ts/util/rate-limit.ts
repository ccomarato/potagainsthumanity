import { createHash } from "node:crypto";

/**
 * Broad, soft abuse rate limits (item 2 Phase A). In-memory only:
 * counters reset on restart, which is fine at these generous
 * limits. Keys are hashed IPs or game+user ids — raw IP addresses
 * are never stored or logged.
 */

/** Stable one-way hash of an IP address, safe to persist. */
export const hashIp = (ip: string): string =>
  createHash("sha256").update(`pot-ip:${ip}`).digest("hex");

/** Sliding-window limiter: at most `limit` hits per `windowMs`. */
export class WindowLimiter {
  private readonly hits = new Map<string, number[]>();

  public constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  /** True if another hit is allowed right now (does not record). */
  public allowed(key: string, now: number = Date.now()): boolean {
    return this.recent(key, now).length < this.limit;
  }

  /** Record a hit; returns false if it exceeded the limit. */
  public record(key: string, now: number = Date.now()): boolean {
    const recent = this.recent(key, now);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    this.prune(now);
    return true;
  }

  /** Check and record in one step. */
  public tryAcquire(key: string, now: number = Date.now()): boolean {
    return this.record(key, now);
  }

  private recent(key: string, now: number): number[] {
    const cutoff = now - this.windowMs;
    return (this.hits.get(key) ?? []).filter((at) => at > cutoff);
  }

  /** Occasionally drop stale keys so the map cannot grow forever. */
  private prune(now: number): void {
    if (this.hits.size < 10000) return;
    for (const [key, times] of this.hits) {
      if (times.every((at) => at <= now - this.windowMs)) {
        this.hits.delete(key);
      }
    }
  }
}

/**
 * Token bucket: bursts up to `capacity`, refills at
 * `refillPerSecond`. Used for chat (burst 10, then 1/second).
 */
export class TokenBucket {
  private readonly buckets = new Map<
    string,
    { tokens: number; updatedAt: number }
  >();

  public constructor(
    private readonly capacity: number,
    private readonly refillPerSecond: number,
  ) {}

  public tryAcquire(key: string, now: number = Date.now()): boolean {
    const existing = this.buckets.get(key);
    const tokens =
      existing === undefined
        ? this.capacity
        : Math.min(
            this.capacity,
            existing.tokens +
              ((now - existing.updatedAt) / 1000) * this.refillPerSecond,
          );
    if (tokens < 1) {
      this.buckets.set(key, { tokens, updatedAt: now });
      return false;
    }
    this.buckets.set(key, { tokens: tokens - 1, updatedAt: now });
    if (this.buckets.size >= 10000) {
      for (const [k, bucket] of this.buckets) {
        if (now - bucket.updatedAt > 3600_000) this.buckets.delete(k);
      }
    }
    return true;
  }
}

const HOUR = 3600_000;

/** Lobby creation: 20/hour per hashed IP, no daily cap. */
export const lobbyCreationLimiter = new WindowLimiter(20, HOUR);
/** Failed join attempts: 30/hour per hashed IP. */
export const failedJoinLimiter = new WindowLimiter(30, HOUR);
/** Reports: 5/hour per reporter (game+user). */
export const reportLimiter = new WindowLimiter(5, HOUR);
/** Chat: burst of 10, then 1/second sustained, per player. */
export const chatLimiter = new TokenBucket(10, 1);

export const SLOW_DOWN_MESSAGE =
  "Slow down a little — you're doing that too often. Try again in a bit.";
