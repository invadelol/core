import clickhouse from 'adonisjs-clickhouse/services/main'
import logger from '@adonisjs/core/services/logger'
import { asString, escapeClickhouseString } from '#utils/clickhouse'
import { plan, type ColumnPlan } from '#services/analytics/columns'
import { DEFAULT_MATCH_COUNT, DEFAULT_OFFSET } from '#config/constants'
import { VISIBLE_QUEUES_SQL, isExcludedQueue } from '#constants/riot'
import { asCanonical, isPlayerSql, type PlayerPuuids } from './players_sql.js'

/* ── Column plans ───────────────────────────────────────────────
   The SELECT clause and the row reader come from one list, so a column can
   never be added to a query without the reader learning where it sits.
   See `columns.ts` for why rows come back positionally.
   ────────────────────────────────────────────────────────────── */

const MATCH_COLUMNS = [
  'match_id',
  'platform',
  'game_start_ms',
  'duration_sec',
  'queue_id',
  'map_id',
  'patch',
  't1_win',
  't2_win',
  't1_towers',
  't2_towers',
  't1_inhibs',
  't2_inhibs',
  't1_dragons',
  't2_dragons',
  't1_barons',
  't2_barons',
  't1_heralds',
  't2_heralds',
  't1_bans',
  't2_bans',
] as const

const matchPlan = plan<any>(MATCH_COLUMNS, {
  matchId: 'match_id',
  platform: 'platform',
  gameStartMs: 'game_start_ms',
  duration: 'duration_sec',
  queueId: 'queue_id',
  mapId: 'map_id',
  patch: 'patch',
  t1Win: 't1_win',
  t2Win: 't2_win',
  t1Towers: 't1_towers',
  t2Towers: 't2_towers',
  t1Inhibs: 't1_inhibs',
  t2Inhibs: 't2_inhibs',
  t1Dragons: 't1_dragons',
  t2Dragons: 't2_dragons',
  t1Barons: 't1_barons',
  t2Barons: 't2_barons',
  t1Heralds: 't1_heralds',
  t2Heralds: 't2_heralds',
  // Drafted away and never shown until now, although every ingested match
  // has carried them since the first migration.
  t1Bans: 't1_bans',
  t2Bans: 't2_bans',
})

/**
 * Everything a scoreboard needs, and nothing else. The match list stops here;
 * the analysis-only columns below are read only for a single expanded match.
 */
const SUMMARY_PARTICIPANT_COLUMNS = [
  'match_id',
  'puuid',
  'riot_id_game_name',
  'riot_id_tag_line',
  'champion_id',
  'team_id',
  'win',
  'kills',
  'deaths',
  'assists',
  'total_cs',
  'summoner_level',
  'champ_level',
  'item0',
  'item1',
  'item2',
  'item3',
  'item4',
  'item5',
  'item6',
  'spell1',
  'spell2',
  'primary_style',
  'secondary_style',
  // The keystone is the single most recognisable thing about a build, and it
  // was ingested from the first patch but never selected, so every rune glyph
  // in a match list rendered as an empty placeholder.
  'keystone',
  'vision_score',
  'dmg_taken',
  'dmg_to_champ',
  'team_position',
  'gold_earned',
  'physical_dmg_to_champ',
  'magic_dmg_to_champ',
  'true_dmg_to_champ',
  // Part of every player's score, which the match list shows on each row.
  'dmg_to_objectives',
  // The teammates a profile lists ("Played with") are read from its games.
  'profile_icon_id',
  // The rest of what the shared detail shows before the full match arrives: an opened row draws
  // its scoreboard (vision tooltip) and build facts from the list, never from missing numbers.
  'wards_placed',
  'wards_killed',
  'vision_wards_bought',
  'dmg_to_turrets',
] as const

const DETAIL_PARTICIPANT_COLUMNS = [
  'lane',
  'role_item',
  'physical_dmg_dealt',
  'magic_dmg_dealt',
  'true_dmg_dealt',
  'neutral_minions_killed',
  'all_in_pings',
  'assist_pings',
  'command_pings',
  'danger_pings',
  'enemy_missing_pings',
  'enemy_vision_pings',
  'get_back_pings',
  'need_vision_pings',
  'on_my_way_pings',
  'push_pings',
  'vision_cleared_pings',
  'bait_pings',
  'hold_pings',
] as const

