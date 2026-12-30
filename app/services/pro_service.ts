import db from '@adonisjs/lucid/services/db'
import logger from '@adonisjs/core/services/logger'
import buildStatsService from '#services/build_stats_service'
import { AnswerCache, RANKED_SOLO } from '#services/ranked_stats'
import { latestPatch, rows } from '#services/ranked_games_service'
import { StatsCache } from '#services/stats_cache'
import matchRepository from '#services/analytics/match_repository'
import type { Match } from '../../inertia/lib/types.js'
import { catalog, leagueCatalog, leagueRef, type LeagueRef } from '#services/pro_leagues'
import proLadderService, {
  RANK_SCORE_SQL,
  placesBefore,
  rankScore,
} from '#services/pro_ladder_service'
import { PLATFORMS } from '#constants/riot'
import { starterLp, teamLp } from '#services/team_lp'
import proPhotoService from '#services/pro_photo_service'
import { notRemake } from '#services/analytics/remakes'
import playerIdentity, { identityKey, type RiotIdentity } from '#services/player_identity'

/**
 * Professional players, their teams and their accounts (`pro_*` tables), and what their games
 * say: the "Pro" tag of a profile, the search's pros and teams, the pro and team pages, and the
 * pro games of a champion. Games are found by PUUID: the ones our keys resolved for each account
 * (`pro_account_puuid`, `pro_puuids` in ClickHouse), the site's own players with the same
 * Riot ID, the other keys' PUUIDs of that Riot ID, and, once an account was renamed or moved to
 * another server, those of the Riot ID it carries now (`movedIdentities`).
 */

/** Best first, for the search's order. */
const TIER_ORDER = [
  'CHALLENGER',
  'GRANDMASTER',
  'MASTER',
  'DIAMOND',
  'EMERALD',
  'PLATINUM',
  'GOLD',
  'SILVER',
  'BRONZE',
  'IRON',
]

/** The platforms pro accounts can be on: every Riot platform. */
export const PRO_PLATFORMS: readonly string[] = Object.values(PLATFORMS).flat()
/** ClickHouse's condition for them (`platform` leads the sorting key of `participants`). */
const PRO_PLATFORMS_SQL = `platform IN (${PRO_PLATFORMS.map((p) => `'${p}'`).join(',')})`
/**
 * Pro pages and games are fresh half an hour (the crawler links pro games all day), then served
 * while one refresh runs, for a day at most.
 */
const PRO_CACHE = { freshMs: 30 * 60_000, keepMs: 86_400_000 }
/**
 * The shape of the answers the pro caches hold, part of their keys. Redis keeps answers across
 * deploys and serves a stale one while its refresh runs, so a release that changes what a page
 * reads must bump it: otherwise the pages get the previous release's answers for up to a day.
 */
export const PRO_SHAPE = 10
/** How far back a pro's games are read. */
const GAMES_DAYS = 30
/** The games one player's page reads at most; a team reads this many per player, up to `TEAM_GAMES`. */
const PLAYER_GAMES = 400
const TEAM_GAMES = 4000
const CHAMPION_GAMES_DAYS = 14
/** A ten-player game read short of this many lines is read again on its own (ClickHouse 25.11). */
const GAME_LINES = 10
/** How long a champion's failed pro games read is not tried again. */
const FAILED_MS = 5 * 60_000

/*
 * Reads of some games by match id. The ids alone pick the rows: no other condition (start time,
 * queue, role) sits next to them, since ClickHouse 25.11 then left out a few rows of some games
 * (its query condition cache with the `by_match` projection of `participants`). What the page
 * does not use is skipped in code.
 */
/** Each listed game's length. */
export const LISTED_LENGTHS_SQL = `SELECT match_id, any(duration_sec) FROM matches
  WHERE match_id IN {ids:Array(String)}
  GROUP BY match_id`
/** Each listed game's players by role and side, for the lane opponent. */
export const LISTED_SIDES_SQL = `SELECT match_id, team_position, team_id, champion_id, puuid, riot_id_game_name
  FROM participants
  WHERE match_id IN {ids:Array(String)}`
/** The players of some games: who else played them. */
export const GAME_PLAYERS_SQL = `SELECT match_id, team_id, champion_id, puuid FROM participants
  WHERE match_id IN {ids:Array(String)}
  LIMIT 1 BY match_id, puuid`
/**
 * Every Riot ID some PUUIDs played under, on which server, with the newest game there: how an
 * account is followed after a rename or a move (`movedIdentities`). Their slice of `participants`,
 * which is sorted by PUUID.
 */
export const PLAYED_UNDER_SQL = `SELECT puuid, riot_id_game_name, riot_id_tag_line, platform, max(game_start_ms)
  FROM participants
  WHERE puuid IN {puuids:Array(String)} AND riot_id_game_name != ''
  GROUP BY puuid, riot_id_game_name, riot_id_tag_line, platform`
/** One game's ten lines for a pro's page (the last column is the PUUID): one game, by its id. */
export const BOARD_SQL = `SELECT team_id, team_position, champion_id, riot_id_game_name, kills, deaths,
         assists, item0, item1, item2, item3, item4, item5, win, gold_earned, puuid
  FROM participants
  WHERE match_id = {id:String}
  LIMIT 1 BY puuid`
/** How far back an account's profile icon is read from its games. */
const ICON_DAYS = 365
/**
 * A pro's signature champion: the one they played most in solo queue over the last four months,
 * once they played it this many times. Off-season a pro may have one or two stored games, which
 * say nothing about them.
 */
const SIGNATURE_DAYS = 120
export const SIGNATURE_GAMES = 5

/** The champion a pro plays most, from `[champion, games, wins]` rows; null under the bar. */
export function signatureOf(counted: unknown[][], least = SIGNATURE_GAMES) {
  const [best] = counted
    .map(([champion, games, wins]) => ({
      champion: Number(champion),
      games: Number(games),
      wins: Number(wins),
    }))
    .filter((c) => c.champion > 0)
    .sort((a, b) => b.games - a.games || b.wins - a.wins || a.champion - b.champion)
  return best && best.games >= least ? best : null
}
const STAFF = new Set(['COACH', 'MANAGER', 'ANALYST', 'STAFF', 'OWNER', 'CEO'])

/** A Riot ID a PUUID played under, with its newest game there (`PLAYED_UNDER_SQL`). */
export interface PlayedUnder extends RiotIdentity {
  lastMs: number
}

/** A PUUID a Riot key (or the site's own lookup) resolved for a pro account, and when. */
export interface AccountLink {
  accountId: string
  puuid: string
  /** Epoch ms of the resolution; 0 when unknown. */
  resolvedAt: number
}

/**
 * The Riot IDs some pro accounts carry now, when pro data still has another one: by account id.
 * A PUUID resolved for an account is that account. When its newest stored game carries another
 * Riot ID (a rename) or another server (a move), and that game is newer than the last moment the
 * account was known under its own Riot ID (any key's resolution of it, or any of its PUUIDs' last
 * game under it), the account carries that one now. A Riot ID it played under before then is a
 * former name and is left alone. Only resolved PUUIDs are given: a PUUID tied to the account by
 * its name alone could be someone who held the name before.
 */
export function movedIdentities(
  accounts: readonly ({ id: string } & RiotIdentity)[],
  links: readonly AccountLink[],
  played: ReadonlyMap<string, readonly PlayedUnder[]>
): Map<string, RiotIdentity[]> {
  const byId = new Map(accounts.map((a) => [a.id, a]))
  const knownAt = new Map<string, number>()
  for (const link of links) {
    const account = byId.get(link.accountId)
    if (!account) continue
    const own = identityKey(account)
    const under = (played.get(link.puuid) ?? []).filter((p) => identityKey(p) === own)
    const at = Math.max(link.resolvedAt || 0, ...under.map((p) => p.lastMs))
    knownAt.set(account.id, Math.max(knownAt.get(account.id) ?? 0, at))
  }
  const out = new Map<string, RiotIdentity[]>()
  for (const link of links) {
    const account = byId.get(link.accountId)
    const list = played.get(link.puuid)
    if (!account || !list?.length) continue
    const newest = list.reduce((a, b) => (b.lastMs > a.lastMs ? b : a))
    const key = identityKey(newest)
    if (key === identityKey(account)) continue
    const known = knownAt.get(account.id) ?? 0
    if (!known || newest.lastMs <= known) continue
    const ids = out.get(account.id) ?? []
    if (!ids.some((id) => identityKey(id) === key)) {
      ids.push({ platform: newest.platform, gameName: newest.gameName, tagLine: newest.tagLine })
    }
    out.set(account.id, ids)
  }
  return out
}

/**
 * The games a page lists and adds up: the last 30 days; for one pro without a game in them, the
 * signature's four months (`SIGNATURE_DAYS`), so a pro back from a break shows their last games
 * rather than an empty page next to a signature champion. `windowDays` says which.
 */
export async function gamesWindow<T>(read: (days: number) => Promise<T[]>, single: boolean) {
  const month = await read(GAMES_DAYS)
  if (month.length || !single) return { games: month, windowDays: GAMES_DAYS }
  const longer = await read(SIGNATURE_DAYS)
  return longer.length
    ? { games: longer, windowDays: SIGNATURE_DAYS }
    : { games: month, windowDays: GAMES_DAYS }
}

/** The games a page of some players reads at most: 400 a player, 4,000 for a whole team. */
export function gamesLimit(players: number) {
  return Math.min(PLAYER_GAMES * Math.max(1, players), TEAM_GAMES)
}

