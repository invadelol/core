import logger from '@adonisjs/core/services/logger'
import db from '@adonisjs/lucid/services/db'
import clickhouse from 'adonisjs-clickhouse/services/main'
import riotApiService, { type RiotAPITypes } from '#services/riot/api'
import { inBackground } from '#services/riot/client'
import matchRepository from '#services/analytics/match_repository'
import pendingMatches, { type PendingAnswer } from '#services/pending_matches'
import identity from '#services/player_identity'
import { RiotBudget } from '#services/desktop/riot_budget'
import type { PlatformId } from '@fightmegg/riot-api'

type MatchCluster = Exclude<RiotAPITypes.Cluster, PlatformId.ESPORTS>

/** How long a post waits for the game Riot is asked for before it goes on without it. */
export const CLIP_GAME_WAIT_MS = 8_000

/** How often a waiting post looks whether the game is stored. */
const POLL_MS = 400

/** Around the game's start, the span of match-v5 ids asked for when the app did not name the game. */
const AROUND_MS = 20 * 60_000

/** League accounts of one person asked about for one post, at most. */
const MAX_ACCOUNTS = 3

/** match-v5 id lookups per routing cluster in any two minutes (one call each). */
export const LOOKUP_RIOT_BUDGET = 10

/** What a post that could not find its game yet is told to wait before trying again, in seconds. */
export const SEARCH_RETRY_AFTER = 20

/** Clips whose game is looked after: the ones posted within this span. */
export const SETTLE_WINDOW_MS = 2 * 86_400_000

/**
 * A missing game is asked for again only for clips this recent: match-v5 publishes a game minutes
 * after it ends, so one still missing hours later is a game Riot never gives (a custom game, the
 * Practice Tool), and asking on would only spend the Riot budget.
 */
export const ASK_AGAIN_MS = 6 * 3600_000

/** Clips looked after per round, newest first. */
const SETTLE_MAX = 200

/** One of the person's League accounts, with its platform (`EUW1`). */
export interface OwnedAccount {
  puuid: string
  platform: string
  shown?: boolean
}

/** A player's seat in a stored game. */
export interface Seat {
  matchId: string
  puuid: string
  championId: number
  platform: string
}

/**
 * What a post learns about a game core did not store:
 * - `stored`: it is stored now: look for the person in it;
 * - `fetching`: Riot is being asked for the game the app named; the clip goes online now and
 *   its game follows;
 * - `searching`: the app named no game and Riot lists none yet: ask again after `retryAfter`;
 * - `missing`: Riot has no such game (a custom game, the Practice Tool).
 */
export type Reached =
  | { status: 'stored' }
  | { status: 'fetching'; matchId: string }
  | { status: 'searching'; retryAfter: number }
  | { status: 'missing' }

/** A clip as the round reads it. */
interface SettleRow {
  id: string
  user_id: string
  puuid: string
  match_id: string
  platform: string
  champion_id: number
  status: string
  recap: unknown
  start_ms: number
  duration_ms: number
  created_at: Date
}

/** What the queue needs from the stores and from Riot (tests stand in for them). */
export interface ClipGameDeps {
  /** The games among `matchIds` that are stored. */
  stored(matchIds: string[]): Promise<Set<string>>
  /** Asks the pending queue for a game (at once, then as match-v5 publishes it). */
  request(matchId: string): Promise<PendingAnswer>
  /** Queues a game again for a later round (deduplicated, paced). */
  enqueue(matchId: string): boolean
  /** The match-v5 ids of `puuid` that started between `from` and `to` (epoch ms). */
  idsAround(puuid: string, cluster: MatchCluster, from: number, to: number): Promise<string[]>
  /** The seats of `puuids` in the stored games `matchIds`. */
  seats(matchIds: string[], puuids: string[]): Promise<Seat[]>
  /**
   * The other Riot keys' PUUIDs of these League accounts, each mapped to the account's own: a
   * game a crawler stored first carries its key's PUUIDs, never the site's.
   */
  aliases(puuids: string[]): Promise<Map<string, string>>
  /** Everyone who played a stored game, or null when it cannot be read. */
  players(matchId: string): Promise<string[] | null>
  /** Takes a clip down, with its files, comments and GGs. */
  purge(clipIds: string[]): Promise<void>
  /** Reads a clip's damage recap from its game's timeline. */
  recap(clip: {
    id: string
    matchId: string
    platform: string
    puuid: string
    startMs: number
    durationMs: number
  }): Promise<void>
  sleep(ms: number): Promise<void>
}