const SUMMARY_PARTICIPANT_FIELDS = {
  puuid: 'puuid',
  gameName: 'riot_id_game_name',
  tagLine: 'riot_id_tag_line',
  championId: 'champion_id',
  teamId: 'team_id',
  win: 'win',
  kills: 'kills',
  deaths: 'deaths',
  assists: 'assists',
  cs: 'total_cs',
  totalMinionsKilled: 'total_cs',
  level: 'summoner_level',
  champLevel: 'champ_level',
  visionScore: 'vision_score',
  damageTaken: 'dmg_taken',
  damageDealt: 'dmg_to_champ',
  position: 'team_position',
  goldEarned: 'gold_earned',
  physicalDamageDealtToChampions: 'physical_dmg_to_champ',
  magicDamageDealtToChampions: 'magic_dmg_to_champ',
  trueDamageDealtToChampions: 'true_dmg_to_champ',
  damageDealtToObjectives: 'dmg_to_objectives',
  profileIconId: 'profile_icon_id',
  wardsPlaced: 'wards_placed',
  wardsKilled: 'wards_killed',
  visionWardsBoughtInGame: 'vision_wards_bought',
  damageDealtToTurrets: 'dmg_to_turrets',
}

const DETAIL_PARTICIPANT_FIELDS = {
  lane: 'lane',
  roleItem: 'role_item',
  physicalDamageDealt: 'physical_dmg_dealt',
  magicDamageDealt: 'magic_dmg_dealt',
  trueDamageDealt: 'true_dmg_dealt',
  neutralMinionsKilled: 'neutral_minions_killed',
  allInPings: 'all_in_pings',
  assistPings: 'assist_pings',
  commandPings: 'command_pings',
  dangerPings: 'danger_pings',
  enemyMissingPings: 'enemy_missing_pings',
  enemyVisionPings: 'enemy_vision_pings',
  getBackPings: 'get_back_pings',
  needVisionPings: 'need_vision_pings',
  onMyWayPings: 'on_my_way_pings',
  pushPings: 'push_pings',
  visionClearedPings: 'vision_cleared_pings',
  baitPings: 'bait_pings',
  holdPings: 'hold_pings',
}

/** Items, spells, runes and the damage total are assembled, not selected. */
function participantExtras(row: readonly unknown[], at: (column: string) => number) {
  const number = (column: string) => (row[at(column)] as number) || 0
  return {
    items: [
      row[at('item0')],
      row[at('item1')],
      row[at('item2')],
      row[at('item3')],
      row[at('item4')],
      row[at('item5')],
      row[at('item6')],
    ],
    spells: [row[at('spell1')], row[at('spell2')]],
    perks: {
      primary: row[at('primary_style')],
      sub: row[at('secondary_style')],
      keystone: row[at('keystone')],
    },
    totalDamageDealtToChampions:
      number('physical_dmg_to_champ') + number('magic_dmg_to_champ') + number('true_dmg_to_champ'),
  }
}

const summaryParticipantPlan = plan<any>(
  SUMMARY_PARTICIPANT_COLUMNS,
  SUMMARY_PARTICIPANT_FIELDS,
  participantExtras
)

const fullParticipantPlan = plan<any>(
  [...SUMMARY_PARTICIPANT_COLUMNS, ...DETAIL_PARTICIPANT_COLUMNS],
  { ...SUMMARY_PARTICIPANT_FIELDS, ...DETAIL_PARTICIPANT_FIELDS },
  participantExtras
)

/**
 * What a player keeps for the whole game, read for their timeline frames: frames store only their
 * own numbers and are joined to their player by `participant_id`. Never part of a participant's
 * output (the frames carry it).
 */
const TIMELINE_PLAYER_COLUMNS = [
  'participant_id',
  'rune1',
  'rune2',
  'rune3',
  'rune4',
  'rune5',
  'rune6',
  'stat_offense',
  'stat_flex',
  'stat_defense',
  'skill_order',
] as const

/** `fullParticipantPlan` plus the timeline's player columns: the match page's participants. */
export const matchParticipantPlan = plan<any>(
  [...SUMMARY_PARTICIPANT_COLUMNS, ...DETAIL_PARTICIPANT_COLUMNS, ...TIMELINE_PLAYER_COLUMNS],
  { ...SUMMARY_PARTICIPANT_FIELDS, ...DETAIL_PARTICIPANT_FIELDS },
  participantExtras
)

const TIMELINE_COLUMNS = [
  'participant_id',
  'team_id',
  'frame_ms',
  'level',
  'xp',
  'gold_current',
  'gold_total',
  'gold_per_sec',
  'cs',
  'jungle_cs',
  'kills',
  'deaths',
  'assists',
  'pos_x',
  'pos_y',
  'time_cc',
  'skill_points',
] as const