/** A game's lines as the pro pages read them: side, champion, PUUID and the pro behind it, if any. */
export interface GameLine {
  team: number
  champion: number
  puuid: string
  player: string | null
}

/**
 * The other pros of one of a pro's games, each with their champion and side. The pro's own line is
 * the one under the PUUID the game was read by (the same player can be behind two pro rows),
 * else their champion played by one of `self`; without it, no side is known and none is an ally.
 */
export function otherPros(
  game: Pick<ProGame, 'puuid' | 'champion'>,
  lines: readonly GameLine[],
  self: ReadonlySet<string>
): { player: string; champion: number; puuid: string; ally: boolean }[] {
  const mine =
    lines.find((x) => game.puuid && x.puuid === game.puuid) ??
    lines.find((x) => x.champion === game.champion && x.player !== null && self.has(x.player))
  return lines
    .filter((x) => x !== mine && x.player !== null)
    .map((x) => ({
      player: x.player!,
      champion: x.champion,
      puuid: x.puuid,
      ally: mine !== undefined && x.team === mine.team,
    }))
}

/** What a pro plays over a span of days (`ProService.pools`). */
export interface ProPool {
  days: number
  games: number
  wins: number
  champions: { champion: number; games: number; wins: number }[]
}

export interface TeamRef {
  id: string
  slug: string
  name: string
  shortName: string | null
  region: string | null
}

export interface ProTag {
  slug: string
  name: string
  role: string | null
  country: string | null
  staff: boolean
  team: TeamRef | null
  /** Their photo's version (`/cdn/pro/:slug?v=`), when they have one. */
  photo?: string
}

export interface ProAccount {
  id: string
  platform: string
  gameName: string
  tagLine: string
  tier: string | null
  division: number | null
  lp: number | null
  wins: number | null
  losses: number | null
  peakTier: string | null
  peakDivision: number | null
  peakLp: number | null
  /** Its profile icon as last seen (its newest stored game, else the site's own lookup). */
  icon: number | null
}

/** A pro account as `storedLinks` reads it. */
export interface StoredAccount {
  id: string
  player_id: string
  platform: string
  game_name: string
  tag_line: string
}

/** A PUUID tied to a pro account (`storedLinks`). */
export interface StoredLink extends StoredAccount {
  puuid: string
  /** Resolved by one of our keys (or the site's lookup), not matched by name. */
  resolved?: boolean
  /** When it was resolved (epoch ms, 0 when unknown). */
  resolved_ms?: string | number
}

export interface ProGame {
  matchId: string
  /** The Riot ID the game was played under (`name#tag`), which follows renames. */
  account: string
  /** The PUUID it was stored under (never sent to a page: `publicGame` drops it). */
  puuid?: string
  /**
   * The account's Riot ID now (its newest stored game's), for links: after a rename, an older
   * game's own Riot ID (`account`) may be nobody's, or someone else's.
   */
  current?: string
  platform: string
  startMs: number
  champion: number
  position: string
  win: boolean
  kills: number
  deaths: number
  assists: number
  cs: number
  items: number[]
  spells: [number, number]
  keystone: number
  secondaryStyle: number
  durationSec: number
  opponent: number | null
  /** The lane opponent's account (never sent to a page: `opponentPro` / `opponentName` are). */
  opponentPuuid?: string
  /** The lane opponent's Riot ID name, when they are not a pro. */
  opponentName?: string
  /** The lane opponent, when they are a pro. */
  opponentPro?: ProTag | null
  /** The other pros of the game: their tag, champion and side. */
  pros?: { pro: ProTag; champion: number; ally: boolean }[]
  /** Skill points in order (1 Q, 2 W, 3 E, 4 R), only read for a pro's own builds. */
  skillOrder?: number[]
  /** Set on a champion's pro games: who played it. */
  pro?: ProTag
}

/** The league of a team, by its slug (after `leagueCatalog()`). */
const leagueOf = (teamSlug: string | null | undefined): LeagueRef | null => {
  const l = catalog().ofTeam(teamSlug)
  return l ? leagueRef(l) : null
}

/** What every page loader reads first: the leagues and which pros have a photo. */
export const ready = () => Promise.all([leagueCatalog(), proPhotoService.index()])

