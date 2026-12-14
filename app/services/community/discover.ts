import db from '@adonisjs/lucid/services/db'
import { plainQuery } from '#services/community/sql'
import clickhouse from 'adonisjs-clickhouse/services/main'
import { AccountError } from '#services/accounts/errors'
import type { SignedIn } from '#services/accounts/session_service'
import riotAssets from '#services/riot/assets'
import clipService from '#services/clips/clip_service'
import moderation from '#services/moderation/moderation'
import communityPeople, {
  PERSON_COLUMNS,
  PERSON_JOIN,
  RELATION_COLUMNS,
  notBlocked,
  personOf,
} from '#services/community/people'
import { itemSeen, ITEM_JOINS, reachSeen } from '#services/community/privacy'
import communityGames from '#services/community/games'
import communityCircle from '#services/community/circle'
import communityItems, { clipOf, ITEM_ID } from '#services/community/items'
import communityThreads, { threadKey } from '#services/community/threads'
import {
  COMMUNITY_LIMITS,
  type FeedClip,
  type FeedGame,
  type Person,
} from '#services/community/types'

/**
 * Search, the rail beside the feed, a game's thread (the post-game), and what a post can attach.
 * The rail is read once a minute per viewer at most; its game data comes from ClickHouse
 * (games already stored) and Postgres (LP changes already accepted), never from Riot.
 */

type Row = Record<string, unknown>

const RAIL_MS = 60_000
const RAIL_KEEP = 2000
const SOLO = 'RANKED_SOLO_5x5'

/** Monday 00:00 UTC of this week. */
export function mondayOf(now: number) {
  const d = new Date(now)
  const day = (d.getUTCDay() + 6) % 7
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day)
}

/** Words for a prefix search: letters and digits only, each one `word:*`, all of them. */
export function prefixQuery(q: string) {
  const words = q
    .normalize('NFKC')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 1)
    .slice(0, 6)
  return words.length ? words.map((w) => `${w}:*`).join(' & ') : null
}

/**
 * A case-insensitive prefix as a range of `citext` values, which the Riot ID index reads
 * directly: from the prefix to the same prefix with its last character moved up by one.
 */
export function prefixRange(q: string) {
  const lower = q.toLowerCase()
  const points = [...lower]
  const last = points.pop() ?? ''
  const next = String.fromCodePoint((last.codePointAt(0) ?? 0) + 1)
  return { low: lower, high: points.join('') + next, lower }
}

/**
 * Search newest first in widening windows (three days, two months, then all): a common word
 * matches too many rows to sort them all, and a full page from a window is the newest overall.
 */
async function newestFirst<T extends { rows: unknown[] }>(
  read: (since: Date | null) => Promise<T>
) {
  let found: T | null = null
  for (const days of [3, 60, null]) {
    found = await read(days === null ? null : new Date(Date.now() - days * 86_400_000))
    if (found.rows.length >= COMMUNITY_LIMITS.search) break
  }
  return found!
}

/** `%` and `_` taken literally in a LIKE pattern. */
const likePrefix = (q: string) => `${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`

class Discover {
  #rails = new Map<string, { at: number; value: unknown }>()
  #champions: { at: number; names: Record<string, string> } | null = null

  /* ── Search ───────────────────────────────────────────────────────── */

  async search(user: SignedIn, raw: unknown) {
    const q = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, 64) : ''
    const empty = { people: [], posts: [], comments: [], champions: [], games: [], total: 0 }
    if (q.length < 2) return empty
    const words = prefixQuery(q)
    const visible = await moderation.visibility()
    const limit = COMMUNITY_LIMITS.search
    const champions = await this.championsNamed(q)

