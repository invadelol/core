import { test } from '@japa/runner'
import { claimsOf, withoutStrangers, type NameCandidate } from '#services/player_identity'
import { asCanonical } from '#services/analytics/players_sql'
import { mergeMates } from '#services/analytics/stats_repository'
import { mergeLadderRanks, type LadderRank } from '#services/summoner_service'
import { mateGroups, synergyReport } from '../../inertia/lib/synergy.js'
import { ownPuuid } from '../../inertia/lib/match.js'
import type { Match, Participant } from '../../inertia/lib/types.js'

/* Fictional players only. A Riot ID is `name#tag` lower case, as `puuid_names` keys it. */

const candidate = (
  puuid: string,
  newestKey: string,
  lastMs: number,
  nameKey = 'northwind#euw',
  newestPlatform = 'EUW1'
): NameCandidate => ({ puuid, nameKey, platform: 'EUW1', newestKey, newestPlatform, lastMs })

test.group('Identity | newest name and recycled Riot IDs', () => {
  test('a PUUID claims a Riot ID only while its newest game carries it there', ({ assert }) => {
    const claims = claimsOf([
      candidate('crawler', 'northwind#euw', 300),
      // Renamed since: its newest game is under another name.
      candidate('renamed', 'cinder#0001', 200),
      // Moved to another server under the same name.
      candidate('moved', 'northwind#euw', 250, 'northwind#euw', 'NA1'),
      candidate('BOT', 'northwind#euw', 400),
    ])
    assert.deepEqual(
      claims.map((c) => c.puuid),
      ['crawler']
    )
  })

  test('the old owner of a recycled Riot ID is dropped once seen in a game with the player', ({
    assert,
  }) => {
    // `old` gave the name up and has played no stored game since; `site` is the player now.
    const claims = [
      { puuid: 'old', lastMs: 100 },
      { puuid: 'crawler', lastMs: 500 },
    ]
    assert.deepEqual(withoutStrangers(['site'], claims, [['site', 'old']]), ['crawler'])
    // Never seen together: nothing proves it is someone else, it stays.
    assert.deepEqual(withoutStrangers(['site'], claims, []), ['crawler', 'old'])
  })

  test('of two claimers seen in one game, the one seen under the name most lately stays', ({
    assert,
  }) => {
    const claims = [
      { puuid: 'a', lastMs: 100 },
      { puuid: 'b', lastMs: 900 },
      { puuid: 'c', lastMs: 500 },
    ]
    assert.deepEqual(withoutStrangers([], claims, [['a', 'b']]), ['b', 'c'])
  })

  test('aliases of one account are never seen together, and all stay', ({ assert }) => {
    const claims = [
      { puuid: 'key-1', lastMs: 300 },
      { puuid: 'key-2', lastMs: 200 },
      { puuid: 'key-3', lastMs: 100 },
    ]
    // Games together only with other people.
    const together = [
      ['key-1', 'mate'],
      ['key-2', 'mate'],
    ]
    assert.deepEqual(withoutStrangers(['site'], claims, together), ['key-1', 'key-2', 'key-3'])
  })
})

test.group('Identity | one line per game under the profile', () => {
  test('a game shows the player once, under the canonical PUUID', ({ assert }) => {
    const matches = [
      // Stored by a crawler key: its alias becomes the profile's PUUID.
      { participants: [{ puuid: 'alias-1' }, { puuid: 'mate' }] },
      // Two aliases in one game are two people: only the first alias in order is the player.
      { participants: [{ puuid: 'alias-2' }, { puuid: 'alias-1' }] },
      // The site's own game is left alone.
      { participants: [{ puuid: 'site' }, { puuid: 'alias-1' }] },
    ]
    asCanonical(matches, ['site', 'alias-1', 'alias-2'])
    assert.deepEqual(
      matches.map((m) => m.participants.map((p) => p.puuid)),
      [
        ['site', 'mate'],
        ['alias-2', 'site'],
        ['site', 'alias-1'],
      ]
    )
    for (const m of matches) {
      assert.equal(m.participants.filter((p) => p.puuid === 'site').length, 1)
    }
  })

  test("a game opened from the list centres on the player's line under another key", ({
    assert,
  }) => {
    const listed = {
      participants: [
        { puuid: 'site', championId: 103, teamId: 100 },
        { puuid: 'm', championId: 64, teamId: 100 },
      ],
    } as unknown as Match
    const stored = {
      players: [
        { puuid: 'm', championId: 64, teamId: 100 },
        { puuid: 'crawler', championId: 103, teamId: 100 },
      ],
    }
    assert.equal(ownPuuid(stored, listed, 'site'), 'crawler')
    assert.equal(
      ownPuuid({ players: [{ puuid: 'site', championId: 103, teamId: 100 }] }, listed, 'site'),
      'site'
    )
  })
})

