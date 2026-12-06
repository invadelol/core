import { test } from '@japa/runner'
import { buildRecap, ladderLp, lpGains, recapDue } from '#services/community/group_recap'
import { recapMessage } from '#services/community/discord_webhooks'
import type { PlayerForm } from '#services/community/games'

const form = (puuid: string, over: Partial<PlayerForm> = {}): PlayerForm => ({
  puuid,
  games: 6,
  wins: 3,
  kills: 30,
  deaths: 30,
  assists: 30,
  damage: 100_000,
  cs: 1_000,
  vision: 150,
  minutes: 180,
  night: 0,
  oneChampion: 2,
  results: [true, false, true, false, true, false],
  ...over,
})

const DAY = 86_400_000

test.group('Group recap', () => {
  test('counts tiers and divisions as LP', ({ assert }) => {
    assert.equal(ladderLp('IRON', 'IV', 0), 0)
    assert.equal(ladderLp('GOLD', 'II', 50), 3 * 400 + 2 * 100 + 50)
    assert.equal(ladderLp('MASTER', 'I', 120), 7 * 400 + 120)
    assert.isNull(ladderLp('UNRANKED', null, 0))
  })

  test('takes LP from the snapshot before the week to the last one', ({ assert }) => {
    const since = 10 * DAY
    const gains = lpGains(
      [
        { puuid: 'a', tier: 'SILVER', division: 'I', lp: 80, at: 9 * DAY },
        { puuid: 'a', tier: 'GOLD', division: 'IV', lp: 30, at: 12 * DAY },
        { puuid: 'a', tier: 'SILVER', division: 'I', lp: 10, at: 2 * DAY },
        { puuid: 'b', tier: 'GOLD', division: 'IV', lp: 30, at: 12 * DAY },
        { puuid: 'c', tier: 'GOLD', division: 'IV', lp: 60, at: 11 * DAY },
        { puuid: 'c', tier: 'GOLD', division: 'IV', lp: 20, at: 13 * DAY },
      ],
      since
    )
    assert.equal(gains.get('a'), 50)
    assert.isFalse(gains.has('b'))
    assert.equal(gains.get('c'), -40)
  })

  test('picks the week’s best, climber, streak, champion and duo', ({ assert }) => {
    const recap = buildRecap({
      since: 0,
      until: 7 * DAY,
      games: 20,
      forms: [
        form('a', { games: 8, wins: 6 }),
        form('b', { games: 4, wins: 4 }),
        form('c', { games: 12, wins: 4, results: [true, false, false, false, false, true] }),
      ],
      duos: [
        { players: ['a', 'c'], games: 5, wins: 3 },
        { players: ['a', 'b'], games: 2, wins: 2 },
      ],
      champions: [{ championId: 103, games: 7, wins: 4 }],
      gains: new Map([
        ['a', 40],
        ['c', -60],
      ]),
    })
    assert.deepEqual(recap.best, { puuid: 'a', games: 8, wins: 6 })
    assert.deepEqual(recap.climber, { puuid: 'a', lp: 40 })
    assert.deepEqual(recap.streak, { puuid: 'c', losses: 4 })
    assert.deepEqual(recap.active, { puuid: 'c', games: 12 })
    assert.equal(recap.champion?.championId, 103)
    assert.deepEqual(recap.duo?.players, ['a', 'c'])
  })

  test('is due Monday 10:00 in Paris', ({ assert }) => {
    // Saturday 5 December 2026: the Monday before, 30 November, 9:00 UTC (Paris is UTC+1).
    assert.equal(recapDue(Date.UTC(2026, 11, 5, 15)), Date.UTC(2026, 10, 30, 9))
    // Monday 8:30 UTC is before 10:00 in Paris: still due that morning.
    assert.equal(recapDue(Date.UTC(2026, 11, 7, 8, 30)), Date.UTC(2026, 11, 7, 9))
    // Summer: UTC+2.
    assert.equal(recapDue(Date.UTC(2026, 6, 8, 12)), Date.UTC(2026, 6, 6, 8))
  })

  test('writes the week, or says it had no games', ({ assert }) => {
    const names = new Map([
      ['a', { name: 'Alpha', tag: 'EUW' }],
      ['c', { name: 'Charlie', tag: 'EUW' }],
    ])
    const full = recapMessage(
      {
        since: 0,
        until: 7 * DAY,
        games: 9,
        best: { puuid: 'a', games: 8, wins: 6 },
        climber: { puuid: 'a', lp: 40 },
        streak: { puuid: 'c', losses: 4 },
        active: { puuid: 'c', games: 12 },
        champion: { championId: 103, games: 7, wins: 4 },
        duo: { players: ['a', 'c'], games: 5, wins: 3 },
      },
      names,
      { 103: 'Ahri' },
      'fr',
      'Les potes'
    )
    const embed = full.embeds[0]
    assert.equal(embed.title, 'La semaine de Les potes')
    assert.equal(embed.description, '9 parties classées jouées')
    assert.lengthOf(embed.fields, 6)
    assert.include(embed.fields[1].value, '+40 LP')
    assert.include(embed.fields[4].value, 'Ahri')
    const empty = recapMessage(
      {
        since: 0,
        until: 7 * DAY,
        games: 0,
        best: null,
        climber: null,
        streak: null,
        active: null,
        champion: null,
        duo: null,
      },
      names,
      {},
      'en',
      'Crew'
    )
    assert.lengthOf(empty.embeds[0].fields, 0)
    assert.include(empty.embeds[0].description, 'No ranked game')
  })
})
