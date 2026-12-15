import type { Position, ProRef, SoloRank } from '@invadelol/ui/logic'

export interface Summoner {
  puuid: string
  gameName: string
  tagLine: string
  profileIconId: number | null
  summonerLevel: number | null
  platform: string
}

export interface Participant {
  puuid: string
  gameName: string
  tagLine: string
  championId: number
  teamId: number
  win: boolean
  kills: number
  deaths: number
  assists: number
  cs: number
  level: number
  champLevel: number
  items: number[]
  spells: number[]
  /** `keystone` comes from the match row; the timeline carries the full page. */
  perks: { primary: number; sub: number; keystone: number }
  visionScore: number
  damageTaken: number
  damageDealt: number
  physicalDamageDealt: number
  magicDamageDealt: number
  trueDamageDealt: number
  totalDamageDealtToChampions: number
  physicalDamageDealtToChampions: number
  magicDamageDealtToChampions: number
  trueDamageDealtToChampions: number
  damageDealtToObjectives: number
  damageDealtToTurrets: number
  totalMinionsKilled: number
  neutralMinionsKilled: number
  visionWardsBoughtInGame: number
  position: string
  /** Riot's raw lane, kept for modes where `position` is empty. */
  lane?: string
  goldEarned: number
  wardsPlaced: number
  wardsKilled: number
  /** The icon the player had in this game (0 when not stored). */
  profileIconId?: number
  allInPings: number
  assistPings: number
  commandPings: number
  dangerPings: number
  enemyMissingPings: number
  enemyVisionPings: number
  getBackPings: number
  needVisionPings: number
  onMyWayPings: number
  pushPings: number
  visionClearedPings: number
  baitPings: number
  holdPings: number
}

export interface TimelineEntry {
  participantId: number
  puuid: string
  teamId: number
  frameMs: number
  level: number
  xp: number
  goldCurrent: number
  goldTotal: number
  goldPerSec: number
  cs: number
  jungleCs: number
  kills: number
  deaths: number
  assists: number
  posX: number
  posY: number
  timeCc: number
  spells: number[]
  perks: {
    primaryStyle: number
    secondaryStyle: number
    keystone: number
    runes: number[]
    statPerks: { offense: number; flex: number; defense: number }
  }
  skillOrder: number[]
}

export interface Match {
  matchId: string
  platform: string
  gameStartMs: number
  duration: number
  queueId: number
  mapId: number
  patch: string
  t1Win: number
  t2Win: number
  t1Towers: number
  t2Towers: number
  t1Inhibs: number
  t2Inhibs: number
  t1Dragons: number
  t2Dragons: number
  t1Barons: number
  t2Barons: number
  t1Heralds: number
  t2Heralds: number
  /** Champion ids banned by each side, in pick order. */
  t1Bans: number[]
  t2Bans: number[]
  participants: Participant[]
  /** Loaded on demand: large, and only needed once a match is opened. */
  timeline?: TimelineEntry[]
  /** Where the stored game came from: Riot's match-v5, or the Invade desktop app. */
  source?: 'riot' | 'desktop'
  verification?: 'verified' | 'unverified' | 'corroborated' | 'conflict'
  /** What a desktop game could not report; null when nothing is missing. */
  completeness?: MatchCompleteness | null
  /** The listed player's LP change in this game, when the desktop app reported it. */
  lpChange?: number | null
  /** Kills and objectives, loaded with the timeline (empty for matches stored before them). */
  events?: MatchEvent[]
  /** Every item bought and sold, loaded with the events (empty for matches stored before them). */
  shop?: { t: number; player: number; item: number; sold: boolean }[]
  /** The known pros among the players, by PUUID (the opened game only, `/api/matches/:id`). */
  pros?: Record<string, ProRef>
  /** The players' Solo/Duo ranks the site stores, by PUUID (the opened game only). */
  ranks?: Record<string, SoloRank>
}

