import { DateTime, type DurationLike } from 'luxon'
import { Exception } from '@adonisjs/core/exceptions'
import cache from '@adonisjs/cache/services/main'
import db from '@adonisjs/lucid/services/db'
import logger from '@adonisjs/core/services/logger'
import type { ModelObject } from '@adonisjs/lucid/types/model'

import { resolvePlayer } from '#services/riot/player_resolver'
import { normalizePlatform } from '#services/riot/routing'
import type { RiotAPITypes } from '#services/riot/api'
import riotApiService from '#services/riot/api'
import statsRepository from '#services/analytics/stats_repository'
import matchRepository from '#services/analytics/match_repository'
import matchSourceService from '#services/match_source_service'
import * as snapshotHooks from '#services/desktop/snapshot_hooks'
import { RANKED_QUEUE_TYPES } from '#services/desktop/player_rules'
import Summoner from '#models/summoner'
import SummonerHistory from '#models/summoner_history'
import Rank from '#models/rank'
import { QUEUE_IDS, type RiotQueueType, type RiotRole } from '#constants/riot'
import playerIdentity from '#services/player_identity'
import { rows } from '#services/ranked_games_service'
import { AnswerCache } from '#services/ranked_stats'
import {
  SEARCH_CACHE_TTL,
  STORED_PROFILE_CACHE_TTL,
  DEFAULT_STATS_COUNT,
  DEFAULT_MATCH_COUNT,
  DEFAULT_SEARCH_LIMIT,
  MAX_SEARCH_LIMIT,
  DEFAULT_OFFSET,
  SEASON_START_MS,
} from '#config/constants'

/** Fewer Solo/Duo games than this and the season is read over the whole Rift. */
const SEASON_SOLO_ENOUGH = 10

/**
 * The model's own columns, named explicitly.
 *
 * `riot_player` also carries a `search_vector` tsvector that the full-text
 * index is built from. Lucid drops it on the way out, but `select *` still
 * pulls it across the wire on every profile read and every search result.
 */
const SUMMONER_COLUMNS: string[] = [
  'puuid',
  'platform',
  'game_name',
  'tag_line',
  'profile_icon_id',
  'summoner_level',
  'last_refresh_at',
  'view_count',
  'created_at',
]

class SummonerService {
  /**
   * Checks if summoner data (gameName, tagLine, profileIconId) has changed.
   * Returns true if summoner is new or if any tracked field changed.
   */
  private hasChanged(
    existing: Summoner | null,
    gameName: string,
    tagLine: string,
    profileIconId: number
  ): boolean {
    if (!existing) return true

    return (
      existing.gameName !== gameName ||
      existing.tagLine !== tagLine ||
      existing.profileIconId !== profileIconId
    )
  }

  /**
   * Normalizes summoner name from "GameName-TagLine" format.
   * Decodes any existing URL encoding to prevent double-encoding issues.
   * @param summoner - Summoner name
   * @returns Normalized object with gameName and tagLine, or null if invalid
   */
  normalize(summoner: string): { gameName: string; tagLine: string } | null {
    if (!summoner) return null

    let decoded = summoner
    try {
      decoded = decodeURIComponent(summoner)
    } catch {
      // Keep original if decoding fails
    }

    const lastHyphenIndex = decoded.lastIndexOf('-')
    if (lastHyphenIndex === -1) return null

    const gameName = decoded.substring(0, lastHyphenIndex)
    const tagLine = decoded.substring(lastHyphenIndex + 1)

    if (!gameName || !tagLine) return null

    return { gameName, tagLine }
  }

  /**
   * The stored row for a Riot ID, without ever calling Riot.
   *
   * Used as a fallback when the upstream lookup fails: a profile we already
   * hold is better than an error page, even if it is a little stale.
   */
  async findStored(summoner: string, platform?: string): Promise<Summoner | null> {
    const normalized = this.normalize(summoner)
    if (!normalized) return null

    const { gameName, tagLine } = normalized
    const query = Summoner.query().select(SUMMONER_COLUMNS).where({ gameName, tagLine })
    if (platform) query.where('platform', normalizePlatform(platform))
    return query.orderBy('lastRefreshAt', 'desc').first()
  }

