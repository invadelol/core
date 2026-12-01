import db from '@adonisjs/lucid/services/db'
import logger from '@adonisjs/core/services/logger'
import proService from '#services/pro_service'
import championStatsService, { DEFAULT_BRACKET } from '#services/champion_stats_service'
import communityGames from '#services/community/games'
import privacyService from '#services/community/privacy'
import type { FeedGame, FeedRank } from '#services/community/types'

/**
 * The feed items core makes from what it already stores, never from a new Riot request:
 *
 * - a **sitting**: the games a person played in one go (less than 45 minutes between two),
 *   kept as one item that grows with each game the app uploads, best game first;
 * - a **promotion**: a new tier or division, from an LP change the app sent and core accepted
 *   (never a demotion), marked when it is the highest rank seen for that account;
 * - a **pro's game**: the newest solo queue game of a followed pro, from their public page's
 *   stored games, at most one per pro every six hours;
 * - a **patch move**: a champion that climbed five places or more in its role since the patch
 *   before (Emerald+, the tier list's own numbers, cached there), five per patch at most.
 *
 * Each is idempotent (a game is added once, an item has a `dedupe` key), so the upload hook and
 * the catch-up job may both run on the same game. Privacy is applied when the feed is read (a
 * switch turned off hides old items too); only "Normals and ARAM" decides what is made, since a
 * sitting mixes queues.
 */

/** Less than this between two games: the same sitting. */
const SITTING_GAP_MS = 45 * 60_000
/** Games kept in one sitting. */
const SITTING_GAMES = 10
const RANKED = new Set([420, 440])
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

/** A rank's place, to compare two: tier first, then division. */
export function rankValue(tier: string | null | undefined, division: string | null | undefined) {
  const t = TIERS.indexOf(String(tier ?? '').toUpperCase())
  if (t < 0) return -1
  const d = DIVISIONS.indexOf(String(division ?? '').toUpperCase())
  return t * 4 + Math.max(0, d)
}

/** Whether an LP change is a promotion (a new division or tier, never within one). */
export function isPromotion(change: {
  before_tier: string
  before_division: string | null
  after_tier: string
  after_division: string | null
}) {
  return (
    rankValue(change.after_tier, change.after_division) >
    rankValue(change.before_tier, change.before_division)
  )
}

/** The sitting's fields once a game is added: best game first, totals. */
export function sittingWith(data: Record<string, any> | null, game: FeedGame) {
  const games: FeedGame[] = [...((data?.games as FeedGame[] | undefined) ?? [])]
  if (games.some((g) => g.game.matchId === game.game.matchId)) return null
  games.push(game)
  const end = (g: FeedGame) => g.game.creation + g.game.duration * 1000
  const score = (g: FeedGame) => g.game.score?.score ?? -1
  const kept = games.sort((a, b) => score(b) - score(a) || end(b) - end(a)).slice(0, SITTING_GAMES)
  const lps = kept.map((g) => g.lp).filter((lp): lp is number => lp !== null)
  const best = kept[0]
  return {
    games: kept,
    from: Math.min(...kept.map((g) => g.game.creation)),
    to: Math.max(...kept.map(end)),
    won: kept.filter((g) => g.game.win && !g.game.remake).length,
    lp: lps.length ? lps.reduce((a, b) => a + b, 0) : null,
    best: best.game.score
      ? { score: Math.round(best.game.score.score), champion: best.game.championId }
      : null,
    with: (data?.with as string[] | undefined) ?? [],
  }
}

class Generator {
  /**
   * A game of one of a person's League accounts reached core (the app uploaded it): its sitting
   * grows, and a promotion becomes an item. Never throws: the upload is done either way.
   */
  async onGame(puuid: string, matchId: string) {
    try {
      const owner = await db
        .from('invade_owned_account')
        .where('puuid', puuid)
        .whereNull('removed_at')
        .select('user_id')
        .first()
      if (!owner) return
      const userId = String(owner.user_id)
      const [games, settings] = await Promise.all([
        communityGames.feedGames([{ matchId, puuid, player: userId }]),
        privacyService.of(userId),
      ])
      const game = games.get(`${matchId}:${puuid}`)
      if (!game) return
      if (RANKED.has(game.game.queueId) || settings.casual) await this.sitting(userId, puuid, game)
      await this.promotion(userId, puuid, game)
    } catch (error) {
      logger.warn({ err: error, matchId }, 'feed item not made')
    }
  }

