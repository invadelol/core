import { latestPatch } from '#services/ranked_games_service'
import { desktopReleases } from '#services/desktop_release'
import { patchName } from '../../inertia/lib/patch.js'
import { CATEGORIES, STATS } from '../../inertia/lib/studio.js'
import { APP_FAQ } from '../../inertia/lib/app_faq.js'

/**
 * `/llms.txt` (llmstxt.org): what invade.lol is and where each kind of page lives, written for
 * language models and AI answer engines. Built on request, so the patch it names and the app's
 * version are today's; every address pattern it lists is a page of the site.
 */

const SITE = 'https://invade.lol'

/** The parts of the text that change: the newest patch's game version and the app's version. */
export interface LlmsFacts {
  /** The newest patch's game version ("16.23"), or null when none is stored. */
  patch: string | null
  /** The newest release of the desktop app ("0.3.9"), or null when it could not be read. */
  version: string | null
}

export async function llmsFacts(): Promise<LlmsFacts> {
  const wait = <T>(load: Promise<T>, ms: number) =>
    Promise.race([
      load.catch(() => null),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
    ])
  const [patch, release] = await Promise.all([
    wait(latestPatch(), 1500),
    wait(desktopReleases.latest(), 600),
  ])
  return { patch: patch ?? null, version: release?.version ?? null }
}

const link = (label: string, path: string) => `[${label}](${SITE}${path})`

export function llmsTxt({ patch, version }: LlmsFacts): string {
  const name = patch ? patchName(patch) : null
  const example = name ?? '26.23'
  const naming = patch
    ? `Patch names follow Riot's current naming: the current patch is ${name}, game version ${patch}.`
    : "Patch names follow Riot's current naming (patch 26.23 is game version 16.23)."

  const stats = CATEGORIES.map((c) => {
    const lines = STATS.filter((s) => s.category === c.key).map(
      (s) => `- ${link(s.label, `/stats/${s.slug}`)}${s.about ? `: ${s.about}` : ''}`
    )
    return [`### ${c.label}`, '', ...lines].join('\n')
  }).join('\n\n')

  const faq = APP_FAQ.map((f) => `- **${f.q}** ${f.a}`).join('\n')

  return `# invade.lol

> invade.lol is a League of Legends statistics website and the home of Invade, a free desktop companion app for Windows and macOS. It shows player profiles (rank, match history, a 0 to 100 score for every game), champion statistics computed from its own collection of ranked games, tier lists, ladders, and professional players and teams in solo queue.

All statistics come from ranked games read through Riot Games' official API and stored by invade.lol. Champion statistics default to the current patch and the Emerald+ rank group. ${naming} invade.lol is not endorsed by Riot Games.

## Players

- ${link('Player profile', '/Name-TAG')}: a player's rank and LP, LP history, recent match history and champion pool. The address is the Riot ID with \`#\` replaced by \`-\` (Riot ID \`Faker#KR1\` is \`/Faker-KR1\`).
- Profile tabs: \`/Name-TAG/matches\` (full match history), \`/Name-TAG/champions\` (champion statistics), \`/Name-TAG/mastery\` (champion mastery), \`/Name-TAG/friends\` (players they queue with), \`/Name-TAG/lens\` (their recent games in one role rated domain by domain: laning, farming, teamfighting, vision, objectives, survival and consistency).
- ${link('Match page', '/Name-TAG/match/EUW1_1234567890')}: one game seen by one of its players: scoreboard, gold, timeline, builds and the Invade score of all ten players.
- ${link('Search', '/search?q=Name%23TAG')}: opens a player, a champion, a pro or a team.
- The Invade score rates one player's game from 0 to 100 against the Emerald pace of their role and against the lobby. About 41 is an average Emerald game, 60 and more is very good, 80 and more exceptional.

## Champions

- ${link('Tier list', '/tier-list')}: every champion of every role ranked by tier (S+ to D) and win rate. One role: \`/tier-list?role=top|jungle|mid|bot|support\`.
- ${link('Champion page', '/champions/ahri')}: a champion's build, runes, skill order, counters and statistics in a role. Tabs: \`/champions/<slug>/build\`, \`/items\`, \`/matchups\`, \`/statistics\`, \`/pros\`. Role: \`?role=mid\`.
- ${link('Matchup', '/champions/ahri/matchups/zed')}: two champions in the same lane, side by side.
- ${link('Item tier list', '/tier-list/items')} and ${link('duo tier list', '/tier-list/duos')} (the bot lane; other pairs: \`?lane=<role>-<role>\`, for example \`?lane=jungle-support\`).
- ${link('Patch notes', '/patch')}: each patch's champion, item and mode changes, with how the changed champions did. One patch: \`/patch/${example}\`.
- ${link('New Dawn', '/new-dawn')}: Riot's 2027 update to League of Legends, from Riot's own posts and videos: what the teaser showed, what changes in January, what people ask and what Riot has not answered. ${link('Every Riot post and video', '/new-dawn/posts')} about it, newest first, and the ${link('leaks and rumours', '/new-dawn/rumours')} with their sources and Riot's answers.

## Champion statistics

${link('Stats', '/stats')}: every champion of a role ranked by one figure, one page per figure, on the current patch in Emerald+. One role: \`?role=top|jungle|mid|bot|support\`.

${stats}

## Ladders

- ${link('Solo/Duo ladder', '/leaderboards/solo')}: Challenger, Grandmaster and Master of a server ranked by LP. Server: \`?region=euw|eune|na|kr|br|lan|las|jp|oce|tr|vn|tw|sea|me|ru\`.
- ${link('Flex ladder', '/leaderboards/flex')}: ranked flex players and who they queue with.
- ${link('One-tricks', '/leaderboards/one-tricks')}: apex players with at least half of their ranked games on one champion.
- ${link('Pro ladder', '/leaderboards/pros')}: professional players ranked by the LP of their best solo queue account. One league: \`?league=lck\`; every league: \`?league=all\`.

## Esports

- ${link('Esports', '/esports')}: professional matches live and next, and the leagues.
- ${link('Leagues', '/leagues')} and one league: \`/league/<slug>\` (for example \`/league/lec\`).
- ${link('Teams', '/teams')}. One pro: \`/pro/<slug>\` (for example \`/pro/faker\`); one team: \`/team/<slug>\` (for example \`/team/t1\`).

## Desktop app

- ${link('Invade for desktop', '/app')}: a free League of Legends companion app for Windows and macOS${version ? `, version ${version}` : ''}: objective timers and the player's pace during a game, runes set in champ select, a score for every game, and automatic clips of the best moments.
- ${link('Release notes', '/app/changelog')}; one version: \`/app/changelog/${version ?? '0.3.9'}\`.

${faq}

## About

- ${link('Contact', '/contact')}: the Discord server for help and feedback, and the X account for news.
- ${link('Privacy policy', '/privacy')} and ${link('legal notice and terms', '/legal')}.
- ${link('Sitemap', '/sitemap.xml')}.
`
}