  /**
   * The identity fields the profile page renders, cached.
   *
   * This runs on every server-rendered profile view, in front of the HTML, so
   * it is the one query that delays first paint. The values it returns change
   * only when a player renames or changes icon, which makes a short cache
   * essentially free and takes Postgres off the render path for anyone
   * popular enough to be viewed more than once a minute.
   */
  async findStoredProfile(summoner: string, platform?: string) {
    const normalized = this.normalize(summoner)
    if (!normalized) return null

    const { gameName, tagLine } = normalized
    return cache.getOrSet({
      key: `summoner:profile:${platform ?? 'auto'}:${gameName.toLowerCase()}:${tagLine.toLowerCase()}`,
      ttl: STORED_PROFILE_CACHE_TTL,
      factory: async () => {
        const stored = await this.findStored(summoner, platform)

        if (!stored) return null
        return {
          puuid: stored.puuid,
          gameName: stored.gameName,
          tagLine: stored.tagLine,
          platform: stored.platform,
          profileIconId: stored.profileIconId,
          summonerLevel: stored.summonerLevel,
        }
      },
    })
  }

  /**
   * Resolve a Riot ID ("GameName-TagLine") into a persisted `Summoner` row.
   */
  private resolving = new Map<string, Promise<Summoner>>()

  async resolveAndUpsert(
    summoner: string,
    platform?: string,
    options: { refresh: boolean } = { refresh: false }
  ): Promise<Summoner> {
    const normalized = this.normalize(summoner)
    const key = JSON.stringify([
      normalized?.gameName.toLowerCase(),
      normalized?.tagLine.toLowerCase(),
      platform ? normalizePlatform(platform) : 'auto',
      options.refresh,
    ])
    const pending = this.resolving.get(key)
    if (pending) return pending
    const lookup = this.resolveAndPersist(summoner, platform, options).finally(() =>
      this.resolving.delete(key)
    )
    this.resolving.set(key, lookup)
    return lookup
  }

  private async resolveAndPersist(
    summoner: string,
    platform?: string,
    options: { refresh: boolean } = { refresh: false }
  ): Promise<Summoner> {
    const normalized = this.normalize(summoner)
    if (!normalized) {
      throw new Exception('Invalid summoner format. Expected "GameName-TagLine".', { status: 422 })
    }

    const stored = await this.findStored(summoner, platform)
    if (!options.refresh && stored) return stored

    const resolved = await resolvePlayer(
      {
        account: (region, gameName, tagLine) =>
          riotApiService.client.account.getByRiotId({
            region: region as RiotAPITypes.Cluster & ('europe' | 'americas' | 'asia'),
            gameName,
            tagLine,
          }),
        summoner: (region, puuid) =>
          riotApiService.client.summoner.getByPUUID({
            region: region.toLowerCase() as RiotAPITypes.LoLRegion,
            puuid,
          }),
        region: (region, puuid) => riotApiService.accountRegion(region, puuid),
      },
      normalized.gameName,
      normalized.tagLine,
      platform,
      stored?.platform
    )
    const { puuid } = resolved.account
    const gameName = resolved.account.gameName ?? normalized.gameName
    const tagLine = resolved.account.tagLine ?? normalized.tagLine
    const { profileIconId, summonerLevel } = resolved.details
    platform = resolved.platform

    const existing = await Summoner.find(puuid)
    const player = await Summoner.updateOrCreate(
      { puuid },
      {
        puuid,
        platform,
        gameName,
        tagLine,
        profileIconId,
        summonerLevel,
        lastRefreshAt: DateTime.now(),
      }
    )

    if (this.hasChanged(existing, gameName, tagLine, profileIconId)) {
      await SummonerHistory.create({
        puuid: player.puuid,
        gameName: player.gameName,
        tagLine: player.tagLine,
        profileIconId: player.profileIconId,
      })
    }

    // A desktop snapshot of this Riot ID may have been waiting to be told whose it is.
    snapshotHooks.riotIdsLearned([{ gameName, tagLine, platform }])
    return player
  }

  /*
   * A profile's games are read under every Riot key's PUUID of the player (`player_identity.ts`):
   * a game a crawler stored first carries the crawler key's PUUID, never the site's.
   */

  async getActivity(puuid: string) {
    return statsRepository.getSummonerActivity(await playerIdentity.puuidsOf(puuid))
  }

  async getFriends(puuid: string) {
    return statsRepository.getSummonerFriends(await playerIdentity.puuidsOf(puuid))
  }

