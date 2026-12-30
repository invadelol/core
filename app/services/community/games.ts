import db from '@adonisjs/lucid/services/db'
import { summaryOf, type MatchSummary } from '@invadelol/ui/logic'
import matchRepository from '#services/analytics/match_repository'
import clickhouse from 'adonisjs-clickhouse/services/main'
import { escapeClickhouseString } from '#utils/clickhouse'
import { detailOf } from '../../../inertia/lib/match.js'
import type { Match } from '../../../inertia/lib/types.js'
import type { FeedGame } from '#services/community/types'

/**
 * Games as the feed draws them (a player's match row), read from the games invade.lol already
 * stores: ClickHouse only, never Riot. A game never changes once played, so a row is kept in a
 * bounded memory cache and a feed item keeps the row it was made with.
 */

/** One positional result set. */
async function rawRows(query: string): Promise<unknown[][]> {
  const result = await clickhouse.query({ query, format: 'JSONCompactEachRow' })
  return (await result.json<unknown[]>()) ?? []
}

const KEEP = 2000
/** A game shorter than this (seconds) is a remake: it counts for no one. */
const REMAKE_SECONDS = 300
const kept = new Map<string, MatchSummary | null>()

function remember(key: string, value: MatchSummary | null) {
  if (kept.size >= KEEP) kept.delete(kept.keys().next().value as string)
  kept.set(key, value)
}

/** What a League account did over a period (`formOf`). */
export interface PlayerForm {
  puuid: string
  games: number
  wins: number
  kills: number
  deaths: number
  assists: number
  damage: number
  cs: number
  vision: number
  minutes: number
  /** Games started between midnight and 6 a.m. */
  night: number
  /** Games on their most played champion. */
  oneChampion: number
  /** Won or not, oldest first. */
  results: boolean[]
}

/** One League account's stored game, for a group's stats (`gamesOf`). */
export interface StatGame {
  matchId: string
  puuid: string
  at: number
  win: boolean
  championId: number
  minutes: number
  queueId: number
  kills: number
  assists: number
  /** Its team's kills. */
  teamKills: number
  /** The champions it played against. */
  foes: number[]
}

export interface GameRef {
  matchId: string
  puuid: string
}

const keyOf = (ref: GameRef) => `${ref.matchId}:${ref.puuid}`

class CommunityGames {
  /** Each game's row for its player, in one read for those not kept (100 at most). */
  async summaries(refs: GameRef[]): Promise<Map<string, MatchSummary>> {
    const out = new Map<string, MatchSummary>()
    const missing: GameRef[] = []
    for (const ref of refs.slice(0, 100)) {
      const key = keyOf(ref)
      if (kept.has(key)) {
        const found = kept.get(key)
        if (found) out.set(key, found)
      } else missing.push(ref)
    }
    if (missing.length) {
      const matches = (await matchRepository.getByIds(missing.map((r) => r.matchId))) as Match[]
      const byId = new Map(matches.map((m) => [m.matchId, m]))
      for (const ref of missing) {
        const match = byId.get(ref.matchId)
        const summary = match ? summaryOf(detailOf(match), ref.puuid, ref.matchId) : null
        // A game not stored yet is asked again next time.
        if (match) remember(keyOf(ref), summary)
        if (summary) out.set(keyOf(ref), summary)
      }
    }
    return out
  }

  async summary(ref: GameRef) {
    const found = await this.summaries([ref])
    return found.get(keyOf(ref)) ?? null
  }

  /** The LP each game won or lost its player, when the app sent it and core accepted it. */
  async lpOf(refs: GameRef[]): Promise<Map<string, number>> {
    const out = new Map<string, number>()
    if (!refs.length) return out
    const result = await db.rawQuery(
      `SELECT match_id, puuid, delta FROM lp_change
       WHERE (match_id, puuid) IN (SELECT * FROM unnest(:ids::text[], :puuids::text[]))
         AND status = 'accepted'`,
      { ids: refs.map((r) => r.matchId), puuids: refs.map((r) => r.puuid) }
    )
    for (const row of result.rows) out.set(`${row.match_id}:${row.puuid}`, Number(row.delta))
    return out
  }