/** A photo version, only when there is one (most tags are sent without). */
const photoOf = (slug: string) => {
  const photo = proPhotoService.of(slug)
  return photo ? { photo } : {}
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`)

const teamOf = (r: Record<string, any>): TeamRef | null =>
  r.team_id
    ? {
        id: r.team_id,
        slug: r.team_slug,
        name: r.team_name,
        shortName: r.team_short ?? null,
        region: r.team_region ?? null,
      }
    : null

export const tagOf = (r: Record<string, any>): ProTag => ({
  slug: r.slug,
  name: r.name,
  role: r.role ?? null,
  country: r.country ?? null,
  staff: STAFF.has(String(r.role ?? '').toUpperCase()),
  team: teamOf(r),
  ...photoOf(r.slug),
})

/** A player's current team (an active one first, the newest). */
export const CURRENT_TEAM = `
  LEFT JOIN LATERAL (
    SELECT t.id AS team_id, t.slug AS team_slug, t.name AS team_name, t.short_name AS team_short,
           t.region AS team_region
    FROM pro_team_member m JOIN pro_team t ON t.id = m.team_id
    WHERE m.player_id = p.id AND m.current
    ORDER BY t.active DESC, m.joined_at DESC NULLS LAST
    LIMIT 1
  ) ct ON true`

/** A player's best ranked account now. */
const BEST_ACCOUNT = `
  LEFT JOIN LATERAL (
    SELECT a.tier AS best_tier, a.division AS best_division, a.lp AS best_lp
    FROM pro_account a WHERE a.player_id = p.id AND a.tier IS NOT NULL
    ORDER BY ${RANK_SCORE_SQL} DESC NULLS LAST
    LIMIT 1
  ) ba ON true`

const accountOf = (r: Record<string, any>): ProAccount => ({
  id: r.id,
  platform: r.platform,
  gameName: r.game_name,
  tagLine: r.tag_line,
  tier: r.tier ?? null,
  division: r.division ?? null,
  lp: r.lp ?? null,
  wins: r.wins ?? null,
  losses: r.losses ?? null,
  peakTier: r.peak_tier ?? null,
  peakDivision: r.peak_division ?? null,
  peakLp: r.peak_lp ?? null,
  icon: null,
})

const bestOf = (r: Record<string, any>) =>
  r.best_tier ? { tier: r.best_tier, division: r.best_division, lp: r.best_lp } : null

export class ProService {
  #tags = new AnswerCache(4096)
  #pages = new StatsCache(`pro-pages@${PRO_SHAPE}`, PRO_CACHE)
  #games = new StatsCache(`pro-games@${PRO_SHAPE}`, PRO_CACHE)
  /** When a champion's pro games last failed to load, by cache key (`championGames`). */
  #failed = new Map<string, number>()
  #boards = new StatsCache(`pro-boards@${PRO_SHAPE}`, {
    freshMs: 86_400_000,
    keepMs: 7 * 86_400_000,
  })
  /** Some players' PUUIDs (`puuids`), kept a minute: a page asks them for each of its reads. */
  #puuids = new AnswerCache(512, 60_000)

  /** The pro behind a Riot ID, or null. Never throws: a profile renders without its tag. */
  async byRiotId(gameName: string, tagLine: string): Promise<ProTag | null> {
    const key = `${gameName}#${tagLine}`.toLowerCase()
    return this.#tags
      .get(key, async () => {
        const { rows: found } = await db.rawQuery(
          `SELECT p.slug, p.name, p.role, p.country, ct.*
           FROM pro_account a JOIN pro_player p ON p.id = a.player_id ${CURRENT_TEAM}
           WHERE a.game_name = ?::citext AND a.tag_line = ?::citext
           LIMIT 1`,
          [gameName, tagLine]
        )
        return found[0] ? tagOf(found[0]) : null
      })
      .catch((error) => {
        logger.warn({ err: error }, 'pro tag lookup failed')
        return null
      })
  }

  /** Pros and teams whose name starts with `q` (a team's short name matches whole). */
  async search(q: string, limit = 5) {
    const term = q.trim()
    if (term.length < 2) return { pros: [], teams: [], accounts: [] }
    const like = `${escapeLike(term.toLowerCase())}%`
    await ready()
    const [pros, teams, accounts] = await Promise.all([
      db.rawQuery(
        `SELECT p.id, p.slug, p.name, p.role, p.country, ct.*, ba.*
         FROM pro_player p ${CURRENT_TEAM} ${BEST_ACCOUNT}
         WHERE lower(p.name) LIKE ? ESCAPE '\\'
         ORDER BY (lower(p.name) = lower(?)) DESC, (ct.team_id IS NOT NULL) DESC,
                  array_position(ARRAY[${TIER_ORDER.map((t) => `'${t}'`).join(',')}]::text[], ba.best_tier) NULLS LAST,
                  ba.best_lp DESC NULLS LAST, length(p.name)
         LIMIT ?`,
        [like, term, limit]
      ),
      db.rawQuery(
        `SELECT t.id, t.slug, t.name, t.short_name, t.region, t.active,
                (SELECT count(*)::int FROM pro_team_member m WHERE m.team_id = t.id AND m.current) AS members
         FROM pro_team t
         WHERE lower(t.name) LIKE ? ESCAPE '\\' OR lower(t.short_name) = lower(?)
         ORDER BY (lower(t.short_name) = lower(?) OR lower(t.name) = lower(?)) DESC, t.active DESC,
                  members DESC, length(t.name)
         LIMIT ?`,
        [like, term, term, term, Math.min(limit, 4)]
      ),
      // Pro accounts by Riot ID: the search marks them among the players it finds.
      db.rawQuery(
        `SELECT a.game_name, a.tag_line, a.platform, p.slug, p.name
         FROM pro_account a JOIN pro_player p ON p.id = a.player_id
         WHERE lower(a.game_name) LIKE ? ESCAPE '\\'
         LIMIT 20`,
        [like]
      ),
    ])
    return {
      pros: pros.rows.map((r: Record<string, any>) => ({ ...tagOf(r), best: bestOf(r) })),
      teams: teams.rows.map((r: Record<string, any>) => ({
        id: r.id,
        slug: r.slug,
        name: r.name,
        shortName: r.short_name,
        region: r.region,
        active: r.active,
        members: r.members,
      })),
      accounts: accounts.rows.map((r: Record<string, any>) => ({
        gameName: r.game_name,
        tagLine: r.tag_line,
        platform: r.platform,
        slug: r.slug,
        name: r.name,
      })),
    }
  }

  /**
   * A pro's page: who, their accounts, their teams, and their games of the last 30 days. A page
   * whose games could not be read is served without them but never kept: the stale page, when
   * there is one, stays served, and the next visit reads them again.
   */
  async player(slug: string) {
    return served(this.#pages.get(`player:${slug}`, () => this.#player(slug)))
  }

  async #player(slug: string) {
    await ready()
    const { rows: found } = await db.rawQuery(
      `SELECT p.id, p.slug, p.name, p.role, p.country, p.socials, ct.*
       FROM pro_player p ${CURRENT_TEAM} WHERE p.slug = ? LIMIT 1`,
      [slug]
    )
    const row = found[0]
    if (!row) return null
    const [accounts, history, about] = await Promise.all([
      db.rawQuery(
        `SELECT a.* FROM pro_account a WHERE a.player_id = ?
         ORDER BY ${RANK_SCORE_SQL} DESC NULLS LAST, a.game_name`,
        [row.id]
      ),
      db.rawQuery(
        `SELECT t.id AS team_id, t.slug AS team_slug, t.name AS team_name, t.short_name AS team_short,
                t.region AS team_region, m.title, m.role, m.current, m.joined_at, m.left_at
         FROM pro_team_member m JOIN pro_team t ON t.id = m.team_id
         WHERE m.player_id = ?
         ORDER BY m.current DESC, m.joined_at DESC NULLS LAST`,
        [row.id]
      ),
      this.about(row.id),
    ])
    const [{ failed, ...games }, icons] = await Promise.all([
      this.gamesOrNone([row.id]),
      this.accountIcons(row.id).catch((error) => {
        logger.warn({ err: error }, 'pro account icons failed')
        return new Map<string, number>()
      }),
    ])
    return keptUnless(failed, {
      ...tagOf(row),
      id: row.id as string,
      socials: (row.socials ?? {}) as Record<string, string>,
      league: leagueOf(row.team_slug),
      about,
      accounts: accounts.rows.map((r: Record<string, any>) => ({
        ...accountOf(r),
        icon: icons.get(r.id) ?? null,
      })),
      teams: history.rows.map((r: Record<string, any>) => ({
        team: teamOf(r)!,
        league: leagueOf(r.team_slug),
        title: r.title,
        role: r.role,
        current: r.current,
        joinedAt: r.joined_at,
        leftAt: r.left_at,
      })),
      ...games,
    })
  }

  /** A team's page: who plays there now, who did, and their games of the last 30 days. */
  async team(slug: string) {
    return served(this.#pages.get(`team:${slug}`, () => this.#team(slug)))
  }

  async #team(slug: string) {
    await ready()
    const { rows: found } = await db.rawQuery(
      `SELECT id, slug, name, short_name, region, active, socials FROM pro_team WHERE slug = ? LIMIT 1`,
      [slug]
    )
    const team = found[0]
    if (!team) return null
    const { rows: members } = await db.rawQuery(
      `SELECT m.id AS member_id, m.name AS member_name, m.title, m.role AS member_role, m.current,
              m.joined_at, m.left_at, p.id, p.slug, p.name, p.role, p.country, ba.*
       FROM pro_team_member m
       LEFT JOIN pro_player p ON p.id = m.player_id
       LEFT JOIN LATERAL (
         SELECT a.tier AS best_tier, a.division AS best_division, a.lp AS best_lp
         FROM pro_account a WHERE a.player_id = p.id AND a.tier IS NOT NULL
         ORDER BY ${RANK_SCORE_SQL} DESC NULLS LAST LIMIT 1
       ) ba ON true
       WHERE m.team_id = ?
       ORDER BY m.current DESC, array_position(ARRAY['TOP','JUNGLE','MID','ADC','SUPPORT']::text[], m.role) NULLS LAST,
                m.joined_at DESC NULLS LAST`,
      [team.id]
    )
    const roster = members.map((m: Record<string, any>) => ({
      name: m.name ?? m.member_name,
      slug: m.slug ?? null,
      ...(m.slug ? photoOf(m.slug) : {}),
      role: m.member_role ?? m.role ?? null,
      title: m.title,
      country: m.country ?? null,
      current: m.current,
      joinedAt: m.joined_at,
      leftAt: m.left_at,
      best: bestOf(m),
      playerId: m.id ?? null,
    }))
    const current = roster.filter(
      (m: { current: boolean; playerId: string | null }) => m.current && m.playerId
    )
    const { failed, ...games } = await this.gamesOrNone(
      current.map((m: { playerId: string }) => m.playerId)
    )
    // Where former players play now.
    const formerIds = roster
      .filter((m: { current: boolean; playerId: string | null }) => !m.current && m.playerId)
      .map((m: { playerId: string }) => m.playerId)
    const now = await this.tags([...new Set(formerIds)] as string[])
    const league = catalog().ofTeam(team.slug)
    const standing = league ? await this.league(league.slug) : null
    const place = standing?.teams.findIndex((t) => t.id === team.id) ?? -1
    return keptUnless(failed, {
      id: team.id as string,
      slug: team.slug as string,
      name: team.name as string,
      shortName: team.short_name as string | null,
      region: team.region as string | null,
      active: team.active as boolean,
      socials: (team.socials ?? {}) as Record<string, string>,
      league: league ? leagueRef(league) : null,
      /**
       * The starters' average LP against Master 0 LP (team_lp.ts), how many of them it counts,
       * and the team's place in its league by it.
       */
      lp: place >= 0 ? (standing!.teams[place].lp ?? null) : null,
      counted: place >= 0 ? standing!.teams[place].counted : 0,
      starters: place >= 0 ? standing!.teams[place].starters : 0,
      place: place >= 0 && standing!.teams[place].lp !== null ? place + 1 : null,
      roster: roster.map((m: Record<string, any>) => ({
        ...m,
        now: !m.current && m.playerId ? (now.get(m.playerId)?.team ?? null) : null,
      })),
      ...games,
    })
  }

  /** Active teams by region, and the best ranked pros now. */
  async directory() {
    return this.#pages.get('directory', async () => {
      await ready()
      const [teams, players, counts] = await Promise.all([
        db.rawQuery(
          `SELECT t.id, t.slug, t.name, t.short_name, t.region,
                  count(m.id) FILTER (WHERE m.current AND m.title IN ('player', 'sub'))::int AS players
           FROM pro_team t LEFT JOIN pro_team_member m ON m.team_id = t.id
           WHERE t.active
           GROUP BY t.id
           HAVING count(m.id) FILTER (WHERE m.current AND m.title IN ('player', 'sub')) >= 4
           ORDER BY t.region, t.name`
        ),
        db.rawQuery(
          `SELECT p.slug, p.name, p.role, p.country, ct.*, a.tier AS best_tier, a.division AS best_division,
                  a.lp AS best_lp, a.game_name, a.tag_line, a.platform
           FROM pro_account a JOIN pro_player p ON p.id = a.player_id ${CURRENT_TEAM}
           WHERE a.tier IN ('CHALLENGER', 'GRANDMASTER')
           ORDER BY ${RANK_SCORE_SQL} DESC
           LIMIT 60`
        ),
        db.rawQuery(
          `SELECT (SELECT count(*)::int FROM pro_player) AS players,
                  (SELECT count(*)::int FROM pro_account) AS accounts,
                  (SELECT count(*)::int FROM pro_team WHERE active) AS teams`
        ),
      ])
      const seen = new Set<string>()
      const top = players.rows
        .filter((r: Record<string, any>) => !seen.has(r.slug) && seen.add(r.slug))
        .slice(0, 30)
        .map((r: Record<string, any>) => ({
          ...tagOf(r),
          best: bestOf(r),
          account: { gameName: r.game_name, tagLine: r.tag_line, platform: r.platform },
        }))
      return {
        teams: teams.rows.map((r: Record<string, any>) => ({
          id: r.id,
          slug: r.slug,
          name: r.name,
          shortName: r.short_name,
          region: r.region,
          players: r.players,
        })),
        top,
        counts: counts.rows[0] as { players: number; accounts: number; teams: number },
      }
    })
  }

  /** The logo address of a team (never sent to a browser: /cdn/team/:id serves the image). */
  async logoUrl(teamId: string): Promise<string | null> {
    if (!/^[0-9a-f-]{36}$/i.test(teamId)) return null
    const { rows: found } = await db.rawQuery('SELECT logo_url FROM pro_team WHERE id = ?', [
      teamId,
    ])
    return found[0]?.logo_url ?? null
  }

  /**
   * The PUUIDs of some players' accounts, one row per account and PUUID: the ones a Riot key
   * resolved for it (`pro_account_puuid`), the site's own player with its Riot ID, every PUUID
   * whose newest stored game carries its Riot ID on its server (`player_identity.ts`), and, when
   * the account was renamed or moved since (`movedIdentities`), those of the Riot ID it carries
   * now. Kept a minute per set of players.
   */
  async puuids(playerIds: string[]) {
    if (!playerIds.length) return []
    const key = [...new Set(playerIds)].sort().join(',')
    return this.#puuids.get(key, () => this.#readPuuids([...new Set(playerIds)]))
  }

  /**
   * What Postgres holds of some players' accounts: each account, and each PUUID tied to one (a
   * key's resolution, the site's own lookup with its Riot ID, or a name match: `resolved` false).
   */
  async storedLinks(
    playerIds: string[]
  ): Promise<{ found: StoredLink[]; accounts: StoredAccount[] }> {
    const [{ rows: found }, { rows: accounts }] = await Promise.all([
      db.rawQuery(
        `SELECT a.id, a.player_id, a.platform, a.game_name, a.tag_line, k.puuid,
                k.key IS NOT NULL AS resolved,
                coalesce(extract(epoch FROM k.resolved_at) * 1000, 0)::bigint AS resolved_ms
         FROM pro_account a JOIN pro_account_puuid k ON k.account_id = a.id
         WHERE a.player_id = ANY(?) AND k.puuid != ''
         UNION
         SELECT a.id, a.player_id, a.platform, a.game_name, a.tag_line, r.puuid, true AS resolved,
                coalesce(extract(epoch FROM coalesce(r.last_refresh_at, r.created_at)) * 1000, 0)::bigint
         FROM pro_account a
         JOIN riot_player r ON r.platform = a.platform AND r.game_name = a.game_name AND r.tag_line = a.tag_line
         WHERE a.player_id = ANY(?)`,
        [playerIds, playerIds]
      ),
      db.rawQuery(
        `SELECT a.id, a.player_id, a.platform, a.game_name, a.tag_line
         FROM pro_account a WHERE a.player_id = ANY(?)`,
        [playerIds]
      ),
    ])
    return { found: found as StoredLink[], accounts: accounts as StoredAccount[] }
  }

  async #readPuuids(playerIds: string[]) {
    const { found, accounts } = await this.storedLinks(playerIds)
    const out: StoredLink[] = []
    const seen = new Set<string>()
    for (const f of found) {
      if (seen.has(`${f.id}:${f.puuid}`)) continue
      seen.add(`${f.id}:${f.puuid}`)
      const { id, player_id: playerId, platform, game_name: gameName, tag_line: tagLine } = f
      out.push({
        id,
        player_id: playerId,
        platform,
        game_name: gameName,
        tag_line: tagLine,
        puuid: f.puuid,
      })
    }
    const idOf = (a: StoredAccount): RiotIdentity => ({
      platform: a.platform,
      gameName: a.game_name,
      tagLine: a.tag_line,
    })
    const ids = accounts.map((a) => ({
      account: a,
      key: identityKey(idOf(a)),
    }))
    // An alias never seen in a game with a PUUID a key resolved for the account (`withoutStrangers`).
    const anchors = new Map<string, string[]>()
    const ofAccount = new Map<string, string[]>()
    const links: AccountLink[] = []
    for (const f of found) {
      if (!f.resolved) continue
      const key = identityKey(idOf(f))
      anchors.set(key, [...(anchors.get(key) ?? []), f.puuid])
      ofAccount.set(f.id, [...(ofAccount.get(f.id) ?? []), f.puuid])
      links.push({ accountId: f.id, puuid: f.puuid, resolvedAt: Number(f.resolved_ms) || 0 })
    }
    const [aliases, played] = await Promise.all([
      playerIdentity.aliases(
        ids.map(({ account }) => idOf(account)),
        anchors
      ),
      this.playedUnder([...new Set(links.map((l) => l.puuid))]),
    ])
    const add = (account: StoredAccount, puuids: readonly string[]) => {
      for (const puuid of puuids) {
        if (seen.has(`${account.id}:${puuid}`)) continue
        seen.add(`${account.id}:${puuid}`)
        out.push({ ...account, puuid })
      }
    }
    for (const { account, key } of ids) add(account, aliases.get(key) ?? [])
    // A renamed or moved account: the other keys' PUUIDs of the Riot ID it carries now, never one
    // seen in a game with the account's own.
    const moved = movedIdentities(
      ids.map(({ account }) => ({ id: account.id, ...idOf(account) })),
      links,
      played
    )
    if (moved.size) {
      const now = [...moved].flatMap(([accountId, list]) => list.map((id) => ({ accountId, id })))
      const followed = await playerIdentity.aliases(
        now.map((m) => m.id),
        new Map(now.map((m) => [identityKey(m.id), ofAccount.get(m.accountId) ?? []]))
      )
      const byId = new Map(ids.map(({ account }) => [account.id, account]))
      for (const { accountId, id } of now) {
        add(byId.get(accountId)!, followed.get(identityKey(id)) ?? [])
      }
    }
    return out
  }

  /** Every Riot ID some PUUIDs played under (`PLAYED_UNDER_SQL`), by PUUID; none on a failure. */
  private async playedUnder(puuids: string[]): Promise<Map<string, PlayedUnder[]>> {
    const out = new Map<string, PlayedUnder[]>()
    if (!puuids.length) return out
    const found = await rows(PLAYED_UNDER_SQL, { puuids }).catch((error) => {
      logger.warn({ err: error }, 'pro accounts renames unavailable')
      return []
    })
    for (const [puuid, gameName, tagLine, platform, last] of found) {
      const list = out.get(String(puuid)) ?? []
      list.push({
        gameName: String(gameName),
        tagLine: String(tagLine),
        platform: String(platform),
        lastMs: Number(last),
      })
      out.set(String(puuid), list)
    }
    return out
  }

  /**
   * A player's accounts' profile icons, by account id: the icon of each account's newest stored
   * game of the last year, else the one the site saw when someone looked the account up. Stored
   * data only: an account seen nowhere has none.
   */
  async accountIcons(playerId: string): Promise<Map<string, number>> {
    const out = new Map<string, number>()
    const found = await this.puuids([playerId])
    if (!found.length) return out
    const accountOfPuuid = new Map(found.map((f) => [f.puuid, f.id]))
    const [played, seen] = await Promise.all([
      rows(
        `SELECT puuid, argMax(profile_icon_id, game_start_ms) FROM participants
         WHERE ${PRO_PLATFORMS_SQL} AND puuid IN {puuids:Array(String)}
           AND game_start_ms >= {since:UInt64} AND profile_icon_id > 0
         GROUP BY puuid`,
        { puuids: [...accountOfPuuid.keys()], since: Date.now() - ICON_DAYS * 86_400_000 }
      ),
      db.rawQuery(
        `SELECT puuid, profile_icon_id FROM riot_player
         WHERE puuid = ANY(?) AND profile_icon_id IS NOT NULL`,
        [[...accountOfPuuid.keys()]]
      ),
    ])
    for (const r of seen.rows as { puuid: string; profile_icon_id: number }[]) {
      const account = accountOfPuuid.get(r.puuid)
      if (account && r.profile_icon_id > 0) out.set(account, r.profile_icon_id)
    }
    // A game is newer than a look-up: it wins.
    for (const [puuid, icon] of played) {
      const account = accountOfPuuid.get(String(puuid))
      if (account && Number(icon) > 0) out.set(account, Number(icon))
    }
    return out
  }

  /** A pro's signature champion (`signatureOf`), from their stored solo queue games. */
  async signature(playerId: string) {
    return this.#games
      .get(`signature:${playerId}`, async () => {
        const accounts = await this.puuids([playerId])
        const puuids = [...new Set(accounts.map((f) => f.puuid))]
        if (!puuids.length) return null
        const counted = await rows(
          `SELECT champion_id, count() AS games, countIf(win) AS wins
           FROM (
             SELECT match_id, champion_id, win FROM participants
             WHERE queue_id = ${RANKED_SOLO} AND ${PRO_PLATFORMS_SQL}
               AND puuid IN {puuids:Array(String)} AND game_start_ms >= {since:UInt64}
               AND ${notRemake(puuids)}
             LIMIT 1 BY match_id
           )
           GROUP BY champion_id ORDER BY games DESC LIMIT 3`,
          { puuids, since: Date.now() - SIGNATURE_DAYS * 86_400_000 }
        )
        return signatureOf(counted)
      })
      .catch((error) => {
        logger.warn({ err: error }, 'pro signature failed')
        return null
      })
  }

  /**
   * The ranked games of some players, the last 30 days, with what they add up to. Throws when
   * ClickHouse does not answer: a page holding no games because of a failed read must not be
   * kept as if they had none (`player`, `team`).
   */
  async games(playerIds: string[]) {
    const key = [...playerIds].sort().join(',')
    return this.#games.get(`games:${key}`, async () => {
      await ready()
      const found = await this.puuids(playerIds)
      const riotIdOf = new Map(found.map((f) => [f.puuid, `${f.game_name}#${f.tag_line}`]))
      // A team's record and pools add up all its players' games of the month, not its newest 400.
      const read = (days: number) =>
        this.readGames({
          puuids: [...riotIdOf.keys()],
          since: Date.now() - days * 86_400_000,
          limit: gamesLimit(playerIds.length),
          account: (puuid) => riotIdOf.get(puuid) ?? '',
          detail: 20,
        })
      const { games, windowDays } = found.length
        ? await gamesWindow(read, playerIds.length === 1)
        : { games: [] as ProGame[], windowDays: GAMES_DAYS }
      // Each game links to its account under the Riot ID it carries now.
      const current = await this.currentRiotIds([...new Set(games.map((g) => g.puuid ?? ''))])
      for (const g of games) g.current = current.get(g.puuid ?? '') ?? g.account
      // Several players (a team): each game says whose it was.
      if (playerIds.length > 1 && games.length) {
        const playerOfPuuid = new Map(found.map((f) => [f.puuid, f.player_id]))
        const tags = await this.tags(playerIds)
        for (const g of games) {
          const tag = tags.get(playerOfPuuid.get(g.puuid ?? '') ?? '')
          if (tag) g.pro = tag
        }
      }
      const recent = games.slice(0, 20)
      await this.whoPlayed(recent, new Set(playerIds)).catch((error) =>
        logger.warn({ err: error }, 'pro game players failed')
      )
      const summary = await summarizeGames(games)
      const kinds = playerIds.length === 1 ? await itemKinds() : null
      return {
        games: recent.map(publicGame),
        windowDays,
        ...summary,
        builds: kinds ? buildsOf(games, kinds, summary.champions.slice(0, 8)) : [],
        pools: playerIds.length > 1 ? poolsOf(games) : {},
      }
    })
  }

  /** `games`, or none when ClickHouse fails, saying so (`failed`). */
  private async gamesOrNone(playerIds: string[]) {
    try {
      return { failed: false, ...(await this.games(playerIds)) }
    } catch (error) {
      logger.warn({ err: error }, 'pro games failed')
      return {
        failed: true,
        games: [] as ProGame[],
        windowDays: GAMES_DAYS,
        ...emptySummary(),
        builds: [] as ProBuild[],
        pools: {} as Record<string, { champion: number; games: number; wins: number }[]>,
      }
    }
  }

  /**
   * A pro's recent games as stored matches, each with the pro's own side (`puuid`, Riot ID), so
   * the page lists and opens them like a profile's games. Games no longer stored are left out.
   */
  async recentMatches(
    games: Pick<ProGame, 'matchId' | 'account' | 'champion' | 'win' | 'startMs'>[]
  ) {
    if (!games.length) return []
    return served(
      this.#games.get(`matches:${games.map((g) => g.matchId).join(',')}`, async () => {
        const found = (await matchRepository.getByIds(games.map((g) => g.matchId))) as Match[]
        const byId = new Map(found.map((m) => [m.matchId, m]))
        const out = games.flatMap((g) => {
          const match = byId.get(g.matchId)
          const self = match ? ownLine(match, g) : undefined
          return match && self
            ? [{ match, puuid: self.puuid, gameName: self.gameName, tagLine: self.tagLine }]
            : []
        })
        // A game whose match row is not written yet (the crawler writes it last) is read again
        // on the next visit rather than left out for half an hour.
        return keptUnless(out.length < games.length, out)
      })
    ).catch((error) => {
      logger.warn({ err: error }, 'pro recent matches failed')
      return []
    })
  }

  /**
   * The games pros played on a champion, the last 14 days, newest first. One read filters the
   * champion's games by the pros' PUUIDs inside ClickHouse (`pro_puuids`), so no list of
   * accounts travels with the query. A failed read is remembered a few minutes: a popular
   * champion's page does not run it again on every view while ClickHouse struggles.
   */
  async championGames(champion: number, position?: string) {
    const key = `champion:${champion}:${position ?? ''}`
    const none = {
      games: [] as ProGame[],
      players: [] as { pro: ProTag; games: number; wins: number }[],
    }
    const failedAt = this.#failed.get(key)
    if (failedAt && Date.now() - failedAt < FAILED_MS) return none
    return this.#games
      .get(key, async () => {
        await ready()
        const since = Date.now() - CHAMPION_GAMES_DAYS * 86_400_000
        const games = await this.readGames({
          pros: true,
          since,
          limit: 40,
          champion,
          position,
          account: () => '',
        })
        const ids = [...new Set(games.map((g) => g.puuid ?? ''))].filter(Boolean)
        const owners = ids.length
          ? await rows(
              `SELECT puuid, toString(any(player_id)) FROM pro_puuids FINAL
               WHERE puuid IN {ids:Array(String)} GROUP BY puuid`,
              { ids }
            )
          : []
        const playerOf = new Map(owners.map(([puuid, player]) => [String(puuid), String(player)]))
        const tags = await this.tags([...new Set(playerOf.values())])
        for (const g of games) {
          const tag = tags.get(playerOf.get(g.puuid ?? '') ?? '')
          if (tag) g.pro = tag
          g.account = ''
        }
        const counted = new Map<string, { pro: ProTag; games: number; wins: number }>()
        for (const g of games) {
          if (!g.pro) continue
          const c = counted.get(g.pro.slug) ?? { pro: g.pro, games: 0, wins: 0 }
          c.games++
          c.wins += g.win ? 1 : 0
          counted.set(g.pro.slug, c)
        }
        this.#failed.delete(key)
        return {
          games: games.filter((g) => g.pro).map(publicGame),
          players: [...counted.values()].sort((a, b) => b.games - a.games).slice(0, 8),
        }
      })
      .catch((error) => {
        logger.warn({ err: error }, 'champion pro games failed')
        this.#failed.set(key, Date.now())
        if (this.#failed.size > 4096) this.#failed.delete(this.#failed.keys().next().value!)
        return none
      })
  }

  /**
   * A league's page: its teams (logo, players, average LP of the starters in Master and above) and
   * its current players, ranked by their best account, with their last 24 hours on that ranking,
   * their ranked record of the last 30 days and the champions they play most.
   */
  async league(slug: string) {
    const leagues = await leagueCatalog()
    const league = leagues.bySlug(slug)
    if (!league) return null
    return this.#pages.get(`league:${league.slug}`, async () => {
      await ready()
      const { rows: found } = await db.rawQuery(
        `SELECT t.id AS team_id, t.slug AS team_slug, t.name AS team_name, t.short_name AS team_short,
                t.region AS team_region, m.title, m.role AS member_role,
                p.id AS player_id, p.slug, p.name, p.role, p.country,
                a.id AS account_id, a.platform, a.tier AS best_tier, a.division AS best_division,
                a.lp AS best_lp,
                (SELECT count(*)::int FROM pro_account x WHERE x.player_id = p.id) AS accounts
         FROM pro_team t
         JOIN pro_team_member m ON m.team_id = t.id AND m.current AND m.title IN ('player', 'sub')
         JOIN pro_player p ON p.id = m.player_id
         LEFT JOIN LATERAL (
           SELECT a.id, a.platform, a.tier, a.division, a.lp FROM pro_account a
           WHERE a.player_id = p.id AND a.tier IS NOT NULL
           ORDER BY ${RANK_SCORE_SQL} DESC NULLS LAST LIMIT 1
         ) a ON true
         WHERE t.slug = ANY(?)`,
        // The catalog's teams: a league between seasons keeps last season's (pro_leagues.ts).
        [league.teams]
      )
      const players = found.map((r: Record<string, any>) => ({
        ...tagOf(r),
        playerId: r.player_id as string,
        starter: r.title === 'player',
        role: r.member_role ?? r.role ?? null,
        accounts: r.accounts as number,
        best: r.account_id
          ? {
              id: r.account_id as string,
              platform: r.platform as string,
              tier: r.best_tier as string,
              division: r.best_division as number | null,
              lp: (r.best_lp ?? 0) as number,
            }
          : null,
      }))
      const [records, moves] = await Promise.all([
        this.records(players.map((p: { playerId: string }) => p.playerId)),
        proLadderService
          .movement(
            players.flatMap((p: { best: { id: string } | null }) => (p.best ? [p.best.id] : []))
          )
          .catch(() => new Map()),
      ])
      const score = (p: (typeof players)[number]) =>
        p.best ? (rankScore(p.best.tier, p.best.division, p.best.lp) ?? -1) : -1
      players.sort(
        (a: (typeof players)[number], b: (typeof players)[number]) => score(b) - score(a)
      )
      const before = placesBefore(
        players.map((p: (typeof players)[number]) => ({
          score: score(p),
          lp: p.best ? moves.get(p.best.id)?.lp : null,
        }))
      )
      const rowsOut = players.map((p: (typeof players)[number], i: number) => {
        const move = p.best ? moves.get(p.best.id) : undefined
        const rec = records.get(p.playerId)
        return {
          slug: p.slug,
          name: p.name,
          ...photoOf(p.slug),
          role: p.role,
          country: p.country,
          starter: p.starter,
          team: p.team,
          best: p.best
            ? {
                platform: p.best.platform,
                tier: p.best.tier,
                division: p.best.division,
                lp: p.best.lp,
              }
            : null,
          move: move && p.best ? { places: before[i] - (i + 1), lp: move.lp } : null,
          record: rec ? { games: rec.games, wins: rec.wins } : null,
          champions: rec?.champions.slice(0, 3) ?? [],
        }
      })
      const teams = new Map<
        string,
        { team: TeamRef; players: number; starters: (number | null)[] }
      >()
      for (const p of players) {
        if (!p.team) continue
        const t = teams.get(p.team.id) ?? {
          team: p.team,
          players: 0,
          starters: [] as (number | null)[],
        }
        t.players++
        if (p.starter) {
          t.starters.push(p.best ? starterLp(p.best.tier, p.best.division, p.best.lp) : null)
        }
        teams.set(p.team.id, t)
      }
      return {
        league: leagueRef(league),
        teams: [...teams.values()]
          .map((t) => ({
            ...t.team,
            players: t.players,
            // The starters' average against Master 0 LP (team_lp.ts), and how many it counts.
            ...teamLp(t.starters),
            starters: t.starters.length,
          }))
          .sort((a, b) => (b.lp ?? -1e9) - (a.lp ?? -1e9) || a.name.localeCompare(b.name)),
        players: rowsOut,
        counts: {
          teams: teams.size,
          players: players.length,
          accounts: players.reduce((n: number, p: (typeof players)[number]) => n + p.accounts, 0),
        },
      }
    })
  }

  /**
   * What a few pros play, for a ladder's podium: their record and champions (games and wins) over
   * the last 30 days, or over the last four months (`SIGNATURE_DAYS`) when the month holds fewer
   * than three champions, as off-season it often does. One read of their accounts' games.
   */
  async pools(playerIds: string[]) {
    const out = new Map<string, ProPool>()
    if (!playerIds.length) return out
    const found = await this.puuids(playerIds).catch(() => [])
    if (!found.length) return out
    const playerOf = new Map(found.map((f) => [f.puuid, f.player_id]))
    const now = Date.now()
    const counted = await rows(
      `SELECT puuid, champion_id, count(), sum(win), countIf(game_start_ms >= {month:UInt64}),
              sumIf(win, game_start_ms >= {month:UInt64})
       FROM (
         SELECT match_id, puuid, champion_id, win, game_start_ms FROM participants
         WHERE puuid IN {puuids:Array(String)} AND queue_id = ${RANKED_SOLO}
           AND ${PRO_PLATFORMS_SQL} AND game_start_ms >= {since:UInt64}
           AND ${notRemake([...playerOf.keys()])}
         LIMIT 1 BY match_id, puuid
       )
       GROUP BY puuid, champion_id`,
      {
        puuids: [...playerOf.keys()],
        since: now - SIGNATURE_DAYS * 86_400_000,
        month: now - GAMES_DAYS * 86_400_000,
      }
    ).catch((error) => {
      logger.warn({ err: error }, 'pro pools failed')
      return []
    })
    const spans = new Map<
      string,
      { month: Map<number, [number, number]>; long: Map<number, [number, number]> }
    >()
    for (const [puuid, champion, games, wins, monthGames, monthWins] of counted) {
      const player = playerOf.get(String(puuid))
      if (!player) continue
      const span = spans.get(player) ?? { month: new Map(), long: new Map() }
      const add = (m: Map<number, [number, number]>, g: number, w: number) => {
        if (!g) return
        const [g0, w0] = m.get(Number(champion)) ?? [0, 0]
        m.set(Number(champion), [g0 + g, w0 + w])
      }
      add(span.long, Number(games), Number(wins))
      add(span.month, Number(monthGames), Number(monthWins))
      spans.set(player, span)
    }
    for (const [player, span] of spans) {
      const long = span.month.size < 3
      const pick = long ? span.long : span.month
      const champions = [...pick]
        .map(([champion, [games, wins]]) => ({ champion, games, wins }))
        .sort((a, b) => b.games - a.games || b.wins - a.wins)
      out.set(player, {
        days: long ? SIGNATURE_DAYS : GAMES_DAYS,
        games: champions.reduce((n, c) => n + c.games, 0),
        wins: champions.reduce((n, c) => n + c.wins, 0),
        champions: champions.slice(0, 3),
      })
    }
    return out
  }

  /**
   * Each player's ranked record of the last 30 days and the champions they played most, from one
   * read of their accounts' games (`participants` is keyed by player).
   */
  async records(playerIds: string[]) {
    const out = new Map<
      string,
      { games: number; wins: number; champions: { champion: number; games: number }[] }
    >()
    if (!playerIds.length) return out
    const found = await this.puuids(playerIds).catch(() => [])
    if (!found.length) return out
    const playerOf = new Map(found.map((f) => [f.puuid, f.player_id]))
    const counted = await rows(
      `SELECT puuid, champion_id, count(), sum(win) FROM (
         SELECT match_id, puuid, champion_id, win FROM participants
         WHERE puuid IN {puuids:Array(String)} AND queue_id = ${RANKED_SOLO}
           AND game_start_ms >= {since:UInt64}
           AND ${notRemake([...playerOf.keys()])}
         LIMIT 1 BY match_id, puuid
       )
       GROUP BY puuid, champion_id`,
      { puuids: [...playerOf.keys()], since: Date.now() - GAMES_DAYS * 86_400_000 }
    ).catch((error) => {
      logger.warn({ err: error }, 'pro records failed')
      return []
    })
    const champs = new Map<string, Map<number, number>>()
    for (const [puuid, champion, games, wins] of counted) {
      const player = playerOf.get(String(puuid))
      if (!player) continue
      const rec = out.get(player) ?? { games: 0, wins: 0, champions: [] }
      rec.games += Number(games)
      rec.wins += Number(wins)
      out.set(player, rec)
      const c = champs.get(player) ?? new Map<number, number>()
      c.set(Number(champion), (c.get(Number(champion)) ?? 0) + Number(games))
      champs.set(player, c)
    }
    for (const [player, rec] of out) {
      rec.champions = [...(champs.get(player) ?? [])]
        .map(([champion, games]) => ({ champion, games }))
        .sort((a, b) => b.games - a.games)
    }
    return out
  }

  #form = new AnswerCache(128, 5 * 60_000)

  /**
   * Each player's ten newest ranked solo results across their accounts, newest first (true for a
   * win): the ladder's form column. Cached a few minutes per set of players.
   */
  async form(playerIds: string[]): Promise<Map<string, boolean[]>> {
    const ids = [...new Set(playerIds)].sort()
    return this.#form.get(ids.join(), async () => {
      const out = new Map<string, boolean[]>()
      if (!ids.length) return out
      const found = await this.puuids(ids).catch(() => [])
      if (!found.length) return out
      const playerOf = new Map(found.map((f) => [f.puuid, f.player_id]))
      const games = await rows(
        `SELECT puuid, game_start_ms, win FROM (
           SELECT match_id, puuid, game_start_ms, win FROM participants
           WHERE puuid IN {puuids:Array(String)} AND queue_id = ${RANKED_SOLO}
             AND game_start_ms >= {since:UInt64}
           LIMIT 1 BY match_id, puuid
         )
         ORDER BY game_start_ms DESC
         LIMIT 10 BY puuid`,
        { puuids: [...playerOf.keys()], since: Date.now() - GAMES_DAYS * 86_400_000 }
      ).catch((error) => {
        logger.warn({ err: error }, 'pro form failed')
        return []
      })
      const byPlayer = new Map<string, { t: number; win: boolean }[]>()
      for (const [puuid, t, win] of games) {
        const player = playerOf.get(String(puuid))
        if (!player) continue
        const list = byPlayer.get(player) ?? []
        list.push({ t: Number(t), win: Number(win) === 1 })
        byPlayer.set(player, list)
      }
      for (const [player, list] of byPlayer)
        out.set(
          player,
          list
            .sort((a, b) => b.t - a.t)
            .slice(0, 10)
            .map((g) => g.win)
        )
      return out
    })
  }

  /**
   * Who played some games: for each, the lane opponent when a pro, and every other pro in it with
   * their champion and side (`otherPros`). One read of the games' players and their pro accounts;
   * a game that comes back short of its ten players is read again on its own, like the match
   * lists do (ClickHouse 25.11 leaves rows out of some wide reads by match id).
   */
  private async whoPlayed(games: ProGame[], self: Set<string>) {
    if (!games.length) return
    const ids = games.map((g) => g.matchId)
    let players = await rows(GAME_PLAYERS_SQL, { ids })
    const counted = new Map<string, number>()
    for (const r of players) counted.set(String(r[0]), (counted.get(String(r[0])) ?? 0) + 1)
    const short = ids.filter((id) => (counted.get(id) ?? 0) < GAME_LINES).slice(0, 5)
    if (short.length) {
      const again = await Promise.all(
        short.map((id) => rows(GAME_PLAYERS_SQL, { ids: [id] }).catch(() => null))
      )
      const read = new Set(short.filter((_, i) => again[i]))
      players = [
        ...players.filter((r) => !read.has(String(r[0]))),
        ...again.flatMap((list) => list ?? []),
      ]
    }
    const playerOf = await this.prosOf(players.map((r) => String(r[3])))
    const tags = await this.tags([...new Set(playerOf.values())])
    const byMatch = new Map<string, GameLine[]>()
    for (const [m, team, champion, puuid] of players) {
      const list = byMatch.get(String(m)) ?? []
      list.push({
        team: Number(team),
        champion: Number(champion),
        puuid: String(puuid),
        player: playerOf.get(String(puuid)) ?? null,
      })
      byMatch.set(String(m), list)
    }
    for (const g of games) {
      const lines = byMatch.get(g.matchId) ?? []
      g.pros = otherPros(g, lines, self)
        .filter((x) => tags.has(x.player))
        .map((x) => ({ pro: tags.get(x.player)!, champion: x.champion, ally: x.ally }))
      const opp = lines.find((x) => x.puuid === g.opponentPuuid && x.player !== null)
      g.opponentPro = opp ? (tags.get(opp.player!) ?? null) : null
    }
  }

  /**
   * One game's ten players for a pro's page, as two teams: champion, name (the pro's, or the Riot
   * ID name), score, items. Stored games never change, so it is kept for a day.
   */
  async board(matchId: string) {
    if (!/^[A-Z0-9]{2,5}_\d{5,14}$/.test(matchId)) return null
    return this.#boards.get(matchId, async () => {
      const players = await rows(BOARD_SQL, { id: matchId })
      const playerOf = await this.prosOf(players.map((r) => String(r[15])))
      const found = players.map((r) => [...r.slice(0, 15), playerOf.get(String(r[15])) ?? ''])
      if (!found.length) return null
      const ids = found.map((r) => String(r[15])).filter((x) => x && !x.startsWith('00000000'))
      const tags = await this.tags([...new Set(ids)])
      const ORDER = ['TOP', 'JUNGLE', 'MIDDLE', 'BOTTOM', 'UTILITY']
      const side = (team: number) => {
        const list = found
          .filter((r) => Number(r[0]) === team)
          .map((r) => {
            const tag = tags.get(String(r[15]))
            return {
              position: String(r[1]),
              champion: Number(r[2]),
              name: tag?.name ?? String(r[3] ?? ''),
              pro: tag ? { slug: tag.slug, team: tag.team } : null,
              kills: Number(r[4]),
              deaths: Number(r[5]),
              assists: Number(r[6]),
              items: r.slice(7, 13).map(Number).filter(Boolean),
              win: Number(r[13]) === 1,
              gold: Number(r[14]),
            }
          })
          .sort((a, b) => ORDER.indexOf(a.position) - ORDER.indexOf(b.position))
        return {
          win: list[0]?.win ?? false,
          kills: list.reduce((n, p) => n + p.kills, 0),
          gold: list.reduce((n, p) => n + p.gold, 0),
          players: list,
        }
      }
      return { blue: side(100), red: side(200) }
    })
  }

  /**
   * A pro's real name, nationality and birthday (`yyyy-mm-dd`), when the esports data has them;
   * null before the columns' migration or when none is known.
   */
  private async about(playerId: string) {
    try {
      const { rows: found } = await db.rawQuery(
        `SELECT first_name, last_name, nationality, to_char(birthday, 'YYYY-MM-DD') AS birthday
         FROM pro_player WHERE id = ?`,
        [playerId]
      )
      const r = found[0]
      const about = {
        firstName: (r?.first_name as string | null) || null,
        lastName: (r?.last_name as string | null) || null,
        nationality: (r?.nationality as string | null) || null,
        birthday: (r?.birthday as string | null) || null,
      }
      return Object.values(about).some(Boolean) ? about : null
    } catch {
      return null
    }
  }

  /** Each PUUID's newest stored Riot ID (`name#tag`); none on a failure. */
  private async currentRiotIds(puuids: string[]) {
    const ids = puuids.filter(Boolean)
    if (!ids.length) return new Map<string, string>()
    const found = await rows(
      `SELECT puuid, argMax((riot_id_game_name, riot_id_tag_line), game_start_ms)
       FROM participants WHERE puuid IN {ids:Array(String)} AND riot_id_game_name != ''
       GROUP BY puuid`,
      { ids }
    ).catch(() => [])
    return new Map(
      found.map(([puuid, id]) => {
        const [name, tag] = (id as unknown[]).map(String)
        return [String(puuid), `${name}#${tag}`]
      })
    )
  }

  /**
   * The pro player behind each of some PUUIDs, by PUUID: the PUUIDs our keys resolved or linked
   * for pro accounts (`pro_puuids`), else the pro account with the Riot ID the PUUID's newest
   * stored game carries. A Riot ID is one Riot account on every server, so a pro who moved to a
   * server pro data does not list, whose games another key stored, is still found.
   */
  private async prosOf(puuids: string[]) {
    const ids = [...new Set(puuids.filter((p) => p && p !== 'BOT'))]
    if (!ids.length) return new Map<string, string>()
    const found = await rows(
      `SELECT puuid, toString(any(player_id)) FROM pro_puuids FINAL
       WHERE puuid IN {ids:Array(String)} GROUP BY puuid`,
      { ids }
    )
    const out = new Map(found.map(([puuid, player]) => [String(puuid), String(player)]))
    const rest = ids.filter((id) => !out.has(id))
    const named = [...(await this.currentRiotIds(rest))].flatMap(([puuid, id]) => {
      const at = id.lastIndexOf('#')
      return at > 0 ? [{ puuid, gameName: id.slice(0, at), tagLine: id.slice(at + 1) }] : []
    })
    if (!named.length) return out
    const { rows: accounts } = await db
      .rawQuery(
        `SELECT DISTINCT ON (q.k) q.k, a.player_id
         FROM unnest(?::text[], ?::text[], ?::text[]) AS q(k, n, t)
         JOIN pro_account a ON a.game_name = q.n::citext AND a.tag_line = q.t::citext
         ORDER BY q.k, a.updated_at DESC`,
        [named.map((n) => n.puuid), named.map((n) => n.gameName), named.map((n) => n.tagLine)]
      )
      .catch((error: unknown) => {
        logger.warn({ err: error }, 'pro accounts by Riot ID unavailable')
        return { rows: [] as { k: string; player_id: string }[] }
      })
    for (const r of accounts as { k: string; player_id: string }[])
      out.set(r.k, String(r.player_id))
    return out
  }

  /** Tags of players by id. */
  private async tags(ids: string[]) {
    const out = new Map<string, ProTag>()
    if (!ids.length) return out
    const { rows: found } = await db.rawQuery(
      `SELECT p.id, p.slug, p.name, p.role, p.country, ct.* FROM pro_player p ${CURRENT_TEAM}
       WHERE p.id = ANY(?)`,
      [ids]
    )
    for (const r of found) out.set(r.id, tagOf(r))
    return out
  }

  /**
   * Ranked games of some PUUIDs from ClickHouse, newest first; the `detail` newest also with
   * their length and lane opponent (the games a page lists; the rest only add up).
   *
   * Two reads: the players' own rows (their slice of the primary key), then the listed games'
   * lengths and lane pairs by match id. Reading the pairs of every game, as one query did,
   * cost most of the pro pages' ClickHouse time.
   */
  private async readGames(opts: {
    /** Whose games: these PUUIDs, or every pro's (`pro_games`, ClickHouse migration 0017). */
    puuids?: string[]
    pros?: boolean
    since: number
    limit: number
    champion?: number
    position?: string
    /** The pro account's Riot ID of a PUUID, for a game stored without one. */
    account: (puuid: string) => string
    detail?: number
  }): Promise<ProGame[]> {
    if (!opts.pros && !opts.puuids?.length) return []
    // Every pro's games are kept apart by champion (`pro_games`, solo queue only); a few
    // players' are their slice of `participants`, which is sorted by PUUID.
    const where = [
      ...(opts.pros ? [] : [`queue_id = ${RANKED_SOLO}`, 'puuid IN {puuids:Array(String)}']),
      PRO_PLATFORMS_SQL,
      'game_start_ms >= {since:UInt64}',
      ...(opts.champion ? ['champion_id = {champion:UInt16}'] : []),
      ...(opts.position ? ['team_position = {position:String}'] : []),
    ]
    const found = await rows(
      `SELECT match_id, puuid, platform, game_start_ms, champion_id, team_position, team_id, win,
              kills, deaths, assists, total_cs, item0, item1, item2, item3, item4, item5,
              spell1, spell2, keystone, secondary_style, skill_order,
              riot_id_game_name, riot_id_tag_line
       FROM ${opts.pros ? 'pro_games' : 'participants'}
       WHERE ${where.join(' AND ')}
       ORDER BY game_start_ms DESC, match_id DESC
       LIMIT 1 BY match_id
       LIMIT {limit:UInt32}`,
      {
        puuids: opts.puuids,
        since: opts.since,
        limit: opts.limit,
        champion: opts.champion,
        position: opts.position,
      }
    )
    const games: (ProGame & { teamId: number })[] = found.map((r) => {
      const [matchId, puuid, platform, start, champion, position, team, win, k, d, a, cs] = r
      const items = r.slice(12, 18).map(Number)
      const [s1, s2, keystone, secondary] = r.slice(18, 22).map(Number)
      const skills = (r[22] as unknown[] | null) ?? []
      const name = String(r[23] ?? '')
      const tag = String(r[24] ?? '')
      return {
        matchId: String(matchId),
        account: name && tag ? `${name}#${tag}` : opts.account(String(puuid)) || '',
        puuid: String(puuid),
        platform: String(platform),
        startMs: Number(start),
        champion: Number(champion),
        position: String(position),
        teamId: Number(team),
        win: Number(win) === 1,
        kills: Number(k),
        deaths: Number(d),
        assists: Number(a),
        cs: Number(cs),
        items,
        spells: [s1, s2] as [number, number],
        keystone,
        secondaryStyle: secondary,
        durationSec: 0,
        opponent: null,
        opponentPuuid: '',
        opponentName: '',
        skillOrder: skills.slice(0, 18).map(Number),
      }
    })
    const listed = games.slice(0, opts.detail ?? games.length)
    if (listed.length) {
      const ids = listed.map((g) => g.matchId)
      const [lengths, sides] = await Promise.all([
        rows(LISTED_LENGTHS_SQL, { ids }),
        rows(LISTED_SIDES_SQL, { ids }),
      ])
      const lengthOf = new Map(lengths.map(([id, sec]) => [String(id), Number(sec)]))
      const sidesOf = new Map<string, unknown[][]>()
      for (const row of sides) {
        if (!row[1]) continue
        const key = `${row[0]}:${row[1]}`
        const list = sidesOf.get(key) ?? []
        list.push(row)
        sidesOf.set(key, list)
      }
      for (const g of listed) {
        g.durationSec = lengthOf.get(g.matchId) || 0
        const opp = (sidesOf.get(`${g.matchId}:${g.position}`) ?? []).find(
          (row) => Number(row[2]) !== g.teamId
        )
        if (opp && Number(opp[3])) {
          g.opponent = Number(opp[3])
          g.opponentPuuid = String(opp[4] ?? '')
          g.opponentName = String(opp[5] ?? '')
        }
      }
    }
    return games.map(({ teamId: _, ...g }) => g)
  }
}