  /**
   * Current rank per queue and the history behind it, with provenance
   * (docs/desktop-sync.md §6.5): `source` says who reported a row (`riot`,
   * or `desktop` for the Invade app), `observedAt` when it was last known
   * true; for a current rank, the later of its row and its confirmation.
   * `losses` is null on rows from another player's client snapshot.
   * Solo/Duo and Flex only: rows of other queues stored before they were
   * dropped at the door stay hidden.
   */
  async getRanks(puuid: string) {
    const [history, confirmations] = await Promise.all([
      Rank.query()
        .where('puuid', puuid)
        .whereIn('queueType', [...RANKED_QUEUE_TYPES])
        .orderBy('fetchedAt', 'desc'),
      db.from('riot_rank_confirmed').select('queue_type', 'confirmed_at').where('puuid', puuid),
    ])
    const confirmed = new Map<string, DateTime>(
      confirmations.map((row) => [row.queue_type, DateTime.fromJSDate(new Date(row.confirmed_at))])
    )

    const describe = (rank: Rank, current: boolean) => {
      const confirmation = current ? confirmed.get(rank.queueType) : undefined
      const observedAt =
        confirmation && confirmation > rank.fetchedAt ? confirmation : rank.fetchedAt
      return { ...rank.serialize(), source: rank.source ?? 'riot', observedAt: observedAt.toISO() }
    }

    const currentMap = new Map<string, Rank>()
    for (const rank of history) {
      if (!currentMap.has(rank.queueType)) {
        currentMap.set(rank.queueType, rank)
      }
    }

    const current: Record<string, unknown>[] = Array.from(currentMap.values()).map((rank) =>
      describe(rank, true)
    )
    // The crawlers read the ladders all day under their own keys' PUUIDs: a rank they saw after
    // the profile's last one is the current one (a pro's page and the ladders show it too).
    const merged = mergeLadderRanks(
      current,
      history.map((rank) => ({
        queueType: rank.queueType,
        wins: rank.wins ?? null,
        losses: rank.losses ?? null,
        fetchedAt: rank.fetchedAt.toMillis(),
      })),
      await this.ladderRanks(puuid)
    ).map((r) => ({ ...r, puuid }))

    return {
      current: merged,
      history: history.map((rank) => describe(rank, false)),
    }
  }

  #ladders = new AnswerCache(4096, 5 * 60_000)

  /**
   * The player's Solo/Duo and Flex ranks as the crawlers last read them on the ladders
   * (`league_entries`, under the crawler keys' PUUIDs of the player): one row per alias and
   * queue, `mergeLadderRanks` picks. Kept five minutes; none without ClickHouse.
   */
  private async ladderRanks(puuid: string): Promise<LadderRank[]> {
    return this.#ladders
      .get(puuid, async () => {
        const player = await Summoner.find(puuid)
        if (!player) return []
        const all = await playerIdentity.puuidsOf(puuid)
        const aliases = all.filter((p) => p !== puuid)
        if (!aliases.length) return []
        const found = await rows(
          `SELECT queue, tier, division, league_points, wins, losses, toUnixTimestamp(seen_at)
           FROM league_entries FINAL
           WHERE platform = {platform:String} AND queue IN {queues:Array(String)}
             AND puuid IN {puuids:Array(String)}`,
          { platform: player.platform, queues: [...RANKED_QUEUE_TYPES], puuids: aliases }
        )
        return found.map(([queue, tier, division, lp, wins, losses, seenAt]) => ({
          queueType: String(queue),
          tier: String(tier),
          division: String(division) || null,
          leaguePoints: Number(lp),
          wins: Number(wins),
          losses: Number(losses),
          observedAt: new Date(Number(seenAt) * 1000).toISOString(),
        }))
      })
      .catch((error) => {
        logger.warn({ err: error, puuid }, 'ladder ranks unavailable')
        return []
      })
  }

  /**
   * When the player's ranks were last known to be current: the newest rank
   * row or confirmation of any queue, from Riot or the desktop app (§6.5).
   */
  async ranksKnownAt(puuid: string): Promise<DateTime | null> {
    const result = await db.rawQuery(
      `SELECT GREATEST(
         (SELECT max(fetched_at) FROM riot_rank WHERE puuid = ?),
         (SELECT max(confirmed_at) FROM riot_rank_confirmed WHERE puuid = ?)
       ) AS at`,
      [puuid, puuid]
    )
    const at = result.rows?.[0]?.at
    return at ? DateTime.fromJSDate(new Date(at)) : null
  }

  /** Whether league-v4 can be skipped: the ranks were known current within `maxAge`. */
  async ranksFresh(puuid: string, maxAge: DurationLike): Promise<boolean> {
    const at = await this.ranksKnownAt(puuid)
    return Boolean(at && at > DateTime.now().minus(maxAge))
  }