  /** Feed rows of games: the player (a person's id), the row, the LP. */
  async feedGames(refs: (GameRef & { player: string })[]): Promise<Map<string, FeedGame>> {
    const [rows, lp] = await Promise.all([this.summaries(refs), this.lpOf(refs)])
    const out = new Map<string, FeedGame>()
    for (const ref of refs) {
      const game = rows.get(keyOf(ref))
      if (game) out.set(keyOf(ref), { player: ref.player, game, lp: lp.get(keyOf(ref)) ?? null })
    }
    return out
  }

  /** The newest stored games of some League accounts, each with whose it is. */
  async recentOf(puuids: string[], limit: number): Promise<GameRef[]> {
    if (!puuids.length) return []
    const list = puuids.map((p) => `'${escapeClickhouseString(p)}'`).join(',')
    const rows = await rawRows(`
      SELECT match_id, puuid FROM participants
      PREWHERE puuid IN (${list})
      ORDER BY game_start_ms DESC, match_id DESC
      LIMIT ${Math.max(1, Math.min(50, Math.trunc(limit)))}
    `)
    return rows.map((row) => ({ matchId: String(row[0]), puuid: String(row[1]) }))
  }

  /**
   * Some League accounts' stored games of some queues, newest first, one row per account in a
   * game (a group's history): started before `before` (epoch ms) when given, `limit` rows at most,
   * only among `matchIds` when given.
   */
  async rankedOf(
    puuids: string[],
    queueIds: readonly number[],
    before: number | null,
    limit: number,
    matchIds?: string[]
  ): Promise<{ matchId: string; puuid: string; at: number; queueId: number }[]> {
    if (!puuids.length || !queueIds.length || matchIds?.length === 0) return []
    const list = puuids.map((p) => `'${escapeClickhouseString(p)}'`).join(',')
    const queues = queueIds.map((q) => Math.trunc(Number(q))).join(',')
    const matches = matchIds?.map((m) => `'${escapeClickhouseString(m)}'`).join(',')
    const rows = await rawRows(`
      SELECT match_id, puuid, game_start_ms, queue_id FROM participants
      PREWHERE puuid IN (${list})
      WHERE queue_id IN (${queues})
        ${matches ? `AND match_id IN (${matches})` : ''}
        ${before === null ? '' : `AND game_start_ms < ${Math.trunc(before)}`}
      ORDER BY game_start_ms DESC, match_id DESC
      LIMIT ${Math.max(1, Math.min(200, Math.trunc(limit)))}
    `)
    return rows.map((row) => ({
      matchId: String(row[0]),
      puuid: String(row[1]),
      at: Number(row[2]),
      queueId: Number(row[3]),
    }))
  }

  /**
   * Every pair of these League accounts who played on the same side, in their stored games of
   * some queues started since `since` (epoch ms): how many games and how many won, remakes (under
   * five minutes) left out. Also how many stored games of theirs that counts on, and the oldest.
   */
  async duosOf(
    puuids: string[],
    queueIds: readonly number[],
    since: number
  ): Promise<{
    duos: { a: string; b: string; games: number; wins: number; last: number }[]
    stored: number
    oldest: number | null
  }> {
    if (puuids.length < 2 || !queueIds.length) return { duos: [], stored: 0, oldest: null }
    const list = puuids.map((p) => `'${escapeClickhouseString(p)}'`).join(',')
    const queues = queueIds.map((q) => Math.trunc(Number(q))).join(',')
    const from = Math.max(0, Math.trunc(since))
    const seated = `
      SELECT match_id, puuid, team_id, win, game_start_ms FROM participants
      PREWHERE puuid IN (${list})
      WHERE queue_id IN (${queues}) AND game_start_ms >= ${from}`
    const [pairs, total] = await Promise.all([
      rawRows(`
        WITH p AS (${seated}),
        pairs AS (
          SELECT a.match_id AS m, a.puuid AS x, b.puuid AS y, a.win AS w, a.game_start_ms AS at
          FROM p AS a INNER JOIN p AS b ON a.match_id = b.match_id AND a.team_id = b.team_id
          WHERE a.puuid < b.puuid
        )
        SELECT x, y, count(), sum(w), max(at) FROM pairs
        WHERE m NOT IN (
          SELECT match_id FROM matches
          WHERE match_id IN (SELECT m FROM pairs) AND duration_sec < ${REMAKE_SECONDS}
        )
        GROUP BY x, y
      `),
      rawRows(`SELECT uniqExact(match_id), min(game_start_ms) FROM (${seated})`),
    ])
    const stored = Number(total[0]?.[0] ?? 0)
    return {
      duos: pairs.map((row) => ({
        a: String(row[0]),
        b: String(row[1]),
        games: Number(row[2]),
        wins: Number(row[3]),
        last: Number(row[4]),
      })),
      stored,
      oldest: stored ? Number(total[0]?.[1]) : null,
    }
  }