export const timelinePlan = plan<any>(TIMELINE_COLUMNS, {
  teamId: 'team_id',
  frameMs: 'frame_ms',
  level: 'level',
  xp: 'xp',
  goldCurrent: 'gold_current',
  goldTotal: 'gold_total',
  goldPerSec: 'gold_per_sec',
  cs: 'cs',
  jungleCs: 'jungle_cs',
  kills: 'kills',
  deaths: 'deaths',
  assists: 'assists',
  posX: 'pos_x',
  posY: 'pos_y',
  timeCc: 'time_cc',
})

/** The whole-game half of a timeline frame, from the player's participant row. */
export interface TimelinePlayer {
  puuid: unknown
  spells: unknown[]
  perks: {
    primaryStyle: unknown
    secondaryStyle: unknown
    keystone: unknown
    runes: unknown[]
    statPerks: { offense: unknown; flex: unknown; defense: unknown }
  }
  /** The game's whole skill order. */
  skillOrder: number[]
}

/**
 * The timeline players of a match by participant id, from its participant rows (read with
 * `matchParticipantPlan`). Rows stored before participant ids were kept (0) match no frame.
 */
export function timelinePlayers(
  rows: readonly (readonly unknown[])[],
  at: (column: string) => number = matchParticipantPlan.at
): Map<number, TimelinePlayer> {
  const players = new Map<number, TimelinePlayer>()
  for (const row of rows) {
    const id = Number(row[at('participant_id')]) || 0
    if (!id) continue
    const order = row[at('skill_order')]
    players.set(id, {
      puuid: row[at('puuid')],
      spells: [row[at('spell1')], row[at('spell2')]],
      perks: {
        primaryStyle: row[at('primary_style')],
        secondaryStyle: row[at('secondary_style')],
        keystone: row[at('keystone')],
        runes: [
          row[at('rune1')],
          row[at('rune2')],
          row[at('rune3')],
          row[at('rune4')],
          row[at('rune5')],
          row[at('rune6')],
        ],
        statPerks: {
          offense: row[at('stat_offense')],
          flex: row[at('stat_flex')],
          defense: row[at('stat_defense')],
        },
      },
      skillOrder: Array.isArray(order) ? order.map(Number) : [],
    })
  }
  return players
}

/**
 * Timeline frames (rows of `timelinePlan`) in the shape the match page reads: each frame's own
 * numbers, then its player's puuid, spells, runes and skill order.
 *
 * A frame carries the game's whole skill order once the player has spent a point, none before:
 * what the stored frames always held (each player's frames shared one array, filled to the end of
 * the game before the rows were written), and what the shared match view relies on (it takes the
 * first frame with a skill order as the player's). A game stored before its timeline has no
 * skill order: its frames show none.
 */
export function timelineFrames(
  rows: readonly (readonly unknown[])[],
  players: Map<number, TimelinePlayer>
) {
  const points = timelinePlan.at('skill_points')
  return rows.map((row) => {
    const participantId = row[timelinePlan.at('participant_id')]
    const player = players.get(Number(participantId))
    return {
      participantId,
      puuid: player?.puuid ?? '',
      ...timelinePlan.read(row),
      spells: player?.spells ?? [0, 0],
      perks: player?.perks ?? {
        primaryStyle: 0,
        secondaryStyle: 0,
        keystone: 0,
        runes: [0, 0, 0, 0, 0, 0],
        statPerks: { offense: 0, flex: 0, defense: 0 },
      },
      skillOrder: Number(row[points]) > 0 ? (player?.skillOrder ?? []) : [],
    }
  })
}

/** One positional result set: a single `JSON.parse`, no per-row key strings. */
/** One player's kit in a stored game (see `getKits`). */
export interface MatchKit {
  /** Offense, flex, defense; absent when not stored. */
  shards?: [number, number, number]
  /** Skill slots (1 Q … 4 R) in the order they were levelled. */
  skills: number[]
  /** Seconds into the game. */
  purchases: { t: number; item: number; sold: boolean }[]
}

/**
 * Kits by PUUID from participant rows (`puuid` then `TIMELINE_PLAYER_COLUMNS`) and shop events
 * (`t_ms`, `kind`, `sub` = item, `killer` = participant id).
 */
