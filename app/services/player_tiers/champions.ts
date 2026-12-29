import db from '@adonisjs/lucid/services/db'
import logger from '@adonisjs/core/services/logger'
import { SEASON_START_MS } from '#config/constants'
import statsRepository from '#services/analytics/stats_repository'
import championStatsService from '#services/champion_stats_service'
import playerIdentity from '#services/player_identity'
import riotAssets from '#services/riot/assets'
import { ROLES, type Lane } from '../../../inertia/lib/champions.js'
import type { PickerChampion } from '../../../inertia/lib/player_tiers.js'

/** Summoner's Rift with roles: Ranked Solo, Flex, Draft, Quickplay and Swiftplay. */
const QUEUES = [420, 440, 400, 490, 480]
/** A champion counts as played in a role from this share of its games on the patch. */
const LANE_SHARE = 0.08
/** How long the editor waits for what only makes it nicer. */
const WAIT_MS = 1500
/** The person's own champions offered first. */
const PLAYED_MAX = 24

async function within<T>(task: Promise<T>, fallback: T, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([
      task,
      new Promise<T>((done) => {
        timer = setTimeout(() => done(fallback), WAIT_MS)
      }),
    ])
  } catch (error) {
    logger.warn({ err: error }, `player tier lists: ${what} unavailable`)
    return fallback
  } finally {
    clearTimeout(timer)
  }
}

/** Every champion's name by id, as the game has them today. */
export async function championRoster(): Promise<Map<number, string>> {
  const list = await riotAssets.championList()
  return new Map(list.map((c) => [c.id, c.name]))
}

/** The roles each champion is played in on the newest patch, for the picker's filter. */
async function lanes(): Promise<Map<number, Lane[]>> {
  const filter = await championStatsService.filter({})
  const out = new Map<number, Lane[]>()
  if (!filter) return out
  const { roles } = await championStatsService.summary(filter)
  const games = new Map<number, number>()
  for (const r of roles) games.set(r.champion, (games.get(r.champion) ?? 0) + r.games)
  for (const role of ROLES) {
    for (const r of roles) {
      if (r.position !== role.position) continue
      if (r.games < (games.get(r.champion) ?? 0) * LANE_SHARE) continue
      out.set(r.champion, [...(out.get(r.champion) ?? []), role.lane])
    }
  }
  return out
}

/** Every champion the picker offers, by name. */
export async function pickerChampions(): Promise<PickerChampion[]> {
  const [roster, played] = await Promise.all([
    championRoster(),
    within(lanes(), new Map<number, Lane[]>(), 'champion roles'),
  ])
  return [...roster].map(([id, name]) => ({ id, name, lanes: played.get(id) ?? [] }))
}

/**
 * The person's own champions, most played first: this season's games of all their League accounts,
 * then those they have the most mastery on.
 */
export async function playedBy(userId: string): Promise<number[]> {
  const rows = await db
    .from('invade_owned_account')
    .where('user_id', userId)
    .whereNull('removed_at')
    .select('puuid')
  const puuids = rows.map((r) => String(r.puuid))
  if (!puuids.length) return []
  const [season, mastery] = await Promise.all([
    within(
      Promise.all(puuids.map((puuid) => playerIdentity.puuidsOf(puuid)))
        .then((all) =>
          statsRepository.getSeasonPool(all.flat(), { sinceMs: SEASON_START_MS, queueIds: QUEUES })
        )
        .then((pool) => pool.champions.map((c) => c.championId)),
      [] as number[],
      'season champions'
    ),
    within(
      db
        .from('player_mastery')
        .whereIn('puuid', puuids)
        .select('entries')
        .then((found) =>
          found
            .flatMap((r) => (Array.isArray(r.entries) ? r.entries : []))
            .sort((a, b) => Number(b.championPoints) - Number(a.championPoints))
            .map((e) => Number(e.championId))
        ),
      [] as number[],
      'mastery'
    ),
  ])
  return [...new Set([...season, ...mastery])].filter((id) => id > 0).slice(0, PLAYED_MAX)
}
