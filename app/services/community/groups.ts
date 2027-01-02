import db from '@adonisjs/lucid/services/db'
import cache from '@adonisjs/cache/services/main'
import logger from '@adonisjs/core/services/logger'
import type { MatchSummary } from '@invadelol/ui/logic'
import Summoner from '#models/summoner'
import summonerService from '#services/summoner_service'
import matchService from '#services/matches_service'
import riotApiService from '#services/riot/api'
import resolveService from '#services/desktop/resolve_service'
import moderation from '#services/moderation/moderation'
import communityPeople from '#services/community/people'
import communityGames from '#services/community/games'
import groupPosts from '#services/community/group_posts'
import groupDiscord from '#services/community/group_discord'
import groupChallenges from '#services/community/group_challenges'
import { challengePreview } from '#services/community/challenge_messages'
import encryption from '@adonisjs/core/services/encryption'
import {
  botMessage,
  dayMessage,
  helloMessage,
  postLocale,
  recapMessage,
  testMessage,
  withPage,
  webhookOf,
} from '#services/community/discord_webhooks'
import {
  buildRecap,
  lpGains,
  RECAP_DAYS,
  RECAP_ZONE,
  zoneOf,
  type GroupRecap,
  type RankSnapshot,
} from '#services/community/group_recap'
import { AccountError } from '#services/accounts/errors'
import { translateRiotError, riotErrorStatus } from '#utils/riot_errors'
import { UUID } from '#services/social/cards'
import { SEASON_START_MS } from '#config/constants'
import { latestPatch, patchStart } from '#services/ranked_games_service'
import { titlesOf } from '#services/community/group_titles'
import { LP_DAYS, membersOf, rhythmOf } from '#services/community/group_stats'
import {
  BOARD_LAST,
  boardEvents,
  boardMembers,
  boardSince,
  eveningBefore,
  type BoardPeriod,
} from '#services/community/group_board'
import { buildDay, type GroupDay } from '#services/community/group_day'
import { plainQuery } from '#services/community/sql'
import { groupInsider } from '#services/community/privacy'
import type { Person } from '#services/community/types'

/**
 * Groups (docs/desktop-sync.md §15.7): a person names a group and adds League accounts to it by
 * Riot ID, their friends' (who need no Invade account). Whoever may see it gets its ranking (each
 * member's Solo/Duo and Flex rank, best first) and the ranked games of all its members together,
 * newest first. A group is `private` (its owner, and anyone who owns one of its accounts) or
 * `public` (anyone). Only its owner renames it, changes who sees it, adds or removes members.
 */

export const GROUP_VISIBILITIES = ['private', 'public'] as const
export type GroupVisibility = (typeof GROUP_VISIBILITIES)[number]
/** A group's colour: a key the apps map to their palette. */
export const GROUP_COLORS = ['blue', 'green', 'red', 'violet', 'amber', 'grey'] as const
export type GroupColor = (typeof GROUP_COLORS)[number]
/** The highest profile icon id a crest may be. */
const MAX_CREST = 100_000

/** Groups one person may own. */
export const MAX_GROUPS = 20
/** League accounts in one group. */
export const MAX_MEMBERS = 50
/** Characters in a group's name. */
export const MAX_NAME = 40
/** Games in a page of a group's history. */
export const GAMES_PAGE = 20
/** Ranked Solo/Duo and Flex. */
export const RANKED_QUEUES = [420, 440] as const
/** A member's recent games are asked from Riot again at most this often (a group's page). */
const SYNC_EVERY = '15m'
/** A group's page waits this long at most for its members' ranks to be refreshed. */
const RANKS_WAIT_MS = 4000
/** Public groups listed. */
const PUBLIC_LISTED = 50

export interface GroupRank {
  tier: string
  division: string | null
  lp: number
  wins: number
  losses: number | null
}

export interface GroupFace {
  puuid: string
  name: string
  tag: string
  icon: number
}

export interface GroupMember extends GroupFace {
  solo: GroupRank | null
  flex: GroupRank | null
  /** The Invade account that shows this League account on its profile, if any. */
  person: Person | null
  addedAt: number
}

export interface Group {
  id: string
  name: string
  visibility: GroupVisibility
  /** Its crest, a League profile icon id; null: none chosen. */
  crest: number | null
  color: GroupColor | null
  owner: Person | null
  /** The viewer owns it (may change it). */
  mine: boolean
  members: number
  /** The League accounts it may have. */
  maxMembers: number
  /** Its first members, for a list. */
  faces: GroupFace[]
  at: number
}

/**
 * A group's Discord channel as its owner sees it, through Invade's bot or a webhook (whose
 * address is never sent back).
 */
export interface GroupWebhook {
  /** `bot`: Invade's bot posts in the channel the owner picked (`discord`); else a webhook. */
  via: 'bot' | 'webhook'
  /** Discord no longer knows it (deleted): nothing is posted until another is given. */
  broken: boolean
  since: number
  /** Each ranked game of the members goes there. */
  games: boolean
  /** The hour the day's recap goes (0 to 23), null for none. */
  dayHour: number | null
  /** The weekday the week's recap goes (0 Sunday to 6 Saturday), at 10:00; null for none. */
  weekDay: number | null
  /** The time zone of those hours. */
  timeZone: string
  /** The group's SoloQ challenges go there (§15.12). */
  challenge: boolean
}

/** The hour a new channel's daily recap goes. */
export const DAY_HOUR = 23

/** The time a group's duos are counted over. */
export const DUO_PERIODS = ['week', 'patch', 'season', 'all'] as const
export type DuoPeriod = (typeof DUO_PERIODS)[number]
/** The ranked queues they are counted in. */
export const DUO_QUEUES = { all: [420, 440], solo: [420], flex: [440] } as const
export type DuoQueue = keyof typeof DUO_QUEUES
/** A duo with fewer games than this is listed after the others, whatever its win rate. */
export const DUO_MIN_GAMES = 3

export interface GroupDuo {
  /** The two members' League accounts. */
  players: [string, string]
  games: number
  wins: number
  /** Their last game together (epoch ms). */
  last: number
}

export interface GroupGame {
  matchId: string
  at: number
  queueId: number
  /** The group's members in that game, each with their row and the LP it moved. */
  players: { puuid: string; game: MatchSummary; lp: number | null }[]
}

type Row = Record<string, unknown>

// --- ranking (pure) --------------------------------------------------------------------------

