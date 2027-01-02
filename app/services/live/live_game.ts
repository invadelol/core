import { positionOf, type Position } from '@invadelol/ui/logic'
import { assignPositions, POSITION_ORDER } from '#services/live/positions'
import type { RankStatus } from '#services/live/ranks'
import type { ObservedMastery } from '#types/desktop'

/** Stored games read per player: the champion record and the lanes come from these. */
export const LOBBY_HISTORY_GAMES = 100
/** The newest of those, for the player's recent form. */
export const RECENT_FORM_GAMES = 20

/** A participant as Riot's spectator-v5 sends it (only the fields read here). */
export interface SpectatorParticipant {
  puuid?: string | null
  riotId?: string
  championId: number
  teamId: number
  spell1Id: number
  spell2Id: number
  bot?: boolean
  perks?: { perkIds: number[]; perkStyle: number; perkSubStyle: number }
}

/** A game as Riot's spectator-v5 sends it (only the fields read here). */
export interface SpectatorGame {
  gameId: number
  gameStartTime: number
  gameLength: number
  gameQueueConfigId: number
  mapId?: number
  gameMode?: string
  bannedChampions?: Array<{ championId: number; teamId: number; pickTurn?: number }>
  participants: SpectatorParticipant[]
}

export interface LobbyRank {
  puuid: string
  tier: string | null
  division: string | null
  leaguePoints: number | null
  wins: number | null
  losses: number | null
}

export interface LobbyGame {
  puuid: string
  championId: number
  /** Riot's `teamPosition` ("UTILITY"…), empty outside Summoner's Rift. */
  position: string
  win: boolean
  /** The stored game and the side the player was on: teammates seen together are a premade. */
  matchId?: string
  teamId?: number
  /** The player's score in it, for their KDA on a champion. */
  kills?: number
  deaths?: number
  assists?: number
}

export interface LiveParticipant {
  puuid?: string | null
  riotId?: string
  championId: number
  teamId: number
  spell1Id: number
  spell2Id: number
  bot: boolean
  perks?: SpectatorParticipant['perks']
  /** Games, win rate and KDA (when the games carry it) on this champion in the player's last stored games. */
  championStats: { games: number; winrate: number; kda?: number } | null
  /** Their newest stored games: how they are doing lately. */
  recent: { games: number; wins: number } | null
  /** Their run of results, newest first: 3 for three wins in a row, -2 for two losses. */
  streak: number
  /** The lane they play most in their stored games, when they have enough laned games. */
  mainPosition: Position | null
  /** Share of their stored games on this champion, 0 to 1. */
  championShare: number | null
  /**
   * Their stored mastery on this champion (level, points), from the top ten their app last
   * synced; null when none. What "games on it" cannot say when the games were never stored.
   */
  mastery: { level: number; points: number } | null
  /** Teammates in this game they were on the same team with in two or more stored games. */
  premade: string[]
  rank: {
    tier: string
    division: string
    leaguePoints: number
    wins: number | null
    losses: number | null
  } | null
  rankStatus: RankStatus
  /** The inferred lane; null in a mode without lanes. */
  position: Position | null
  /** How sure that lane is, 0 to 1. */
  positionConfidence: number | null
}

export interface LiveGame {
  gameId: number
  gameStartTime: number
  gameLength: number
  gameQueueConfigId: number
  mapId: number | null
  gameMode: string | null
  bannedChampions: Array<{ championId: number; teamId: number }>
  /** Team by team as Riot lists them, each seated Top, Jungle, Mid, Bot, Support. */
  participants: LiveParticipant[]
}

/** Riot's puuids; anything else (a bot's empty id) is never looked up. */
export const isPuuid = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-zA-Z0-9_-]{78}$/.test(id)

const masteryOn = (entries: readonly ObservedMastery[] | undefined, championId: number) => {
  const found = entries?.find((e) => e.championId === championId)
  return found ? { level: found.championLevel, points: found.championPoints } : null
}

const emptyCounts = () => POSITION_ORDER.map(() => 0)

/** What one player's stored games say, from their newest games first. */
function playerContext(games: LobbyGame[], championId: number) {
  if (!games.length)
    return {
      championStats: null,
      recent: null,
      streak: 0,
      mainPosition: null,
      championShare: null,
      history: null,
      championHistory: null,
    }
  const history = emptyCounts()
  const championHistory = emptyCounts()
  let championGames = 0
  let championWins = 0
  const score = { kills: 0, deaths: 0, assists: 0, games: 0 }
  for (const game of games) {
    const lane = POSITION_ORDER.indexOf(positionOf(game.position) as Position)
    const onChampion = game.championId === championId
    if (onChampion) {
      championGames++
      if (game.win) championWins++
      if (game.kills !== undefined) {
        score.games++
        score.kills += game.kills
        score.deaths += game.deaths ?? 0
        score.assists += game.assists ?? 0
      }
    }
    if (lane < 0) continue
    history[lane]++
    if (onChampion) championHistory[lane]++
  }
  const recent = games.slice(0, RECENT_FORM_GAMES)
  let streak = 0
  for (const game of games) {
    if (streak === 0) streak = game.win ? 1 : -1
    else if (game.win === streak > 0) streak += streak > 0 ? 1 : -1
    else break
  }
  const laned = history.reduce((a, b) => a + b, 0)
  const top = history.indexOf(Math.max(...history))
  return {
    championStats: championGames
      ? {
          games: championGames,
          winrate: Math.round((championWins / championGames) * 1e4) / 1e4,
          // Only when the games carry the score (the desktop's lobby reads do not).
          ...(score.games
            ? {
                kda:
                  Math.round(((score.kills + score.assists) / Math.max(1, score.deaths)) * 100) /
                  100,
              }
            : {}),
        }
      : null,
    recent: { games: recent.length, wins: recent.filter((game) => game.win).length },
    streak,
    mainPosition: laned >= 5 ? POSITION_ORDER[top] : null,
    championShare: Math.round((championGames / games.length) * 1e3) / 1e3,
    history: history.some(Boolean) ? history : null,
    championHistory: championHistory.some(Boolean) ? championHistory : null,
  }
}

