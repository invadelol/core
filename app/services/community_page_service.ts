import { createHash } from 'node:crypto'
import cache from '@adonisjs/cache/services/main'
import logger from '@adonisjs/core/services/logger'
import db from '@adonisjs/lucid/services/db'
import communityGroups, { DUO_MIN_GAMES, NOBODY } from '#services/community/groups'
import groupChallenges from '#services/community/group_challenges'
import { ladderLp } from '#services/community/group_recap'
import { offsetIn, type ChallengeView } from '#services/community/group_challenge'
import {
  kdaOf,
  daysLeft,
  rankWord,
  type BoardPeriod,
  type BoardRow,
  type Challenge,
  type ChallengeStrip,
  type CommunityEvent,
  type CommunityGame,
  type CommunityHead,
  type CommunityPlayer,
  type CommunityStats,
} from '../../inertia/lib/community.js'

/**
 * A community's pages on the site (`/community/<id>` and its `/challenge`). Who may see it is the
 * groups service's own rule, asked on every request and never cached; what it shows is read from
 * what core stores (nothing is asked of Riot for a visitor) and kept a short while for everyone.
 * What leaves here names no account id, no Discord id and nothing of the owner.
 */

/** How long each part is kept, whoever asks. */
const KEEP = { board: '2m', games: '2m', stats: '15m', challenge: '1m' } as const
/** Events told under the ranking. */
const EVENTS = 6
/** Duos listed. */
const DUOS = 5
/** Players in the challenge's strip. */
const STRIP = 12
/** Games before a player's averages are listed. */
const STAT_MIN_GAMES = 3

/**
 * Said among friends, not about people to strangers: these titles, a fall and a losing streak are
 * shown to the community's own members only.
 */
const TEASING = new Set(['feeder', 'blackcat', 'cursed'])

type Opened = Awaited<ReturnType<typeof communityGroups.page>> & {
  viewerId: string
  /** The members as they are now: a player taken out leaves the page at once. */
  print: string
  /** The viewer's own League accounts among the members. */
  own: Set<string>
}

type Board = Awaited<ReturnType<typeof communityGroups.board>>
type Stats = Pick<
  Awaited<ReturnType<typeof communityGroups.stats>>,
  'duos' | 'titles' | 'members'
> & { period: 'week' | 'season' }

/** A game as the page needs it, kept with account ids on the server only. */
interface KeptGame extends Omit<CommunityGame, 'players'> {
  players: (Omit<CommunityGame['players'][number], 'player'> & { puuid: string })[]
}

/** "Sunday at 23:59", "January 9 at 00:00" when it is not this week, in the challenge's zone. */
export function momentText(at: number, zone: string, now: number) {
  const near = Math.abs(at - now) < 6 * 86_400_000
  const day = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    ...(near ? { weekday: 'long' } : { month: 'long', day: 'numeric' }),
  }).format(at)
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
  }).format(at)
  return `${day} at ${time}`
}

/** "Jan 7", in the challenge's zone. */
const dayText = (at: number, zone: string) =>
  new Intl.DateTimeFormat('en-US', { timeZone: zone, month: 'short', day: 'numeric' }).format(at)

class CommunityPageService {
  /** The community, when this visitor may see it (`null`: signed out); else null, whatever the reason. */
  async open(id: string, viewer: string | null): Promise<Opened | null> {
    const viewerId = viewer ?? NOBODY
    let group: Awaited<ReturnType<typeof communityGroups.page>>
    try {
      group = await communityGroups.page(id, viewerId)
    } catch (error) {
      if ((error as { status?: number }).status === 404) return null
      throw error
    }
    const puuids = group.members.map((m) => m.puuid)
    const owned =
      viewer && puuids.length
        ? await db
            .from('invade_owned_account')
            .where('user_id', viewer)
            .whereNull('removed_at')
            .whereIn('puuid', puuids)
            .select('puuid')
        : []
    return {
      ...group,
      viewerId,
      print: createHash('sha1')
        .update([...puuids].sort().join())
        .digest('hex')
        .slice(0, 16),
      own: new Set(owned.map((row) => String(row.puuid))),
    }
  }