const defaults: ClipGameDeps = {
  stored: (matchIds) => matchRepository.getExistingIds(matchIds),
  request: (matchId) => pendingMatches.request(matchId),
  enqueue: (matchId) => pendingMatches.enqueue(matchId),
  idsAround: (puuid, cluster, from, to) =>
    inBackground(() =>
      riotApiService.client.matchV5.getIdsByPuuid({
        puuid,
        cluster,
        params: {
          startTime: Math.floor(from / 1000),
          endTime: Math.ceil(to / 1000),
          count: 5,
        },
      })
    ),
  seats: async (matchIds, puuids) => {
    if (!matchIds.length || !puuids.length) return []
    const result = await clickhouse.query({
      query: `SELECT match_id, puuid, champion_id, platform
              FROM participants
              PREWHERE puuid IN {puuids:Array(String)}
              WHERE match_id IN {matchIds:Array(String)}`,
      query_params: { puuids, matchIds },
      format: 'JSONEachRow',
    })
    const rows = ((await result.json()) ?? []) as {
      match_id: string
      puuid: string
      champion_id: number
      platform: string
    }[]
    return rows.map((r) => ({
      matchId: r.match_id,
      puuid: r.puuid,
      championId: Number(r.champion_id),
      platform: r.platform,
    }))
  },
  aliases: (puuids) => aliasesOf(puuids),
  players: async (matchId) => {
    const match = await matchRepository.getSummaryById(matchId).catch(() => null)
    if (!match?.participants?.length) return null
    return match.participants.map((p: { puuid?: unknown }) => String(p.puuid ?? ''))
  },
  // Imported when first needed: the clip service asks this module for its games.
  purge: async (clipIds) => {
    const { default: clipService } = await import('#services/clips/clip_service')
    await clipService.purge(clipIds)
  },
  recap: async (clip) => {
    const { default: clipService } = await import('#services/clips/clip_service')
    await clipService.recap(clip)
  },
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}

/** The routing cluster of a platform (`EUW1` → europe); null for an unknown one. */
function clusterOfPlatform(platform: string): MatchCluster | null {
  try {
    return riotApiService.platformToRegion(platform) as MatchCluster
  } catch {
    return null
  }
}

const unique = <T>(values: T[]) => [...new Set(values)]

/** `ClipGameDeps.aliases` from the stored Riot IDs (`player_identity`); none when it cannot read. */
export async function aliasesOf(puuids: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  for (const puuid of unique(puuids)) {
    const all = await identity.puuidsOf(puuid).catch(() => [puuid])
    for (const alias of all) if (alias !== puuid && !out.has(alias)) out.set(alias, puuid)
  }
  return out
}

/**
 * The game of a clip that core does not store. The desktop app sends core only the signed-in
 * player's own ranked games, so a normal game, an ARAM game or a game posted from before its
 * upload is often not stored when its clip is posted. Core asks Riot for it itself: match-v5 by
 * the id the app named (or the person's ids around the game's start when it named none), through
 * the pending queue, behind every visitor's request and under its own budget. A game Riot gives
 * within a few seconds is stored and the post goes on as usual; otherwise the clip goes online
 * with its game to follow, and a round every few minutes ([`settle`]) links it once the game is
 * stored: the person's seat in it (their League account and champion), or the clip taken down
 * when none of their accounts played it.
 */
