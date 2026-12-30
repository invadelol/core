import riotApiService, { type RiotAPITypes } from '#services/riot/api'
import matchRepository from '#services/analytics/match_repository'
import ingestionService from '#services/analytics/ingestion_service'
import SummonerUpdated from '#events/summoner_updated'
import Summoner from '#models/summoner'
import compressionService from '#services/compression_service'
import drive from '@adonisjs/drive/services/main'
import logger from '@adonisjs/core/services/logger'
import { invalidateResponseCache } from '#services/http_response_cache'
import type { PlatformId } from '@fightmegg/riot-api'
import { DEFAULT_MATCH_COUNT } from '#config/constants'
import { SyncGuard } from '#utils/sync_guard'
import { platformFromMatchId, toInt } from '#utils/clickhouse'
import matchSourceService from '#services/match_source_service'
import { riotCompleteness } from '#services/desktop/conversion'
import { isExcludedQueue } from '#constants/riot'
import { riotErrorStatus } from '#utils/riot_errors'
import pendingMatches from '#services/pending_matches'
import { timelineKept } from '#services/timeline_retention'
import { TooManyRequestsException } from '#exceptions/too_many_requests_exception'

type MatchCluster = Exclude<RiotAPITypes.Cluster, PlatformId.ESPORTS>
/** A game a sync stored (or found another writer storing). */
type Stored = NonNullable<Awaited<ReturnType<MatchesService['fetchAndStoreMatch']>>>

/** A match whose events could not be fetched is not asked for again before this. */
const BACKFILL_RETRY_MS = 10 * 60 * 1000

/** How many skipped match ids (Brawl, League Classic) are remembered, so they are not fetched again. */
const EXCLUDED_MEMORY = 5000

class MatchesService {
  private updates = new SyncGuard()
  private olders = new SyncGuard()
  private matches = new SyncGuard()
  private backfills = new SyncGuard()
  private backfillFailures = new Map<string, number>()
  /** Games of an excluded queue seen on match-v5: never stored, and not asked for again. */
  private excluded = new Set<string>()

  /** The ids worth fetching: neither stored nor known to be of an excluded queue. */
  private async unseen(matchIds: string[]) {
    const existing = await matchRepository.getExistingIds(matchIds)
    return matchIds.filter((id) => !existing.has(id) && !this.excluded.has(id))
  }

  async update(puuid: string, cluster: MatchCluster) {
    return this.updates.run(`${cluster}:${puuid}`, () => this.updatePlayer(puuid, cluster))
  }

  private async updatePlayer(puuid: string, cluster: MatchCluster) {
    const matchIds = await riotApiService.client.matchV5.getIdsByPuuid({
      puuid,
      cluster,
      params: {
        count: DEFAULT_MATCH_COUNT,
      },
    })

    if (!matchIds.length) {
      return []
    }

    const newIds = await this.unseen(matchIds)

    if (!newIds.length) {
      return []
    }

    // Every game is waited for, whatever happens to the others: the sync answers once all of them
    // are stored, so the list read right after it holds them (one failure used to answer at once,
    // while the other games were still being stored). A game Riot named but could not give right
    // now (match-v5 does not serve it yet, the key is busy) goes to the pending queue, which asks
    // again a few minutes later. Only a sync that stored nothing fails.
    const settled = await Promise.allSettled(
      newIds.map((matchId) => this.fetchAndStoreMatch(matchId, cluster))
    )
    const results: Stored[] = []
    let failure: unknown = null
    const later: string[] = []
    for (const [index, outcome] of settled.entries()) {
      if (outcome.status === 'fulfilled') {
        if (outcome.value !== null) results.push(outcome.value)
        continue
      }
      later.push(newIds[index])
      // Riot not having the game yet says nothing about the sync.
      if (riotErrorStatus(outcome.reason) !== 404) failure ??= outcome.reason
    }
    for (const matchId of later) pendingMatches.enqueue(matchId)
    if (failure && !results.length) throw failure

    const summoner = await Summoner.find(puuid)
    if (summoner) {
      void SummonerUpdated.dispatch(puuid, summoner.platform).catch((error) =>
        logger.warn({ err: error, puuid }, 'Post-sync summoner listener failed')
      )
    }

    return results
  }