  /** A part of the page, kept for everyone; null when its source is down (the page still shows). */
  private async part<T>(
    group: Opened,
    name: string,
    ttl: string,
    factory: () => Promise<T>
  ): Promise<T | null> {
    try {
      return await cache.getOrSet({
        key: `community:page:v1:${group.id}:${group.print}:${name}`,
        ttl,
        factory,
      })
    } catch (error) {
      logger.warn({ err: error, group: group.id, part: name }, 'community page part failed')
      return null
    }
  }

  private board(group: Opened, period: BoardPeriod, now: number) {
    const offset = offsetIn(now, group.timeZone)
    return this.part<Board>(group, `board:${period}`, KEEP.board, () =>
      communityGroups.board(group.id, group.viewerId, period, offset)
    )
  }

  private stats(group: Opened, period: 'week' | 'season', now: number) {
    const offset = offsetIn(now, group.timeZone)
    return this.part<Stats>(group, `stats:${period}`, KEEP.stats, async () => {
      const found = await communityGroups.stats(group.id, group.viewerId, period, 'all', offset)
      return { period, duos: found.duos, titles: found.titles, members: found.members }
    })
  }

  private games(group: Opened) {
    return this.part<KeptGame[]>(group, 'games', KEEP.games, async () => {
      const { games } = await communityGroups.games(group.id, group.viewerId, null)
      return games.map((g) => ({
        matchId: g.matchId,
        at: g.at,
        queueId: g.queueId,
        duration: g.players[0]?.game.duration ?? 0,
        players: g.players.map(({ puuid, game, lp }) => ({
          puuid,
          champion: game.championId,
          win: game.win,
          remake: game.remake,
          kills: game.kills,
          deaths: game.deaths,
          assists: game.assists,
          lp,
        })),
      }))
    })
  }

  private latestChallenge(group: Opened, now: number) {
    return this.part<{ view: ChallengeView | null }>(
      group,
      'challenge',
      KEEP.challenge,
      async () => ({ view: await groupChallenges.latest(group.id, now) })
    )
  }

  private head(group: Opened, view: ChallengeView | null, now: number): CommunityHead {
    return {
      id: group.id,
      name: group.name,
      private: group.visibility === 'private',
      crest: group.crest,
      color: group.color,
      players: group.members.length,
      server: group.server,
      challenge: view ? { status: view.status, days: daysLeft(view, now) } : null,
      mine: group.mine,
    }
  }

