import db from '@adonisjs/lucid/services/db'
import { plainQuery } from '#services/community/sql'
import logger from '@adonisjs/core/services/logger'
import moderation from '#services/moderation/moderation'
import communityPeople from '#services/community/people'
import communityItems from '#services/community/items'
import { rank, pageAfter, type Candidate, type Viewer } from '#services/community/ranking'
import {
  COMMUNITY_LIMITS,
  FACET_OF,
  type FeedFilter,
  type FeedPage,
  type Reason,
} from '#services/community/types'

/**
 * Recommended: what everyone may see, from people the viewer does not follow, best first.
 *
 * The candidates are computed for everyone at once, at most once a minute and off any request's
 * path once warm: the newest public items of the last three days (people whose reach is
 * Everyone, clips everyone may watch, nothing taken down), with their GG and comment counts. Each
 * viewer then gets their own order from that list in memory (`ranking.ts`), cached a minute, and
 * a page is read back from Postgres by id through the same privacy check as every list.
 */

const WINDOW_MS = 3 * 86_400_000
/** Candidates read, and kept after scoring by heat. */
const READ = 5000
const KEEP = 600
const REFRESH_MS = 60_000
const VIEWER_MS = 60_000
const VIEWERS = 2000

type Snapshot = { at: number; version: string; candidates: Candidate[] }

class Recommend {
  #snapshot: Snapshot | null = null
  #building: Promise<Snapshot> | null = null
  #viewers = new Map<string, { at: number; viewer: Viewer }>()
  /** Tests: the clock. */
  now = () => Date.now()