export function kitsOf(
  rows: readonly (readonly unknown[])[],
  events: readonly (readonly unknown[])[]
) {
  const at = (column: string) => 1 + TIMELINE_PLAYER_COLUMNS.indexOf(column as never)
  const byId = new Map<number, MatchKit>()
  const out: Record<string, MatchKit> = {}
  for (const row of rows) {
    const puuid = String(row[0] ?? '')
    const id = Number(row[at('participant_id')]) || 0
    if (!puuid || !id) continue
    const shards = [row[at('stat_offense')], row[at('stat_flex')], row[at('stat_defense')]].map(
      Number
    )
    const order = row[at('skill_order')]
    const kit: MatchKit = {
      ...(shards.every((x) => x > 0) ? { shards: shards as [number, number, number] } : {}),
      skills: Array.isArray(order) ? order.map(Number).filter((x) => x >= 1 && x <= 4) : [],
      purchases: [],
    }
    byId.set(id, kit)
    out[puuid] = kit
  }
  for (const [tMs, kind, sub, killer] of events) {
    const item = Number(sub) || 0
    const kit = byId.get(Number(killer) || 0)
    if (!kit || !item || (kind !== 'buy' && kind !== 'sell')) continue
    kit.purchases.push({ t: Math.round(Number(tMs) / 1000), item, sold: kind === 'sell' })
  }
  return out
}

async function rawRows(query: string): Promise<unknown[][]> {
  const result = await clickhouse.query({ query, format: 'JSONCompactEachRow' })
  return (await result.json<unknown[]>()) ?? []
}

const EVENT_COLUMNS = [
  't_ms',
  'kind',
  'sub',
  'lane',
  'team_id',
  'killer',
  'victim',
  'assists',
  'pos_x',
  'pos_y',
] as const

/** Kills and objectives, in the shape the match page reads (seconds, participant ids). */
const eventPlan = plan<any>(
  EVENT_COLUMNS,
  {
    kind: 'kind',
    sub: 'sub',
    lane: 'lane',
    team: 'team_id',
    killer: 'killer',
    victim: 'victim',
    assists: 'assists',
    x: 'pos_x',
    y: 'pos_y',
  },
  (row, at) => ({ t: Math.round(Number(row[at('t_ms')]) / 1000) })
)

async function readRows<T>(query: string, columns: ColumnPlan<T>): Promise<T[]> {
  const raw = await rawRows(query)
  const out: T[] = new Array(raw.length)
  for (let i = 0; i < raw.length; i++) out[i] = columns.read(raw[i])
  return out
}

/** Only integers ever reach a query string; caller input never does. */
function integer(value: number | undefined, fallback: number) {
  const n = Math.trunc(Number(value))
  return Number.isFinite(n) && n >= 0 ? n : fallback
}

/**
 * Repository for match-related ClickHouse queries.
 *
 * Performance strategy:
 * - Flat SELECT + PREWHERE, no JOIN and no GROUP BY / groupArray.
 * - Every independent read is issued concurrently, and no read has to wait on
 *   another read's *result* before it can start.
 * - Rows arrive positionally and are assembled in JS, which is far cheaper
 *   than a DB-side GROUP BY for these small result sets.
 */
/**
 * The reads of a window of match ids (a subquery): its games, and every participant of them.
 *
 * The ids alone pick the rows: no start time or other condition sits beside them. Even so,
 * ClickHouse 25.11 leaves out a few rows of some games when it reads many games' participants
 * at once through the `by_match` projection (about one game in two hundred came back with nine
 * players or without the player's own line), while a read of one game by its id comes back
 * whole. So `readWindow` reads the window at once, then reads again, one game at a time, any
 * game of ten players (`TEN_PLAYER_MAPS`) that came back short.
 */
export function windowReads(matchWindow: string, participantColumns: string) {
  return {
    matches: `WITH match_window AS (${matchWindow})
         SELECT ${matchPlan.select}
         FROM matches
         WHERE match_id IN (SELECT match_id FROM match_window)`,
    participants: `WITH match_window AS (${matchWindow})
         SELECT ${participantColumns}
         FROM participants
         WHERE match_id IN (SELECT match_id FROM match_window)`,
  }
}

/** The participants of some games, read one game at a time (each by its id alone). */
export function gamesOneByOneSql(matchIds: string[], participantColumns: string) {
  return matchIds
    .map(
      (id) =>
        `SELECT ${participantColumns} FROM participants WHERE match_id = '${escapeClickhouseString(id)}'`
    )
    .join('\nUNION ALL\n')
}

/** Maps where every game has ten players: Summoner's Rift and the Howling Abyss. */
const TEN_PLAYER_MAPS = new Set([11, 12])

