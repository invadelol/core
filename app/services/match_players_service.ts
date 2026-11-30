import db from '@adonisjs/lucid/services/db'
import logger from '@adonisjs/core/services/logger'
import { rows } from '#services/ranked_games_service'
import { StatsCache } from '#services/stats_cache'
import { CURRENT_TEAM, ready, tagOf, type ProTag } from '#services/pro_service'
import { APEX_TIERS } from '#services/ladder'
import type { ProRef, SoloRank } from '@invadelol/ui/logic'
import type { Match } from '../../inertia/lib/types.js'

/**
 * Who played a stored game, for its scoreboard: the known pros among the players and each
 * player's Solo/Duo rank, from what the site already stores. Never a request to Riot: a game
 * page is opened far more often than the Riot key can answer.
 *
 * - Pros: the PUUIDs our keys resolved for pro accounts (`pro_puuids`), else the player's Riot ID
 *   (any server: a Riot ID is one Riot account everywhere).
 * - Ranks: the site's own rank reads (`riot_rank`, its key's PUUIDs: the player's by PUUID, or
 *   the stored profile with their Riot ID on that server) and the crawlers' ladder reads
 *   (`league_entries`, their keys' PUUIDs, which the games they stored carry). The read closest
 *   to the game, when one was taken around it (`GAME_BEFORE_MS` before it began to `GAME_AFTER_MS`
 *   after it ended), is the rank they had then; otherwise the newest read of the last
 *   `NOW_MAX_AGE_MS` is their rank now, and says so. Older than that, nothing is shown.
 *
 * A player is their Riot ID on a server (`player_identity.ts`): a PUUID's newest stored Riot ID
 * stands for them, so a renamed player is found under their name now. Bots and players without a
 * Riot ID are nobody.
 *
 * One answer per game, kept `FRESH_MS` (then served while it refreshes, up to `KEEP_MS`). A read
 * is one ClickHouse statement (`STORED_SQL`, three slices of sorting keys by PUUID) then one
 * Postgres statement (`SITE_SQL`, indexed): the two stores cannot be joined. The match answer
 * never waits for it (`kept`): it carries the answer when one is kept, else the page asks for it
 * after (`/api/matches/:id/players`, `of`).
 */

/** The shape of a kept answer: bump it when it changes. */
const SHAPE = 1
const HOUR = 3_600_000
const DAY = 24 * HOUR
const FRESH_MS = 6 * HOUR
const KEEP_MS = 3 * DAY
/** A rank read this long before a game began still tells the rank they played it at. */
export const GAME_BEFORE_MS = 7 * DAY
/** And this long after it ended (one game moves the LP, rarely the tier). */
export const GAME_AFTER_MS = 2 * DAY
/** A rank read longer ago than this is not shown as their rank now. */
export const NOW_MAX_AGE_MS = 30 * DAY
const SOLO = 'RANKED_SOLO_5x5'
/** The pro photo size served for a scoreboard row (`/cdn/pro/:slug?s=`). */
const PHOTO_SIZE = 24

/** A pro as a scoreboard row shows them (`@invadelol/ui`'s `ProRef`). */
export type MatchPro = ProRef
/** A rank as a scoreboard row shows it (`@invadelol/ui`'s `SoloRank`). */
export type MatchRank = SoloRank

export interface MatchPlayers {
  pros: Record<string, MatchPro>
  ranks: Record<string, MatchRank>
}

/** One rank read of a player. */
export interface RankRead {
  tier: string
  division: string
  lp: number | null
  /** Epoch ms. */
  at: number
}

const TIERS = new Set([
  'IRON',
  'BRONZE',
  'SILVER',
  'GOLD',
  'PLATINUM',
  'EMERALD',
  'DIAMOND',
  ...APEX_TIERS,
])
const DIVISIONS = new Set(['I', 'II', 'III', 'IV'])

/** A read as shown: a known tier, apex tiers without a division. Null for anything else. */
function clean(read: RankRead): RankRead | null {
  const tier = String(read.tier ?? '').toUpperCase()
  if (!TIERS.has(tier) || !Number.isFinite(read.at)) return null
  const apex = (APEX_TIERS as readonly string[]).includes(tier)
  const division = apex ? '' : String(read.division ?? '').toUpperCase()
  if (!apex && !DIVISIONS.has(division)) return null
  const lp = read.lp === null || read.lp === undefined || !Number.isFinite(Number(read.lp))
  return { tier, division, lp: lp ? null : Math.max(0, Math.round(Number(read.lp))), at: read.at }
}