export class ClipGames {
  lookups = new RiotBudget(LOOKUP_RIOT_BUDGET)
  wait = CLIP_GAME_WAIT_MS
  now = () => Date.now()

  /** Clips whose recap a round asked for in this process (once each). */
  private recapped = new Set<string>()

  constructor(public deps: ClipGameDeps = defaults) {}

  /** Asks Riot for the game of a post core could not find among the stored ones. */
  async reach(
    accounts: OwnedAccount[],
    q: { matchId: string | null; started: number }
  ): Promise<Reached> {
    let ids: string[]
    if (q.matchId) {
      ids = [q.matchId]
    } else {
      const around = await this.around(accounts, q.started)
      if (!around?.length) return { status: 'searching', retryAfter: SEARCH_RETRY_AFTER }
      ids = around
    }
    const known = await this.deps.stored(ids)
    if (ids.some((id) => known.has(id))) return { status: 'stored' }

    const answers = await Promise.all(ids.map((id) => this.deps.request(id)))
    if (answers.every((a) => a.status === 'missing')) return { status: 'missing' }
    const deadline = this.now() + this.wait
    while (this.now() < deadline) {
      await this.deps.sleep(POLL_MS)
      const stored = await this.deps.stored(ids)
      if (ids.some((id) => stored.has(id))) return { status: 'stored' }
    }
    if (q.matchId) return { status: 'fetching', matchId: q.matchId }
    return { status: 'searching', retryAfter: SEARCH_RETRY_AFTER }
  }

  /**
   * The person's match-v5 ids around a game's start, from up to three of their League accounts;
   * null when Riot could not be asked now (the budget is spent, Riot failed).
   */
  private async around(accounts: OwnedAccount[], started: number) {
    const picked = [...accounts].sort((a, b) => Number(!!b.shown) - Number(!!a.shown))
    const ids: string[] = []
    let asked = false
    for (const account of picked.slice(0, MAX_ACCOUNTS)) {
      const cluster = clusterOfPlatform(account.platform)
      if (!cluster || !this.lookups.take(cluster)) continue
      try {
        ids.push(
          ...(await this.deps.idsAround(
            account.puuid,
            cluster,
            started - AROUND_MS,
            started + AROUND_MS
          ))
        )
        asked = true
      } catch (error) {
        logger.warn({ err: error }, 'clip game lookup failed')
      }
    }
    return asked ? unique(ids).slice(0, 5) : null
  }

