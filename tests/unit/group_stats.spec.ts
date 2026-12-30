import { test } from '@japa/runner'
import {
  CHAMPIONS_SHOWN,
  dayOf,
  lengthBucket,
  membersOf,
  rhythmOf,
} from '#services/community/group_stats'
import type { PlayerForm, StatGame } from '#services/community/games'

const HOUR = 3_600_000
const DAY = 24 * HOUR
/** A Wednesday, 15:00 UTC. */
const NOW = Date.UTC(2027, 0, 20, 15, 0)

let n = 0
const game = (over: Partial<StatGame> = {}): StatGame => ({
  matchId: `EUW1_${++n}`,
  puuid: 'a',
  at: NOW - HOUR,
  win: true,
  championId: 1,
  minutes: 28,
  queueId: 420,
  kills: 5,
  assists: 5,
  teamKills: 20,
  foes: [10, 11, 12, 13, 14],
  ...over,
})

const form = (puuid: string, over: Partial<PlayerForm> = {}): PlayerForm => ({
  puuid,
  games: 10,
  wins: 6,
  kills: 50,
  deaths: 40,
  assists: 60,
  damage: 250_000,
  cs: 1800,
  vision: 300,
  minutes: 300,
  night: 0,
  oneChampion: 4,
  results: [],
  ...over,
})

test.group('group stats: buckets and days', () => {
  test('a game falls in its length bucket', ({ assert }) => {
    assert.equal(lengthBucket(12), 0)
    assert.equal(lengthBucket(20), 1)
    assert.equal(lengthBucket(34.9), 3)
    assert.equal(lengthBucket(40), 5)
    assert.equal(lengthBucket(61), 5)
  })

  test('the day is the viewer’s', ({ assert }) => {
    const late = Date.UTC(2027, 0, 20, 23, 30)
    assert.equal(dayOf(late, 0), '2027-01-20')
    assert.equal(dayOf(late, 60), '2027-01-21')
    assert.equal(dayOf(Date.UTC(2027, 0, 20, 2), -300), '2027-01-19')
  })
})

test.group('group stats: members', () => {
  test('the kill participation comes from the games with their team’s kills', ({ assert }) => {
    const games = [
      game({ puuid: 'a', kills: 4, assists: 6, teamKills: 20 }),
      game({ puuid: 'a', kills: 2, assists: 3, teamKills: 10 }),
      game({ puuid: 'a', kills: 9, assists: 9, teamKills: 0 }),
    ]
    const [a, b] = membersOf([form('a'), form('b')], games)
    assert.closeTo(a.kp!, 15 / 30, 1e-9)
    assert.equal(a.damage, 250_000)
    assert.isNull(b.kp)
  })
})

test.group('group stats: rhythm', () => {
  test('a game two members played counts once for the group', ({ assert }) => {
    const both = [
      game({ matchId: 'M1', puuid: 'a', at: Date.UTC(2027, 0, 18, 21, 10) }),
      game({ matchId: 'M1', puuid: 'b', at: Date.UTC(2027, 0, 18, 21, 10) }),
    ]
    const r = rhythmOf(both, 0, new Map(), NOW)
    // Monday 21:00.
    assert.equal(r.hours[0][21], 1)
    assert.equal(
      r.hours.flat().reduce((s, v) => s + v, 0),
      1
    )
    const group = r.lengths.find((l) => l.puuid === null)!
    assert.deepEqual(group.games, [0, 0, 1, 0, 0, 0])
    assert.equal(r.lengths[0].puuid, null)
    assert.equal(r.lengths.filter((l) => l.puuid).length, 2)
    // But each member played their champion.
    assert.equal(r.champions[0].games, 2)
  })

  test('the hours follow the viewer’s time and weekday', ({ assert }) => {
    // Sunday 23:30 UTC is Monday 00:30 an hour east.
    const r = rhythmOf([game({ at: Date.UTC(2027, 0, 17, 23, 30) })], 60, new Map(), NOW)
    assert.equal(r.hours[0][0], 1)
  })

  test('the nemesis is the champion beaten most, past enough games', ({ assert }) => {
    const games: StatGame[] = []
    for (let i = 0; i < 10; i++) games.push(game({ win: i < 2, foes: [53, 99] }))
    for (let i = 0; i < 10; i++) games.push(game({ win: true, foes: [99] }))
    for (let i = 0; i < 3; i++) games.push(game({ win: false, foes: [7] }))
    const r = rhythmOf(games, 0, new Map(), NOW)
    assert.deepEqual(r.nemesis, { championId: 53, games: 10, wins: 2 })
  })

  test('no nemesis when the group wins enough', ({ assert }) => {
    const games = Array.from({ length: 10 }, (_, i) => game({ win: i < 5, foes: [53] }))
    assert.isNull(rhythmOf(games, 0, new Map(), NOW).nemesis)
  })

  test('the champions are the most played, a few at most', ({ assert }) => {
    const games = Array.from({ length: 30 }, (_, i) => game({ championId: i % 25, win: i < 3 }))
    const r = rhythmOf(games, 0, new Map(), NOW)
    assert.lengthOf(r.champions, CHAMPIONS_SHOWN)
    assert.equal(r.champions[0].games, 2)
  })

  test('the LP grid: Solo/Duo games of the last days, with the LP core accepted', ({ assert }) => {
    const today = game({ matchId: 'T', puuid: 'a', at: NOW - HOUR })
    const flex = game({ matchId: 'F', puuid: 'a', at: NOW - 2 * HOUR, queueId: 440 })
    const old = game({ matchId: 'O', puuid: 'a', at: NOW - 40 * DAY })
    const unknown = game({ matchId: 'U', puuid: 'b', at: NOW - DAY })
    const lp = new Map([
      ['T:a', 19],
      ['F:a', 30],
      ['O:a', 20],
    ])
    const r = rhythmOf([today, flex, old, unknown], 0, lp, NOW)
    assert.deepEqual(r.days, [
      { puuid: 'b', day: '2027-01-19', games: 1, lp: null },
      { puuid: 'a', day: '2027-01-20', games: 1, lp: 19 },
    ])
  })
})
