import { test } from '@japa/runner'
import matchRepository from '#services/analytics/match_repository'
import matchSourceService from '#services/match_source_service'
import matchPlayersService, { type MatchPlayers } from '#services/match_players_service'
import memoryCache from '#services/response_memory_cache'
import { invalidateResponseCache } from '#services/http_response_cache'

/* Fictional players only. The stored game and the players' reads are stood in for. */

const ID = 'EUW1_6190000777'
const PUUID = 'fixture-puuid-ember-lark-000000000000'
const KEPT: MatchPlayers = {
  pros: { [PUUID]: { slug: 'lumen', name: 'Lumen', team: 'Fixture Esports', photo: null } },
  ranks: { [PUUID]: { tier: 'GRANDMASTER', division: '', lp: 520, at: 'game' } },
}

const stored = {
  matchId: ID,
  platform: 'EUW1',
  gameStartMs: 1_791_874_323_206,
  duration: 1800,
  participants: [
    { puuid: PUUID, gameName: 'Ember Lark', tagLine: 'FR1', teamId: 200, championId: 56 },
  ],
  timeline: [{}],
  events: [{}],
  shop: [{}],
}

test.group('A game’s pros and ranks', (group) => {
  const getById = matchRepository.getById
  const getSummaryById = matchRepository.getSummaryById
  const decorate = matchSourceService.decorate
  const kept = matchPlayersService.kept
  const of = matchPlayersService.of

  group.each.setup(async () => {
    // The game's answer is cached like any other: each test starts without it.
    memoryCache.clear()
    await invalidateResponseCache([`match:${ID}`])
    matchRepository.getById = (async (id: string) =>
      id === ID ? structuredClone(stored) : null) as unknown as typeof matchRepository.getById
    matchRepository.getSummaryById = (async (id: string) =>
      id === ID
        ? structuredClone(stored)
        : null) as unknown as typeof matchRepository.getSummaryById
    matchSourceService.decorate = (async (matches: Array<{ matchId: string }>) =>
      matches.map((m) =>
        Object.assign(m, { source: 'riot', verification: 'verified' })
      )) as unknown as typeof matchSourceService.decorate
  })
  group.teardown(async () => {
    await invalidateResponseCache([`match:${ID}`])
  })
  group.each.teardown(() => {
    matchRepository.getById = getById
    matchRepository.getSummaryById = getSummaryById
    matchSourceService.decorate = decorate
    matchPlayersService.kept = kept
    matchPlayersService.of = of
  })

  test('ride along with the game when already kept', async ({ client, assert }) => {
    matchPlayersService.kept = async () => KEPT
    const res = await client.get(`/api/matches/${ID}`)
    res.assertStatus(200)
    assert.deepEqual(res.body().pros, KEPT.pros)
    assert.deepEqual(res.body().ranks, KEPT.ranks)
  })

  test('never hold the game up: left out when not kept yet', async ({ client, assert }) => {
    let read = false
    matchPlayersService.kept = async () => null
    matchPlayersService.of = async () => {
      read = true
      return KEPT
    }
    const res = await client.get(`/api/matches/${ID}`)
    res.assertStatus(200)
    assert.equal(res.body().matchId, ID)
    assert.notProperty(res.body(), 'pros')
    assert.notProperty(res.body(), 'ranks')
    assert.isFalse(read, 'the game answer does not wait for a read')
  })

  test('are served on their own once asked', async ({ client, assert }) => {
    matchPlayersService.of = async (match) => {
      assert.equal(match.matchId, ID)
      return KEPT
    }
    const res = await client.get(`/api/matches/${ID}/players`)
    res.assertStatus(200)
    assert.deepEqual(res.body(), {
      ...KEPT,
      // Each player's side and champion, for a client that knows them under other PUUIDs.
      seats: { [PUUID]: { teamId: 200, championId: 56 } },
    })
  })

  test('of a game that is not stored: not found, and nothing is read', async ({ client }) => {
    matchPlayersService.of = async () => {
      throw new Error('no read for an unknown game')
    }
    const res = await client.get('/api/matches/EUW1_6190000778/players')
    res.assertStatus(404)
  })

  test('of a malformed id: refused', async ({ client }) => {
    const res = await client.get('/api/matches/not-a-game/players')
    res.assertStatus(422)
  })
})