/** The games a read came back short of: ten-player games with fewer than ten lines. */
export function shortGames(
  matches: { matchId: unknown; mapId: unknown }[],
  linesOf: (matchId: string) => number
) {
  return matches
    .filter((m) => TEN_PLAYER_MAPS.has(Number(m.mapId)) && linesOf(asString(m.matchId)) < 10)
    .map((m) => asString(m.matchId))
}

export class MatchRepository {
  /**
   * Returns the subset of matchIds that already exist in ClickHouse.
   */
  async getExistingIds(matchIds: string[]): Promise<Set<string>> {
    const unique = Array.from(new Set(matchIds.filter(Boolean)))
    if (!unique.length) return new Set()

    const inList = unique.map((id) => `'${escapeClickhouseString(id)}'`).join(',')
    const rows = await rawRows(`SELECT match_id FROM matches WHERE match_id IN (${inList})`)

    const found = new Set<string>()
    for (const row of rows) {
      const id = asString(row[0])
      if (id) found.add(id)
    }
    return found
  }

  /**
   * Get matches for a summoner (fast list).
   *
   * Important: this intentionally does NOT load match timeline data.
   * Timeline is large and is loaded on demand via `getById()`.
   *
   * The window of match ids is defined once and inlined into both reads, so
   * the metadata and the participants are fetched in a single concurrent
   * step. Resolving the ids in their own round trip first would put an extra
   * network latency in front of every match list, and the id scan itself is a
   * cheap ordered read over one player's slice of the primary index.
   */
  async getByPuuid(
    puuid: PlayerPuuids,
    filters: {
      view?: 'summary' | 'full'
      queueIds?: number[] | readonly number[]
      count?: number
      offset?: number
      /** Epoch ms: only games that started before it. */
      before?: number
      championId?: number
      role?: string
    }
  ) {
    const count = integer(filters.count, DEFAULT_MATCH_COUNT)
    const offset = integer(filters.offset, DEFAULT_OFFSET)

    // Brawl and League Classic are never listed (EXCLUDED_QUEUE_IDS).
    const whereClauses: string[] = [VISIBLE_QUEUES_SQL]
    if (filters.queueIds?.length) {
      whereClauses.push(`queue_id IN (${filters.queueIds.map(Number).join(',')})`)
    }
    if (filters.championId) {
      whereClauses.push(`champion_id = ${Math.trunc(filters.championId)}`)
    }
    if (filters.before !== undefined) {
      whereClauses.push(`game_start_ms < ${Math.trunc(filters.before)}`)
    }
    if (filters.role && filters.role !== 'all') {
      whereClauses.push(`team_position = '${escapeClickhouseString(filters.role)}'`)
    }
    const whereSql = whereClauses.length ? `AND ${whereClauses.join(' AND ')}` : ''

    // `match_id` breaks ties, so both readers see the same window even when
    // two games share a start timestamp on the offset boundary.
    const matchWindow = `
      SELECT match_id
      FROM participants
      PREWHERE ${isPlayerSql(puuid)}
      WHERE 1=1 ${whereSql}
      ORDER BY game_start_ms DESC, match_id DESC
      LIMIT ${count} OFFSET ${offset}
    `

    // A game another key stored first shows the player under their own PUUID.
    return asCanonical(await this.readWindow(matchWindow, filters.view), puuid)
  }

  /**
   * The games two players played on the same side, newest first, as the match list reads them
   * (the friends page's games together). Custom games are left out, as in the friends report.
   */
  async getTogether(
    puuid: PlayerPuuids,
    matePuuid: PlayerPuuids,
    filters: { count?: number; offset?: number } = {}
  ) {
    const count = integer(filters.count, DEFAULT_MATCH_COUNT)
    const offset = integer(filters.offset, DEFAULT_OFFSET)
    const matchWindow = `
      SELECT match_id
      FROM participants
      PREWHERE ${isPlayerSql(puuid)}
      WHERE queue_id != 0 AND ${VISIBLE_QUEUES_SQL}
        AND (match_id, team_id) IN (
          SELECT match_id, team_id
          FROM participants
          PREWHERE ${isPlayerSql(matePuuid)}
        )
      ORDER BY game_start_ms DESC, match_id DESC
      LIMIT ${count} OFFSET ${offset}
    `
    return asCanonical(asCanonical(await this.readWindow(matchWindow, 'summary'), puuid), matePuuid)
  }

