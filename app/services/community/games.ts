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
const kept = new Map<string, MatchSummary | null>()

function remember(key: string, value: MatchSummary | null) {
  if (kept.size >= KEEP) kept.delete(kept.keys().next().value as string)
  kept.set(key, value)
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
