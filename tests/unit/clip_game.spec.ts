import { test } from '@japa/runner'
import { RiotBudget } from '#services/desktop/riot_budget'
import { ClipGames, SEARCH_RETRY_AFTER, type ClipGameDeps } from '#services/clips/clip_game'
import type { PendingAnswer } from '#services/pending_matches'

const STARTED = 1_791_873_000_000

/**
 * A lookup over fake stores: `stored` holds the games stored now, `riot` answers the pending
 * queue, `listed` the match-v5 ids by account. `later` games are stored once the queue was asked.
 */
function games(
  options: {
    stored?: string[]
    later?: string[]
    riot?: PendingAnswer
    listed?: Record<string, string[] | Error>
  } = {}
) {
  const stored = new Set(options.stored ?? [])
  const asked: string[] = []
  const lookups: string[] = []
  const deps: ClipGameDeps = {
    stored: async (ids) => new Set(ids.filter((id) => stored.has(id))),
    request: async (id) => {
      asked.push(id)
      for (const later of options.later ?? []) stored.add(later)
      return options.riot ?? { status: 'pending', retryAfter: 5 }
    },
    enqueue: () => true,
    idsAround: async (puuid, cluster, from, to) => {
      lookups.push(`${puuid}@${cluster}`)
      if (to - from !== 40 * 60_000) throw new Error('a 40-minute span around the start')
      const answer = options.listed?.[puuid] ?? []
      if (answer instanceof Error) throw answer
      return answer
    },
    seats: async () => [],
    aliases: async () => new Map(),
    players: async () => null,
    purge: async () => {},
    recap: async () => {},
    sleep: async () => {},
  }
  const lookup = new ClipGames(deps)
  // A fake clock: every look at the store moves time on by a second.
  let now = 0
  lookup.now = () => (now += 1000)
  lookup.wait = 3000
  return { lookup, asked, lookups }
}

const ember = { puuid: 'ember', platform: 'EUW1', shown: true }
const alt = { puuid: 'alt', platform: 'NA1', shown: false }

test.group('Clip games', () => {
  test('a game stored meanwhile needs nothing from Riot', async ({ assert }) => {
    const { lookup, asked } = games({ stored: ['EUW1_1'] })
    const reached = await lookup.reach([ember], { matchId: 'EUW1_1', started: STARTED })
    assert.deepEqual(reached, { status: 'stored' })
    assert.deepEqual(asked, [])
  })

  test('the game the app named is asked of Riot, and waited for a few seconds', async ({
    assert,
  }) => {
    const { lookup, asked } = games({ later: ['EUW1_1'] })
    const reached = await lookup.reach([ember], { matchId: 'EUW1_1', started: STARTED })
    assert.deepEqual(reached, { status: 'stored' })
    assert.deepEqual(asked, ['EUW1_1'])
  })

  test('a named game Riot has not given yet: the clip goes on, its game to follow', async ({
    assert,
  }) => {
    const { lookup } = games()
    const reached = await lookup.reach([ember], { matchId: 'EUW1_1', started: STARTED })
    assert.deepEqual(reached, { status: 'fetching', matchId: 'EUW1_1' })
  })

  test('a game Riot does not have is missing', async ({ assert }) => {
    const { lookup } = games({ riot: { status: 'missing' } })
    const reached = await lookup.reach([ember], { matchId: 'EUW1_1', started: STARTED })
    assert.deepEqual(reached, { status: 'missing' })
  })

  test('no game named: the ids around its start, from the shown account first', async ({
    assert,
  }) => {
    const { lookup, asked, lookups } = games({
      listed: { ember: ['EUW1_2'], alt: [] },
      later: ['EUW1_2'],
    })
    const reached = await lookup.reach([alt, ember], { matchId: null, started: STARTED })
    assert.deepEqual(reached, { status: 'stored' })
    assert.deepEqual(lookups, ['ember@europe', 'alt@americas'])
    assert.deepEqual(asked, ['EUW1_2'])
  })

  test('no game named and none listed yet: ask again soon', async ({ assert }) => {
    const { lookup } = games({ listed: { ember: [] } })
    assert.deepEqual(await lookup.reach([ember], { matchId: null, started: STARTED }), {
      status: 'searching',
      retryAfter: SEARCH_RETRY_AFTER,
    })
    // Listed but not given in time: it is not named, so the post waits for it.
    const slow = games({ listed: { ember: ['EUW1_3'] } })
    assert.deepEqual(await slow.lookup.reach([ember], { matchId: null, started: STARTED }), {
      status: 'searching',
      retryAfter: SEARCH_RETRY_AFTER,
    })
  })

  test('lookups stay within their budget, and Riot failing is a wait', async ({ assert }) => {
    const { lookup, lookups } = games({ listed: { ember: new Error('riot down') } })
    assert.deepEqual(await lookup.reach([ember], { matchId: null, started: STARTED }), {
      status: 'searching',
      retryAfter: SEARCH_RETRY_AFTER,
    })
    const spent = games({ listed: { ember: ['EUW1_4'] } })
    spent.lookup.lookups = new RiotBudget(0)
    const reached = await spent.lookup.reach([ember], { matchId: null, started: STARTED })
    assert.equal(reached.status, 'searching')
    assert.deepEqual(spent.lookups, [])
    assert.lengthOf(lookups, 1)
  })
})