  async getStats(
    puuid: string,
    filters: {
      type?: RiotQueueType
      count?: number
      offset?: number
      champion?: number
      role?: RiotRole
    }
  ) {
    const queueIds = filters.type && filters.type !== 'all' ? QUEUE_IDS[filters.type] || [] : []

    return statsRepository.getSummonerStats(await playerIdentity.puuidsOf(puuid), {
      queueIds,
      count: filters.count ?? DEFAULT_STATS_COUNT,
      offset: filters.offset ?? DEFAULT_OFFSET,
      championId: filters.champion,
      role: filters.role === 'SUPPORT' ? 'UTILITY' : filters.role,
    })
  }

  async getChampionStats(
    puuid: string,
    count?: number,
    filters: { type?: RiotQueueType; role?: RiotRole } = {}
  ) {
    const who = await playerIdentity.puuidsOf(puuid)
    return statsRepository.getSummonerChampionStats(who, count ?? DEFAULT_STATS_COUNT, {
      queueIds: filters.type && filters.type !== 'all' ? QUEUE_IDS[filters.type] : undefined,
      role: filters.role,
    })
  }

  /**
   * The player's season as a multi search reads it: Solo/Duo when they played enough of it, all
   * ranked and normal Rift games otherwise (`queue` says which). Stored games only.
   */
  async getSeasonPool(puuid: string) {
    const who = await playerIdentity.puuidsOf(puuid)
    const solo = await statsRepository.getSeasonPool(who, {
      sinceMs: SEASON_START_MS,
      queueIds: QUEUE_IDS.ranked,
    })
    const total = (pool: typeof solo) => pool.champions.reduce((n, c) => n + c.games, 0)
    if (total(solo) >= SEASON_SOLO_ENOUGH) return { queue: 'solo' as const, ...solo }
    const rift = await statsRepository.getSeasonPool(who, {
      sinceMs: SEASON_START_MS,
      queueIds: [...QUEUE_IDS.ranked, ...QUEUE_IDS.flex, ...QUEUE_IDS.normal],
    })
    return total(rift) > total(solo)
      ? { queue: 'rift' as const, ...rift }
      : { queue: 'solo' as const, ...solo }
  }

  async getMatches(
    puuid: string,
    filters: {
      view?: 'summary' | 'full'
      type?: RiotQueueType
      count?: number
      offset?: number
      before?: number
      champion?: number
      role?: RiotRole
    }
  ) {
    const queueIds = filters.type && filters.type !== 'all' ? QUEUE_IDS[filters.type] || [] : []

    const matches = await matchRepository.getByPuuid(await playerIdentity.puuidsOf(puuid), {
      queueIds,
      view: filters.view,
      count: filters.count ?? DEFAULT_MATCH_COUNT,
      offset: filters.offset ?? DEFAULT_OFFSET,
      before: filters.before,
      championId: filters.champion,
      role: filters.role === 'SUPPORT' ? 'UTILITY' : filters.role,
    })
    // Where each game came from, and this player's LP change when the app reported one.
    return matchSourceService.decorate(matches, puuid)
  }

  /** A profile's view total without counting a view; null when the player is not stored. */
  async getViewCount(puuid: string): Promise<bigint | null> {
    const row = await db.from('riot_player').where('puuid', puuid).select('view_count').first()
    return row ? BigInt(row.view_count ?? 0) : null
  }

  /**
   * Records a profile view and returns the new total.
   *
   * One statement rather than a read followed by a write: it halves the round
   * trips and, more importantly, it is atomic. Two people opening the same
   * profile at once used to read the same number and write back the same
   * increment, losing one of the views.
   */
  async incrementViewCount(puuid: string): Promise<bigint | null> {
    const result = await db
      .from('riot_player')
      .where('puuid', puuid)
      .increment('view_count', 1)
      .returning('view_count')

    const viewCount = (result as Array<{ view_count: string | number }>)[0]?.view_count
    return viewCount === undefined || viewCount === null ? null : BigInt(viewCount)
  }