/**
 * The pro's own line in a stored match: the one under the game's Riot ID (`readGames` gives
 * each game the Riot ID it was played under, which follows renames), else their champion on
 * their side (ClickHouse sends `win` as 0 or 1).
 */
export function ownLine<
  P extends { gameName?: string; tagLine?: string; championId: number; win: unknown },
>(
  match: { participants: P[] },
  game: Pick<ProGame, 'account' | 'champion' | 'win'>
): P | undefined {
  const at = game.account.lastIndexOf('#')
  const name = (at > 0 ? game.account.slice(0, at) : game.account).toLowerCase()
  const tag = (at > 0 ? game.account.slice(at + 1) : '').toLowerCase()
  return (
    match.participants.find(
      (p) => p.gameName?.toLowerCase() === name && p.tagLine?.toLowerCase() === tag
    ) ??
    match.participants.find(
      (p) => p.championId === game.champion && Number(p.win) === Number(game.win)
    )
  )
}

/** What a page shows of a game: no account identifier of the lane opponent, no skill order. */
function publicGame(g: ProGame): ProGame {
  const { opponentPuuid, skillOrder, puuid, ...rest } = g
  return rest
}

/** Which item ids are boots and which are finished items, on the newest patch. */
export async function itemKinds() {
  const patch = await latestPatch()
  const kinds = patch ? await buildStatsService.kinds(patch).catch(() => null) : null
  return { legendary: new Set(kinds?.legendary ?? []), boots: new Set(kinds?.boots ?? []) }
}

