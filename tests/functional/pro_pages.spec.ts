import { test } from '@japa/runner'
import proService from '#services/pro_service'

/*
 * Fictional pro only: the repository is public. Their page is drawn from a stand-in for what
 * the pro service reads, the way a page of a pro back from a month off comes out.
 */

const DAY = 86_400_000
const SLUG = 'fixture-ember-lark'

/** One stored solo queue game of the pro, `daysAgo` days old. */
const game = (n: number, daysAgo: number, win: boolean) => ({
  matchId: `EUW1_70000000${n}`,
  account: 'Ember Lark#EUW',
  current: 'Ember Lark#EUW',
  platform: 'EUW1',
  startMs: Date.now() - daysAgo * DAY,
  champion: 51,
  position: 'BOTTOM',
  win,
  kills: 6,
  deaths: 2,
  assists: 7,
  cs: 240,
  items: [3031, 3006],
  spells: [4, 7] as [number, number],
  keystone: 8008,
  secondaryStyle: 8300,
  durationSec: 1800,
  opponent: 22,
  opponentName: 'Someone',
  opponentPro: null,
  pros: [],
})

/** A pro whose last stored games are older than a month (`ProService.games`, `windowDays`). */
const pro = (windowDays: number) => ({
  slug: SLUG,
  name: 'Ember Lark',
  role: 'ADC',
  country: 'FR',
  staff: false,
  team: null,
  id: '00000000-0000-4000-8000-000000000001',
  socials: {},
  league: null,
  about: null,
  accounts: [
    {
      id: '00000000-0000-4000-8000-000000000002',
      platform: 'EUW1',
      gameName: 'Ember Lark',
      tagLine: 'EUW',
      tier: 'DIAMOND',
      division: 2,
      lp: 75,
      wins: 120,
      losses: 100,
      peakTier: 'MASTER',
      peakDivision: null,
      peakLp: 410,
      icon: null,
    },
  ],
  teams: [],
  games: [game(1, 41, true), game(2, 42, false), game(3, 44, true)],
  windowDays,
  record: { games: 3, wins: 2, kills: 18, deaths: 6, assists: 21 },
  champions: [{ champion: 51, games: 3, wins: 2, kda: 6.5 }],
  roles: [{ position: 'BOTTOM', games: 3 }],
  items: [],
  builds: [],
  pools: {},
})

test.group('A pro page', (group) => {
  const player = proService.player
  const recentMatches = proService.recentMatches
  const signature = proService.signature
  group.each.teardown(() => {
    proService.player = player
    proService.recentMatches = recentMatches
    proService.signature = signature
  })

  test('a pro without a game in the month shows their last months and says so', async ({
    client,
    assert,
  }) => {
    proService.player = (async (slug: string) =>
      slug === SLUG ? pro(120) : null) as unknown as typeof proService.player
    proService.recentMatches = (async () => []) as unknown as typeof proService.recentMatches
    proService.signature = (async () => null) as unknown as typeof proService.signature
    const page = await client.get(`/pro/${SLUG}`)
    page.assertStatus(200)
    const html = page.text()
    assert.match(html, /name="description"\s+content="[^"]*3 solo queue games in 4 months, 67% won/)
    assert.include(
      html,
      'No solo queue game in the last 30 days: their last stored games, the newest'
    )
    assert.include(html, '41 days ago')
    assert.notInclude(html, 'in 30 days, 67% won')
  }).timeout(60_000)

  test('a pro with games in the month keeps the month', async ({ client, assert }) => {
    proService.player = (async (slug: string) =>
      slug === SLUG
        ? {
            ...pro(30),
            games: [game(4, 2, true)],
            record: { ...pro(30).record, games: 1, wins: 1 },
          }
        : null) as unknown as typeof proService.player
    proService.recentMatches = (async () => []) as unknown as typeof proService.recentMatches
    proService.signature = (async () => null) as unknown as typeof proService.signature
    const page = await client.get(`/pro/${SLUG}`)
    page.assertStatus(200)
    const html = page.text()
    assert.match(html, /name="description"\s+content="[^"]*1 solo queue games in 30 days, 100% won/)
    assert.notInclude(html, 'No solo queue game in the last 30 days')
  }).timeout(60_000)
})