  /**
   * Search summoners by name using tsvector full-text search
   */
  async search(query: string, limit: number = DEFAULT_SEARCH_LIMIT): Promise<ModelObject[]> {
    if (!query || query.trim().length === 0) return []

    const sanitized = query
      .trim()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .trim()
    if (!sanitized) return []

    // to_tsquery requires terms to be joined with operators, so a multi-word
    // search like "Sable Fox" must become "Sable:* & Fox:*"
    const tsquery = sanitized
      .split(/\s+/)
      .filter(Boolean)
      .map((term) => `${term}:*`)
      .join(' & ')

    const capped = Math.min(limit, MAX_SEARCH_LIMIT)

    // Typeahead sends a request per pause in typing, and the popular prefixes
    // are the same for everyone. A short cache turns the common case into a
    // memory read and keeps the GIN scan off Postgres entirely.
    return cache.getOrSet({
      key: `summoner:search:${capped}:${tsquery}`,
      ttl: SEARCH_CACHE_TTL,
      factory: async () => {
        const results = await Summoner.query()
          .select(SUMMONER_COLUMNS)
          .whereRaw(`search_vector @@ to_tsquery('simple', ?)`, [tsquery])
          .orderBy('viewCount', 'desc')
          .limit(capped)

        // `view_count` is a bigint, which the cache's JSON serializer cannot
        // encode. The response already sent it as a string, because that is
        // what Adonis' own serializer does with a bigint, so producing the
        // string here keeps the payload byte-for-byte what it always was.
        return results.map((summoner) => ({
          ...summoner.serialize(),
          viewCount: summoner.viewCount.toString(),
        }))
      },
    })
  }

  async updateRanks(puuid: string, region: string) {
    const entries = await riotApiService.client.league.getEntriesByPUUID({
      region: region as any,
      puuid,
    })
    await this.storeRanks(puuid, entries)
  }

  /**
   * Stores a league-v4 answer. A queue gets a new row when it changed or when
   * its newest row did not come from Riot: Riot's own read always supersedes
   * the desktop app's (docs/desktop-sync.md §6.4). An unchanged queue is only
   * confirmed, so its freshness moves without a duplicate history row.
   * Only Solo/Duo and Flex are kept; league-v4 also answers for other
   * queues (Arena, new modes) that Invade does not show.
   */
  async storeRanks(
    puuid: string,
    all: Array<{
      queueType: string
      tier: string
      rank: string
      leaguePoints: number
      wins: number
      losses: number
    }>
  ) {
    const entries = all.filter((entry) =>
      (RANKED_QUEUE_TYPES as readonly string[]).includes(entry.queueType)
    )
    if (!entries.length) return

    // One `DISTINCT ON` read for the newest row per queue, rather than a
    // query per queue followed by an insert per queue. `riot_rank_latest_idx`
    // is ordered (puuid, queue_type, fetched_at DESC), which is exactly the
    // order this asks for, so it reads one row per queue straight off the index.
    const latest = await db
      .from('riot_rank')
      .distinctOn('queue_type')
      .select('queue_type', 'tier', 'division', 'league_points', 'wins', 'losses', 'source')
      .where('puuid', puuid)
      .whereIn(
        'queue_type',
        entries.map((entry) => entry.queueType)
      )
      .orderBy('queue_type')
      .orderBy('fetched_at', 'desc')

    const byQueue = new Map(latest.map((row) => [row.queue_type, row]))
    const fetchedAt = DateTime.now()

    const isChanged = (entry: (typeof entries)[number]) => {
      const previous = byQueue.get(entry.queueType)
      return (
        !previous ||
        previous.source !== 'riot' ||
        previous.tier !== entry.tier ||
        previous.division !== entry.rank ||
        previous.league_points !== entry.leaguePoints ||
        previous.wins !== entry.wins ||
        previous.losses !== entry.losses
      )
    }

    const changed = entries.filter(isChanged).map((entry) => ({
      puuid,
      queueType: entry.queueType,
      tier: entry.tier,
      division: entry.rank,
      leaguePoints: entry.leaguePoints,
      wins: entry.wins,
      losses: entry.losses,
      fetchedAt,
      source: 'riot' as const,
    }))
    const unchanged = entries.filter((entry) => !isChanged(entry))

    if (changed.length) await Rank.createMany(changed)
    if (unchanged.length) {
      await db
        .knexQuery()
        .table('riot_rank_confirmed')
        .insert(
          unchanged.map((entry) => ({
            puuid,
            queue_type: entry.queueType,
            confirmed_at: fetchedAt.toJSDate(),
            device_id: null,
          }))
        )
        .onConflict(['puuid', 'queue_type'])
        .merge(['confirmed_at', 'device_id'])
    }
  }