/** A pro's build on one champion, from their own games of the last 30 days. */
export interface ProBuild {
  champion: number
  games: number
  wins: number
  kda: number
  /** The boots they buy most, or null. */
  boots: number | null
  /** Their three most bought finished items, most bought first, and the games holding all of them. */
  core: number[]
  coreGames: number
  keystone: number | null
  secondaryStyle: number | null
  spells: [number, number] | null
  /** The order they max Q, W and E (`['Q', 'W', 'E']`), when their games have a skill order. */
  max: string[]
  /** Their last games on it, newest first (true for a win). */
  form: boolean[]
}

const top = <K>(counts: Map<K, number>): K | null => {
  let best: K | null = null
  let n = 0
  for (const [k, c] of counts) if (c > n) [best, n] = [k, c]
  return best
}
const bump = <K>(m: Map<K, number>, k: K) => m.set(k, (m.get(k) ?? 0) + 1)

/** The order Q, W and E reach five points in one game's skill order (1 Q, 2 W, 3 E, 4 R). */
export function maxOrder(order: number[]): string[] {
  const points = [0, 0, 0, 0, 0]
  const done: string[] = []
  for (const k of order) {
    if (k < 1 || k > 3) continue
    points[k]++
    if (points[k] === 5) done.push(['', 'Q', 'W', 'E'][k])
  }
  for (const k of [1, 2, 3])
    if (!done.includes(['', 'Q', 'W', 'E'][k])) done.push(['', 'Q', 'W', 'E'][k])
  return order.length >= 13 ? done : []
}