  private async sitting(userId: string, puuid: string, game: FeedGame) {
    const start = game.game.creation
    await db.transaction(async (trx) => {
      // One writer per person at a time: two uploads of one sitting never make two items.
      await trx.rawQuery('SELECT pg_advisory_xact_lock(hashtext(?))', [`sitting:${userId}`])
      const current = await trx
        .from('invade_feed_item')
        .where({ author_id: userId, kind: 'sitting' })
        .orderBy('created_at', 'desc')
        .first()
      const near =
        current &&
        Number(current.data?.to ?? 0) >= start - SITTING_GAP_MS &&
        Number(current.data?.from ?? 0) <= start + game.game.duration * 1000 + SITTING_GAP_MS
      const data = sittingWith(near ? current.data : null, game)
      if (!data) return
      const best = data.games[0]
      const fields = {
        data: JSON.stringify(data),
        match_id: best.game.matchId,
        puuid,
        champion_id: best.game.championId,
        queue_id: data.games.some((g) => RANKED.has(g.game.queueId)) ? 420 : best.game.queueId,
        created_at: new Date(data.to),
      }
      if (near) await trx.from('invade_feed_item').where('id', current.id).update(fields)
      else {
        await trx.table('invade_feed_item').insert({
          ...fields,
          author_id: userId,
          kind: 'sitting',
          facet: 'game',
          audience: 'everyone',
          dedupe: `sitting:${userId}:${game.game.matchId}`,
        })
      }
    })
  }

  private async promotion(userId: string, puuid: string, game: FeedGame) {
    const matchId = game.game.matchId
    if (!matchId) return
    const change = await db
      .from('lp_change')
      .where({ match_id: matchId, puuid, status: 'accepted' })
      .first()
    if (!change || !isPromotion(change)) return
    const history = await db
      .from('lp_change')
      .where({ puuid, queue: change.queue, status: 'accepted' })
      .whereNot('match_id', matchId)
      .orderBy('after_at', 'desc')
      .limit(500)
      .select('after_tier', 'after_division')
    const value = rankValue(change.after_tier, change.after_division)
    const peak = history.every((h) => rankValue(h.after_tier, h.after_division) < value)
    const rank = (side: 'before' | 'after'): FeedRank => ({
      tier: change[`${side}_tier`],
      division: change[`${side}_division`] ?? null,
      lp: Number(change[`${side}_lp`]),
    })
    await db.rawQuery(
      `INSERT INTO invade_feed_item
         (author_id, kind, facet, audience, match_id, puuid, champion_id, queue_id, data, dedupe, created_at)
       VALUES (:user, 'rank', 'rank', 'everyone', :match, :puuid, :champion, :queue, :data, :key, :at)
       ON CONFLICT (dedupe) DO NOTHING`,
      {
        user: userId,
        match: matchId,
        puuid,
        champion: game.game.championId,
        queue: game.game.queueId,
        data: JSON.stringify({ rank: rank('after'), from: rank('before'), peak, game }),
        key: `rank:${puuid}:${matchId}`,
        at: change.after_at,
      }
    )
  }

  /**
   * Catch-up: the games the app uploaded lately for people with an Invade account, in case the
   * hook missed one (a restart, a game stored a moment later). Bounded and idempotent.
   */
  async catchUp(since = new Date(Date.now() - 30 * 60_000)) {
    const rows = await db.rawQuery(
      `SELECT DISTINCT ON (u.match_id, u.uploader_puuid) u.match_id, u.uploader_puuid
       FROM desktop_match_upload u
       JOIN invade_owned_account oa ON oa.puuid = u.uploader_puuid AND oa.removed_at IS NULL
       WHERE u.received_at > :since AND u.status IN ('stored', 'verified', 'duplicate')
       LIMIT 200`,
      { since }
    )
    for (const row of rows.rows) await this.onGame(row.uploader_puuid, row.match_id)
    return rows.rows.length
  }