  /**
   * One round over the clips posted lately: their games still missing are asked for again (the
   * pending queue paces it), and each clip whose game is stored is linked to the person's seat
   * in it. A clip none of the person's League accounts played is taken down.
   */
  async settle() {
    const rows = (await db
      .from('invade_clip')
      .where('created_at', '>', new Date(this.now() - SETTLE_WINDOW_MS))
      .orderBy('created_at', 'desc')
      .limit(SETTLE_MAX)
      .select(
        'id',
        'user_id',
        'puuid',
        'match_id',
        'platform',
        'champion_id',
        'status',
        'recap',
        'start_ms',
        'duration_ms',
        'created_at'
      )) as SettleRow[]
    const result = { queued: 0, linked: 0, removed: 0 }
    if (!rows.length) return result
    const games = unique(rows.map((r) => r.match_id))
    const stored = await this.deps.stored(games)
    const recent = new Set(
      rows
        .filter((r) => new Date(r.created_at).getTime() > this.now() - ASK_AGAIN_MS)
        .map((r) => r.match_id)
    )
    for (const id of games) {
      if (!stored.has(id) && recent.has(id) && this.deps.enqueue(id)) result.queued++
    }
    const ready = rows.filter((r) => stored.has(r.match_id))
    if (!ready.length) return result

    // Every League account the person ever added: a game played before one was removed is theirs.
    const owned = await db
      .from('invade_owned_account')
      .whereIn('user_id', unique(ready.map((r) => r.user_id)))
      .select('user_id', 'puuid')
    const accountsOf = new Map<string, string[]>()
    for (const o of owned)
      accountsOf.set(o.user_id, [...(accountsOf.get(o.user_id) ?? []), o.puuid])
    const ownedPuuids = unique([
      ...owned.map((o) => o.puuid as string),
      ...ready.map((r) => r.puuid),
    ])
    const readyIds = unique(ready.map((r) => r.match_id))
    let seats = await this.deps.seats(readyIds, ownedPuuids)
    // A game another Riot key stored first (the crawlers store most ranked games) names the
    // person under that key's PUUID: looked for under those too, each seat put back on the
    // account's own PUUID.
    const unseated = ready.filter((r) => !seats.some((s) => s.matchId === r.match_id))
    const found = unseated.length
      ? await this.deps.aliases(ownedPuuids).catch(() => null)
      : new Map<string, string>()
    const aliases = found ?? new Map<string, string>()
    if (aliases.size) {
      const more = await this.deps.seats(unique(unseated.map((r) => r.match_id)), [
        ...aliases.keys(),
      ])
      seats = [...seats, ...more.map((s) => ({ ...s, puuid: aliases.get(s.puuid) ?? s.puuid }))]
    }
    const seatOf = (matchId: string, puuid: string) =>
      seats.find((s) => s.matchId === matchId && s.puuid === puuid)

    for (const clip of ready) {
      const seat =
        seatOf(clip.match_id, clip.puuid) ??
        (accountsOf.get(clip.user_id) ?? [])
          .map((puuid) => seatOf(clip.match_id, puuid))
          .find(Boolean)
      if (seat) {
        if (
          seat.puuid !== clip.puuid ||
          seat.championId !== Number(clip.champion_id) ||
          seat.platform !== clip.platform
        ) {
          await this.link(clip, seat)
          result.linked++
        }
        if (clip.status === 'ready' && clip.recap === null && !this.recapped.has(clip.id)) {
          this.recapped.add(clip.id)
          void this.deps
            .recap({
              id: clip.id,
              matchId: clip.match_id,
              platform: seat.platform,
              puuid: seat.puuid,
              startMs: clip.start_ms,
              durationMs: clip.duration_ms,
            })
            .catch((error) => logger.warn({ err: error, clip: clip.id }, 'clip recap failed'))
        }
        continue
      }
      // Seats are read from the stored players: a game whose players cannot be read yet waits,
      // and so does every clip while the other keys' PUUIDs cannot be read.
      const players = found ? await this.deps.players(clip.match_id) : null
      if (!players || players.length < 2) continue
      const mine = new Set([...(accountsOf.get(clip.user_id) ?? []), clip.puuid])
      for (const [alias, own] of aliases) if (mine.has(own)) mine.add(alias)
      if (players.some((p) => mine.has(p))) continue
      await this.deps.purge([clip.id])
      result.removed++
      logger.warn(
        { clip: clip.id },
        'clip taken down: none of its poster’s accounts played its game'
      )
    }
    return result
  }

  /** The clip, and its feed item, on the person's seat in the game. */
  private async link(clip: SettleRow, seat: Seat) {
    await db.transaction(async (trx) => {
      await trx.from('invade_clip').where('id', clip.id).update({
        puuid: seat.puuid,
        champion_id: seat.championId,
        platform: seat.platform,
      })
      await trx
        .from('invade_feed_item')
        .where((q) => q.where('clip_id', clip.id).orWhere('group_clip_id', clip.id))
        .update({ puuid: seat.puuid, champion_id: seat.championId })
    })
  }
}

/** Looks after the games of the clips posted lately, every two minutes (production). */
export function startClipGameJobs() {
  const run = () =>
    clipGames
      .settle()
      .then((done) => {
        if (done.linked || done.removed) logger.info(done, 'clip games linked')
      })
      .catch((error) => logger.warn({ err: error }, 'clip games round failed'))
  setTimeout(run, 30_000).unref()
  setInterval(run, 2 * 60_000).unref()
}

const clipGames = new ClipGames()
export default clipGames