  /**
   * What each of these League accounts did in their stored games of some queues since `since`
   * (epoch ms), remakes left out: games, wins, kills, deaths, assists, damage, CS, vision, minutes
   * played, games started at night (midnight to 6 a.m. at `offset` minutes from UTC), their most
   * played champion's games, and their results in order (oldest first, for streaks).
   */
  async formOf(
    puuids: string[],
    queueIds: readonly number[],
    since: number,
    offset: number
  ): Promise<PlayerForm[]> {
    if (!puuids.length || !queueIds.length) return []
    const list = puuids.map((p) => `'${escapeClickhouseString(p)}'`).join(',')
    const queues = queueIds.map((q) => Math.trunc(Number(q))).join(',')
    const from = Math.max(0, Math.trunc(since))
    const shift = Math.trunc(offset) * 60
    const rows = await rawRows(`
      WITH p AS (
        SELECT match_id, puuid, win, kills, deaths, assists, dmg_to_champ, total_cs, vision_score,
               champion_id, game_start_ms
        FROM participants
        PREWHERE puuid IN (${list})
        WHERE queue_id IN (${queues}) AND game_start_ms >= ${from}
      ),
      d AS (
        SELECT match_id, duration_sec FROM matches
        WHERE match_id IN (SELECT match_id FROM p) AND duration_sec >= ${REMAKE_SECONDS}
      )
      SELECT p.puuid, count(), sum(p.win), sum(p.kills), sum(p.deaths), sum(p.assists),
             sum(p.dmg_to_champ), sum(p.total_cs), sum(p.vision_score), sum(d.duration_sec) / 60,
             countIf(intDiv(toUInt64(p.game_start_ms / 1000) + ${shift}, 3600) % 24 < 6),
             max(c.games),
             arrayMap(t -> t.2, arraySort(groupArray((p.game_start_ms, p.win))))
      FROM p INNER JOIN d ON d.match_id = p.match_id
      LEFT JOIN (
        SELECT puuid, champion_id, count() AS games FROM p GROUP BY puuid, champion_id
      ) AS c ON c.puuid = p.puuid AND c.champion_id = p.champion_id
      GROUP BY p.puuid
    `)
    return rows.map((row) => ({
      puuid: String(row[0]),
      games: Number(row[1]),
      wins: Number(row[2]),
      kills: Number(row[3]),
      deaths: Number(row[4]),
      assists: Number(row[5]),
      damage: Number(row[6]),
      cs: Number(row[7]),
      vision: Number(row[8]),
      minutes: Number(row[9]),
      night: Number(row[10]),
      oneChampion: Number(row[11]),
      results: (row[12] as unknown[]).map((w) => Number(w) === 1),
    }))
  }

  /**
   * These League accounts' stored games of some queues since `since` (epoch ms), remakes left out,
   * newest first and `limit` rows at most: one row per account in a game, with its team's kills
   * and the champions it played against (a group's stats, §15.9).
   */
  async gamesOf(
    puuids: string[],
    queueIds: readonly number[],
    since: number,
    limit = 4000
  ): Promise<StatGame[]> {
    if (!puuids.length || !queueIds.length) return []
    const list = puuids.map((p) => `'${escapeClickhouseString(p)}'`).join(',')
    const queues = queueIds.map((q) => Math.trunc(Number(q))).join(',')
    const rows = await rawRows(`
      WITH p AS (
        SELECT match_id, puuid, team_id, win, champion_id, kills, assists, queue_id, game_start_ms
        FROM participants
        PREWHERE puuid IN (${list})
        WHERE queue_id IN (${queues}) AND game_start_ms >= ${Math.max(0, Math.trunc(since))}
        ORDER BY game_start_ms DESC, match_id DESC
        LIMIT ${Math.max(1, Math.min(4000, Math.trunc(limit)))}
      ),
      d AS (
        SELECT match_id, duration_sec FROM matches
        WHERE match_id IN (SELECT match_id FROM p) AND duration_sec >= ${REMAKE_SECONDS}
      ),
      o AS (
        SELECT match_id, team_id, champion_id, kills FROM participants
        WHERE match_id IN (SELECT match_id FROM d)
      )
      SELECT p.match_id, p.puuid, p.game_start_ms, p.win, p.champion_id, d.duration_sec,
             p.queue_id, p.kills, p.assists,
             sumIf(o.kills, o.team_id = p.team_id),
             groupArrayIf(o.champion_id, o.team_id != p.team_id)
      FROM p
      INNER JOIN d ON d.match_id = p.match_id
      INNER JOIN o ON o.match_id = p.match_id
      GROUP BY p.match_id, p.puuid, p.game_start_ms, p.win, p.champion_id, d.duration_sec,
               p.queue_id, p.kills, p.assists
      ORDER BY p.game_start_ms DESC, p.match_id DESC
    `)
    return rows.map((row) => ({
      matchId: String(row[0]),
      puuid: String(row[1]),
      at: Number(row[2]),
      win: Number(row[3]) === 1,
      championId: Number(row[4]),
      minutes: Number(row[5]) / 60,
      queueId: Number(row[6]),
      kills: Number(row[7]),
      assists: Number(row[8]),
      teamKills: Number(row[9]),
      foes: (row[10] as unknown[]).map(Number),
    }))
  }