/** A kill or an objective. Participant ids match `TimelineEntry.participantId`. */
export interface MatchEvent {
  /** Seconds into the game. */
  t: number
  kind: 'kill' | 'dragon' | 'baron' | 'herald' | 'grubs' | 'monster' | 'tower' | 'inhibitor'
  /** Dragon type (`FIRE_DRAGON`…), tower type (`OUTER_TURRET`…) or other monster type. */
  sub: string
  /** `TOP_LANE` `MID_LANE` `BOT_LANE` for buildings. */
  lane: string
  /** Kills: the killer's team. Objectives: the team that took it. */
  team: number
  /** 0 = executed, minions or unknown. */
  killer: number
  victim: number
  assists: number[]
  x: number
  y: number
}

export interface MatchCompleteness {
  pings: boolean
  summonerLevel: boolean
  statPerks: boolean
  timeline: boolean
  position: 'riot' | 'inferred' | 'absent'
}

export interface Rank {
  queueType: string
  tier: string
  division: string
  leaguePoints: number
  wins: number
  /** Null when the rank came from another player's client, which hides losses. */
  losses: number | null
  fetchedAt: string
  /** `desktop` when the Invade app reported it, `riot` when the Riot API did. */
  source?: 'riot' | 'desktop'
  /** When the rank was last known true. */
  observedAt?: string
}

export interface RanksPayload {
  current: Rank[]
  history: Rank[]
}

export interface GlobalStats {
  csMin: number
  visionMin: number
  goldPerMinute: number
  damagePerMinute: number
  kda: number
  killParticipation: number
  damageShare: number
  goldShare: number
  winrate: number
  total: number
}

export interface StatsPayload {
  global: GlobalStats
  champions: Array<{ championId: number; games: number; winrate: number; kda: number }>
}

export interface ChampionStats {
  championId: number
  games: number
  wins: number
  winrate: number
  kda: number
  avgKills: number
  avgDeaths: number
  avgAssists: number
  csMin: number
  goldMin: number
  damageMin: number
  maxKills: number
  duration: number
}

export interface ActivityDay {
  day: string
  games: number
  wins: number
}

export interface Teammate {
  puuid: string
  gameName: string
  tagLine: string
  profileIconId: number
  level: number
  games: number
  wins: number
}

export interface ChampionMastery {
  championId: number
  championLevel: number
  championPoints: number
  lastPlayTime: number
  /** Riot only: the League client's top-ten snapshot does not carry them. */
  championPointsUntilNextLevel?: number
  /** Riot only: points earned since the current level began. */
  championPointsSinceLastLevel?: number
  tokensEarned?: number
  source?: 'riot' | 'desktop'
  observedAt?: number | null
}

/** A profile's Live section: the game the player is in now, or `game: null` between games. */
export interface LiveCheck {
  game: LiveGame | null
  /** When Riot was asked, in ms. */
  checkedAt: number
}

export interface LiveGame {
  gameId: number
  /** Epoch ms; 0 while the players are still loading in. */
  gameStartTime: number
  gameLength: number
  gameQueueConfigId: number
  mapId?: number | null
  gameMode?: string | null
  bannedChampions: Array<{ championId: number; teamId: number }>
  /** Team by team; a laned team comes seated Top, Jungle, Mid, Bot, Support. */
  participants: Array<{
    puuid?: string | null
    riotId?: string
    championId: number
    teamId: number
    bot?: boolean
    /** Games and win rate on this champion in the player's last stored games. */
    championStats?: { games: number; winrate: number; kda?: number | null } | null
    /** Mastery on this champion their app last synced, when no game on it is stored. */
    mastery?: { level: number; points: number } | null
    rank?: {
      tier: string
      division: string
      leaguePoints: number
      wins?: number | null
      losses?: number | null
    } | null
    rankStatus?: 'ranked' | 'unranked' | 'unavailable'
    spell1Id: number
    spell2Id: number
    perks?: { perkIds: number[]; perkStyle: number; perkSubStyle: number }
    /** Inferred by the server; null where the mode has no lanes. */
    position?: Position | null
  }>
}