  /**
   * Upsert summoners from match participant data (no API calls).
   *
   * Two statements for the whole batch, however large: a sync of fifteen new
   * games names some 140 players, which used to be a select, a save per
   * player and an insert per history row. A player whose stored row is
   * unchanged is not rewritten: an UPDATE writes a new row version and new
   * index entries, the search vector's included, even when nothing changed.
   */
  async upsertFromParticipants(
    participants: Array<{
      puuid: string
      gameName: string
      tagLine: string
      profileIconId: number
      summonerLevel: number
    }>,
    platform: string
  ): Promise<number> {
    // One statement may not touch a row twice: the last report of a player wins.
    const players = [
      ...new Map(
        participants.filter((p) => p.puuid && p.gameName && p.tagLine).map((p) => [p.puuid, p])
      ).values(),
    ]
    if (!players.length) return 0

    const existing = await db
      .from('riot_player')
      .select('puuid', 'game_name', 'tag_line', 'profile_icon_id')
      .whereIn(
        'puuid',
        players.map((p) => p.puuid)
      )
    const known = new Map(existing.map((row) => [row.puuid, row]))
    const changed = players.filter((p) => {
      const row = known.get(p.puuid)
      return (
        !row ||
        row.game_name !== p.gameName ||
        row.tag_line !== p.tagLine ||
        row.profile_icon_id !== p.profileIconId
      )
    })

    await db
      .knexQuery()
      .table('riot_player')
      .insert(
        players.map((p) => ({
          puuid: p.puuid,
          platform,
          game_name: p.gameName,
          tag_line: p.tagLine,
          profile_icon_id: p.profileIconId,
          summoner_level: p.summonerLevel,
        }))
      )
      .onConflict('puuid')
      .merge(['platform', 'game_name', 'tag_line', 'profile_icon_id', 'summoner_level'])
      // `::text`: citext would call a change of letter case no change at all.
      .whereRaw(
        `(riot_player.platform, riot_player.game_name::text, riot_player.tag_line::text,
          riot_player.profile_icon_id, riot_player.summoner_level)
         IS DISTINCT FROM (excluded.platform, excluded.game_name::text, excluded.tag_line::text,
          excluded.profile_icon_id, excluded.summoner_level)`
      )

    if (changed.length) {
      await db.table('riot_player_history').multiInsert(
        changed.map((p) => ({
          puuid: p.puuid,
          game_name: p.gameName,
          tag_line: p.tagLine,
          profile_icon_id: p.profileIconId,
        }))
      )
    }

    snapshotHooks.riotIdsLearned(
      players.map((p) => ({ gameName: p.gameName, tagLine: p.tagLine, platform }))
    )
    return players.length
  }
}

/** A rank a crawler read on a ladder, under one of the player's PUUIDs. */
export interface LadderRank {
  queueType: string
  tier: string
  division: string | null
  leaguePoints: number
  wins: number
  losses: number
  observedAt: string
}

/** A stored rank this recent still bounds the games a ladder rank of the same account counts. */
const SAME_SPLIT_MS = 90 * 86_400_000

/**
 * The profile's current ranks with the ladders' newer ones in: per queue, the newest ladder rank
 * seen after the profile's own, among those that can be the same account. A season's games only
 * grow, so a ladder rank counting fewer games than a rank the profile stored lately belongs to
 * someone else (an alias that is another player, such as the old owner of a recycled Riot ID).
 */
export function mergeLadderRanks<T extends Record<string, unknown>>(
  current: T[],
  history: { queueType: string; wins: number | null; losses: number | null; fetchedAt: number }[],
  seen: LadderRank[],
  now = Date.now()
): (T | (LadderRank & { fetchedAt: string; source: string }))[] {
  const out: (T | (LadderRank & { fetchedAt: string; source: string }))[] = [...current]
  const queues = new Set(seen.map((r) => r.queueType))
  for (const queue of queues) {
    const stored = history
      .filter(
        (h) =>
          h.queueType === queue &&
          h.wins !== null &&
          h.losses !== null &&
          now - h.fetchedAt < SAME_SPLIT_MS
      )
      .sort((a, b) => b.fetchedAt - a.fetchedAt)[0]
    const floor = stored ? stored.wins! + stored.losses! : 0
    const pick = seen
      .filter((r) => r.queueType === queue && r.wins + r.losses >= floor)
      .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))[0]
    if (!pick) continue
    const at = out.findIndex((r) => r.queueType === queue)
    const known = at >= 0 ? Date.parse(String(out[at].observedAt ?? '')) || 0 : 0
    if (Date.parse(pick.observedAt) <= known) continue
    const line = { ...pick, fetchedAt: pick.observedAt, source: 'riot' }
    if (at >= 0) out[at] = line
    else out.push(line)
  }
  return out
}

export default new SummonerService()
