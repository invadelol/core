import { test } from '@japa/runner'
import { buildDay } from '#services/community/group_day'
import { lastDue, zoneOf } from '#services/community/group_recap'
import { dayMessage } from '#services/community/discord_webhooks'
import type { StatGame } from '#services/community/games'

const HOUR = 3_600_000
/** Wednesday 20 January 2027, 23:00 UTC. */
const NOW = Date.UTC(2027, 0, 20, 23, 0)
const SINCE = NOW - 24 * HOUR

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

test.group('Group day recap', () => {
  test('finds the player, the game and the streak of the day', ({ assert }) => {
    const together = { matchId: 'EUW1_TOGETHER', minutes: 41, queueId: 440, win: true }
    const day = buildDay({
      since: SINCE,
      until: NOW,
      games: [
        game({ puuid: 'a', ...together, at: NOW - 5 * HOUR }),
        game({ puuid: 'b', ...together, at: NOW - 5 * HOUR }),
        game({ puuid: 'a', win: true, at: NOW - 4 * HOUR }),
        game({ puuid: 'c', win: false, at: NOW - 3 * HOUR }),
        game({ puuid: 'c', win: false, at: NOW - 2 * HOUR }),
        game({ puuid: 'c', win: false, at: NOW - HOUR }),
        // Yesterday's: left out.
        game({ puuid: 'b', at: SINCE - HOUR }),
      ],
      gains: new Map([
        ['a', 40],
        ['b', 60],
        ['c', -45],
      ]),
    })
    assert.equal(day.games, 5)
    assert.deepEqual(day.star, { puuid: 'b', lp: 60, games: 1, wins: 1 })
    assert.equal(day.game?.matchId, 'EUW1_TOGETHER')
    assert.deepEqual(day.game?.players, ['a', 'b'])
    assert.deepEqual(day.streak, { puuid: 'c', losses: 3 })
    assert.deepEqual(
      day.ranking.map((r) => [r.puuid, r.lp]),
      [
        ['b', 60],
        ['a', 40],
        ['c', -45],
      ]
    )
  })

  test('without LP, the player of the day is who won most', ({ assert }) => {
    const day = buildDay({
      since: SINCE,
      until: NOW,
      games: [
        game({ puuid: 'a', win: true }),
        game({ puuid: 'a', win: true }),
        game({ puuid: 'b', win: true }),
      ],
      gains: new Map(),
    })
    assert.equal(day.star?.puuid, 'a')
    assert.isNull(day.streak)
  })

  test('a day without games has nobody', ({ assert }) => {
    const day = buildDay({ since: SINCE, until: NOW, games: [], gains: new Map() })
    assert.equal(day.games, 0)
    assert.isNull(day.star)
    assert.isNull(day.game)
    assert.deepEqual(day.ranking, [])
  })

  test('is due at its hour in its time zone', ({ assert }) => {
    // 20 January 2027, 23:30 in Paris (22:30 UTC).
    const now = Date.UTC(2027, 0, 20, 22, 30)
    assert.equal(lastDue(now, 'Europe/Paris', 23), Date.UTC(2027, 0, 20, 22))
    // At 22:30 in Paris, today's 23:00 is not there yet: yesterday's.
    assert.equal(lastDue(now - HOUR, 'Europe/Paris', 23), Date.UTC(2027, 0, 19, 22))
    assert.equal(lastDue(now, 'Europe/Paris', 10), Date.UTC(2027, 0, 20, 9))
    // Midnight: the one that started the 20th in Paris.
    assert.equal(lastDue(now, 'Europe/Paris', 0), Date.UTC(2027, 0, 19, 23))
    // Another zone: 23:00 in New York (UTC−5) on the 19th.
    assert.equal(lastDue(now, 'America/New_York', 23), Date.UTC(2027, 0, 20, 4))
    // The week's: Sunday 17 and Monday 18 January, 10:00 in Paris.
    assert.equal(lastDue(now, 'Europe/Paris', 10, 0), Date.UTC(2027, 0, 17, 9))
    assert.equal(lastDue(now, 'Europe/Paris', 10, 1), Date.UTC(2027, 0, 18, 9))
    // On the day itself, before the hour: the week before.
    assert.equal(lastDue(Date.UTC(2027, 0, 18, 8), 'Europe/Paris', 10, 1), Date.UTC(2027, 0, 11, 9))
  })

  test('takes only time zones it knows', ({ assert }) => {
    assert.equal(zoneOf('Europe/Paris'), 'Europe/Paris')
    assert.isNull(zoneOf('Mars/Olympus'))
    assert.isNull(zoneOf(''))
    assert.isNull(zoneOf(42))
  })

  test('writes the day, or says it had no games', ({ assert }) => {
    const names = new Map([
      ['a', { name: 'Alpha', tag: 'EUW' }],
      ['b', { name: 'Bravo', tag: 'EUW' }],
    ])
    const day = buildDay({
      since: SINCE,
      until: NOW,
      games: [
        game({ puuid: 'a', matchId: 'EUW1_X', minutes: 52, queueId: 440 }),
        game({ puuid: 'b', matchId: 'EUW1_X', minutes: 52, queueId: 440 }),
      ],
      gains: new Map([['a', 18]]),
    })
    const fr = dayMessage(day, names, 'fr', 'La Cave').embeds[0]
    assert.equal(fr.title, "Le joueur du jour, c'est Alpha")
    assert.include(fr.description, '+18 LP')
    assert.equal(fr.fields[0].name, '🎮 Partie du jour')
    assert.include(fr.fields[0].value, '52 min · Flex · gagnée')
    assert.include(fr.fields[1].value, '1. Alpha **+18 LP**')

    const empty = dayMessage(
      buildDay({ since: SINCE, until: NOW, games: [], gains: new Map() }),
      names,
      'en',
      'La Cave'
    ).embeds[0]
    assert.equal(empty.title, "La Cave's day")
    assert.equal(empty.description, 'No ranked game today.')
    assert.deepEqual(empty.fields, [])
  })
})