  /**
   * The games of some queues these League accounts started between `since` and `until` (epoch
   * ms), remakes left out, oldest first: when, and the champion (a group's challenge, §15.12).
   */
  async startsOf(
    puuids: string[],
    queueIds: readonly number[],
    since: number,
    until: number,
    limit = 12_000
  ): Promise<{ puuid: string; matchId: string; at: number; championId: number }[]> {
    if (!puuids.length || !queueIds.length || until < since) return []
    const list = puuids.map((p) => `'${escapeClickhouseString(p)}'`).join(',')
    const queues = queueIds.map((q) => Math.trunc(Number(q))).join(',')
    const from = Math.max(0, Math.trunc(since))
    const to = Math.max(from, Math.trunc(until))
    const rows = await rawRows(`
      WITH p AS (
        SELECT match_id, puuid, champion_id, game_start_ms
        FROM participants
        PREWHERE puuid IN (${list})
        WHERE queue_id IN (${queues}) AND game_start_ms >= ${from} AND game_start_ms <= ${to}
      )
      SELECT p.puuid, p.match_id, p.game_start_ms, p.champion_id
      FROM p
      INNER JOIN (
        SELECT match_id FROM matches
        WHERE match_id IN (SELECT match_id FROM p) AND duration_sec >= ${REMAKE_SECONDS}
      ) d ON d.match_id = p.match_id
      ORDER BY p.game_start_ms, p.match_id
      LIMIT ${Math.max(1, Math.min(20_000, Math.trunc(limit)))}
    `)
    return rows.map((row) => ({
      puuid: String(row[0]),
      matchId: String(row[1]),
      at: Number(row[2]),
      championId: Number(row[3]),
    }))
  }

  /**
   * The champions these League accounts played most in their stored games of some queues since
   * `since` (epoch ms), remakes left out: each with its games and wins, most played first.
   */
  async championsOf(
    puuids: string[],
    queueIds: readonly number[],
    since: number,
    limit = 3
  ): Promise<{ championId: number; games: number; wins: number }[]> {
    if (!puuids.length || !queueIds.length) return []
    const list = puuids.map((p) => `'${escapeClickhouseString(p)}'`).join(',')
    const queues = queueIds.map((q) => Math.trunc(Number(q))).join(',')
    const rows = await rawRows(`
      WITH p AS (
        SELECT match_id, champion_id, win FROM participants
        PREWHERE puuid IN (${list})
        WHERE queue_id IN (${queues}) AND game_start_ms >= ${Math.max(0, Math.trunc(since))}
      )
      SELECT champion_id, count() AS games, sum(win) FROM p
      WHERE match_id NOT IN (
        SELECT match_id FROM matches
        WHERE match_id IN (SELECT match_id FROM p) AND duration_sec < ${REMAKE_SECONDS}
      )
      GROUP BY champion_id ORDER BY games DESC, champion_id LIMIT ${Math.max(1, Math.min(10, Math.trunc(limit)))}
    `)
    return rows.map((row) => ({
      championId: Number(row[0]),
      games: Number(row[1]),
      wins: Number(row[2]),
    }))
  }

