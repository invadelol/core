import env from '#start/env'

const DAY = 24 * 3600_000

/**
 * How many days ClickHouse keeps a game's timeline and events (`match_timeline`, `match_events`):
 * `TIMELINE_KEEP_DAYS`, the same number as those tables' TTL. Unset, they are kept for ever.
 */
export function timelineKeepDays(): number | null {
  const days = Number(env.get('TIMELINE_KEEP_DAYS'))
  return Number.isFinite(days) && days > 0 ? days : null
}

/**
 * Whether a game's timeline is still kept. Past the window a game's page shows without it: it is
 * not fetched again from Riot, which would spend the key on rows the TTL deletes again.
 */
export function timelineKept(gameStartMs: number, now = Date.now(), days = timelineKeepDays()) {
  return days === null || now - gameStartMs < days * DAY
}
