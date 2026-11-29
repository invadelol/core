import { test } from '@japa/runner'
import { readFileSync } from 'node:fs'
import { buildParticipantRows } from '#utils/clickhouse'
import compressionService from '#services/compression_service'

/**
 * A real ranked game as match-v5 sends it (players, PUUIDs and ids replaced by fictional ones):
 * the row builder's field names are checked against what Riot sends, not against each other.
 */
const match = JSON.parse(
  readFileSync(new URL('../fixtures/match_v5.json', import.meta.url), 'utf8')
) as { metadata: { matchId: string }; info: any }

const rows = () =>
  buildParticipantRows(
    match.metadata.matchId,
    'EUW1',
    match.info.gameStartTimestamp,
    match.info
  ) as unknown as Record<string, unknown>[]

/** Pings Riot sends that no column holds (`basicPings` is never filled; `retreatPings` is new). */
const UNSTORED_PINGS = new Set(['basicPings', 'retreatPings'])
/** Pings a column holds that this payload no longer carries (Riot stopped sending them). */
const GONE_PINGS = new Set(['baitPings'])

const column = (key: string) =>
  key === 'assistMePings' ? 'assist_pings' : key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)

test.group('match-v5 fields', () => {
  test('every ping Riot sends is stored under its column, or known as unstored', ({ assert }) => {
    const sent = Object.keys(match.info.participants[0]).filter((k) => k.endsWith('Pings'))
    assert.isAbove(sent.length, 10)
    const [row] = rows()
    for (const key of sent) {
      if (UNSTORED_PINGS.has(key)) continue
      const name = column(key)
      assert.property(row, name, `${key} has no column`)
      assert.equal(row[name], match.info.participants[0][key], key)
    }
    for (const key of GONE_PINGS) assert.notInclude(sent, key)
  })

  test('the pings of all ten players add up as Riot counts them', ({ assert }) => {
    const built = rows()
    match.info.participants.forEach((p: any, i: number) => {
      assert.equal(built[i].assist_pings, p.assistMePings)
      assert.equal(built[i].hold_pings, p.holdPings)
      assert.equal(built[i].bait_pings, 0, 'no baitPings: stored as 0')
    })
  })

  test('stat shards, items and the Riot ID come from their match-v5 names', ({ assert }) => {
    const built = rows()
    match.info.participants.forEach((p: any, i: number) => {
      assert.equal(built[i].stat_offense, p.perks.statPerks.offense)
      assert.equal(built[i].stat_flex, p.perks.statPerks.flex)
      assert.equal(built[i].stat_defense, p.perks.statPerks.defense)
      for (let slot = 0; slot <= 6; slot++)
        assert.equal(built[i][`item${slot}`], p[`item${slot}`], `item${slot}`)
      assert.equal(built[i].riot_id_game_name, p.riotIdGameName)
      assert.equal(built[i].riot_id_tag_line, p.riotIdTagline)
      assert.isAbove(String(built[i].riot_id_game_name).length, 0)
    })
  })

  test('a stored payload comes back whole, keys the compression map does not know included', async ({
    assert,
  }) => {
    const back = await compressionService.decompress(
      await compressionService.compress(match as never)
    )
    assert.deepEqual(back, match as never)
  })
})
