import { test } from '@japa/runner'
import { longestRun, titlesOf } from '#services/community/group_titles'
import type { PlayerForm } from '#services/community/games'

const form = (puuid: string, over: Partial<PlayerForm> = {}): PlayerForm => ({
  puuid,
  games: 10,
  wins: 5,
  kills: 50,
  deaths: 50,
  assists: 50,
  damage: 200_000,
  cs: 1_800,
  vision: 300,
  minutes: 300,
  night: 0,
  oneChampion: 3,
  results: [true, false, true, false, true, false, true, false, true, false],
  ...over,
})

const holder = (titles: ReturnType<typeof titlesOf>, id: string) =>
  titles.find((t) => t.id === id)?.players.join('+') ?? null

test.group('Group titles', () => {
  test('streaks are the longest runs', ({ assert }) => {
    assert.equal(longestRun([true, true, false, true, true, true], true), 3)
    assert.equal(longestRun([true, false, false], false), 2)
    assert.equal(longestRun([], true), 0)
  })

  test('each title to its leader, never on a few games', ({ assert }) => {
    const titles = titlesOf(
      [
        form('a', {
          kills: 90,
          damage: 300_000,
          wins: 8,
          results: [true, true, true, true, true, false],
        }),
        form('b', { deaths: 90, wins: 2, night: 4, oneChampion: 8 }),
        form('c', { deaths: 20, assists: 120, cs: 2_400, vision: 600 }),
        form('d', { games: 4, kills: 400 }),
      ],
      [
        { players: ['a', 'c'], games: 6, wins: 5 },
        { players: ['a', 'b'], games: 2, wins: 2 },
      ]
    )
    assert.equal(holder(titles, 'carry'), 'a')
    assert.equal(holder(titles, 'butcher'), 'a')
    assert.equal(holder(titles, 'winner'), 'a')
    assert.equal(holder(titles, 'hot'), 'a')
    assert.equal(holder(titles, 'feeder'), 'b')
    assert.equal(holder(titles, 'blackcat'), 'b')
    assert.equal(holder(titles, 'insomniac'), 'b')
    assert.equal(holder(titles, 'onetrick'), 'b')
    assert.equal(holder(titles, 'unkillable'), 'c')
    assert.equal(holder(titles, 'guardian'), 'c')
    assert.equal(holder(titles, 'farmer'), 'c')
    assert.equal(holder(titles, 'seer'), 'c')
    assert.equal(holder(titles, 'duo'), 'a+c')
    assert.notInclude(
      titles.flatMap((t) => t.players),
      'd'
    )
  })

  test('no one is both the best and the worst of one thing', ({ assert }) => {
    const titles = titlesOf([form('solo', { games: 12 })], [])
    assert.equal(holder(titles, 'feeder'), 'solo')
    assert.isNull(holder(titles, 'unkillable'))
    assert.isNull(holder(titles, 'blackcat'))
    assert.isNull(holder(titles, 'duo'))
  })
})