/**
 * The live game as the profile shows it: each player with their rank and stored-game context, and
 * each team of five seated in lane order. No observer credentials or other Riot fields pass.
 */
export function buildLiveGame(
  data: SpectatorGame,
  ranks: readonly LobbyRank[],
  games: readonly LobbyGame[],
  rankStatuses: ReadonlyMap<string, RankStatus> = new Map(),
  masteries: ReadonlyMap<string, readonly ObservedMastery[]> = new Map()
): LiveGame {
  const byPlayer = new Map<string, LobbyGame[]>()
  for (const game of games) {
    const list = byPlayer.get(game.puuid)
    if (list) list.push(game)
    else byPlayer.set(game.puuid, [game])
  }

  const players = data.participants.map((p) => {
    const tracked = isPuuid(p.puuid)
    const rank = tracked ? ranks.find((r) => r.puuid === p.puuid) : undefined
    const context = playerContext((tracked && byPlayer.get(p.puuid!)) || [], p.championId)
    return {
      evidence: {
        championId: p.championId,
        spell1Id: p.spell1Id,
        spell2Id: p.spell2Id,
        history: context.history,
        championHistory: context.championHistory,
      },
      participant: {
        puuid: p.puuid,
        riotId: p.riotId,
        championId: p.championId,
        teamId: p.teamId,
        spell1Id: p.spell1Id,
        spell2Id: p.spell2Id,
        bot: Boolean(p.bot),
        perks: p.perks,
        championStats: context.championStats,
        recent: context.recent,
        streak: context.streak,
        mainPosition: context.mainPosition,
        championShare: context.championShare,
        mastery: masteryOn(tracked ? masteries.get(p.puuid!) : undefined, p.championId),
        premade: [],
        rankStatus:
          (tracked && rankStatuses.get(p.puuid!)) || (rank?.tier ? 'ranked' : 'unavailable'),
        rank:
          rank?.tier && rank.division
            ? {
                tier: rank.tier,
                division: rank.division,
                leaguePoints: rank.leaguePoints ?? 0,
                wins: rank.wins,
                losses: rank.losses,
              }
            : null,
        position: null,
        positionConfidence: null,
      } as LiveParticipant,
    }
  })

  // Lanes exist on Summoner's Rift only (map 11; a game without a map id is read as one).
  const laned = (data.mapId ?? 11) === 11
  const teams = [...new Set(players.map((p) => p.participant.teamId))]
  const participants = teams.flatMap((teamId) => {
    const team = players.filter((p) => p.participant.teamId === teamId)
    const seats = laned ? assignPositions(team.map((p) => p.evidence)) : null
    if (!seats) return team.map((p) => p.participant)
    return team
      .map((p, i) => ({
        ...p.participant,
        position: seats[i].position,
        positionConfidence: seats[i].confidence,
      }))
      .sort((a, b) => POSITION_ORDER.indexOf(a.position!) - POSITION_ORDER.indexOf(b.position!))
  })

  /* Teammates of this game who shared a side in two or more of each other's stored games. */
  const sides = new Map<string, Map<string, number>>()
  for (const game of games)
    if (game.matchId && game.teamId !== undefined) {
      const key = `${game.matchId}:${game.teamId}`
      const list = sides.get(key) ?? new Map<string, number>()
      list.set(game.puuid, 1)
      sides.set(key, list)
    }
  if (sides.size)
    for (const p of participants) {
      if (!isPuuid(p.puuid)) continue
      p.premade = participants
        .filter((o) => o !== p && o.teamId === p.teamId && isPuuid(o.puuid))
        .filter((o) => {
          let together = 0
          for (const side of sides.values())
            if (side.has(p.puuid!) && side.has(o.puuid!)) together++
          return together >= 2
        })
        .map((o) => o.puuid!)
    }

  return {
    gameId: data.gameId,
    gameStartTime: data.gameStartTime,
    gameLength: data.gameLength,
    gameQueueConfigId: data.gameQueueConfigId,
    mapId: data.mapId ?? null,
    gameMode: data.gameMode ?? null,
    bannedChampions: (data.bannedChampions ?? []).map((ban) => ({
      championId: ban.championId,
      teamId: ban.teamId,
    })),
    participants,
  }
}
