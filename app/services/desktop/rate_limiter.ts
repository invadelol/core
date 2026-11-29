import redis from '@adonisjs/redis/services/main'
import logger from '@adonisjs/core/services/logger'

export interface RateLimitResult {
  allowed: boolean
  /** Hits counted in the current window, this one included. */
  count: number
  /** Seconds until the window resets; what a 429 sends as `Retry-After`. */
  retryAfter: number
}

/** The subset of the Redis client the limiter needs, so tests can stand in for it. */
export interface RateLimitStore {
  incrementWindow(key: string, ttlSeconds: number, amount?: number): Promise<number>
}

const redisStore: RateLimitStore = {
  async incrementWindow(key, ttlSeconds, amount = 1) {
    // One round trip. Re-arming the expiry on every hit is harmless: the key
    // carries the window number, so it never outlives the window by more
    // than one TTL and never leaks into the next one.
    const results = await redis.multi().incrby(key, amount).expire(key, ttlSeconds).exec()
    const [error, count] = results?.[0] ?? [new Error('empty Redis reply'), null]
    if (error) throw error
    return Number(count)
  },
}

/**
 * Fixed windows in Redis: `INCR` a key named after the window, expire it with
 * the window. Coarser than a sliding window, but one command per request and
 * exact across every server process, which is all these limits need
 * (docs/desktop-sync.md §2: per device and per client IP, per hour).
 */
export class FixedWindowLimiter {
  constructor(
    public prefix = 'desktop:rl:',
    private store: RateLimitStore = redisStore,
    private clock: () => number = Date.now
  ) {}

  /**
   * Counts `amount` units (requests, or the players of a batch) against the
   * limit. A batch that would overflow it is refused whole.
   */
  async hit(
    bucket: string,
    id: string,
    limit: number,
    windowSeconds = 3600,
    amount = 1
  ): Promise<RateLimitResult> {
    const now = this.clock()
    const windowMs = windowSeconds * 1000
    const window = Math.floor(now / windowMs)
    const retryAfter = Math.max(1, Math.ceil(((window + 1) * windowMs - now) / 1000))
    try {
      const count = await this.store.incrementWindow(
        `${this.prefix}${bucket}:${id}:${window}`,
        windowSeconds,
        amount
      )
      return { allowed: count <= limit, count, retryAfter }
    } catch (error) {
      // A Redis outage must not take uploads down with it: the limits guard
      // against abuse, and Riot's own limiter still stands behind them.
      logger.warn({ err: error, bucket }, 'desktop rate limiter unavailable, allowing request')
      return { allowed: true, count: 0, retryAfter }
    }
  }
}

/** The per-hour limits of docs/desktop-sync.md §2 and §6.1. */
export const DESKTOP_LIMITS = {
  register: { bucket: 'devices:ip', limit: 10 },
  /** The daily ping (§2.7): one a day, retried at most hourly; an address may hold many computers. */
  seenDevice: { bucket: 'seen:device', limit: 10 },
  seenIp: { bucket: 'seen:ip', limit: 240 },
  link: { bucket: 'link:device', limit: 20 },
  resolveDevice: { bucket: 'resolve:device', limit: 30 },
  resolveIp: { bucket: 'resolve:ip', limit: 20 },
  uploadDevice: { bucket: 'matches:device', limit: 30 },
  uploadIp: { bucket: 'matches:ip', limit: 120 },
  /** Observed games (v1.3) count apart, so they never hold back a game the player just played. */
  observedDevice: { bucket: 'matches:observed:device', limit: 60 },
  observedIp: { bucket: 'matches:observed:ip', limit: 240 },
  knownDevice: { bucket: 'matches:known:device', limit: 60 },
  playersDevice: { bucket: 'players:device', limit: 60 },
  /** Players, not requests: a batch counts as many as it carries. */
  playersDevicePlayers: { bucket: 'players:device:players', limit: 1500 },
  playersIp: { bucket: 'players:ip', limit: 240 },
  /** Crash reports (§7): a crash loop sends one batch a minute at most. */
  crashesDevice: { bucket: 'crashes:device', limit: 20 },
  crashesIp: { bucket: 'crashes:ip', limit: 60 },
  /** Beta (§8): the panel and the update check, downloads, and what testers send back. */
  betaDevice: { bucket: 'beta:device', limit: 120 },
  betaDownload: { bucket: 'beta:download', limit: 20 },
  betaFeedback: { bucket: 'beta:feedback', limit: 60 },
  /** Bug reports (§9): what a device or an address may send, and the "already reported" lookups. */
  reportsDevice: { bucket: 'reports:device', limit: 10 },
  reportsIp: { bucket: 'reports:ip', limit: 20 },
  similar: { bucket: 'reports:similar', limit: 60 },
} as const

export default new FixedWindowLimiter()