test.group('Identity | friends across renames and keys', () => {
  const line = (
    puuid: string,
    gameName: string,
    games: number,
    lastMs: number
  ): Parameters<typeof mergeMates>[0][number] => ({
    puuid,
    gameName,
    tagLine: 'EUW',
    profileIconId: 1,
    level: 30,
    games,
    wins: games,
    lastMs,
  })

  test('one line per mate, named by their newest Riot ID, games summed across keys', ({
    assert,
  }) => {
    const mates = mergeMates([
      // One PUUID: the SQL already groups a rename under it, newest name kept.
      line('cinder-site', 'Cinder', 4, 900),
      // The same mate under a crawler key, newest name the same.
      line('cinder-crawler', 'cinder', 3, 500),
      line('stranger', 'Lowtide', 1, 800),
    ])
    assert.deepEqual(
      mates.map((m) => [m.puuid, m.gameName, m.games]),
      [['cinder-site', 'Cinder', 7]]
    )
  })
})

test.group('Identity | duo partners across keys', () => {
  const seat = (puuid: string, gameName: string, teamId: number, win: boolean) =>
    ({
      puuid,
      gameName,
      tagLine: 'EUW',
      championId: 1,
      teamId,
      win,
      kills: 1,
      deaths: 1,
      assists: 1,
      cs: 100,
      position: 'MIDDLE',
      items: [],
      spells: [],
      perks: { primary: 0, sub: 0, keystone: 0 },
    }) as unknown as Participant
  let n = 0
  const game = (mate: Participant, others: Participant[] = []) =>
    ({
      matchId: `TEST_${++n}`,
      gameStartMs: n * 3_600_000,
      duration: 1800,
      queueId: 420,
      participants: [seat('me', 'Me', 100, true), mate, ...others],
    }) as unknown as Match

  test('a partner under two keys is one partner; two people seen together stay two', ({
    assert,
  }) => {
    const matches = [
      game(seat('ally-site', 'Cinder', 100, true)),
      game(seat('ally-site', 'Cinder', 100, true)),
      game(seat('ally-crawler', 'Cinder', 100, true)),
      game(seat('ally-crawler', 'Cinder', 100, true)),
      // `other` took the name too, but played in a game with `ally-site`: someone else.
      game(seat('other', 'Cinder', 100, true), [seat('ally-site', 'Ally', 200, false)]),
    ]
    const groupOf = mateGroups(matches)
    assert.equal(groupOf('ally-site'), groupOf('ally-crawler'))
    assert.notEqual(groupOf('other'), groupOf('ally-site'))
    const report = synergyReport(matches, 'me')
    const cinder = report.partners.filter((p) => p.gameName === 'Cinder')
    assert.lengthOf(cinder, 1)
    assert.equal(cinder[0].games, 4)
  })
})

test.group('Identity | a profile rank from the ladders', () => {
  const rank = (over: Partial<LadderRank>): LadderRank => ({
    queueType: 'RANKED_SOLO_5x5',
    tier: 'MASTER',
    division: 'I',
    leaguePoints: 100,
    wins: 60,
    losses: 40,
    observedAt: '2026-11-29T10:00:00.000Z',
    ...over,
  })
  const now = Date.parse('2026-11-29T12:00:00.000Z')

  test("a newer ladder rank replaces the profile's older one", ({ assert }) => {
    const out = mergeLadderRanks(
      [{ queueType: 'RANKED_SOLO_5x5', tier: 'DIAMOND', observedAt: '2026-11-20T00:00:00.000Z' }],
      [{ queueType: 'RANKED_SOLO_5x5', wins: 50, losses: 40, fetchedAt: Date.parse('2026-11-20') }],
      [rank({ leaguePoints: 922 })],
      now
    )
    assert.equal(out[0].tier, 'MASTER')
    assert.equal((out[0] as Record<string, unknown>).leaguePoints, 922)
  })

  test('a ladder rank counting fewer games than the profile had lately is someone else', ({
    assert,
  }) => {
    const out = mergeLadderRanks(
      [{ queueType: 'RANKED_SOLO_5x5', tier: 'DIAMOND', observedAt: '2026-11-20T00:00:00.000Z' }],
      [{ queueType: 'RANKED_SOLO_5x5', wins: 50, losses: 40, fetchedAt: Date.parse('2026-11-20') }],
      [
        // The old owner of a recycled Riot ID, seen later but with fewer games this split.
        rank({ tier: 'CHALLENGER', wins: 20, losses: 10, observedAt: '2026-11-29T11:00:00.000Z' }),
        rank({ leaguePoints: 922 }),
      ],
      now
    )
    assert.equal(out[0].tier, 'MASTER')
    assert.equal((out[0] as Record<string, unknown>).leaguePoints, 922)
  })

  test('an older ladder rank leaves the profile rank alone', ({ assert }) => {
    const current = [
      { queueType: 'RANKED_SOLO_5x5', tier: 'DIAMOND', observedAt: '2026-11-29T11:30:00.000Z' },
    ]
    const out = mergeLadderRanks(current, [], [rank({})], now)
    assert.deepEqual(out, current)
  })
})