const TIERS = [
  'IRON',
  'BRONZE',
  'SILVER',
  'GOLD',
  'PLATINUM',
  'EMERALD',
  'DIAMOND',
  'MASTER',
  'GRANDMASTER',
  'CHALLENGER',
]
const DIVISIONS = ['IV', 'III', 'II', 'I']

/** A rank as one number, higher is better; -1 unranked. */
export function rankValue(rank: Pick<GroupRank, 'tier' | 'division' | 'lp'> | null) {
  if (!rank) return -1
  const tier = TIERS.indexOf(rank.tier.toUpperCase())
  if (tier < 0) return -1
  // Master and up have no division: their LP alone orders them.
  const division = tier >= 7 ? 0 : Math.max(0, DIVISIONS.indexOf(String(rank.division)))
  return tier * 100_000 + division * 10_000 + Math.max(0, Math.min(9_999, rank.lp))
}

/** The ranking: Solo/Duo first, then Flex breaks ties (and orders the unranked in Solo), then name. */
export function ranking<T extends Pick<GroupMember, 'solo' | 'flex' | 'name'>>(members: T[]): T[] {
  return [...members].sort(
    (a, b) =>
      rankValue(b.solo) - rankValue(a.solo) ||
      rankValue(b.flex) - rankValue(a.flex) ||
      a.name.localeCompare(b.name)
  )
}

/**
 * A page of games from rows of (match, member) newest first: each game once with its members,
 * at most `size` games; `next` is the start of the last one when more may follow.
 */
export function gamesPage(
  rows: { matchId: string; puuid: string; at: number; queueId: number }[],
  size: number,
  more: boolean
) {
  const games: { matchId: string; at: number; queueId: number; puuids: string[] }[] = []
  const byId = new Map<string, (typeof games)[number]>()
  let cut = false
  for (const row of rows) {
    const known = byId.get(row.matchId)
    if (known) {
      if (!known.puuids.includes(row.puuid)) known.puuids.push(row.puuid)
      continue
    }
    if (games.length === size) {
      cut = true
      break
    }
    const game = { matchId: row.matchId, at: row.at, queueId: row.queueId, puuids: [row.puuid] }
    games.push(game)
    byId.set(row.matchId, game)
  }
  const next = (cut || more) && games.length ? games[games.length - 1].at : null
  return { games, next }
}

// --- shapes ----------------------------------------------------------------------------------

function nameOf(value: unknown) {
  if (typeof value !== 'string') throw AccountError.invalid('Give the group a name.')
  const name = value.trim().replace(/\s+/g, ' ')
  if (!name || [...name].length > MAX_NAME) {
    throw AccountError.invalid(`A group's name is 1 to ${MAX_NAME} characters.`)
  }
  return name
}

function visibilityOf(value: unknown): GroupVisibility {
  if (!GROUP_VISIBILITIES.includes(value as GroupVisibility)) {
    throw AccountError.invalid('A group is private or public.')
  }
  return value as GroupVisibility
}

function crestOf(value: unknown): number | null {
  if (value === null) return null
  if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > MAX_CREST) {
    throw AccountError.invalid("A group's crest is a profile icon.")
  }
  return value as number
}

function colorOf(value: unknown): GroupColor | null {
  if (value === null) return null
  if (!GROUP_COLORS.includes(value as GroupColor)) {
    throw AccountError.invalid(`A group's colour is one of ${GROUP_COLORS.join(', ')}.`)
  }
  return value as GroupColor
}

