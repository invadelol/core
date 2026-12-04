import type { PlayerForm } from '#services/community/games'

/**
 * A group's fun titles (docs/desktop-sync.md §15.9): each goes to the one member who leads it
 * over the period, from the games core stores, and only past a few games (a title on one game
 * says nothing). Pure: the forms come from `communityGames.formOf`, the duos from `duosOf`.
 */

export const TITLES = [
  'carry',
  'butcher',
  'guardian',
  'feeder',
  'unkillable',
  'farmer',
  'seer',
  'winner',
  'blackcat',
  'hot',
  'cursed',
  'nolife',
  'insomniac',
  'onetrick',
  'duo',
] as const
export type TitleId = (typeof TITLES)[number]

export interface GroupTitle {
  id: TitleId
  /** Who holds it (two members for the duo). */
  players: string[]
  /** What it is held with: per game, per minute, a rate (0 to 1), a count. */
  value: number
}

/** Games a member needs for a title read per game. */
export const TITLE_MIN_GAMES = 5

const per = (n: number, d: number) => n / Math.max(1, d)

/** The longest run of `won` (true: wins, false: losses). */
export function longestRun(results: boolean[], won: boolean) {
  let best = 0
  let run = 0
  for (const r of results) {
    run = r === won ? run + 1 : 0
    best = Math.max(best, run)
  }
  return best
}

interface Rule {
  id: TitleId
  /** The member's value, or null when they cannot hold it. */
  of: (f: PlayerForm) => number | null
  /** The lowest value leads (else the highest). */
  low?: boolean
}

const RULES: Rule[] = [
  { id: 'carry', of: (f) => per(f.damage, f.minutes) },
  { id: 'butcher', of: (f) => per(f.kills, f.games) },
  { id: 'guardian', of: (f) => per(f.assists, f.games) },
  { id: 'feeder', of: (f) => per(f.deaths, f.games) },
  { id: 'unkillable', of: (f) => per(f.deaths, f.games), low: true },
  { id: 'farmer', of: (f) => per(f.cs, f.minutes) },
  { id: 'seer', of: (f) => per(f.vision, f.minutes) },
  { id: 'winner', of: (f) => (f.games >= 10 ? per(f.wins, f.games) : null) },
  { id: 'blackcat', of: (f) => (f.games >= 10 ? per(f.wins, f.games) : null), low: true },
  {
    id: 'hot',
    of: (f) => {
      const run = longestRun(f.results, true)
      return run >= 4 ? run : null
    },
  },
  {
    id: 'cursed',
    of: (f) => {
      const run = longestRun(f.results, false)
      return run >= 4 ? run : null
    },
  },
  { id: 'nolife', of: (f) => (f.games >= 10 ? f.games : null) },
  { id: 'insomniac', of: (f) => (f.night >= 3 ? f.night : null) },
  {
    id: 'onetrick',
    of: (f) =>
      f.oneChampion >= 8 && per(f.oneChampion, f.games) >= 0.6 ? per(f.oneChampion, f.games) : null,
  },
]

/**
 * The titles of a group's members: each to its leader (ties: the one with more games), none to a
 * member under `TITLE_MIN_GAMES` games. The winner and the black cat need 10 games and cannot be
 * the same member; the duo goes to the pair with the best win rate in 5 games or more, above 55 %.
 */
export function titlesOf(
  forms: PlayerForm[],
  duos: { players: [string, string]; games: number; wins: number }[]
): GroupTitle[] {
  const eligible = forms.filter((f) => f.games >= TITLE_MIN_GAMES)
  const out: GroupTitle[] = []
  for (const rule of RULES) {
    let best: { form: PlayerForm; value: number } | null = null
    for (const form of eligible) {
      const value = rule.of(form)
      if (value === null || !Number.isFinite(value)) continue
      const better =
        !best ||
        (rule.low ? value < best.value : value > best.value) ||
        (value === best.value && form.games > best.form.games)
      if (better) best = { form, value }
    }
    if (!best) continue
    // One member is not both the best and the worst of the same thing.
    const opposite = { unkillable: 'feeder', blackcat: 'winner' }[rule.id as string]
    if (opposite && out.some((t) => t.id === opposite && t.players[0] === best.form.puuid)) continue
    out.push({ id: rule.id, players: [best.form.puuid], value: best.value })
  }
  const duo = duos
    .filter((d) => d.games >= 5 && d.wins / d.games > 0.55)
    .sort((a, b) => b.wins / b.games - a.wins / a.games || b.games - a.games)[0]
  if (duo) out.push({ id: 'duo', players: [...duo.players], value: duo.wins / duo.games })
  return out
}