  /**
   * The games of `puuid` that started before `before` (epoch ms) and are not stored yet: one
   * match-v5 ids page of `count` from Riot, each new game fetched and stored. Returns how many
   * were stored; none for a player this server never resolved. The caller paces it (`MatchPager`).
   */
  /** The [`older`] run of this page still going, if any (asking it again joins it). */
  olderRunning(puuid: string, before: number, count: number) {
    return this.olders.running<number>(`${puuid}:${before}:${count}`)
  }

  async older(puuid: string, before: number, count: number) {
    return this.olders.run(`${puuid}:${before}:${count}`, async () => {
      const summoner = await Summoner.find(puuid)
      if (!summoner) return 0
      const cluster = riotApiService.platformToRegion(summoner.platform) as MatchCluster
      const matchIds = await riotApiService.client.matchV5.getIdsByPuuid({
        puuid,
        cluster,
        params: { count, endTime: Math.ceil(before / 1000) },
      })
      if (!matchIds.length) return 0
      const newIds = await this.unseen(matchIds)
      const stored = await Promise.all(
        newIds.map((matchId) => this.fetchAndStoreMatch(matchId, cluster))
      )
      return stored.filter((result) => result !== null).length
    })
  }

  /**
   * What a stored match lacks of its timeline, fetched once now that someone looks: the kills
   * and objectives of a match stored before they were kept, or the whole timeline of one whose
   * timeline could not be stored with it. A failed attempt is not retried for a while, so a page
   * opened repeatedly never turns into a stream of Riot calls. Returns whether anything was stored.
   */
  async backfillTimeline(
    match: {
      matchId: string
      platform: string
      gameStartMs: number
      participants: Array<{ puuid: string; teamId: number }>
    },
    missing: { frames: boolean; events: boolean }
  ) {
    // Past the retention its timeline was deleted on purpose: fetched again, it would be again.
    if (!timelineKept(match.gameStartMs)) return false
    const last = this.backfillFailures.get(match.matchId)
    if (last && Date.now() - last < BACKFILL_RETRY_MS) return false
    if (this.backfillFailures.size > 5000) this.backfillFailures.clear()
    const run = async () => {
      try {
        const cluster = riotApiService.platformToRegion(match.platform) as MatchCluster
        const timeline = await riotApiService.client.matchV5.getMatchTimelineById({
          matchId: match.matchId,
          cluster,
        })
        let stored = 0
        if (missing.frames) {
          // Frames are numbered by the game's players: read from the archived game, so only a
          // game stored before the archive costs a second Riot call. The players' skill orders
          // stay empty (they live on participant rows, never rewritten): its page shows none.
          const matchData =
            (await this.archived(match.matchId)) ??
            (await riotApiService.client.matchV5.getMatchById({ matchId: match.matchId, cluster }))
          const frames = await ingestionService.ingestFrames(
            match.matchId,
            match.platform,
            match.gameStartMs,
            matchData.info,
            timeline
          )
          if (frames) {
            await matchSourceService
              .update(match.matchId, { completeness: riotCompleteness(true) })
              .catch(() => {})
          }
          stored += frames
        }
        if (missing.events) {
          const teamByPuuid = new Map(match.participants.map((p) => [p.puuid, p.teamId]))
          const teamOf = new Map<number, number>()
          for (const p of timeline.info?.participants ?? []) {
            const team = teamByPuuid.get(p.puuid)
            if (team) teamOf.set(p.participantId, team)
          }
          stored += await ingestionService.ingestEvents(
            match.matchId,
            match.platform,
            match.gameStartMs,
            timeline,
            teamOf
          )
        }
        if (!stored) {
          // Riot has nothing more for it either: not asked again before the retry window.
          this.backfillFailures.set(match.matchId, Date.now())
          return false
        }
        await invalidateResponseCache([`match:${match.matchId}`]).catch(() => {})
        return true
      } catch (error) {
        // The reader's quota is spent: the page opens as it is, and the next reader may fetch it.
        if (error instanceof TooManyRequestsException) return false
        this.backfillFailures.set(match.matchId, Date.now())
        logger.warn({ err: error, matchId: match.matchId }, 'match timeline backfill failed')
        return false
      }
    }
    // The guard itself throws while Riot rate-limits us: the page opens without a timeline.
    return this.backfills.run(match.matchId, run).catch(() => false)
  }