  /**
   * `/community/<id>`: the ranking over a period (`null`: today, or the last seven days when no
   * one has played today), what happened since last evening, the latest games, the duos, the titles
   * and the averages (the last seven days, or the season when the ranking shows it).
   */
  async community(group: Opened, asked: BoardPeriod | null, now = Date.now()) {
    const first = await this.board(group, asked ?? 'day', now)
    const quiet = asked === null && !(first?.members.some((m) => m.games > 0) ?? false)
    const board = quiet ? await this.board(group, 'week', now) : first
    const period: BoardPeriod = quiet ? 'week' : (asked ?? 'day')
    const [games, stats, latest] = await Promise.all([
      this.games(group),
      this.stats(group, period === 'season' ? 'season' : 'week', now),
      this.latestChallenge(group, now),
    ])

    const byPuuid = new Map((board?.members ?? []).map((m) => [m.puuid, m] as const))
    const ladder = (m: (typeof group.members)[number]) =>
      m.solo ? ladderLp(m.solo.tier, m.solo.division, m.solo.lp) : null
    const ordered = group.members
      .map((member) => ({ member, lp: ladder(member), row: byPuuid.get(member.puuid) }))
      .sort(
        (a, b) =>
          (b.lp ?? -1) - (a.lp ?? -1) ||
          (b.row?.gain ?? 0) - (a.row?.gain ?? 0) ||
          a.member.name.localeCompare(b.member.name)
      )
    const seat = new Map(ordered.map((o, i) => [o.member.puuid, i] as const))
    const players: CommunityPlayer[] = ordered.map(({ member, row }) => ({
      name: member.name,
      tag: member.tag,
      icon: member.icon,
      you: group.own.has(member.puuid),
      rank: member.solo
        ? { tier: member.solo.tier, division: member.solo.division, lp: member.solo.lp }
        : null,
      champion: row?.championId ?? null,
      role: row?.role ?? null,
    }))
    const rows: BoardRow[] = ordered.map(({ lp, row }, i) => {
      const above = i > 0 ? ordered[i - 1].lp : null
      return {
        place: lp === null ? null : i + 1,
        gap: lp !== null && above !== null ? above - lp : null,
        gain: row?.gain ?? null,
        games: row?.games ?? 0,
        wins: row?.wins ?? 0,
        kills: row?.kills ?? 0,
        deaths: row?.deaths ?? 0,
        assists: row?.assists ?? 0,
        last: row?.last ?? [],
      }
    })

    const view = latest?.view ?? null
    return {
      community: this.head(group, view, now),
      players,
      board: {
        period,
        rows,
        /** False when the games could not be read: the ranks alone are right. */
        read: board !== null,
        events: this.events(group, board, seat),
      },
      games: games === null ? null : this.seated(games, seat),
      stats: stats && this.figures(group, stats, seat),
      challenge: view && this.strip(group, view, this.mains(board), now),
      now,
    }
  }

  /** Everything kept with an account id, turned to places in `players`; who left is left out. */
  private seated(games: KeptGame[], seat: Map<string, number>): CommunityGame[] {
    return games.flatMap((game) => {
      const players = game.players
        .flatMap(({ puuid, ...row }) => {
          const player = seat.get(puuid)
          return player === undefined ? [] : [{ player, ...row }]
        })
        .sort((a, b) => a.player - b.player)
      return players.length ? [{ ...game, players }] : []
    })
  }

  private events(group: Opened, board: Board | null, seat: Map<string, number>) {
    const out: CommunityEvent[] = []
    for (const event of board?.events ?? []) {
      const player = seat.get(event.puuid)
      if (player === undefined) continue
      if (event.kind === 'streak') {
        if (!event.win && !group.insider) continue
        out.push({ at: event.at, player, kind: 'streak', win: event.win, count: event.count })
      } else if (event.kind === 'passed') {
        const other = seat.get(event.other)
        if (other !== undefined) out.push({ at: event.at, player, kind: 'passed', other })
      } else {
        if (event.kind === 'demoted' && !group.insider) continue
        out.push({ at: event.at, player, kind: event.kind, rank: rankWord(event) })
      }
    }
    return out.slice(0, EVENTS)
  }

  private figures(group: Opened, stats: Stats, seat: Map<string, number>): CommunityStats {
    const at = (puuid: string) => seat.get(puuid)
    return {
      period: stats.period,
      duos: stats.duos
        // The best ones: a pair that loses more than it wins is not one to point at.
        .filter((d) => d.games >= DUO_MIN_GAMES && d.wins * 2 >= d.games)
        .flatMap(({ players, games, wins }) => {
          const a = at(players[0])
          const b = at(players[1])
          if (a === undefined || b === undefined) return []
          return [{ players: [a, b].sort((x, y) => x - y) as [number, number], games, wins }]
        })
        .slice(0, DUOS),
      titles: stats.titles.flatMap(({ id, players, value }) => {
        const player = at(players[0])
        if (player === undefined || id === 'duo') return []
        return !group.insider && TEASING.has(id) ? [] : [{ id, player, value }]
      }),
      rows: stats.members.flatMap((m) => {
        const player = at(m.puuid)
        if (player === undefined || m.games < STAT_MIN_GAMES) return []
        const minutes = Math.max(1, m.minutes)
        return [
          {
            player,
            games: m.games,
            win: m.wins / m.games,
            kda: kdaOf(m),
            kills: m.kills / m.games,
            deaths: m.deaths / m.games,
            assists: m.assists / m.games,
            damage: m.damage / minutes,
            cs: m.cs / minutes,
            kp: m.kp,
            vision: m.vision / minutes,
          },
        ]
      }),
    }
  }

