/**
 * The words search engines read first on the champion and matchup pages: their titles, their
 * descriptions and the line under their heading, written the way people search ("sett vs garen",
 * "kayle counters") and filled with the page's own numbers, so no two pages say the same thing.
 * Pure: the figures come in, the sentences go out.
 */

/** One champion's record against one lane opponent, from the champion's side. */
export interface PairRecord {
  games: number
  /** The champion's win rate in those games. */
  win: number
}

/** The lane at 15 minutes in a pair's games, from the first champion's side. */
export interface LaneAt15 {
  games: number
  goldDiff: number
  csDiff: number
  /** Share of the games it led in gold at 15 minutes. */
  ahead: number
}

/** A lane opponent as the champion page lists them. */
export interface Opponent {
  champion: number
  games: number
  win: number
}

/** "52.4%" */
const pct = (x: number, digits = 1) => `${(x * 100).toFixed(digits)}%`

/** "12,408" */
const thousands = (n: number) => Math.round(n).toLocaleString('en-US')

/**
 * Who a lane favours, from the first champion's win rate in it: even while the gap to 50 % is
 * inside the 95 % margin of its games, or under a point.
 */
export function laneVerdict(pair: PairRecord): 'even' | 'ahead' | 'behind' {
  if (Math.abs(pair.win - 0.5) < marginOf(pair.games)) return 'even'
  return pair.win > 0.5 ? 'ahead' : 'behind'
}

/** The 95 % margin of a win rate over `games` games, a point at least. */
const marginOf = (games: number) => Math.max(0.01, 1.96 * Math.sqrt(0.25 / Math.max(games, 1)))

/**
 * A matchup page's title: "Sett vs Garen: matchup, counters and win rate, patch 26.23". The role
 * is named when it is not the first champion's main one (that page has its own address).
 */
export function matchupTitle(o: {
  champion: string
  opponent: string
  role: string
  withRole: boolean
  patch: string | null
}) {
  const role = o.withRole ? ` ${o.role}` : ''
  return `${o.champion} vs ${o.opponent}${role}: matchup, counters and win rate${o.patch ? `, ${o.patch}` : ''}`
}

/** What a matchup page's opening line is written from. */
export interface MatchupFacts {
  champion: string
  opponent: string
  /** "top" */
  role: string
  /** "Emerald+" */
  bracket: string
  /** "patch 26.23" */
  patch: string
  pair: PairRecord | null
  /** The pair's win rate the two champions' own win rates predict (log5). */
  expected: number | null
  lane: LaneAt15 | null
}

/**
 * The line under a matchup page's heading: who wins the lane and how often, against what the two
 * champions' own win rates predict, and the lane at 15 minutes when it is counted. Null without
 * the pair's record.
 */
export function matchupIntro(o: MatchupFacts): string | null {
  return introParts(o)?.join(' ') ?? null
}

/** A matchup page's description: who wins the lane, then what else the page holds. */
export function matchupDescription(o: MatchupFacts) {
  const lead = introParts(o)?.[0]
  return lead
    ? `${lead} Builds, runes and lane statistics side by side, and each champion's hardest lanes.`
    : `${o.champion} against ${o.opponent} in the ${o.role} lane: win rate, builds, runes and lane statistics side by side.`
}

function introParts(o: MatchupFacts): string[] | null {
  const { champion, opponent, pair } = o
  if (!pair || !pair.games) return null
  const verdict = laneVerdict(pair)
  const games = `${thousands(pair.games)} ${o.role} lane ${pair.games === 1 ? 'game' : 'games'}`
  const answer =
    verdict === 'even'
      ? `an even matchup`
      : `the lane favours ${verdict === 'ahead' ? champion : opponent}`
  const parts = [
    `${champion} wins ${pct(pair.win)} of ${games} against ${opponent} (${o.bracket}, ${o.patch}): ${answer}.`,
  ]
  // Against expectation: said when about equal, or when the gap is more than its games' margin.
  if (o.expected !== null) {
    const gap = pair.win - o.expected
    if (Math.abs(gap) < 0.005)
      parts.push(
        `That is about what their win rates against everyone predict (${pct(o.expected)}).`
      )
    else if (Math.abs(gap) >= marginOf(pair.games))
      parts.push(
        `Their win rates against everyone predict ${pct(o.expected)}, so ${champion} does ${Math.abs(gap * 100).toFixed(1)} points ${gap > 0 ? 'better' : 'worse'} in this lane.`
      )
  }
  const lane = o.lane
  if (lane && lane.games >= 100) {
    const gold = Math.abs(Math.round(lane.goldDiff))
    const cs = Math.abs(lane.csDiff).toFixed(1)
    const lead =
      lane.goldDiff >= 0
        ? `${thousands(gold)} gold and ${cs} CS ahead`
        : `${thousands(gold)} gold and ${cs} CS behind`
    parts.push(
      `At 15 minutes ${champion} leads in gold in ${pct(lane.ahead, 0)} of these games, ${lead} on average.`
    )
  }
  return parts
}

/**
 * The lane opponents a champion does worst against, among those it meets often (the champion
 * page's "Hardest lanes": at least 30 games and 2 % of its lane games).
 */
export function hardestLanes(matchups: Opponent[], count = 3) {
  const total = matchups.reduce((n, m) => n + m.games, 0)
  const gate = Math.max(30, total * 0.02)
  return matchups
    .filter((m) => m.games >= gate)
    .sort((a, b) => a.win - b.win || b.games - a.games)
    .slice(0, count)
}

/** "Jayce (44.2%), Teemo (45.0%) and Vayne (46.1%)" */
export function opponentList(list: Opponent[], name: (id: number) => string) {
  const items = list.map((m) => `${name(m.champion)} (${pct(m.win)})`)
  return items.length > 1
    ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`
    : (items[0] ?? '')
}

/** A champion page's title: "Kayle top build, runes and counters, patch 26.23". */
export function championTitle(o: { champion: string; role: string; patch: string | null }) {
  return `${o.champion} ${o.role} build, runes and counters${o.patch ? `, ${o.patch}` : ''}`
}