    const [people, posts, comments, played] = await Promise.all([
      plainQuery(
        `SELECT ${PERSON_COLUMNS}, ${RELATION_COLUMNS} FROM (
           SELECT id FROM invade_user WHERE handle LIKE :handle
           UNION SELECT id FROM invade_user WHERE lower(display_name) LIKE :name
           UNION SELECT oa.user_id FROM riot_player p
             JOIN invade_owned_account oa
               ON oa.puuid = p.puuid AND oa.shown AND oa.removed_at IS NULL
             WHERE p.game_name >= :low::citext AND p.game_name < :high::citext
               AND starts_with(lower(p.game_name::text), :lower)
         ) hit JOIN invade_user u ON u.id = hit.id ${PERSON_JOIN}
         WHERE ${visible.person('u.id')} AND ${notBlocked('u.id')}
         LIMIT ${limit}`,
        {
          handle: likePrefix(q.toLowerCase().replace(/[^a-z0-9_]/g, '')),
          name: likePrefix(q.toLowerCase()),
          ...prefixRange(q),
          viewer: user.id,
        }
      ),
      words
        ? newestFirst((since) =>
            plainQuery(
              `SELECT i.id::text, i.author_id, i.text, i.created_at FROM invade_feed_item i ${ITEM_JOINS}
               WHERE i.text <> '' AND to_tsvector('simple', i.text) @@ to_tsquery('simple', :words)
                 AND i.facet <> 'none' AND ${itemSeen(visible)}
                 ${since ? 'AND i.created_at > :since' : ''}
               ORDER BY i.created_at DESC LIMIT ${limit}`,
              { words, viewer: user.id, since }
            )
          )
        : Promise.resolve({ rows: [] }),
      words
        ? newestFirst((since) =>
            plainQuery(
              `SELECT cc.id::text, cc.user_id, cc.body, cc.created_at, cc.clip_id,
                    COALESCE(i.id, ci.id)::text AS item, cc.champion_id,
                    COALESCE(i.author_id, c.user_id) AS owner, i.data,
                    COALESCE(c.champion_id, i.champion_id) AS about_champion
             FROM invade_clip_comment cc
             LEFT JOIN invade_feed_item i ON i.id = cc.item_id
             LEFT JOIN invade_clip c ON c.id = COALESCE(cc.clip_id, i.clip_id)
             LEFT JOIN invade_feed_item ci ON ci.clip_id = cc.clip_id
             LEFT JOIN invade_social_settings ss ON ss.user_id = i.author_id
             WHERE to_tsvector('simple', cc.body) @@ to_tsquery('simple', :words)
               ${since ? 'AND cc.created_at > :since' : ''}
               AND ${visible.thread('cc')} AND ${notBlocked('cc.user_id')}
               AND (
                 (cc.clip_id IS NOT NULL AND c.status = 'ready' AND ${visible.clip('c.id')}
                   AND (c.user_id = :viewer::uuid OR c.visibility = 'everyone'))
                 OR (i.id IS NOT NULL AND i.kind <> 'game' AND ${itemSeen(visible)})
               )
             ORDER BY cc.created_at DESC LIMIT ${limit}`,
              { words, viewer: user.id, since }
            )
          )
        : Promise.resolve({ rows: [] }),
      champions.length
        ? this.myChampionGames(
            user.id,
            champions.map((c) => c.id)
          )
        : Promise.resolve(null),
    ])

