/**
 * Recommended's order, pure (the clock and the viewer come in as arguments, so it is tested
 * alone). An item's heat is how much it got for its age; the viewer's interests then lift it a
 * little; no author fills a page. Pages are cut by key (score, id), never by offset.
 */

export interface Candidate {
  id: string
  author: string | null
  kind: string
  facet: string
  champion: number | null
  /** Epoch ms. */
  at: number
  gg: number
  comments: number
}

export interface Viewer {
  id: string
  /** People and pros the viewer follows (their items are in Friends). */
  following: Set<string>
  /** Either way. */
  blocked: Set<string>
  /** Champions they play most. */
  champions: Set<number>
}

export interface Scored extends Candidate {
  score: number
}

/** Hours over which an item cools down. */
const GRAVITY = 1.5
/** An item younger than this is never older for the score. */
const FRESH_HOURS = 2
/** No more than this many items of one author in a page. */
export const PER_AUTHOR = 2

/**
 * How much an item got for its age: GGs, comments counted double, plus one so a new item with
 * nothing yet still ranks by freshness; divided by its age (hours, from two) to a power.
 */
export function heat(c: Pick<Candidate, 'gg' | 'comments' | 'at'>, now: number) {
  const hours = Math.max(0, (now - c.at) / 3_600_000)
  return (1 + c.gg + 2 * c.comments) / Math.pow(hours + FRESH_HOURS, GRAVITY)
}

/** The viewer's lift: a champion they play, a clip (the feed is about watching). */
export function lift(c: Candidate, viewer: Pick<Viewer, 'champions'>) {
  let lifted = 1
  if (c.champion !== null && viewer.champions.has(c.champion)) lifted *= 1.6
  if (c.facet === 'clip') lifted *= 1.2
  if (c.kind === 'patch' || c.kind === 'pro') lifted *= 0.8
  return lifted
}

/** Whether Recommended may show the item to the viewer at all. */
export function eligible(c: Candidate, viewer: Viewer) {
  if (c.author === null) return true
  return c.author !== viewer.id && !viewer.following.has(c.author) && !viewer.blocked.has(c.author)
}

/** Higher score first, then the newer id: one total order. */
export function before(a: Pick<Scored, 'score' | 'id'>, b: Pick<Scored, 'score' | 'id'>) {
  if (a.score !== b.score) return b.score - a.score
  const x = BigInt(a.id)
  const y = BigInt(b.id)
  return x === y ? 0 : x > y ? -1 : 1
}

/**
 * The viewer's whole Recommended list from the candidates: eligible ones, scored, ordered, with
 * at most `PER_AUTHOR` items of an author in each stretch of `pageSize`: an author's extra items
 * wait for the next stretch rather than vanish.
 */
export function rank(
  candidates: Candidate[],
  viewer: Viewer,
  now: number,
  pageSize = 20
): Scored[] {
  const scored = candidates
    .filter((c) => eligible(c, viewer))
    .map((c) => ({ ...c, score: Number((heat(c, now) * lift(c, viewer)).toPrecision(12)) }))
    .sort(before)
  const out: Scored[] = []
  let waiting = scored
  while (waiting.length) {
    const seen = new Map<string, number>()
    const later: Scored[] = []
    let taken = 0
    for (const item of waiting) {
      const key = item.author ?? `kind:${item.kind}`
      const n = seen.get(key) ?? 0
      if (taken < pageSize && n < PER_AUTHOR) {
        seen.set(key, n + 1)
        out.push(item)
        taken++
      } else later.push(item)
    }
    // Nothing more fits the rule: what is left goes in order.
    if (!taken) {
      out.push(...later)
      break
    }
    waiting = later
  }
  return out
}

/**
 * The page after a cursor: the items placed after the one the cursor names. When that item left
 * the list (its candidates were rebuilt), the page starts after where its score would stand.
 */
export function pageAfter(
  list: Scored[],
  cursor: { score: number; id: string } | null,
  size: number
): { items: Scored[]; more: boolean } {
  let start = 0
  if (cursor) {
    const at = list.findIndex((s) => s.id === cursor.id)
    start = at >= 0 ? at + 1 : list.findIndex((s) => before(s, cursor) > 0)
    if (start < 0) start = list.length
  }
  const items = list.slice(start, start + size)
  return { items, more: start + size < list.length }
}
