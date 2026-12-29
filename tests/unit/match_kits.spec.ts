import { test } from '@japa/runner'
import { kitsOf } from '#services/analytics/match_repository'

/* Rows as ClickHouse gives them: puuid, participant id, six runes, three shards, skill order. */
const row = (puuid: string, id: number, shards: number[], order: unknown) => [
  puuid,
  id,
  8112,
  8139,
  8138,
  8135,
  8226,
  8210,
  ...shards,
  order,
]

test.group('Match kits | what a client without Riot data gets', () => {
  test('shards, skill order and shop actions by puuid', ({ assert }) => {
    const kits = kitsOf(
      [row('a', 1, [5005, 5008, 5001], ['1', '3', '2']), row('b', 6, [0, 0, 0], [])],
      [
        [5000, 'buy', '1101', 1],
        [6000, 'buy', '2003', 6],
        [900_400, 'sell', '1101', 1],
      ]
    )
    assert.deepEqual(kits.a, {
      shards: [5005, 5008, 5001],
      skills: [1, 3, 2],
      purchases: [
        { t: 5, item: 1101, sold: false },
        { t: 900, item: 1101, sold: true },
      ],
    })
    assert.deepEqual(kits.b, { skills: [], purchases: [{ t: 6, item: 2003, sold: false }] })
  })

  test('events of unknown players and other kinds are left out', ({ assert }) => {
    const kits = kitsOf(
      [row('a', 1, [5005, 5008, 5001], null)],
      [
        [1000, 'buy', '1055', 9],
        [2000, 'kill', '', 1],
        [3000, 'buy', '0', 1],
      ]
    )
    assert.deepEqual(kits.a.purchases, [])
    assert.deepEqual(kits.a.skills, [])
  })
})