  private strip(
    group: Opened,
    view: ChallengeView,
    mains: Map<string, number>,
    now: number
  ): ChallengeStrip {
    const all = this.entrants(group, view, mains)
    // Each side keeps its best ones.
    const shown = view.teams
      ? (['a', 'b'] as const).flatMap((t) => all.filter((p) => p.team === t).slice(0, STRIP / 2))
      : all.slice(0, STRIP / 2)
    return {
      status: view.status,
      days: daysLeft(view, now),
      startsText: momentText(view.startsAt, view.timeZone, now),
      endsText: momentText(view.endsAt, view.timeZone, now),
      teams: view.teams,
      players: shown.map(({ name, icon, team, champion, gain, you }) => ({
        name,
        icon,
        team,
        champion,
        gain,
        you,
      })),
    }
  }

  /** The champion each member plays most, by account. */
  private mains(board: Board | null) {
    const out = new Map<string, number>()
    for (const m of board?.members ?? []) if (m.championId) out.set(m.puuid, m.championId)
    return out
  }

  /** The challenge's players; one who has not played in it yet shows the champion they play most. */
  private entrants(
    group: Opened,
    view: ChallengeView,
    mains: Map<string, number>
  ): Challenge['players'] {
    // One whose profile was taken down since has no name left to show.
    const named = view.players.filter((p) => p.tag !== '')
    return named.map((p) => ({
      name: p.name,
      tag: p.tag,
      icon: p.icon,
      you: group.own.has(p.puuid),
      team: p.team,
      champion: p.championId ?? mains.get(p.puuid) ?? null,
      gain: p.gain,
      today: p.today,
      from: p.from,
      to: p.to,
      played: p.played,
      done: p.done,
      days: p.days,
    }))
  }

  /** `/community/<id>/challenge`: the latest challenge, or null when there was none. */
  async challenge(group: Opened, now = Date.now()) {
    const latest = await this.latestChallenge(group, now)
    const view = latest?.view ?? null
    const ladder = (p: ChallengeView['players'][number]) =>
      p.to ? (ladderLp(p.to.tier, p.to.division, p.to.lp) ?? -1) : -1
    // Nobody has won anything yet: the highest ranks come first.
    if (view?.status === 'upcoming') view.players.sort((a, b) => ladder(b) - ladder(a))
    const mains = view ? this.mains(await this.board(group, 'week', now)) : new Map()
    const challenge: Challenge | null = view && {
      status: view.status,
      startsAt: view.startsAt,
      endsAt: view.endsAt,
      startsText: momentText(view.startsAt, view.timeZone, now),
      endsText: momentText(view.endsAt, view.timeZone, now),
      days: daysLeft(view, now),
      length: Math.max(1, Math.round((view.endsAt + 1 - view.startsAt) / 86_400_000)),
      maxGames: view.maxGames,
      teams: view.teams,
      ends: view.ends,
      dates: [view.startsAt, ...view.ends].map((at) => dayText(at, view.timeZone)),
      players: this.entrants(group, view, mains),
      finished: view.finished,
    }
    return {
      community: this.head(group, view, now),
      challenge,
      /** False when it could not be read, which is not "no challenge". */
      read: latest !== null,
      now,
    }
  }
}

export default new CommunityPageService()
