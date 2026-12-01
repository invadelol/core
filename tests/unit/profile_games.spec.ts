import { test } from '@japa/runner'
import { championsOf, summary } from '#services/profiles/profile_games'
import type { ProfileGame } from '../../inertia/lib/invade_profile.js'

const game = (o: Partial<ProfileGame>): ProfileGame => ({
  matchId: 'EUW1_1',
  account: 'Ember#0001',
  platform: 'EUW1',
  startMs: 0,
  champion: 81,
  position: 'BOTTOM',
  queueId: 420,
  win: true,
  kills: 5,
  deaths: 2,
  assists: 7,
  cs: 200,
  items: [],
  durationSec: 1800,
  opponent: null,
  ...o,
})

test.group('Profile games', () => {
  test('the latest games sum up without remakes', ({ assert }) => {
    const games = [
      game({ win: true }),
      game({ win: false, kills: 1, deaths: 6, assists: 2 }),
      game({ win: false, durationSec: 200 }),
      game({ win: true, durationSec: 0 }),
    ]
    assert.deepEqual(summary(games), { games: 3, wins: 2, kills: 11, deaths: 10, assists: 16 })
  })

  test('champions: most played first, wins break ties, five at most', ({ assert }) => {
    const games = [
      game({ champion: 81 }),
      game({ champion: 81, win: false }),
      game({ champion: 222 }),
      game({ champion: 103, win: false }),
      ...[1, 2, 3, 4].map((c) => game({ champion: c })),
    ]
    const champions = championsOf(games)
    assert.lengthOf(champions, 5)
    assert.deepEqual(champions[0], { championId: 81, games: 2, wins: 1, kda: 6 })
    assert.equal(champions[1].championId, 222)
  })
})