  /**
   * A group's board (§15.11) from these League accounts' stored Solo/Duo games, remakes left out:
   * what each did since `since` (games, wins, kills, deaths, assists, most played champion and
   * role) and their last `last` games of the season, newest first.
   */
  async boardOf(
    puuids: string[],
    since: number,
    seasonStart: number,
    last: number
  ): Promise<{
    forms: Map<
      string,
      {
        games: number
        wins: number
        kills: number
        deaths: number
        assists: number
        championId: number | null
        role: string | null
      }
    >
    last: Map<string, { at: number; win: boolean; championId: number; role: string }[]>
  }> {
    const forms = new Map()
    const recent = new Map<
      string,
      { at: number; win: boolean; championId: number; role: string }[]
    >()
    if (!puuids.length) return { forms, last: recent }
    const list = puuids.map((p) => `'${escapeClickhouseString(p)}'`).join(',')
    const seated = (from: number) => `
      WITH p AS (
        SELECT match_id, puuid, win, kills, deaths, assists, champion_id, team_position, game_start_ms
        FROM participants
        PREWHERE puuid IN (${list})
        WHERE queue_id = 420 AND game_start_ms >= ${Math.max(0, Math.trunc(from))}
      )
      SELECT * FROM p WHERE match_id IN (
        SELECT match_id FROM matches
        WHERE match_id IN (SELECT match_id FROM p) AND duration_sec >= ${REMAKE_SECONDS}
      )`
    const [period, lastRows] = await Promise.all([
      rawRows(`
        SELECT puuid, count(), sum(win), sum(kills), sum(deaths), sum(assists),
               topK(1)(champion_id), topK(1)(team_position)
        FROM (${seated(since)}) GROUP BY puuid
      `),
      rawRows(`
        SELECT puuid, game_start_ms, win, champion_id, team_position FROM (${seated(seasonStart)})
        ORDER BY game_start_ms DESC, match_id DESC
        LIMIT ${Math.max(1, Math.min(20, Math.trunc(last)))} BY puuid
      `),
    ])
    for (const row of period) {
      const champion = (row[6] as unknown[])[0]
      const role = (row[7] as unknown[])[0]
      forms.set(String(row[0]), {
        games: Number(row[1]),
        wins: Number(row[2]),
        kills: Number(row[3]),
        deaths: Number(row[4]),
        assists: Number(row[5]),
        championId: champion === undefined ? null : Number(champion),
        role: role ? String(role) : null,
      })
    }
    for (const row of lastRows) {
      const puuid = String(row[0])
      recent.set(puuid, [
        ...(recent.get(puuid) ?? []),
        {
          at: Number(row[1]),
          win: Number(row[2]) === 1,
          championId: Number(row[3]),
          role: String(row[4] ?? ''),
        },
      ])
    }
    return { forms, last: recent }
  }

  /** Who of a stored game's players are these League accounts, with their champion and side. */
  async seats(matchId: string, puuids: string[]) {
    if (!puuids.length) return []
    const list = puuids.map((p) => `'${escapeClickhouseString(p)}'`).join(',')
    const rows = await rawRows(`
      SELECT puuid, champion_id, team_id FROM participants
      PREWHERE puuid IN (${list})
      WHERE match_id = '${escapeClickhouseString(matchId)}'
      LIMIT 10
    `)
    return rows.map((row) => ({
      puuid: String(row[0]),
      championId: Number(row[1]),
      teamId: Number(row[2]),
    }))
  }

  /** Every player of some stored games (20 at most): the game, their PUUID, champion and side. */
  async playersOf(matchIds: string[]) {
    const ids = [...new Set(matchIds)].slice(0, 20)
    if (!ids.length) return []
    const list = ids.map((id) => `'${escapeClickhouseString(id)}'`).join(',')
    const rows = await rawRows(`
      SELECT match_id, puuid, champion_id, team_id FROM participants
      WHERE match_id IN (${list})
      LIMIT ${ids.length * 16}
    `)
    return rows.map((row) => ({
      matchId: String(row[0]),
      puuid: String(row[1]),
      championId: Number(row[2]),
      teamId: Number(row[3]),
    }))
  }

  /** Every player of a stored game: their PUUID, champion and side. */
  async players(matchId: string) {
    const rows = await rawRows(`
      SELECT puuid, champion_id, team_id FROM participants
      WHERE match_id = '${escapeClickhouseString(matchId)}'
      LIMIT 20
    `)
    return rows.map((row) => ({
      puuid: String(row[0]),
      championId: Number(row[1]),
      teamId: Number(row[2]),
    }))
  }
}

export default new CommunityGames()