/**
 * The rank to show for one player of a game (see the file's comment): the read closest to the
 * game's end among those taken around it, else the newest recent one as their rank now.
 */
export function pickRank(
  reads: RankRead[],
  game: { startMs: number; endMs: number },
  now = Date.now()
): MatchRank | null {
  const list = reads.map(clean).filter((r): r is RankRead => r !== null)
  const around = list
    .filter((r) => r.at >= game.startMs - GAME_BEFORE_MS && r.at <= game.endMs + GAME_AFTER_MS)
    .sort((a, b) => Math.abs(a.at - game.endMs) - Math.abs(b.at - game.endMs))[0]
  if (around) return { tier: around.tier, division: around.division, lp: around.lp, at: 'game' }
  const newest = list.sort((a, b) => b.at - a.at)[0]
  if (newest && newest.at > game.endMs && now - newest.at <= NOW_MAX_AGE_MS) {
    return { tier: newest.tier, division: newest.division, lp: newest.lp, at: 'now' }
  }
  return null
}

/** A pro tag as a scoreboard row shows it. */
export const proOf = (tag: ProTag): MatchPro => ({
  slug: tag.slug,
  name: tag.name,
  team: tag.team?.name ?? null,
  photo: tag.photo
    ? `/cdn/pro/${encodeURIComponent(tag.slug)}?s=${PHOTO_SIZE}&v=${encodeURIComponent(tag.photo)}`
    : null,
})

/** A Riot PUUID (never a bot's `BOT`, an empty one, or a key an object already has). */
const PUUID = /^[A-Za-z0-9_-]{20,100}$/

/** The players a game can say something about. */
const playersOf = (match: Pick<Game, 'participants'>) =>
  match.participants.filter((p) => PUUID.test(p.puuid ?? ''))

/** What ClickHouse knows of a game's players (`clickhouseReads`). */
interface StoredReads {
  /** Each PUUID's newest stored Riot ID on the server (the identity rule). */
  riotIds: Map<string, { gameName: string; tagLine: string }>
  /** The pro player a key resolved each PUUID for (`pro_puuids`). */
  linked: Map<string, string>
  /** The crawlers' last ladder read of each PUUID (`league_entries`). */
  ladder: Map<string, RankRead[]>
}

/**
 * One ClickHouse statement for a game's players, each part one slice of a sorting key by PUUID:
 * their newest stored Riot ID (`participants`), the pro player our keys resolved them for
 * (`pro_puuids`) and the crawlers' last Solo/Duo ladder read (`league_entries`). Empty on a
 * failure: the players are then read under the game's own Riot IDs.
 */
export const STORED_SQL = `
  SELECT 'name' AS kind, puuid, tupleElement(id, 1) AS a, tupleElement(id, 2) AS b, '' AS c,
         toUInt64(0) AS d
  FROM (
    SELECT puuid, argMax((riot_id_game_name, riot_id_tag_line), game_start_ms) AS id
    FROM participants
    WHERE platform = {platform:String} AND puuid IN {puuids:Array(String)}
      AND riot_id_game_name != ''
    GROUP BY puuid
  )
  UNION ALL
  SELECT 'pro', puuid, toString(any(player_id)), '', '', toUInt64(0)
  FROM pro_puuids FINAL WHERE puuid IN {puuids:Array(String)} GROUP BY puuid
  UNION ALL
  SELECT 'rank', puuid, toString(tier), toString(division), toString(league_points),
         toUInt64(toUnixTimestamp(seen_at))
  FROM league_entries FINAL
  WHERE platform = {platform:String} AND queue = {queue:String} AND puuid IN {puuids:Array(String)}`

async function clickhouseReads(platform: string, puuids: string[]): Promise<StoredReads> {
  const out: StoredReads = { riotIds: new Map(), linked: new Map(), ladder: new Map() }
  try {
    const found = await rows(STORED_SQL, { platform, puuids, queue: SOLO })
    for (const [kind, puuid, a, b, c, d] of found.map((r) => r.map(String))) {
      if (kind === 'name' && a && b) out.riotIds.set(puuid, { gameName: a, tagLine: b })
      else if (kind === 'pro' && a) out.linked.set(puuid, a)
      else if (kind === 'rank') {
        const list = out.ladder.get(puuid) ?? []
        list.push({ tier: a, division: b, lp: Number(c), at: Number(d) * 1000 })
        out.ladder.set(puuid, list)
      }
    }
  } catch (error) {
    logger.warn({ err: error }, 'stored reads of a game unavailable')
  }
  return out
}