  /**
   * The newest stored games of some queues since a moment, whoever played them, as the match
   * list reads them (the home page's best games). The window is a range read over `matches`,
   * ordered by start time inside each platform, then the same two reads as a player's list.
   */
  async getRecent(filters: { since: number; queueIds: readonly number[]; limit: number }) {
    const queues = filters.queueIds.map((id) => Math.trunc(Number(id))).filter(Number.isFinite)
    if (!queues.length) return []
    const matchWindow = `
      SELECT match_id
      FROM matches
      WHERE game_start_ms >= ${integer(filters.since, 0)}
        AND queue_id IN (${queues.join(',')})
        AND ${VISIBLE_QUEUES_SQL}
      ORDER BY game_start_ms DESC, match_id DESC
      LIMIT ${integer(filters.limit, DEFAULT_MATCH_COUNT)}
    `
    return this.readWindow(matchWindow, 'summary')
  }

  /**
   * Stored games by id, as the match list reads them (`summary`), newest first: a pro's recent
   * games, opened like a profile's.
   */
  async getByIds(matchIds: string[]) {
    const ids = [...new Set(matchIds.filter(Boolean))].slice(0, 100)
    if (!ids.length) return []
    const list = ids.map((id) => `'${escapeClickhouseString(id)}'`).join(',')
    const found = await this.readWindow(`SELECT arrayJoin([${list}]) AS match_id`, 'summary')
    return found.sort((a: any, b: any) => Number(b.gameStartMs) - Number(a.gameStartMs))
  }

  /** The games of a window of match ids (a subquery), with their participants, newest first. */
  private async readWindow(matchWindow: string, view: 'summary' | 'full' | undefined) {
    const participantPlan = view === 'summary' ? summaryParticipantPlan : fullParticipantPlan
    const matchIdAt = participantPlan.at('match_id')
    const reads = windowReads(matchWindow, participantPlan.select)

    const [matches, participantRows] = await Promise.all([
      readRows<any>(reads.matches, matchPlan),
      rawRows(reads.participants),
    ])

    if (!matches.length) return []

    const rowsOf = new Map<string, unknown[][]>()
    for (const row of participantRows) {
      const id = asString(row[matchIdAt])
      const list = rowsOf.get(id) ?? []
      list.push(row)
      rowsOf.set(id, list)
    }
    // Games the set read came back short of are read again one by one (`windowReads`).
    const short = shortGames(matches, (id) => rowsOf.get(id)?.length ?? 0)
    if (short.length) {
      const again = await rawRows(gamesOneByOneSql(short, participantPlan.select))
      // Each game's lines come from its own read only (bots all share the PUUID `BOT`).
      for (const id of short) rowsOf.set(id, [])
      for (const row of again) rowsOf.get(asString(row[matchIdAt]))?.push(row)
      logger.debug({ games: short.length }, 'short games read again one by one')
    }

    const byMatchId = new Map<string, any>()
    for (const match of matches) {
      match.participants = (rowsOf.get(asString(match.matchId)) ?? []).map(participantPlan.read)
      byMatchId.set(asString(match.matchId), match)
    }

    // The reads come back unordered, so newest-first is imposed here.
    return matches.sort(
      (a, b) =>
        Number(b.gameStartMs) - Number(a.gameStartMs) ||
        (a.matchId < b.matchId ? 1 : a.matchId > b.matchId ? -1 : 0)
    )
  }

  /**
   * The player's own line of their latest games and nothing else: the desktop
   * app's onboarding needs no scoreboards, and reading them fetched every
   * other participant of every game by match id, ten rows for each one used.
   */
  async getOwnRecent(puuid: PlayerPuuids, count: number) {
    const rows = await rawRows(`
      WITH mine AS (
        SELECT match_id, champion_id, win, kills, deaths, assists
        FROM participants
        PREWHERE ${isPlayerSql(puuid)}
        WHERE ${VISIBLE_QUEUES_SQL}
        ORDER BY game_start_ms DESC, match_id DESC
        LIMIT ${integer(count, DEFAULT_MATCH_COUNT)}
      )
      SELECT p.match_id, p.champion_id, p.win, m.queue_id, m.game_start_ms, m.duration_sec,
             p.kills, p.deaths, p.assists
      FROM mine p
      JOIN (
        SELECT match_id, queue_id, game_start_ms, duration_sec
        FROM matches
        WHERE match_id IN (SELECT match_id FROM mine)
      ) m ON p.match_id = m.match_id
      ORDER BY m.game_start_ms DESC, p.match_id DESC
    `)
    return rows.map((row) => ({
      matchId: asString(row[0]),
      championId: Number(row[1]),
      win: Boolean(Number(row[2])),
      queueId: Number(row[3]),
      gameStartMs: Number(row[4]),
      durationSec: Number(row[5]),
      kills: Number(row[6]),
      deaths: Number(row[7]),
      assists: Number(row[8]),
    }))
  }