  /** The current candidates; a stale list answers at once while the next one is built. */
  async candidates(): Promise<Snapshot> {
    const kept = this.#snapshot
    if (kept && this.now() - kept.at < REFRESH_MS) return kept
    if (!this.#building) {
      this.#building = this.build()
        .then((built) => (this.#snapshot = built))
        .catch((error) => {
          logger.warn({ err: error }, 'recommended candidates not built')
          return kept ?? { at: 0, version: '0', candidates: [] }
        })
        .finally(() => (this.#building = null))
    }
    return kept ?? this.#building
  }

  /** Tests: forget the candidates and the viewers. */
  reset() {
    this.#snapshot = null
    this.#viewers.clear()
  }

  private async build(): Promise<Snapshot> {
    const visible = await moderation.visibility()
    const since = new Date(this.now() - WINDOW_MS)
    const result = await plainQuery(
      `SELECT i.id::text, i.author_id, i.kind, i.facet, i.champion_id,
              (extract(epoch FROM i.created_at) * 1000)::bigint AS at,
              CASE WHEN i.clip_id IS NULL
                THEN (SELECT count(*) FROM invade_gg g
                      WHERE g.target_kind = 'item' AND g.target_id = i.id::text)
                ELSE (SELECT count(*) FROM invade_gg g
                      WHERE g.target_kind = 'clip' AND g.target_id = i.clip_id) END::int AS gg,
              CASE WHEN i.clip_id IS NULL
                THEN (SELECT count(*) FROM invade_clip_comment cc WHERE cc.item_id = i.id)
                ELSE (SELECT count(*) FROM invade_clip_comment cc WHERE cc.clip_id = i.clip_id)
              END::int AS comments
       FROM (
         SELECT * FROM invade_feed_item
         WHERE group_id IS NULL AND audience = 'everyone' AND facet <> 'none'
           AND created_at > :since
         ORDER BY created_at DESC, id DESC LIMIT ${READ}
       ) i
       LEFT JOIN invade_social_settings ss ON ss.user_id = i.author_id
       LEFT JOIN invade_clip c ON c.id = i.clip_id
       WHERE (i.author_id IS NULL OR (COALESCE(ss.reach, 'friends') = 'everyone'
               AND ${visible.person('i.author_id')}
               AND (i.kind <> 'rank' OR COALESCE(ss.promotions, true))
               AND (i.kind <> 'sitting' OR COALESCE(ss.best_game, true))
               AND (i.clip_id IS NULL OR i.text <> '' OR COALESCE(ss.share_clips, true))))
         AND (i.clip_id IS NULL OR (c.status = 'ready' AND c.visibility = 'everyone'
               AND ${visible.clip('i.clip_id')}))
         AND ${visible.item('i.id::text')}`,
      { since }
    )
    const now = this.now()
    const all: Candidate[] = result.rows.map((r: Record<string, unknown>) => ({
      id: String(r.id),
      author: (r.author_id as string | null) ?? null,
      kind: String(r.kind),
      facet: String(r.facet),
      champion: r.champion_id === null ? null : Number(r.champion_id),
      at: Number(r.at),
      gg: Number(r.gg),
      comments: Number(r.comments),
    }))
    // Keep the hottest for everyone; each viewer re-orders these.
    const hottest = rank(
      all,
      { id: '', following: new Set(), blocked: new Set(), champions: new Set() },
      now,
      KEEP
    )
      .slice(0, KEEP)
      .map(({ score: _score, ...c }) => c)
    return { at: now, version: String(now), candidates: hottest }
  }

  /** What the viewer follows, blocked, and plays, kept a minute. */
  async viewer(viewerId: string): Promise<Viewer> {
    const kept = this.#viewers.get(viewerId)
    if (kept && this.now() - kept.at < VIEWER_MS) return kept.viewer
    const [follows, blocked, champions] = await Promise.all([
      db
        .from('invade_follow')
        .where('follower_id', viewerId)
        .select('target_kind', 'target_id')
        .limit(2000),
      communityPeople.blockedIds(viewerId),
      this.champions(viewerId),
    ])
    const viewer: Viewer = {
      id: viewerId,
      following: new Set(
        follows.filter((f) => f.target_kind === 'user').map((f) => String(f.target_id))
      ),
      blocked,
      champions,
    }
    if (this.#viewers.size >= VIEWERS)
      this.#viewers.delete(this.#viewers.keys().next().value as string)
    this.#viewers.set(viewerId, { at: this.now(), viewer })
    return viewer
  }

  /** The champions a person plays most: the mastery their app last read, top five. */
  private async champions(userId: string): Promise<Set<number>> {
    const result = await db.rawQuery(
      `SELECT (e->>'championId')::int AS champion
       FROM invade_owned_account oa
       JOIN player_mastery pm ON pm.puuid = oa.puuid
       CROSS JOIN LATERAL jsonb_array_elements(pm.entries) e
       WHERE oa.user_id = :u AND oa.removed_at IS NULL
       ORDER BY (e->>'championPoints')::bigint DESC NULLS LAST
       LIMIT 5`,
      { u: userId }
    )
    return new Set(result.rows.map((r: { champion: number }) => Number(r.champion)))
  }

  /** A page of Recommended for the viewer, after `cursor`. */
  async page(viewerId: string, filter: FeedFilter, cursor?: unknown): Promise<FeedPage> {
    const [snapshot, viewer] = await Promise.all([this.candidates(), this.viewer(viewerId)])
    const facet = FACET_OF[filter]
    const pool = facet ? snapshot.candidates.filter((c) => c.facet === facet) : snapshot.candidates
    const ordered = rank(pool, viewer, this.now(), COMMUNITY_LIMITS.page)
    const { items, more } = pageAfter(ordered, decode(cursor), COMMUNITY_LIMITS.page)
    const rows = await communityItems.rowsByIds(
      items.map((i) => i.id),
      viewerId
    )
    const byId = new Map(rows.map((r) => [r.id, r]))
    const inOrder = items.map((i) => byId.get(i.id)).filter((r) => !!r)
    const reasons = await this.reasons(viewer, inOrder)
    const hydrated = await communityItems.hydrate(inOrder, viewerId, { reasons })
    const last = items.at(-1)
    return {
      items: hydrated,
      next: more && last ? encode(last.score, last.id) : null,
    }
  }

  /** Why an item is there, about the viewer: a champion they play, someone they follow, a patch. */
  private async reasons(
    viewer: Viewer,
    rows: {
      id: string
      author_id: string | null
      champion_id: number | null
      kind: string
      data: Record<string, any>
    }[]
  ) {
    const out = new Map<string, Reason>()
    const authors = [...new Set(rows.map((r) => r.author_id).filter((a): a is string => !!a))]
    const via = new Map<string, string>()
    if (authors.length && viewer.following.size) {
      const result = await db.rawQuery(
        `SELECT DISTINCT ON (f2.target_id) f2.target_id AS author, f1.target_id AS via
         FROM invade_follow f1
         JOIN invade_follow f2 ON f2.follower_id = f1.target_id::uuid
           AND f2.target_kind = 'user' AND f2.target_id = ANY(:authors::text[])
         WHERE f1.follower_id = :me AND f1.target_kind = 'user'
         ORDER BY f2.target_id, f1.created_at DESC`,
        { authors, me: viewer.id }
      )
      for (const row of result.rows) via.set(row.author, row.via)
    }
    const people = await communityPeople.byIds(via.values(), viewer.id)
    for (const row of rows) {
      const by = row.author_id ? people.get(via.get(row.author_id) ?? '') : undefined
      if (row.kind === 'patch' && row.data?.move?.role) {
        out.set(row.id, { why: 'patch', role: String(row.data.move.role) })
      } else if (row.champion_id !== null && viewer.champions.has(row.champion_id)) {
        out.set(row.id, { why: 'watched', champion: row.champion_id })
      } else if (by) {
        out.set(row.id, { why: 'followed', by })
      } else if (row.kind === 'rank' && row.data?.rank?.tier) {
        out.set(row.id, { why: 'climbing', tier: String(row.data.rank.tier) })
      }
    }
    return out
  }
}

const encode = (score: number, id: string) => Buffer.from(`${score}|${id}`).toString('base64url')
function decode(cursor: unknown): { score: number; id: string } | null {
  if (typeof cursor !== 'string' || !cursor || cursor.length > 80) return null
  const [score, id] = Buffer.from(cursor, 'base64url').toString().split('|')
  const value = Number(score)
  return Number.isFinite(value) && /^\d{1,18}$/.test(id ?? '') ? { score: value, id } : null
}

export default new Recommend()