/**
 * One Postgres statement for a game's players, under their Riot ID now:
 *
 * - `pros`: the pro behind each linked PUUID, and the pro accounts with a player's Riot ID, with
 *   their current team (`how` 0 wins over 1). A Riot ID names one Riot account on every server:
 *   a pro who moved to another server is still found by it, where pro data lists the old one.
 * - `ranks`: the site's own reads (`riot_rank`) of their stored profile (the one with their PUUID,
 *   else the one with their Riot ID on the server): the read closest to the game within its
 *   window, and the newest one. All `pickRank` needs, by the rank history's index.
 */
export const SITE_SQL = `
  WITH q AS (SELECT * FROM unnest(?::text[], ?::text[], ?::text[]) AS q(k, n, t)),
  linked AS (SELECT * FROM unnest(?::text[], ?::uuid[]) AS l(k, player)),
  pros AS (
    SELECT l.k, 0 AS how, p.id, p.slug, p.name, p.role, p.country, ct.*
    FROM linked l JOIN pro_player p ON p.id = l.player
    ${CURRENT_TEAM}
    UNION ALL
    SELECT q.k, 1 AS how, p.id, p.slug, p.name, p.role, p.country, ct.*
    FROM q
    JOIN pro_account a ON a.game_name = q.n::citext AND a.tag_line = q.t::citext
    JOIN pro_player p ON p.id = a.player_id
    ${CURRENT_TEAM}
  ),
  ranks AS (
    SELECT q.k,
           g.tier AS g_tier, g.division AS g_division, g.league_points AS g_lp,
           (extract(epoch FROM g.fetched_at) * 1000)::bigint AS g_at,
           n.tier AS n_tier, n.division AS n_division, n.league_points AS n_lp,
           (extract(epoch FROM n.fetched_at) * 1000)::bigint AS n_at
    FROM q
    JOIN riot_player rp
      ON rp.puuid = q.k
      OR (rp.platform = ? AND rp.game_name = q.n::citext AND rp.tag_line = q.t::citext)
    LEFT JOIN LATERAL (
      SELECT r.tier, r.division, r.league_points, r.fetched_at FROM riot_rank r
      WHERE r.puuid = rp.puuid AND r.queue_type = ? AND r.tier IS NOT NULL
        AND r.fetched_at BETWEEN to_timestamp(?::double precision / 1000)
                             AND to_timestamp(?::double precision / 1000)
      ORDER BY abs(extract(epoch FROM r.fetched_at) - ?::double precision / 1000)
      LIMIT 1
    ) g ON true
    LEFT JOIN LATERAL (
      SELECT r.tier, r.division, r.league_points, r.fetched_at FROM riot_rank r
      WHERE r.puuid = rp.puuid AND r.queue_type = ? AND r.tier IS NOT NULL
      ORDER BY r.fetched_at DESC
      LIMIT 1
    ) n ON true
  )
  SELECT 'pro' AS kind, k AS puuid, to_jsonb(pros) AS data FROM pros
  UNION ALL
  SELECT 'rank', k, to_jsonb(ranks) FROM ranks`