  /**
   * The latest games of several players, `count` each, newest first: the champion, the result and
   * when the game ended. One read by PUUID, the matches' lengths by match id.
   */
  async getLatestOfPlayers(puuids: string[], count: number) {
    const ids = [...new Set(puuids)].slice(0, 500)
    const out = new Map<string, { championId: number; win: boolean; endedAtMs: number }[]>()
    if (!ids.length) return out
    const list = ids.map((id) => `'${escapeClickhouseString(id)}'`).join(',')
    const rows = await rawRows(`
      WITH latest AS (
        SELECT puuid, match_id, champion_id, win, game_start_ms
        FROM participants
        PREWHERE puuid IN (${list})
        WHERE ${VISIBLE_QUEUES_SQL}
        ORDER BY game_start_ms DESC, match_id DESC
        LIMIT ${integer(count, 3)} BY puuid
      )
      SELECT l.puuid, l.champion_id, l.win, l.game_start_ms, m.duration_sec
      FROM latest l
      LEFT JOIN (
        SELECT match_id, duration_sec FROM matches
        WHERE match_id IN (SELECT match_id FROM latest)
      ) m ON m.match_id = l.match_id
      ORDER BY l.game_start_ms DESC
    `)
    for (const row of rows) {
      const puuid = asString(row[0])
      const games = out.get(puuid) ?? []
      games.push({
        championId: Number(row[1]),
        win: Boolean(Number(row[2])),
        endedAtMs: Number(row[3]) + (Number(row[4]) || 0) * 1000,
      })
      out.set(puuid, games)
    }
    return out
  }

  /**
   * Load full match details (including timeline) by match id.
   *
   * Four parallel flat reads, no joins and no GROUP BY. The timeline arrives
   * ordered by frame, so nothing downstream has to sort it; each frame takes its
   * player's spells, runes and skill order from the participant rows read here.
   */
  async getById(matchId: string) {
    const escapedMatchId = escapeClickhouseString(matchId)

    const [matches, participantRows, timelineRows, events] = await Promise.all([
      readRows<any>(
        `SELECT ${matchPlan.select}
         FROM matches
         PREWHERE match_id = '${escapedMatchId}'
         LIMIT 1`,
        matchPlan
      ),
      rawRows(
        `SELECT ${matchParticipantPlan.select}
         FROM participants
         PREWHERE match_id = '${escapedMatchId}'`
      ),
      rawRows(
        `SELECT ${timelinePlan.select}
         FROM match_timeline
         PREWHERE match_id = '${escapedMatchId}'
         ORDER BY frame_ms ASC`
      ),
      // Optional: a match page must still open where `match_events` is not migrated yet.
      readRows<any>(
        `SELECT DISTINCT ${eventPlan.select}
         FROM match_events
         PREWHERE match_id = '${escapedMatchId}'
         ORDER BY t_ms ASC`,
        eventPlan
      ).catch((error) => {
        logger.warn({ err: error, matchId }, 'match events unavailable')
        return []
      }),
    ])

    const base = matches[0]
    if (!base?.matchId) return null
    // A Brawl or League Classic game stored before they were excluded is never shown.
    if (isExcludedQueue(base.queueId)) return null

    const participants = participantRows.map(matchParticipantPlan.read)
    const timeline = timelineFrames(timelineRows, timelinePlayers(participantRows))

    // Shop actions travel apart: hosts that predate them read every event as a kill or an objective.
    const isShop = (e: any) => e.kind === 'buy' || e.kind === 'sell'
    const shop = events
      .filter(isShop)
      .map((e) => ({ t: e.t, player: e.killer, item: Number(e.sub), sold: e.kind === 'sell' }))
    return { ...base, participants, timeline, events: events.filter((e) => !isShop(e)), shop }
  }