/** A pro's builds on their most played champions. */
export function buildsOf(
  games: Pick<
    ProGame,
    'champion' | 'items' | 'keystone' | 'secondaryStyle' | 'spells' | 'skillOrder' | 'win'
  >[],
  kinds: { legendary: Set<number>; boots: Set<number> },
  champions: { champion: number; games: number; wins: number; kda: number }[]
): ProBuild[] {
  return champions.map((c) => {
    const mine = games.filter((g) => g.champion === c.champion)
    const items = new Map<number, number>()
    const boots = new Map<number, number>()
    const keystones = new Map<number, number>()
    const spells = new Map<string, number>()
    const orders = new Map<string, number>()
    for (const g of mine) {
      for (const id of new Set(g.items)) {
        if (kinds.boots.has(id)) bump(boots, id)
        else if (!kinds.legendary.size || kinds.legendary.has(id)) bump(items, id)
      }
      if (g.keystone) bump(keystones, g.keystone)
      if (g.spells[0] && g.spells[1]) bump(spells, [...g.spells].sort((a, b) => a - b).join(','))
      const max = maxOrder(g.skillOrder ?? [])
      if (max.length) bump(orders, max.join(','))
    }
    const core = [...items]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id]) => id)
    const keystone = top(keystones)
    const secondary = new Map<number, number>()
    for (const g of mine)
      if (g.keystone === keystone && g.secondaryStyle) bump(secondary, g.secondaryStyle)
    const pair = top(spells)
    const order = top(orders)
    return {
      champion: c.champion,
      games: c.games,
      wins: c.wins,
      kda: c.kda,
      boots: top(boots),
      core,
      coreGames: core.length
        ? mine.filter((g) => core.every((id) => g.items.includes(id))).length
        : 0,
      keystone,
      secondaryStyle: top(secondary),
      spells: pair ? (pair.split(',').map(Number) as [number, number]) : null,
      max: order ? order.split(',') : [],
      form: mine.slice(0, 10).map((g) => g.win),
    }
  })
}