async function siteReads(
  platform: string,
  players: { puuid: string; gameName: string; tagLine: string }[],
  linked: Map<string, string>,
  game: { startMs: number; endMs: number }
) {
  const tags = new Map<string, ProTag>()
  const reads = new Map<string, RankRead[]>()
  const ids = [...linked].filter(([, player]) => /^[0-9a-f-]{36}$/i.test(player))
  try {
    const [{ rows: found }] = await Promise.all([
      db.rawQuery(SITE_SQL, [
        players.map((p) => p.puuid),
        players.map((p) => p.gameName),
        players.map((p) => p.tagLine),
        ids.map(([puuid]) => puuid),
        ids.map(([, player]) => player),
        platform,
        SOLO,
        game.startMs - GAME_BEFORE_MS,
        game.endMs + GAME_AFTER_MS,
        game.endMs,
        SOLO,
      ]),
      ready(),
    ])
    const pros = found.filter((r: any) => r.kind === 'pro').map((r: any) => r.data)
    // A PUUID a key resolved wins over a Riot ID match; staff (coaches, analysts) are no "Pro".
    for (const r of pros.sort((a: any, b: any) => a.how - b.how)) {
      const tag = tagOf(r)
      if (!tag.staff && !tags.has(r.k)) tags.set(r.k, tag)
    }
    for (const { data: r } of found.filter((x: any) => x.kind === 'rank')) {
      const list = reads.get(r.k) ?? []
      for (const k of ['g', 'n'] as const) {
        if (!r[`${k}_tier`]) continue
        list.push({
          tier: r[`${k}_tier`],
          division: r[`${k}_division`] ?? '',
          lp: r[`${k}_lp`] ?? null,
          at: Number(r[`${k}_at`]),
        })
      }
      reads.set(r.k, list)
    }
  } catch (error) {
    logger.warn({ err: error }, 'site reads of a game unavailable')
  }
  return { tags, reads }
}

/** A game as the reads need it: its id, server, times and players. */
type Game = Pick<Match, 'matchId' | 'platform' | 'gameStartMs' | 'duration'> & {
  participants: Pick<Match['participants'][number], 'puuid' | 'gameName' | 'tagLine'>[]
}

const MATCH_ID = /^[A-Z0-9]{2,5}_\d{5,14}$/
const EMPTY: MatchPlayers = { pros: {}, ranks: {} }

class MatchPlayersService {
  #answers = new StatsCache(`match-players@${SHAPE}`, {
    freshMs: FRESH_MS,
    keepMs: KEEP_MS,
    maxLocal: 4000,
  })

  /**
   * The answer if one is kept (a stale one starts its refresh), else null and its read starts in
   * the background: the match answer never waits for it. Never throws.
   */
  async kept(match: Game): Promise<MatchPlayers | null> {
    if (!MATCH_ID.test(match.matchId)) return null
    if (!playersOf(match).length) return EMPTY
    try {
      const found = await this.#answers.peek<MatchPlayers>(match.matchId)
      if (found && found.fresh) return found.value
      void this.#answers.fill(match.matchId, () => this.#read(match)).catch((error) => {
        logger.warn({ err: error, matchId: match.matchId }, 'players of a game unavailable')
      })
      return found?.value ?? null
    } catch {
      return null
    }
  }

  /** The pros and ranks of a stored game's players, by the PUUIDs it stores. Never throws. */
  async of(match: Game): Promise<MatchPlayers> {
    if (!MATCH_ID.test(match.matchId) || !playersOf(match).length) return EMPTY
    return this.#answers
      .get(match.matchId, () => this.#read(match))
      .catch((error) => {
        logger.warn({ err: error, matchId: match.matchId }, 'players of a game unavailable')
        return EMPTY
      })
  }

  async #read(match: Game): Promise<MatchPlayers> {
    const platform = (match.platform || match.matchId.split('_')[0]).toUpperCase()
    const players = playersOf(match)
    const puuids = players.map((p) => p.puuid)
    const startMs = Number(match.gameStartMs)
    const game = { startMs, endMs: startMs + (match.duration || 0) * 1000 }

    const stored = await clickhouseReads(platform, puuids)
    // Each player under their name now (their newest stored Riot ID), else the game's.
    const named = players
      .map((p) => ({ puuid: p.puuid, ...(stored.riotIds.get(p.puuid) ?? p) }))
      .map((p) => ({ puuid: p.puuid, gameName: p.gameName ?? '', tagLine: p.tagLine ?? '' }))
    const site = await siteReads(platform, named, stored.linked, game)

    const pros: Record<string, MatchPro> = {}
    const ranks: Record<string, MatchRank> = {}
    const now = Date.now()
    for (const puuid of puuids) {
      const tag = site.tags.get(puuid)
      if (tag) pros[puuid] = proOf(tag)
      const reads = [...(site.reads.get(puuid) ?? []), ...(stored.ladder.get(puuid) ?? [])]
      const rank = pickRank(reads, game, now)
      if (rank) ranks[puuid] = rank
    }
    return { pros, ranks }
  }
}

const matchPlayersService = new MatchPlayersService()
export default matchPlayersService