/** A Riot ID's two halves, trimmed: `Name#TAG`. */
function riotIdOf(body: Row) {
  const gameName = typeof body.gameName === 'string' ? body.gameName.trim() : ''
  const tagLine = typeof body.tagLine === 'string' ? body.tagLine.trim().replace(/^#/, '') : ''
  if (
    ![...gameName].length ||
    [...gameName].length > 16 ||
    tagLine.length < 2 ||
    tagLine.length > 5
  ) {
    throw AccountError.invalid('Give a Riot ID: name#tag.')
  }
  if (/[#/\\?]/.test(gameName) || !/^[\p{L}\p{N}]+$/u.test(tagLine)) {
    throw AccountError.invalid('Give a Riot ID: name#tag.')
  }
  return { gameName, tagLine }
}

const notFound = () => AccountError.notFound('This group does not exist, or is not yours to see.')

const toRank = (row: Row | undefined): GroupRank | null =>
  row && typeof row.tier === 'string' && row.tier
    ? {
        tier: row.tier,
        division: typeof row.division === 'string' ? row.division : null,
        lp: Number(row.lp) || 0,
        wins: Number(row.wins) || 0,
        losses: row.losses === null || row.losses === undefined ? null : Number(row.losses),
      }
    : null

/** Stands for a visitor who is not signed in: an account id nobody has. */
export const NOBODY = '00000000-0000-0000-0000-000000000000'

/** SQL: the viewer `:viewer` may see the group `g`. */
const SEES = `(g.visibility = 'public' OR g.owner_id = :viewer::uuid OR EXISTS (
    SELECT 1 FROM invade_group_member sm
    JOIN invade_owned_account so ON so.puuid = sm.puuid AND so.removed_at IS NULL
    WHERE sm.group_id = g.id AND so.user_id = :viewer::uuid))`

/** SQL: neither the viewer nor the group's owner blocked the other. */
const NOT_BLOCKED = `NOT EXISTS (SELECT 1 FROM invade_block gb
    WHERE (gb.user_id = :viewer::uuid AND gb.blocked_id = g.owner_id)
       OR (gb.user_id = g.owner_id AND gb.blocked_id = :viewer::uuid))`

class CommunityGroups {
  /**
   * A member's recent games and ranks, asked from Riot in the background (at most once per
   * `SYNC_EVERY`): a friend without the app has no games stored otherwise. Tests stand it in.
   */
  sync = async (player: Pick<Summoner, 'puuid' | 'platform'>) => {
    await cache.getOrSet({
      key: `community:group-sync:${player.puuid}`,
      ttl: SYNC_EVERY,
      factory: async () => {
        await matchService.update(
          player.puuid,
          riotApiService.platformToRegion(player.platform) as never
        )
        return Date.now()
      },
    })
  }

  /** Riot ID → the stored League account (Riot asked when it is not known). Tests stand it in. */
  find = async (gameName: string, tagLine: string): Promise<Summoner> => {
    try {
      return await summonerService.resolveAndUpsert(`${gameName}-${tagLine}`)
    } catch (error) {
      const translated = translateRiotError(error)
      if (riotErrorStatus(translated) === 404) {
        throw AccountError.notFound('No League account has this Riot ID.')
      }
      throw translated
    }
  }

  /** Each member's ranks, refreshed when stale (shortly waited for). Tests stand it in. */
  refreshRanks = async (players: Summoner[]) => {
    const work = Promise.allSettled(players.map((p) => resolveService.ranks(p)))
    await Promise.race([work, new Promise((resolve) => setTimeout(resolve, RANKS_WAIT_MS))])
  }

  private async summaries(rows: Row[], viewerId: string): Promise<Group[]> {
    if (!rows.length) return []
    const ids = rows.map((r) => String(r.id))
    const [owners, faces] = await Promise.all([
      communityPeople.byIds(
        rows.map((r) => String(r.owner_id)),
        viewerId
      ),
      db.rawQuery(
        `SELECT f.group_id, f.puuid, p.game_name, p.tag_line, p.profile_icon_id FROM (
           SELECT group_id, puuid, added_at,
             row_number() OVER (PARTITION BY group_id ORDER BY added_at, puuid) AS n
           FROM invade_group_member WHERE group_id = ANY(:ids::uuid[])
         ) f JOIN riot_player p ON p.puuid = f.puuid
         WHERE f.n <= 5 ORDER BY f.group_id, f.n`,
        { ids }
      ),
    ])
    const facesOf = new Map<string, GroupFace[]>()
    for (const row of faces.rows as Row[]) {
      const list = facesOf.get(String(row.group_id)) ?? []
      list.push({
        puuid: String(row.puuid),
        name: String(row.game_name),
        tag: String(row.tag_line),
        icon: row.profile_icon_id === null ? 29 : Number(row.profile_icon_id),
      })
      facesOf.set(String(row.group_id), list)
    }
    return rows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      visibility: row.visibility as GroupVisibility,
      crest: row.crest === null || row.crest === undefined ? null : Number(row.crest),
      color: (row.color as GroupColor | null | undefined) ?? null,
      owner: owners.get(String(row.owner_id)) ?? null,
      mine: String(row.owner_id) === viewerId,
      members: Number(row.members) || 0,
      maxMembers: MAX_MEMBERS,
      faces: facesOf.get(String(row.id)) ?? [],
      at: new Date(row.created_at as string).getTime(),
    }))
  }

  private groupsSql(where: string, limit: number) {
    return `SELECT g.id, g.owner_id, g.name, g.visibility, g.crest, g.color, g.created_at,
        (SELECT count(*) FROM invade_group_member c WHERE c.group_id = g.id) AS members
      FROM invade_group g JOIN invade_user u ON u.id = g.owner_id
      WHERE ${where} AND ${NOT_BLOCKED}
      ORDER BY g.created_at DESC, g.id DESC LIMIT ${limit}`
  }

  /**
   * The viewer's groups (theirs, and the private ones they are in), and the public ones of
   * others, newest first.
   */
  async list(viewerId: string) {
    const visible = await moderation.visibility()
    const [mine, open] = await Promise.all([
      db.rawQuery(
        this.groupsSql(
          `(g.owner_id = :viewer::uuid OR EXISTS (
             SELECT 1 FROM invade_group_member sm
             JOIN invade_owned_account so ON so.puuid = sm.puuid AND so.removed_at IS NULL
             WHERE sm.group_id = g.id AND so.user_id = :viewer::uuid))
           AND (g.owner_id = :viewer::uuid OR ${visible.person('u.id')})`,
          MAX_GROUPS * 5
        ),
        { viewer: viewerId }
      ),
      db.rawQuery(
        this.groupsSql(
          `g.visibility = 'public' AND g.owner_id <> :viewer::uuid AND ${visible.person('u.id')}
           AND NOT EXISTS (SELECT 1 FROM invade_group_member sm
             JOIN invade_owned_account so ON so.puuid = sm.puuid AND so.removed_at IS NULL
             WHERE sm.group_id = g.id AND so.user_id = :viewer::uuid)`,
          PUBLIC_LISTED
        ),
        { viewer: viewerId }
      ),
    ])
    const [a, b] = await Promise.all([
      this.summaries(mine.rows, viewerId),
      this.summaries(open.rows, viewerId),
    ])
    return { mine: a, public: b }
  }

  /** One group's row, when the viewer may see it (else 404). */
  private async row(groupId: string, viewerId: string): Promise<Row> {
    if (!UUID.test(groupId)) throw notFound()
    const visible = await moderation.visibility()
    const result = await db.rawQuery(
      this.groupsSql(
        `g.id = :id::uuid AND ${SEES} AND (g.owner_id = :viewer::uuid OR ${visible.person('u.id')})`,
        1
      ),
      { id: groupId, viewer: viewerId }
    )
    const row = result.rows[0] as Row | undefined
    if (!row) throw notFound()
    return row
  }

  /** One group the viewer owns (else 404, as for a group they cannot see). */
  private async owned(groupId: string, viewerId: string) {
    const row = await this.row(groupId, viewerId)
    if (String(row.owner_id) !== viewerId) throw notFound()
    return row
  }

  private async members(groupId: string, viewerId: string): Promise<GroupMember[]> {
    const result = await db.rawQuery(
      `SELECT gm.puuid, gm.added_at, p.game_name, p.tag_line, p.profile_icon_id,
         (SELECT oa.user_id FROM invade_owned_account oa
          WHERE oa.puuid = gm.puuid AND oa.shown AND oa.removed_at IS NULL LIMIT 1) AS person_id
       FROM invade_group_member gm JOIN riot_player p ON p.puuid = gm.puuid
       WHERE gm.group_id = :id::uuid
       ORDER BY gm.added_at, gm.puuid`,
      { id: groupId }
    )
    const rows = result.rows as Row[]
    if (!rows.length) return []
    const puuids = rows.map((r) => String(r.puuid))
    const [ranks, people] = await Promise.all([
      db.rawQuery(
        `SELECT DISTINCT ON (puuid, queue_type) puuid, queue_type, tier, division,
           league_points AS lp, wins, losses
         FROM riot_rank WHERE puuid = ANY(:puuids::text[])
           AND queue_type IN ('RANKED_SOLO_5x5', 'RANKED_FLEX_SR')
         ORDER BY puuid, queue_type, fetched_at DESC`,
        { puuids }
      ),
      communityPeople.byIds(
        rows.flatMap((r) => (r.person_id ? [String(r.person_id)] : [])),
        viewerId
      ),
    ])
    const rankOf = new Map<string, Row>()
    for (const r of ranks.rows as Row[]) rankOf.set(`${r.puuid}:${r.queue_type}`, r)
    return ranking(
      rows.map((row) => {
        const puuid = String(row.puuid)
        return {
          puuid,
          name: String(row.game_name),
          tag: String(row.tag_line),
          icon: row.profile_icon_id === null ? 29 : Number(row.profile_icon_id),
          solo: toRank(rankOf.get(`${puuid}:RANKED_SOLO_5x5`)),
          flex: toRank(rankOf.get(`${puuid}:RANKED_FLEX_SR`)),
          person: row.person_id ? (people.get(String(row.person_id)) ?? null) : null,
          addedAt: new Date(row.added_at as string).getTime(),
        }
      })
    )
  }

  /**
   * A group with its ranking. Stale ranks are refreshed first (waited for a few seconds at
   * most), and the members' recent games are asked from Riot in the background.
   */
  async show(groupId: string, viewerId: string) {
    const row = await this.row(groupId, viewerId)
    const players = await Summoner.query().whereIn(
      'puuid',
      db.from('invade_group_member').where('group_id', groupId).select('puuid')
    )
    await this.refreshRanks(players)
    for (const player of players) {
      this.sync(player).catch((error) =>
        logger.warn({ err: error, puuid: player.puuid }, 'group member sync failed')
      )
    }
    const [group] = await this.summaries([row], viewerId)
    return {
      ...group,
      ranking: await this.members(groupId, viewerId),
      // Its owner, or someone who owns one of its accounts: they read and write its feed.
      insider: await this.insider(groupId, viewerId),
      // Only its owner learns whether it has one.
      ...(group.mine
        ? {
            webhook: await this.webhookOf(groupId),
            discord: await groupDiscord.stateOf(groupId),
          }
        : {}),
    }
  }

  /**
   * A group for its page on the site (docs/desktop-sync.md §15.13): who may see it is `show`'s
   * rule (`NOBODY`: signed out), read from what core stores only. Nothing is asked of Riot, and
   * nothing is told of its owner or its channel but the Discord server's name.
   */
  async page(groupId: string, viewerId: string) {
    const row = await this.row(groupId, viewerId)
    const [members, insider, stored] = await Promise.all([
      this.members(groupId, viewerId),
      this.insider(groupId, viewerId),
      db
        .from('invade_group')
        .where('id', groupId)
        .select('discord_guild_name', 'webhook_broken_at', 'webhook_tz')
        .first(),
    ])
    return {
      id: String(row.id),
      name: String(row.name),
      visibility: row.visibility as GroupVisibility,
      crest: row.crest === null || row.crest === undefined ? null : Number(row.crest),
      color: (row.color as GroupColor | null | undefined) ?? null,
      mine: String(row.owner_id) === viewerId,
      insider,
      server:
        stored?.discord_guild_name && !stored.webhook_broken_at
          ? String(stored.discord_guild_name)
          : null,
      timeZone: zoneOf(stored?.webhook_tz) ?? RECAP_ZONE,
      members,
    }
  }

  /** The viewer reads and writes the group's feed (docs/desktop-sync.md §15.8). */
  private async insider(groupId: string, viewerId: string) {
    const result = await plainQuery(`SELECT ${groupInsider(':group::uuid')} AS insider`, {
      group: groupId,
      viewer: viewerId,
    })
    return Boolean(result.rows[0]?.insider)
  }

  private async webhookOf(groupId: string): Promise<GroupWebhook | null> {
    const row = await db
      .from('invade_group')
      .where('id', groupId)
      .select(
        'webhook_encrypted',
        'discord_channel_id',
        'webhook_since',
        'webhook_broken_at',
        'webhook_games',
        'webhook_day_hour',
        'webhook_week_day',
        'webhook_tz',
        'webhook_challenge'
      )
      .first()
    if (!row?.webhook_encrypted && !row?.discord_channel_id) return null
    return {
      via: row.discord_channel_id ? 'bot' : 'webhook',
      broken: Boolean(row.webhook_broken_at),
      since: new Date(row.webhook_since).getTime(),
      games: row.webhook_games !== false,
      dayHour: row.webhook_day_hour === null ? null : Number(row.webhook_day_hour),
      weekDay: row.webhook_week_day === null ? null : Number(row.webhook_week_day),
      timeZone: zoneOf(row.webhook_tz) ?? RECAP_ZONE,
      challenge: row.webhook_challenge !== false,
    }
  }

  /**
   * The owner gives the group a Discord webhook (replacing any): a test message goes to it at
   * once, and from now on each ranked game of the members is posted there. `locale`: the
   * language of the posts (the app's), `timeZone` the one of the recaps' hours (the app's). A
   * first channel also gets the day's recap at `DAY_HOUR`; a replaced one keeps its choices.
   */
  async setWebhook(groupId: string, viewerId: string, body: Row) {
    const row = await this.owned(groupId, viewerId)
    const before = await db
      .from('invade_group')
      .where('id', groupId)
      .select('webhook_encrypted', 'discord_channel_id')
      .first()
    const url = webhookOf(body.url)
    if (!url) throw AccountError.invalid('This is not a Discord webhook address.')
    const locale = postLocale(body.locale)
    const sent = await groupPosts.deliver(url, testMessage(String(row.name), locale))
    if (!sent.ok && sent.gone) throw AccountError.invalid('Discord does not know this webhook.')
    await db
      .from('invade_group')
      .where('id', groupId)
      .update({
        webhook_encrypted: encryption.encrypt(url),
        discord_channel_id: null,
        discord_channel_name: null,
        webhook_since: new Date(),
        webhook_locale: locale,
        webhook_broken_at: null,
        ...(zoneOf(body.timeZone) ? { webhook_tz: zoneOf(body.timeZone) } : {}),
        ...(before?.webhook_encrypted || before?.discord_channel_id
          ? {}
          : { webhook_games: true, webhook_day_hour: DAY_HOUR, webhook_week_day: 1 }),
        updated_at: new Date(),
      })
    return this.show(groupId, viewerId)
  }

  /**
   * The owner chooses what the channel gets: `games` (each ranked game), `dayHour` (the day's
   * recap, 0 to 23, null for none), `weekDay` (the week's, 0 Sunday to 6 Saturday, null for none),
   * `timeZone` (of those hours), `challenge` (its SoloQ challenges). Only the keys given change. A new hour or day counts from now:
   * no recap goes at once for a time already past.
   */
  async setPosts(groupId: string, viewerId: string, body: Row) {
    await this.owned(groupId, viewerId)
    const stored = await db
      .from('invade_group')
      .where('id', groupId)
      .select('webhook_encrypted', 'discord_channel_id', 'webhook_day_hour', 'webhook_week_day')
      .first()
    if (!stored?.webhook_encrypted && !stored?.discord_channel_id)
      throw AccountError.notFound('This group has no Discord channel.')
    const changes: Row = {}
    const wrong = () => AccountError.invalid('These Discord settings are not valid.')
    const whole = (value: unknown, max: number) =>
      value === null
        ? null
        : Number.isInteger(value) && Number(value) >= 0 && Number(value) <= max
          ? Number(value)
          : undefined
    if ('games' in body) {
      if (typeof body.games !== 'boolean') throw wrong()
      changes.webhook_games = body.games
    }
    if ('challenge' in body) {
      if (typeof body.challenge !== 'boolean') throw wrong()
      changes.webhook_challenge = body.challenge
    }
    if ('dayHour' in body) {
      const hour = whole(body.dayHour, 23)
      if (hour === undefined) throw wrong()
      changes.webhook_day_hour = hour
      if (hour !== stored.webhook_day_hour) changes.webhook_day_at = new Date()
    }
    if ('weekDay' in body) {
      const day = whole(body.weekDay, 6)
      if (day === undefined) throw wrong()
      changes.webhook_week_day = day
      if (day !== stored.webhook_week_day) changes.webhook_recap_at = new Date()
    }
    if ('timeZone' in body) {
      const zone = zoneOf(body.timeZone)
      if (!zone) throw wrong()
      changes.webhook_tz = zone
    }
    if (Object.keys(changes).length) {
      await db
        .from('invade_group')
        .where('id', groupId)
        .update({ ...changes, updated_at: new Date() })
    }
    return this.show(groupId, viewerId)
  }

  /** Nothing more goes to Discord: the webhook, and the bot's server and channel, dropped. */
  async clearWebhook(groupId: string, viewerId: string) {
    await this.owned(groupId, viewerId)
    await db.from('invade_group').where('id', groupId).update({
      webhook_encrypted: null,
      discord_guild_id: null,
      discord_guild_name: null,
      discord_channel_id: null,
      discord_channel_name: null,
      webhook_since: null,
      webhook_locale: null,
      webhook_broken_at: null,
      updated_at: new Date(),
    })
    return this.show(groupId, viewerId)
  }

  /** The owner sends a test message to the group's channel; the group back (broken if it is). */
  async testWebhook(groupId: string, viewerId: string) {
    const row = await this.owned(groupId, viewerId)
    const stored = await db
      .from('invade_group')
      .where('id', groupId)
      .select('webhook_encrypted', 'discord_channel_id', 'webhook_locale')
      .first()
    const channel = groupPosts.channelOf(stored)
    if (!channel) throw AccountError.notFound('This group has no Discord channel.')
    const sent = await groupPosts.send(
      channel,
      testMessage(String(row.name), postLocale(stored?.webhook_locale))
    )
    if (!sent.ok && sent.gone) {
      await db.from('invade_group').where('id', groupId).update({ webhook_broken_at: new Date() })
    } else if (!sent.ok) {
      // Discord asks to wait, or could not be reached: the app says to try again.
      throw AccountError.upstreamBusy('Discord is busy, try again in a minute.')
    } else {
      await db.from('invade_group').where('id', groupId).update({ webhook_broken_at: null })
    }
    return this.show(groupId, viewerId)
  }

  async create(viewerId: string, body: Row) {
    const name = nameOf(body.name)
    const visibility = body.visibility === undefined ? 'private' : visibilityOf(body.visibility)
    const crest = body.crest === undefined ? null : crestOf(body.crest)
    const color = body.color === undefined ? null : colorOf(body.color)
    const id = await db.transaction(async (trx) => {
      // One at a time per person, so the limit holds under a double click.
      await trx.rawQuery('SELECT pg_advisory_xact_lock(hashtext(:key))', {
        key: `invade_group:${viewerId}`,
      })
      const count = await trx.from('invade_group').where('owner_id', viewerId).count('* as n')
      if (Number(count[0].n) >= MAX_GROUPS) {
        throw AccountError.limit(`You can have ${MAX_GROUPS} groups at most.`)
      }
      const [created] = await trx
        .table('invade_group')
        .insert({ owner_id: viewerId, name, visibility, crest, color })
        .returning('id')
      return String(created.id ?? created)
    })
    return this.show(id, viewerId)
  }

  async update(groupId: string, viewerId: string, body: Row) {
    await this.owned(groupId, viewerId)
    const changes: Row = {}
    if (body.name !== undefined) changes.name = nameOf(body.name)
    if (body.visibility !== undefined) changes.visibility = visibilityOf(body.visibility)
    if (body.crest !== undefined) changes.crest = crestOf(body.crest)
    if (body.color !== undefined) changes.color = colorOf(body.color)
    if (Object.keys(changes).length) {
      await db
        .from('invade_group')
        .where('id', groupId)
        .update({ ...changes, updated_at: new Date() })
    }
    return this.show(groupId, viewerId)
  }

  async remove(groupId: string, viewerId: string) {
    await this.owned(groupId, viewerId)
    await db.from('invade_group').where('id', groupId).delete()
  }

  /** Adds a League account by Riot ID; the group back. Adding one already in it changes nothing. */
  async addMember(groupId: string, viewerId: string, body: Row) {
    const { gameName, tagLine } = riotIdOf(body)
    await this.owned(groupId, viewerId)
    const player = await this.find(gameName, tagLine)
    await db.transaction(async (trx) => {
      await trx.rawQuery('SELECT pg_advisory_xact_lock(hashtext(:key))', {
        key: `invade_group_member:${groupId}`,
      })
      const count = await trx.from('invade_group_member').where('group_id', groupId).count('* as n')
      const already = await trx
        .from('invade_group_member')
        .where({ group_id: groupId, puuid: player.puuid })
        .first()
      if (already) return
      if (Number(count[0].n) >= MAX_MEMBERS) {
        throw AccountError.limit(`A group has ${MAX_MEMBERS} members at most.`)
      }
      await trx.table('invade_group_member').insert({ group_id: groupId, puuid: player.puuid })
    })
    return this.show(groupId, viewerId)
  }

  async removeMember(groupId: string, viewerId: string, puuid: string) {
    await this.owned(groupId, viewerId)
    await db.from('invade_group_member').where({ group_id: groupId, puuid }).delete()
    return this.show(groupId, viewerId)
  }

  /** The ranked games of all the group's members, newest first, `GAMES_PAGE` a page. */
  /**
   * The ranked games of the group's members together, newest first, 20 a page; with `player` (one
   * of the members), only the games that member played, still with the other members in them.
   */
  /**
   * A group's stats over a period (§15.9): its duos and its members' titles. The duos: each pair
   * of members who played ranked games on the same side, with how many they won,
   * over a period (the last 7 days, the current patch, the season, all the games core stores),
   * best win rate first (pairs with fewer than `DUO_MIN_GAMES` games last). Read from the games
   * core stores: `stored` says how many of the members' games that is, `oldest` since when.
   * `offset`: the viewer's minutes from UTC, for the night owl's hours.
   */
  async stats(groupId: string, viewerId: string, period: DuoPeriod, queue: DuoQueue, offset = 0) {
    await this.row(groupId, viewerId)
    const members = await db.from('invade_group_member').where('group_id', groupId).select('puuid')
    const puuids = members.map((m) => String(m.puuid))
    const since = await this.periodStart(period)
    const [found, forms, games] = await Promise.all([
      communityGames.duosOf(puuids, DUO_QUEUES[queue], since),
      communityGames.formOf(puuids, DUO_QUEUES[queue], since, offset),
      communityGames.gamesOf(puuids, DUO_QUEUES[queue], since),
    ])
    const lpFrom = Date.now() - LP_DAYS * 86_400_000
    const lp = await communityGames.lpOf(
      games.filter((g) => g.queueId === 420 && g.at >= lpFrom).slice(0, 2000)
    )
    const rate = (d: { games: number; wins: number }) => d.wins / Math.max(1, d.games)
    const duos: GroupDuo[] = found.duos
      .map((d) => ({
        players: [d.a, d.b] as [string, string],
        games: d.games,
        wins: d.wins,
        last: d.last,
      }))
      .sort(
        (x, y) =>
          Number(y.games >= DUO_MIN_GAMES) - Number(x.games >= DUO_MIN_GAMES) ||
          rate(y) - rate(x) ||
          y.games - x.games ||
          y.last - x.last
      )
    return {
      period,
      queue,
      since: since || null,
      duos,
      titles: titlesOf(forms, duos),
      members: membersOf(forms, games),
      ...rhythmOf(games, offset, lp),
      stored: found.stored,
      oldest: found.oldest,
    }
  }

  /**
   * A group's board over a period (§15.11): each member's LP won, record, KDA, last games and
   * main champion, and what happened since last evening. From the games and the ranks core
   * stores (the group's page refreshes the ranks). `offset`: the viewer's minutes from UTC.
   */
  async board(
    groupId: string,
    viewerId: string,
    period: BoardPeriod,
    offset = 0,
    now = Date.now()
  ) {
    await this.row(groupId, viewerId)
    const members = await db.from('invade_group_member').where('group_id', groupId).select('puuid')
    const puuids = members.map((m) => String(m.puuid))
    const since = boardSince(period, now, offset, SEASON_START_MS)
    const evening = eveningBefore(now, offset)
    const [games, ranks] = await Promise.all([
      communityGames.boardOf(puuids, since, SEASON_START_MS, BOARD_LAST),
      puuids.length
        ? db.rawQuery(
            // The snapshots since last evening (for the events), and each member's last one
            // before last evening and before the period's start (for the gains).
            `SELECT puuid, tier, division, league_points, fetched_at FROM riot_rank
             WHERE puuid = ANY(:puuids::text[]) AND queue_type = 'RANKED_SOLO_5x5'
               AND fetched_at >= :evening
             UNION
             SELECT * FROM (
               SELECT DISTINCT ON (puuid) puuid, tier, division, league_points, fetched_at
               FROM riot_rank
               WHERE puuid = ANY(:puuids::text[]) AND queue_type = 'RANKED_SOLO_5x5'
                 AND fetched_at < :evening
               ORDER BY puuid, fetched_at DESC
             ) e
             UNION
             SELECT * FROM (
               SELECT DISTINCT ON (puuid) puuid, tier, division, league_points, fetched_at
               FROM riot_rank
               WHERE puuid = ANY(:puuids::text[]) AND queue_type = 'RANKED_SOLO_5x5'
                 AND fetched_at <= :since
               ORDER BY puuid, fetched_at DESC
             ) s
             ORDER BY puuid, fetched_at`,
            { puuids, evening: new Date(evening), since: new Date(since) }
          )
        : { rows: [] },
    ])
    const snapshots: RankSnapshot[] = (ranks.rows as Row[]).map((r) => ({
      puuid: String(r.puuid),
      tier: String(r.tier),
      division: r.division === null ? null : String(r.division),
      lp: Number(r.league_points),
      at: new Date(r.fetched_at as string).getTime(),
    }))
    return {
      period,
      since,
      evening,
      members: boardMembers({
        puuids,
        since,
        now,
        snapshots,
        forms: games.forms,
        last: games.last,
      }),
      events: boardEvents({ since: evening, now, snapshots, last: games.last }),
    }
  }

  /**
   * A group's last 7 days (docs/desktop-sync.md §15.10), from the games core stores and the ranks
   * it fetched (refreshed first): see `buildRecap`. Hours are Paris's, as the recap's.
   */
  async recapOf(groupId: string, now = Date.now()): Promise<GroupRecap> {
    const players = await Summoner.query().whereIn(
      'puuid',
      db.from('invade_group_member').where('group_id', groupId).select('puuid')
    )
    const puuids = players.map((p) => p.puuid)
    await this.refreshRanks(players)
    const since = now - RECAP_DAYS * 86_400_000
    const [found, forms, champions, snapshots] = await Promise.all([
      communityGames.duosOf(puuids, RANKED_QUEUES, since),
      communityGames.formOf(puuids, RANKED_QUEUES, since, 60),
      communityGames.championsOf(puuids, RANKED_QUEUES, since, 1),
      this.snapshotsSince(puuids, since),
    ])
    return buildRecap({
      since,
      until: now,
      games: found.stored,
      forms,
      duos: found.duos.map((d) => ({
        players: [d.a, d.b] as [string, string],
        games: d.games,
        wins: d.wins,
      })),
      champions,
      gains: lpGains(snapshots, since),
    })
  }

  /** These accounts' Solo/Duo rank snapshots from a month before `since`, oldest first. */
  private async snapshotsSince(puuids: string[], since: number): Promise<RankSnapshot[]> {
    if (!puuids.length) return []
    const ranks = await db.rawQuery(
      `SELECT puuid, tier, division, league_points, fetched_at FROM riot_rank
       WHERE puuid = ANY(:puuids::text[]) AND queue_type = 'RANKED_SOLO_5x5'
         AND fetched_at >= :from
       ORDER BY puuid, fetched_at`,
      { puuids, from: new Date(since - 30 * 86_400_000) }
    )
    return (ranks.rows as Row[]).map((r) => ({
      puuid: String(r.puuid),
      tier: String(r.tier),
      division: r.division === null ? null : String(r.division),
      lp: Number(r.league_points),
      at: new Date(r.fetched_at as string).getTime(),
    }))
  }

  /**
   * A group's last 24 hours up to `until` (§15.10): its ranked games and the Solo/Duo LP each
   * member won, from the games and ranks core stores (refreshed first). See `buildDay`.
   */
  async dayOf(groupId: string, until = Date.now()): Promise<GroupDay> {
    const players = await Summoner.query().whereIn(
      'puuid',
      db.from('invade_group_member').where('group_id', groupId).select('puuid')
    )
    const puuids = players.map((p) => p.puuid)
    await this.refreshRanks(players)
    const since = until - 86_400_000
    const [games, snapshots] = await Promise.all([
      communityGames.gamesOf(puuids, RANKED_QUEUES, since, 400),
      this.snapshotsSince(puuids, since),
    ])
    return buildDay({ since, until, games, gains: lpGains(snapshots, since) })
  }

  /** The members' Riot IDs by puuid, for the messages. */
  private async namesOf(groupId: string) {
    const who = await db
      .from('invade_group_member as gm')
      .join('riot_player as p', 'p.puuid', 'gm.puuid')
      .where('gm.group_id', groupId)
      .select('gm.puuid', 'p.game_name', 'p.tag_line')
    return new Map(
      who.map((m) => [String(m.puuid), { name: String(m.game_name), tag: String(m.tag_line) }])
    )
  }

  /**
   * A group's recap of the week (`week`) or of the day (`day`) to its working webhook, marked sent
   * on success (so the round skips it). A day without games is not posted unless `always` (the
   * owner asked for it). `ok`, or why not: no webhook, nothing to tell, Discord gone (marked
   * broken), or busy.
   */
  async deliverRecap(
    groupId: string,
    now = Date.now(),
    kind: 'week' | 'day' = 'week',
    always = true
  ) {
    const group = await db
      .from('invade_group')
      .where('id', groupId)
      .select(
        'name',
        'visibility',
        'webhook_encrypted',
        'discord_channel_id',
        'webhook_locale',
        'webhook_broken_at'
      )
      .first()
    const channel = group && !group.webhook_broken_at ? groupPosts.channelOf(group) : null
    if (!group || !channel) return 'none' as const
    const names = await this.namesOf(groupId)
    const locale = postLocale(group.webhook_locale)
    let message: object
    if (kind === 'day') {
      const day = await this.dayOf(groupId, now)
      if (!day.games && !always) return 'empty' as const
      message = dayMessage(day, names, locale, String(group.name))
    } else {
      const recap = await this.recapOf(groupId, now)
      message = recapMessage(recap, names, await groupPosts.champions(), locale, String(group.name))
    }
    const page = { id: groupId, visibility: group.visibility }
    const sent = await groupPosts.send(
      channel,
      withPage(message, page, locale),
      withPage(botMessage(message), page, locale, { bot: true })
    )
    if (sent.ok) {
      await db
        .from('invade_group')
        .where('id', groupId)
        .update(
          kind === 'day' ? { webhook_day_at: new Date(now) } : { webhook_recap_at: new Date(now) }
        )
      return 'ok' as const
    }
    if (sent.gone) {
      await db
        .from('invade_group')
        .where('id', groupId)
        .update({ webhook_broken_at: new Date(now) })
      return 'gone' as const
    }
    return 'busy' as const
  }

  /**
   * What the group's channel would get now, for its owner (with or without a webhook): the last
   * ranked game's message, the day's recap and the week's, as Discord gets them. `locale` when it
   * has no webhook yet (else the channel's).
   */
  async preview(groupId: string, viewerId: string, locale: unknown) {
    const row = await this.owned(groupId, viewerId)
    const stored = await db
      .from('invade_group')
      .where('id', groupId)
      .select('webhook_encrypted', 'discord_channel_id', 'webhook_locale')
      .first()
    const connected = Boolean(stored?.webhook_encrypted || stored?.discord_channel_id)
    const lang = postLocale(connected ? stored?.webhook_locale : locale)
    // As Invade's bot posts them, unless the group keeps a webhook.
    const bot = !stored?.webhook_encrypted
    const name = String(row.name)
    const [names, game, day, week, champions, challenge] = await Promise.all([
      this.namesOf(groupId),
      groupPosts.lastGame(groupId, lang, name, bot),
      this.dayOf(groupId),
      this.recapOf(groupId),
      groupPosts.champions(),
      groupChallenges.latest(groupId),
    ])
    const group = { id: groupId, name, visibility: row.visibility }
    const look = (message: object) =>
      withPage(bot ? botMessage(message) : message, group, lang, { bot })
    return {
      game,
      day: look(dayMessage(day, names, lang, name)),
      week: look(recapMessage(week, names, champions, lang, name)),
      challenge: challenge ? challengePreview(challenge, lang, group, bot) : null,
    }
  }

  /** The owner sends the group's recap (`kind`: the week's, or the day's) to its channel now. */
  async sendRecap(groupId: string, viewerId: string, kind: unknown = 'week') {
    await this.owned(groupId, viewerId)
    const done = await this.deliverRecap(groupId, Date.now(), kind === 'day' ? 'day' : 'week')
    if (done === 'none') throw AccountError.notFound('This group has no Discord channel.')
    if (done === 'busy') throw AccountError.upstreamBusy('Discord is busy, try again in a minute.')
    return this.show(groupId, viewerId)
  }

  /**
   * The address of Discord's page that adds Invade's bot to a server of the owner's, for this
   * group (docs/desktop-sync.md §15.7). Discord sends them back to the site, which keeps the
   * server on the group; the app then lists its channels.
   */
  async discordInstall(groupId: string, viewerId: string) {
    await this.owned(groupId, viewerId)
    return { url: groupDiscord.installUrl(groupId, viewerId) }
  }

  /** The text channels of the server the group's bot is in, for its owner to pick one. */
  async discordChannels(groupId: string, viewerId: string) {
    await this.owned(groupId, viewerId)
    return { channels: await groupDiscord.channels(groupId) }
  }

  /**
   * The owner picks the channel the bot posts in (`channelId`, one of its server's): the bot says
   * hello there at once, and from now on the group's posts go there instead of any webhook.
   * `locale`, `timeZone`: as for a webhook. A first channel gets `DAY_HOUR`'s recap; a replaced
   * one keeps its choices.
   */
  async setDiscordChannel(groupId: string, viewerId: string, body: Row) {
    const row = await this.owned(groupId, viewerId)
    const channelId = body.channelId
    if (typeof channelId !== 'string') throw AccountError.invalid('Choose a channel.')
    const channels = await groupDiscord.channels(groupId)
    const channel = channels.find((c) => c.id === channelId)
    if (!channel) throw AccountError.invalid('This channel is not in the server.')
    const before = await db
      .from('invade_group')
      .where('id', groupId)
      .select('webhook_encrypted', 'discord_channel_id')
      .first()
    const locale = postLocale(body.locale)
    const members = await db
      .from('invade_group_member')
      .where('group_id', groupId)
      .count('* as n')
      .first()
    const sent = await groupPosts.bot(
      channel.id,
      helloMessage(String(row.name), Number(members?.n ?? 0), locale)
    )
    if (!sent.ok && sent.gone) {
      throw AccountError.invalid(
        `Invade's bot cannot post in #${channel.name}. Let it send messages there, or pick another.`
      )
    }
    if (!sent.ok) throw AccountError.upstreamBusy('Discord is busy, try again in a minute.')
    await db
      .from('invade_group')
      .where('id', groupId)
      .update({
        discord_channel_id: channel.id,
        discord_channel_name: channel.name,
        webhook_encrypted: null,
        webhook_since: new Date(),
        webhook_locale: locale,
        webhook_broken_at: null,
        ...(zoneOf(body.timeZone) ? { webhook_tz: zoneOf(body.timeZone) } : {}),
        ...(before?.webhook_encrypted || before?.discord_channel_id
          ? {}
          : { webhook_games: true, webhook_day_hour: DAY_HOUR, webhook_week_day: 1 }),
        updated_at: new Date(),
      })
    return this.show(groupId, viewerId)
  }

  /**
   * The group's latest SoloQ challenge with its standings (§15.12), or null: whoever sees the
   * group. `offset`: the viewer's minutes from UTC ("today" counts from last evening there).
   */
  async challenge(groupId: string, viewerId: string, offset = 0, now = Date.now()) {
    await this.row(groupId, viewerId)
    return { challenge: await groupChallenges.latest(groupId, now, offset) }
  }

  /** The owner starts a challenge between members of the group (see `draftOf`). */
  async createChallenge(groupId: string, viewerId: string, body: Row, offset = 0) {
    await this.owned(groupId, viewerId)
    const members = await db.from('invade_group_member').where('group_id', groupId).select('puuid')
    return {
      challenge: await groupChallenges.create(
        groupId,
        body,
        members.map((m) => String(m.puuid)),
        Date.now(),
        offset
      ),
    }
  }

  /** The owner calls off the challenge going on, or to come. */
  async cancelChallenge(groupId: string, viewerId: string, offset = 0) {
    await this.owned(groupId, viewerId)
    return { challenge: await groupChallenges.cancel(groupId, Date.now(), offset) }
  }

  /** When a period starts (epoch ms; 0 for all the games). */
  private async periodStart(period: DuoPeriod) {
    if (period === 'week') return Date.now() - 7 * 86_400_000
    if (period === 'season') return SEASON_START_MS
    if (period === 'patch') {
      const patch = await latestPatch().catch(() => null)
      const start = patch ? await patchStart(patch).catch(() => 0) : 0
      return start || Date.now() - 14 * 86_400_000
    }
    return 0
  }

  async games(
    groupId: string,
    viewerId: string,
    before: number | null,
    player: string | null = null
  ) {
    await this.row(groupId, viewerId)
    const members = await db.from('invade_group_member').where('group_id', groupId).select('puuid')
    const puuids = members.map((m) => String(m.puuid))
    if (!puuids.length) return { games: [] as GroupGame[], next: null }
    let page: ReturnType<typeof gamesPage>
    if (player !== null) {
      if (!puuids.includes(player)) throw notFound()
      const own = await communityGames.rankedOf([player], RANKED_QUEUES, before, GAMES_PAGE + 1)
      const others = puuids.filter((p) => p !== player)
      const ids = [...new Set(own.map((r) => r.matchId))]
      const alongside =
        others.length && ids.length
          ? await communityGames.rankedOf(others, RANKED_QUEUES, null, 200, ids)
          : []
      const rows = [...own, ...alongside].sort(
        (a, b) => b.at - a.at || b.matchId.localeCompare(a.matchId)
      )
      page = gamesPage(rows, GAMES_PAGE, false)
    } else {
      const limit = GAMES_PAGE * 3
      const rows = await communityGames.rankedOf(puuids, RANKED_QUEUES, before, limit)
      page = gamesPage(rows, GAMES_PAGE, rows.length === limit)
    }
    const refs = page.games.flatMap((g) => g.puuids.map((puuid) => ({ matchId: g.matchId, puuid })))
    const [summaries, lp] = await Promise.all([
      communityGames.summaries(refs),
      communityGames.lpOf(refs),
    ])
    const games: GroupGame[] = page.games.flatMap((g) => {
      const players = g.puuids.flatMap((puuid) => {
        const key = `${g.matchId}:${puuid}`
        const game = summaries.get(key)
        return game ? [{ puuid, game, lp: lp.get(key) ?? null }] : []
      })
      return players.length ? [{ matchId: g.matchId, at: g.at, queueId: g.queueId, players }] : []
    })
    return { games, next: page.next }
  }
}

export default new CommunityGroups()