  async fetchAndStoreMatch(matchId: string, cluster: MatchCluster) {
    return this.matches.run(`${cluster}:${matchId}`, () => this.storeMatch(matchId, cluster))
  }

  private async storeMatch(matchId: string, cluster: MatchCluster) {
    // The timeline is asked for only once the match is in. Asked for alongside it, a timeline
    // (megabytes once parsed) that comes back first sits in memory until its match does, and
    // while the Riot key is spent those two queues drift apart by minutes and hundreds of games.
    const matchData = await riotApiService.client.matchV5.getMatchById({ matchId, cluster })

    // Brawl and League Classic are never stored, not even archived (EXCLUDED_QUEUE_IDS).
    if (isExcludedQueue(matchData.info?.queueId)) {
      if (this.excluded.size >= EXCLUDED_MEMORY) this.excluded.clear()
      this.excluded.add(matchId)
      return null
    }

    await this.archive(matchId, matchData)

    // The desktop app may be publishing this very game. Only the writer that
    // claims the match ingests it; the other one would duplicate every row.
    const claimed = await matchSourceService.claim(matchId, {
      source: 'riot',
      verification: 'verified',
      completeness: riotCompleteness(true),
    })
    if (!claimed) {
      const info = matchData.info
      return {
        matchId,
        platform:
          (typeof info.platformId === 'string' && info.platformId) || platformFromMatchId(matchId),
        gameStartMs: toInt(info.gameStartTimestamp ?? info.gameCreation ?? 0, 0),
      }
    }

    // The timeline comes before the game is written: its players' skill orders are stored on
    // their participant rows, which are never rewritten. A game whose timeline fails is still
    // stored, without one: the next sync would skip it, and the whole sync must not fail over one
    // game. The match page fetches the timeline again when someone opens it.
    let timeline: RiotAPITypes.MatchV5.MatchTimelineDTO | null = null
    try {
      timeline = await riotApiService.client.matchV5.getMatchTimelineById({ matchId, cluster })
    } catch (error) {
      logger.warn({ err: error, matchId }, 'match stored without a timeline')
    }

    let meta: Awaited<ReturnType<typeof ingestionService.ingestMatch>>
    try {
      meta = await ingestionService.ingestMatch(matchId, matchData, timeline)
    } catch (error) {
      await matchSourceService.release(matchId).catch(() => {})
      throw error
    }

    let stored = false
    if (timeline) {
      try {
        await ingestionService.ingestTimeline(matchId, matchData, timeline, meta)
        stored = true
      } catch (error) {
        logger.warn({ err: error, matchId }, 'match stored without a timeline')
      }
    }
    if (!stored) {
      await matchSourceService
        .update(matchId, { completeness: riotCompleteness(false) })
        .catch(() => {})
    }
    // All participants' cached analytics changed, including players whose own
    // profile wasn't the one that triggered this sync. Invalidate before replying.
    await invalidateResponseCache([
      `match:${matchId}`,
      ...matchData.info.participants.filter((p) => p.puuid).map((p) => `summoner:${p.puuid}`),
    ]).catch((error) => logger.warn({ err: error, matchId }, 'match cache invalidation failed'))

    return {
      matchId,
      ...meta,
    }
  }

  /** The archived Riot JSON of a match; null when it was never archived or cannot be read. */
  private async archived(matchId: string) {
    try {
      const r2 = drive.use('r2')
      const filePath = `matches/${matchId}.json`
      if (!(await r2.exists(filePath))) return null
      return await compressionService.decompress(await r2.get(filePath))
    } catch (error) {
      logger.warn({ err: error, matchId }, 'archived match unreadable')
      return null
    }
  }

  /** Riot's JSON, kept so a game can be re-ingested without asking Riot again. */
  async archive(matchId: string, matchData: RiotAPITypes.MatchV5.MatchDTO) {
    const filePath = `matches/${matchId}.json`
    const r2 = drive.use('r2')

    const fileExists = await r2.exists(filePath)
    if (!fileExists) {
      const compressed = await compressionService.compress(matchData)
      await r2.put(filePath, compressed)
    }
  }
}

export default new MatchesService()
