import { test } from '@japa/runner'
import {
  asCanonical,
  canonicalPuuid,
  isPlayerSql,
  notPlayerSql,
  puuidsOf,
} from '#services/analytics/players_sql'
import { identityKey } from '#services/player_identity'
import { puuidRanges } from '../../commands/identity_backfill.js'
import { ownLine } from '#services/pro_service'

test.group('Player identity', () => {
  test("a player's PUUIDs: theirs first, no repeat, no blank", ({ assert }) => {
    assert.deepEqual(puuidsOf('site'), ['site'])
    assert.deepEqual(puuidsOf(['site', 'crawler', 'site', '']), ['site', 'crawler'])
    assert.equal(canonicalPuuid(['site', 'crawler']), 'site')
  })

  test('reads one PUUID as before and several as a set', ({ assert }) => {
    assert.equal(isPlayerSql('a'), "puuid = 'a'")
    assert.equal(isPlayerSql(['a', "b'c"]), "puuid IN ('a','b\\'c')")
    assert.equal(notPlayerSql(['a', 'b'], 'p.puuid'), "p.puuid NOT IN ('a','b')")
    assert.equal(notPlayerSql('a'), "puuid != 'a'")
  })

  test("shows a game another key stored under the player's own PUUID", ({ assert }) => {
    const matches = [
      { participants: [{ puuid: 'crawler' }, { puuid: 'mate' }] },
      { participants: [{ puuid: 'site' }, { puuid: 'other' }] },
    ]
    asCanonical(matches, ['site', 'crawler'])
    assert.deepEqual(
      matches.map((m) => m.participants.map((p) => p.puuid)),
      [
        ['site', 'mate'],
        ['site', 'other'],
      ]
    )
  })

  test('a Riot ID is case-insensitive and tied to its server', ({ assert }) => {
    assert.equal(
      identityKey({ platform: 'EUW1', gameName: 'Northwind', tagLine: 'EUW' }),
      identityKey({ platform: 'euw1', gameName: 'NORTHWIND', tagLine: 'euw' })
    )
    assert.notEqual(
      identityKey({ platform: 'EUW1', gameName: 'Northwind', tagLine: 'EUW' }),
      identityKey({ platform: 'NA1', gameName: 'Northwind', tagLine: 'EUW' })
    )
  })

  test('the backfill walks every PUUID once, in byte order', ({ assert }) => {
    const ranges = puuidRanges()
    assert.lengthOf(ranges, 64)
    assert.isNull(ranges[0][0])
    assert.isNull(ranges.at(-1)![1])
    for (let i = 1; i < ranges.length; i++) assert.equal(ranges[i][0], ranges[i - 1][1])
    const bounds = ranges.slice(1).map(([lo]) => lo!)
    assert.deepEqual(bounds, [...bounds].sort())
    // Every base64url character falls in exactly one range.
    for (const c of '-_09AZaz') {
      const holding = ranges.filter(
        ([lo, hi]) => (lo === null || c >= lo) && (hi === null || c < hi)
      )
      assert.lengthOf(holding, 1, c)
    }
  })
})

test.group('Pro games opened in place', () => {
  const match = {
    participants: [
      { puuid: 'p1', gameName: 'Someone', tagLine: 'EUW', championId: 64, win: 1 },
      { puuid: 'p2', gameName: 'New Name', tagLine: '000', championId: 134, win: 0 },
    ],
  }

  test("finds the pro's line by the game's Riot ID, whatever its case", ({ assert }) => {
    const line = ownLine(match, { account: 'new name#000', champion: 134, win: false })
    assert.equal(line?.puuid, 'p2')
  })

  test('after a rename, falls back to their champion and side (win stored as 0 or 1)', ({
    assert,
  }) => {
    const line = ownLine(match, { account: 'Old Name#000', champion: 134, win: false })
    assert.equal(line?.puuid, 'p2')
    assert.isUndefined(ownLine(match, { account: 'Old Name#000', champion: 134, win: true }))
  })
})