  /**
   * Each player's kit in one stored game, by PUUID: stat shards, skill order and shop actions
   * (bought and sold items, undos already taken back), for a client whose own copy of the game
   * lacks them (the League client keeps neither). Two flat reads by match id; stored data only.
   * Null for an unknown match or an excluded queue.
   */
  async getKits(matchId: string): Promise<Record<string, MatchKit> | null> {
    const escapedMatchId = escapeClickhouseString(matchId)
    const [matches, rows, events] = await Promise.all([
      rawRows(`SELECT queue_id FROM matches PREWHERE match_id = '${escapedMatchId}' LIMIT 1`),
      rawRows(
        `SELECT puuid, ${TIMELINE_PLAYER_COLUMNS.join(', ')}
         FROM participants
         PREWHERE match_id = '${escapedMatchId}'`
      ),
      rawRows(
        `SELECT DISTINCT t_ms, kind, sub, killer
         FROM match_events
         PREWHERE match_id = '${escapedMatchId}'
         WHERE kind IN ('buy', 'sell')
         ORDER BY t_ms ASC`
      ).catch(() => [] as unknown[][]),
    ])
    if (!matches.length || isExcludedQueue(Number(matches[0][0]))) return null
    return kitsOf(rows, events)
  }

  /**
   * One match as the match list reads it (the scoreboard's columns, no timeline nor events):
   * enough to score the lobby, for the match page's share card and its meta tags. Two flat reads
   * by match id. Null for an unknown match or an excluded queue, as `getById`.
   */
  async getSummaryById(matchId: string) {
    const escapedMatchId = escapeClickhouseString(matchId)
    const [matches, participants] = await Promise.all([
      readRows<any>(
        `SELECT ${matchPlan.select}
         FROM matches
         PREWHERE match_id = '${escapedMatchId}'
         LIMIT 1`,
        matchPlan
      ),
      readRows<any>(
        `SELECT ${summaryParticipantPlan.select}
         FROM participants
         PREWHERE match_id = '${escapedMatchId}'`,
        summaryParticipantPlan
      ),
    ])
    const base = matches[0]
    if (!base?.matchId || isExcludedQueue(base.queueId)) return null
    return { ...base, participants }
  }

  /**
   * The few facts two descriptions of a game must agree on (champions,
   * K/D/A, results, duration), for checking an upload against a stored game
   * without asking Riot. Two flat reads by match id, nothing else.
   */
  async getFacts(matchId: string) {
    const escapedMatchId = escapeClickhouseString(matchId)
    const [matches, players] = await Promise.all([
      rawRows(
        `SELECT duration_sec, map_id FROM matches PREWHERE match_id = '${escapedMatchId}' LIMIT 1`
      ),
      rawRows(
        `SELECT team_id, champion_id, kills, deaths, assists, win
         FROM participants
         PREWHERE match_id = '${escapedMatchId}'`
      ),
    ])
    if (!matches.length || !players.length) return null
    return {
      duration: Number(matches[0][0]) || 0,
      mapId: Number(matches[0][1]) || 0,
      players: players.map((row) => ({
        teamId: Number(row[0]) || 0,
        championId: Number(row[1]) || 0,
        kills: Number(row[2]) || 0,
        deaths: Number(row[3]) || 0,
        assists: Number(row[4]) || 0,
        win: Number(row[5]) === 1,
      })),
    }
  }

  /**
   * Get recent match participants for upsert operations.
   *
   * Same reason as the match list for using an `IN` set rather than a join:
   * a join here streams every participant row we have ever ingested.
   */
  async getRecentParticipants(
    /**
     * The site key's PUUID only: the players met are stored as profiles by their PUUID, and a
     * game another key stored carries that key's PUUIDs, which the site key cannot use.
     */
    puuid: string,
    limit: number = DEFAULT_MATCH_COUNT
  ): Promise<
    Array<{
      puuid: string
      gameName: string
      tagLine: string
      profileIconId: number
      summonerLevel: number
    }>
  > {
    const rows = await rawRows(`
      WITH my_matches AS (
        SELECT match_id
        FROM participants
        PREWHERE ${isPlayerSql(puuid)}
        ORDER BY game_start_ms DESC, match_id DESC
        LIMIT ${integer(limit, DEFAULT_MATCH_COUNT)}
      )
      SELECT
        puuid,
        argMax(riot_id_game_name, game_start_ms),
        argMax(riot_id_tag_line, game_start_ms),
        argMax(profile_icon_id, game_start_ms),
        argMax(summoner_level, game_start_ms)
      FROM participants
      WHERE match_id IN (SELECT match_id FROM my_matches)
      GROUP BY puuid
    `)

    return rows.map((row) => ({
      puuid: asString(row[0]),
      gameName: asString(row[1]),
      tagLine: asString(row[2]),
      profileIconId: Number(row[3]) || 0,
      summonerLevel: Number(row[4]) || 0,
    }))
  }
}

export default new MatchRepository()