    const ids = new Set<string>()
    for (const r of posts.rows as Row[]) ids.add(String(r.author_id))
    for (const r of comments.rows as Row[]) {
      ids.add(String(r.user_id))
      if (r.owner) ids.add(String(r.owner))
    }
    const persons = await communityPeople.byIds(ids, user.id)
    const out = {
      people: (people.rows as Row[]).map((r) => personOf(r, user.id)),
      posts: (posts.rows as Row[])
        .filter((r) => persons.has(String(r.author_id)))
        .map((r) => ({
          item: String(r.id),
          author: persons.get(String(r.author_id))!,
          text: String(r.text),
          at: new Date(r.created_at as string).getTime(),
        })),
      comments: (comments.rows as Row[])
        .filter((r) => persons.has(String(r.user_id)) && persons.has(String(r.owner)))
        .map((r) => {
          const game = (r.data as { game?: FeedGame } | null)?.game?.game
          return {
            item: r.item ? String(r.item) : `clip:${r.clip_id}`,
            author: persons.get(String(r.user_id))!,
            text: String(r.body),
            on: {
              kind: r.clip_id ? ('clip' as const) : ('game' as const),
              owner: persons.get(String(r.owner))!,
              champion: Number(r.about_champion ?? 0),
              kda: game
                ? ([game.kills, game.deaths, game.assists] as [number, number, number])
                : null,
            },
            at: new Date(r.created_at as string).getTime(),
          }
        }),
      champions: champions.map((c) => ({
        champion: c.id,
        games: played?.stats.get(c.id)?.games ?? 0,
        wins: played?.stats.get(c.id)?.wins ?? 0,
      })),
      games: played?.games ?? [],
      total: 0,
    }
    out.total =
      out.people.length +
      out.posts.length +
      out.comments.length +
      out.champions.length +
      out.games.length
    return out
  }

  /** Champions whose name starts with the words (two at most). */
  private async championsNamed(q: string) {
    if (!this.#champions || Date.now() - this.#champions.at > 3_600_000) {
      this.#champions = {
        at: Date.now(),
        names: await riotAssets.names('champion').catch(() => ({})),
      }
    }
    const key = q.toLowerCase().replace(/[^a-z0-9]/g, '')
    if (!key) return []
    return Object.entries(this.#champions.names)
      .filter(([, name]) =>
        name
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
          .startsWith(key)
      )
      .slice(0, 2)
      .map(([id, name]) => ({ id: Number(id), name }))
  }

  /** The person's games on these champions: how many, how many won, the three newest. */
  private async myChampionGames(userId: string, champions: number[]) {
    const owned = await db
      .from('invade_owned_account')
      .where('user_id', userId)
      .whereNull('removed_at')
      .select('puuid')
    const puuids = owned.map((o) => String(o.puuid))
    if (!puuids.length) return null
    const result = await clickhouse.query({
      query: `SELECT match_id, puuid, champion_id, win FROM participants
              PREWHERE puuid IN {puuids:Array(String)}
              WHERE champion_id IN {champions:Array(UInt16)}
              ORDER BY game_start_ms DESC LIMIT 500`,
      query_params: { puuids, champions },
      format: 'JSONEachRow',
    })
    const rows = ((await result.json()) ?? []) as {
      match_id: string
      puuid: string
      champion_id: number
      win: number
    }[]
    const stats = new Map<number, { games: number; wins: number }>()
    for (const r of rows) {
      const s = stats.get(Number(r.champion_id)) ?? { games: 0, wins: 0 }
      s.games++
      if (Number(r.win)) s.wins++
      stats.set(Number(r.champion_id), s)
    }
    const me = await communityPeople.one(userId, userId)
    const newest = rows.slice(0, 3).map((r) => ({ matchId: r.match_id, puuid: r.puuid }))
    const summaries = await communityGames.summaries(newest).catch(() => new Map())
    const games = me
      ? newest
          .map((r) => ({ puuid: r.puuid, game: summaries.get(`${r.matchId}:${r.puuid}`) }))
          .filter((g) => !!g.game)
          .map((g) => ({ player: me, puuid: g.puuid, game: g.game }))
      : []
    return { stats, games }
  }

  /* ── The rail ─────────────────────────────────────────────────────── */

  /** Who is playing, LP since Monday, the circle's champions this week; kept a minute. */
  async rail(user: SignedIn) {
    const kept = this.#rails.get(user.id)
    if (kept && Date.now() - kept.at < RAIL_MS) return kept.value
    const value = await this.buildRail(user.id)
    if (this.#rails.size >= RAIL_KEEP) this.#rails.delete(this.#rails.keys().next().value as string)
    this.#rails.set(user.id, { at: Date.now(), value })
    return value
  }

  /** Tests: read the rail anew. */
  reset() {
    this.#rails.clear()
  }

  private async buildRail(viewerId: string) {
    const monday = mondayOf(Date.now())
    const visible = await moderation.visibility()
    // The circle: the people the viewer follows whose reach lets them see their games, and the viewer.
    const circle = await db.rawQuery(
      `SELECT ${PERSON_COLUMNS}, ${RELATION_COLUMNS} FROM (
         SELECT :viewer::uuid AS id
         UNION SELECT target_id::uuid FROM invade_follow
         WHERE follower_id = :viewer AND target_kind = 'user'
       ) a
       JOIN invade_user u ON u.id = a.id
       LEFT JOIN invade_social_settings ss ON ss.user_id = u.id
       ${PERSON_JOIN}
       WHERE ${visible.person('u.id')} AND ${reachSeen('u.id')}
       LIMIT 2000`,
      { viewer: viewerId }
    )
    const people: Person[] = (circle.rows as Row[]).map((r) => personOf(r, viewerId))
    const byId = new Map(people.map((p) => [p.id, p]))
    const others = people.filter((p) => p.id !== viewerId)

    const [presence, lp, champions] = await Promise.all([
      communityCircle.presenceOf(
        others.map((p) => p.id),
        viewerId
      ),
      db.rawQuery(
        `SELECT u.id, sum(l.delta)::int AS lp FROM invade_user u
         JOIN invade_owned_account mo ON mo.puuid = u.main_puuid AND mo.user_id = u.id
           AND mo.removed_at IS NULL
         JOIN lp_change l ON l.puuid = mo.puuid AND l.after_at >= :monday
           AND l.queue = '${SOLO}' AND l.status = 'accepted'
         WHERE u.id = ANY(:ids::uuid[]) AND (mo.shown OR u.id = :viewer::uuid)
         GROUP BY u.id HAVING sum(l.delta) <> 0`,
        { ids: people.map((p) => p.id), monday: new Date(monday), viewer: viewerId }
      ),
      this.circleChampions(
        people.filter((p) => p.puuid),
        monday
      ),
    ])
    const playing = others
      .filter((p) => presence.has(p.id))
      .map((p) => {
        const now = presence.get(p.id)!
        return { person: p, champion: now.champion, queueId: now.queueId, since: now.since }
      })
      .slice(0, 10)
    // Who climbed, then who went down: people with a rank to show.
    const week = (lp.rows as { id: string; lp: number }[])
      .filter((r) => byId.get(r.id)?.rank)
      .map((r) => ({ person: byId.get(r.id)!, rank: byId.get(r.id)!.rank, lp: Number(r.lp) }))
      .sort((a, b) => b.lp - a.lp)
      .slice(0, 20)
    const suggested = others.length ? [] : await this.suggested(viewerId)
    return { playing, week, champions, suggested }
  }

  /** The champions the circle played this week (their shown accounts), most games first. */
  private async circleChampions(people: Person[], since: number) {
    if (!people.length) return []
    const byPuuid = new Map(people.map((p) => [p.puuid as string, p]))
    const result = await clickhouse.query({
      query: `SELECT champion_id, puuid, count() AS games FROM participants
              PREWHERE puuid IN {puuids:Array(String)}
              WHERE game_start_ms >= {since:UInt64}
              GROUP BY champion_id, puuid`,
      query_params: { puuids: [...byPuuid.keys()], since },
      format: 'JSONEachRow',
    })
    const rows = ((await result.json()) ?? []) as {
      champion_id: number
      puuid: string
      games: string | number
    }[]
    const byChampion = new Map<number, { who: Person[]; games: number }>()
    for (const r of rows) {
      const entry = byChampion.get(Number(r.champion_id)) ?? { who: [], games: 0 }
      const person = byPuuid.get(r.puuid)
      if (person && !entry.who.includes(person)) entry.who.push(person)
      entry.games += Number(r.games)
      byChampion.set(Number(r.champion_id), entry)
    }
    return [...byChampion.entries()]
      .map(([champion, e]) => ({ champion, who: e.who.slice(0, 5), games: e.games }))
      .sort((a, b) => b.games - a.games)
      .slice(0, 5)
  }

  /** For someone who follows no one yet: the most followed people, kept ten minutes. */
  #popular: { at: number; ids: string[] } | null = null
  private async suggested(viewerId: string) {
    if (!this.#popular || Date.now() - this.#popular.at > 600_000) {
      const result = await db.rawQuery(
        `SELECT target_id FROM invade_follow WHERE target_kind = 'user'
         GROUP BY target_id ORDER BY count(*) DESC LIMIT 20`
      )
      this.#popular = {
        at: Date.now(),
        ids: result.rows.map((r: { target_id: string }) => r.target_id),
      }
    }
    const people = await communityPeople.byIds(
      this.#popular.ids.filter((id) => id !== viewerId),
      viewerId
    )
    return communityCircle.rows([...people.values()].slice(0, 5), viewerId)
  }

  /* ── A game's thread ──────────────────────────────────────────────── */

  /**
   * The post-game: a game's comments, shared by its players on Invade, and who of them is on
   * Invade (their champion, and whether they were on the viewer's side and follow each other).
   */
  async game(user: SignedIn, input: { matchId?: unknown }) {
    const matchId =
      typeof input.matchId === 'string' && /^[A-Z0-9]{2,6}_\d{1,15}$/.test(input.matchId)
        ? input.matchId
        : null
    if (!matchId) throw AccountError.invalid('This game is not on invade.lol yet.')
    const owned = await db
      .from('invade_owned_account')
      .where('user_id', user.id)
      .whereNull('removed_at')
      .select('puuid')
    const players = await communityGames.players(matchId)
    const mine = players.find((p) => owned.some((o) => o.puuid === p.puuid))
    if (!mine) {
      throw new AccountError(
        'Only the players of this game can read and write here.',
        403,
        'E_NOT_IN_GAME'
      )
    }
    await db.rawQuery(
      `INSERT INTO invade_feed_item (author_id, kind, facet, audience, match_id, puuid, champion_id, dedupe)
       VALUES (:me, 'game', 'none', 'friends', :match, :puuid, :champion, :key)
       ON CONFLICT (dedupe) DO NOTHING`,
      {
        me: user.id,
        match: matchId,
        puuid: mine.puuid,
        champion: mine.championId,
        key: `game:${matchId}`,
      }
    )
    const item = await db.from('invade_feed_item').where('dedupe', `game:${matchId}`).first()
    const ref = { kind: 'item' as const, id: String(item.id) }
    const visible = await moderation.visibility()
    const onInvade = await db.rawQuery(
      `SELECT oa.user_id, oa.puuid FROM invade_owned_account oa
       WHERE oa.puuid = ANY(:puuids::text[]) AND oa.removed_at IS NULL AND oa.shown
         AND oa.user_id <> :me AND ${visible.person('oa.user_id')}`,
      { puuids: players.map((p) => p.puuid), me: user.id }
    )
    const seatOf = new Map(players.map((p) => [p.puuid, p]))
    const people = await communityPeople.byIds(
      onInvade.rows.map((r: { user_id: string }) => r.user_id),
      user.id
    )
    const [comments] = await Promise.all([
      communityThreads.load([ref], user.id, {
        top: COMMUNITY_LIMITS.thread,
        replies: 50,
        owners: new Map([[threadKey(ref), null]]),
      }),
    ])
    return {
      item: ref.id,
      comments: comments.get(threadKey(ref)) ?? [],
      players: (onInvade.rows as { user_id: string; puuid: string }[])
        .filter((r) => people.has(r.user_id))
        .map((r) => {
          const p = people.get(r.user_id)!
          const seat = seatOf.get(r.puuid)!
          return {
            ...p,
            champion: seat.championId,
            duo: seat.teamId === mine.teamId && Boolean(p.following && p.followsYou),
          }
        }),
    }
  }

  /* ── What a post can attach ───────────────────────────────────────── */

  /** The person's clips online (every audience but their own eyes only), newest first. */
  async myClips(user: SignedIn): Promise<FeedClip[]> {
    const rows = await db
      .from('invade_clip as c')
      .where({ 'c.user_id': user.id, 'c.status': 'ready' })
      .whereNot('c.visibility', 'private')
      .orderBy('c.created_at', 'desc')
      .limit(20)
      .select(
        'c.id as clip_id',
        'c.title as clip_title',
        'c.duration_ms as clip_duration',
        'c.champion_id as clip_champion',
        'c.events as clip_events',
        'c.visibility as clip_visibility'
      )
    return rows.map((r) => clipOf(r)!).filter(Boolean)
  }

  /**
   * A League account's clips the viewer may watch, newest first (a profile's Clips): public ones
   * its owner shows on their League profiles, their friends' too to friends, all of them to
   * their owner.
   */
  async clipsOf(user: SignedIn, puuid: unknown) {
    if (typeof puuid !== 'string' || !/^[A-Za-z0-9_-]{20,100}$/.test(puuid)) {
      throw AccountError.notFound('This player is not on invade.lol.')
    }
    const clips = await clipService.ofPuuidFor(puuid, user.id)
    return clips.map((clip) => ({
      ...clipOf({
        clip_id: clip.id,
        clip_title: clip.title,
        clip_duration: clip.durationMs,
        clip_champion: clip.championId,
        clip_events: clip.events,
        clip_visibility: clip.visibility,
      })!,
      matchId: clip.matchId,
      views: clip.views,
      gg: clip.gg,
      comments: clip.commentCount,
      mine: clip.mine,
      at: Date.parse(clip.postedAt),
    }))
  }

  /** The person's newest stored games (all their League accounts), as match rows. */
  async myGames(user: SignedIn): Promise<FeedGame[]> {
    const owned = await db
      .from('invade_owned_account')
      .where('user_id', user.id)
      .whereNull('removed_at')
      .select('puuid')
    const refs = await communityGames
      .recentOf(
        owned.map((o) => String(o.puuid)),
        10
      )
      .catch(() => [])
    const games = await communityGames.feedGames(refs.map((r) => ({ ...r, player: user.id })))
    return refs.map((r) => games.get(`${r.matchId}:${r.puuid}`)).filter((g): g is FeedGame => !!g)
  }

  /** An item id the person may open (for links from notifications and search). */
  async item(user: SignedIn, id: unknown) {
    if (typeof id !== 'string' || !ITEM_ID.test(id)) throw AccountError.notFound('This is gone.')
    const item = await communityItems.one(id, user.id)
    if (!item) throw AccountError.notFound('This is gone.')
    return item
  }
}

export default new Discover()