/** Each player's most played champions in a team's games (`pro.slug` → champions). */
function poolsOf(games: ProGame[]) {
  const by = new Map<string, Map<number, { games: number; wins: number }>>()
  for (const g of games) {
    if (!g.pro) continue
    const m = by.get(g.pro.slug) ?? new Map()
    const c = m.get(g.champion) ?? { games: 0, wins: 0 }
    c.games++
    c.wins += g.win ? 1 : 0
    m.set(g.champion, c)
    by.set(g.pro.slug, m)
  }
  const out: Record<string, { champion: number; games: number; wins: number }[]> = {}
  for (const [slug, m] of by) {
    out[slug] = [...m]
      .map(([champion, c]) => ({ champion, ...c }))
      .sort((a, b) => b.games - a.games)
      .slice(0, 6)
  }
  return out
}

function emptySummary() {
  return {
    record: { games: 0, wins: 0, kills: 0, deaths: 0, assists: 0 },
    champions: [] as { champion: number; games: number; wins: number; kda: number }[],
    roles: [] as { position: string; games: number }[],
    items: [] as { item: number; games: number; wins: number }[],
  }
}

/** What a set of games adds up to: the record, champions, roles and finished items. */
async function summarizeGames(games: ProGame[]) {
  const out = emptySummary()
  if (!games.length) return out
  const patch = await latestPatch()
  const kinds = patch ? await buildStatsService.kinds(patch).catch(() => null) : null
  const finished = new Set([...(kinds?.legendary ?? []), ...(kinds?.boots ?? [])])

  const champions = new Map<
    number,
    { games: number; wins: number; k: number; d: number; a: number }
  >()
  const roles = new Map<string, number>()
  const items = new Map<number, { games: number; wins: number }>()
  for (const g of games) {
    out.record.games++
    out.record.wins += g.win ? 1 : 0
    out.record.kills += g.kills
    out.record.deaths += g.deaths
    out.record.assists += g.assists
    const c = champions.get(g.champion) ?? { games: 0, wins: 0, k: 0, d: 0, a: 0 }
    c.games++
    c.wins += g.win ? 1 : 0
    c.k += g.kills
    c.d += g.deaths
    c.a += g.assists
    champions.set(g.champion, c)
    if (g.position) roles.set(g.position, (roles.get(g.position) ?? 0) + 1)
    for (const id of new Set(g.items)) {
      if (!id || (finished.size && !finished.has(id))) continue
      const it = items.get(id) ?? { games: 0, wins: 0 }
      it.games++
      it.wins += g.win ? 1 : 0
      items.set(id, it)
    }
  }
  out.champions = [...champions]
    .map(([champion, c]) => ({
      champion,
      games: c.games,
      wins: c.wins,
      kda: Math.round(((c.k + c.a) / Math.max(c.d, 1)) * 100) / 100,
    }))
    .sort((a, b) => b.games - a.games)
  out.roles = [...roles]
    .map(([position, n]) => ({ position, games: n }))
    .sort((a, b) => b.games - a.games)
  out.items = [...items]
    .map(([item, i]) => ({ item, games: i.games, wins: i.wins }))
    .sort((a, b) => b.games - a.games)
    .slice(0, 12)
  return out
}

export default new ProService()

/** A page answer that must not be kept: served once, read again on the next visit. */
class Unkept<T> extends Error {
  constructor(public value: T) {
    super('answer not kept')
  }
}

/** `value`, or, when part of it failed to load, an `Unkept` thrown past the page cache. */
function keptUnless<T>(failed: boolean, value: T): T {
  if (failed) throw new Unkept(value)
  return value
}

/** A cached page, or the one an `Unkept` carries past the cache; any other error goes on. */
async function served<T>(page: Promise<T>): Promise<T> {
  try {
    return await page
  } catch (error) {
    if (error instanceof Unkept) return error.value as T
    throw error
  }
}