  /**
   * The pros people follow: each one's newest solo queue game of the last six hours becomes an
   * item, once. Their games are the ones their public page already reads (cached there).
   */
  async pros(limit = 100) {
    const followed = await db.rawQuery(
      `SELECT pp.id, pp.slug FROM pro_player pp
       WHERE pp.slug IN (SELECT DISTINCT target_id FROM invade_follow WHERE target_kind = 'pro')
       LIMIT :limit`,
      { limit }
    )
    let made = 0
    for (const pro of followed.rows as { id: string; slug: string }[]) {
      try {
        const { games, count } = await proService
          .games([pro.id])
          .then((g) => ({ games: g.games, count: g.games.length }))
        const newest = games.find((g) => g.startMs > Date.now() - 6 * 3_600_000)
        if (!newest) continue
        const inserted = await db.rawQuery(
          `INSERT INTO invade_feed_item
             (pro_slug, kind, facet, audience, match_id, champion_id, queue_id, data, dedupe, created_at)
           VALUES (:slug, 'pro', 'game', 'everyone', :match, :champion, 420, :data, :key, :at)
           ON CONFLICT (dedupe) DO NOTHING RETURNING id`,
          {
            slug: pro.slug,
            match: newest.matchId,
            champion: newest.champion,
            data: JSON.stringify({
              game: {
                matchId: newest.matchId,
                champion: newest.champion,
                kills: newest.kills,
                deaths: newest.deaths,
                assists: newest.assists,
                win: newest.win,
                duration: newest.durationSec,
                queueId: 420,
                opponent: newest.opponent ?? null,
                rank: null,
                recent: count,
              },
            }),
            key: `pro:${pro.slug}:${newest.matchId}`,
            at: new Date(newest.startMs + newest.durationSec * 1000),
          }
        )
        made += inserted.rows.length
      } catch (error) {
        logger.warn({ err: error, pro: pro.slug }, 'pro feed item not made')
      }
    }
    return made
  }

  /**
   * The champions that moved up in their role this patch (Emerald+), from the tier list core
   * already computes and caches: one item each, made once per patch.
   */
  async patchMoves(limit = 5) {
    try {
      const filter = await championStatsService.filter({ rank: DEFAULT_BRACKET })
      if (!filter) return 0
      const [report, before] = await Promise.all([
        championStatsService.tierList(filter),
        championStatsService.previous(filter),
      ])
      if (!report.previousPatch || !before) return 0
      const previousWin = new Map(before.roles.map((r) => [`${r.champion}:${r.position}`, r.win]))
      let made = 0
      for (const r of patchMovers(report.roles, limit)) {
        const previous = previousWin.get(`${r.champion}:${r.position}`) ?? r.win
        const inserted = await db.rawQuery(
          `INSERT INTO invade_feed_item (kind, facet, audience, champion_id, data, dedupe)
           VALUES ('patch', 'post', 'everyone', :champion, :data, :key)
           ON CONFLICT (dedupe) DO NOTHING RETURNING id`,
          {
            champion: r.champion,
            key: `patch:${report.patch}:${r.champion}:${r.position}`,
            data: JSON.stringify({
              move: {
                champion: r.champion,
                role: ROLE[r.position] ?? r.position,
                patch: report.patch,
                before: report.previousPatch,
                from: r.previousRank,
                to: r.rank,
                winRate: r.win,
                previous,
                games: r.games,
                // The patch before, then this one (a day by day line is not kept).
                series: [Math.round(previous * 1000) / 10, Math.round(r.win * 1000) / 10],
                ability: null,
                key: null,
                ranks: 'Emerald+',
              },
            }),
          }
        )
        made += inserted.rows.length
      }
      return made
    } catch (error) {
      logger.warn({ err: error }, 'patch moves not made')
      return 0
    }
  }
}

/** The app's names of the roles. */
const ROLE: Record<string, string> = {
  TOP: 'TOP',
  JUNGLE: 'JUNGLE',
  MIDDLE: 'MID',
  BOTTOM: 'ADC',
  UTILITY: 'SUPPORT',
}

/** The champions that climbed most in their role since the patch before (pure: tested alone). */
export function patchMovers<
  T extends {
    champion: number
    position: string
    rank: number | null
    previousRank: number | null
    games: number
  },
>(roles: T[], limit = 5, minimum = { places: 5, games: 1000 }) {
  return roles
    .filter(
      (r) =>
        r.rank !== null &&
        r.previousRank !== null &&
        r.previousRank - r.rank >= minimum.places &&
        r.games >= minimum.games
    )
    .sort((a, b) => b.previousRank! - b.rank! - (a.previousRank! - a.rank!) || b.games - a.games)
    .slice(0, limit)
}

/** Runs the catch-up and the pros' items a minute after start, then every ten minutes. */
export function startFeedJobs() {
  const run = () =>
    Promise.all([generator.catchUp(), generator.pros(), generator.patchMoves()])
      .then(([games, pros, patch]) => {
        if (games || pros || patch) logger.info({ games, pros, patch }, 'feed items made')
      })
      .catch((error) => logger.warn({ err: error }, 'feed jobs failed'))
  setTimeout(run, 60_000).unref()
  setInterval(run, 10 * 60_000).unref()
}

const generator = new Generator()
export default generator
