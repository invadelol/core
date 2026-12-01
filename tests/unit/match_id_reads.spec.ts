import { test } from '@japa/runner'
import { gamesOneByOneSql, shortGames, windowReads } from '#services/analytics/match_repository'
import {
  BOARD_SQL,
  GAME_PLAYERS_SQL,
  LISTED_LENGTHS_SQL,
  LISTED_SIDES_SQL,
} from '#services/pro_service'

/**
 * Reads of games by match id: the ids alone say which games (a start time, queue or role next
 * to them made ClickHouse 25.11 leave out rows), and a game a set read came back short of is
 * read again on its own (one game by its id comes back whole).
 */
const whereOf = (sql: string) => {
  const where = sql.slice(sql.lastIndexOf('WHERE') + 'WHERE'.length)
  return where
    .split(/\b(?:GROUP BY|LIMIT|ORDER BY|SETTINGS)\b/)[0]
    .replace(/\s+/g, ' ')
    .trim()
}

test.group('Reads by match id', () => {
  test('a window of games reads its matches and participants by id alone', ({ assert }) => {
    const reads = windowReads("SELECT arrayJoin(['EUW1_1']) AS match_id", 'match_id, puuid')
    assert.equal(whereOf(reads.matches), 'match_id IN (SELECT match_id FROM match_window)')
    assert.equal(whereOf(reads.participants), 'match_id IN (SELECT match_id FROM match_window)')
  })

  test('a short game is read again on its own, by its id alone', ({ assert }) => {
    const sql = gamesOneByOneSql(['EUW1_1', "EUW1_'2"], 'match_id, puuid')
    const parts = sql.split('UNION ALL')
    assert.lengthOf(parts, 2)
    assert.equal(whereOf(parts[0]), "match_id = 'EUW1_1'")
    assert.equal(whereOf(parts[1]), "match_id = 'EUW1_\\'2'")
  })

  test('only ten-player games with fewer than ten lines are short', ({ assert }) => {
    const lines: Record<string, number> = { a: 10, b: 9, c: 0, d: 6, e: 16 }
    const found = shortGames(
      [
        { matchId: 'a', mapId: 11 },
        { matchId: 'b', mapId: 11 },
        { matchId: 'c', mapId: 12 },
        { matchId: 'd', mapId: 30 },
        { matchId: 'e', mapId: 30 },
      ],
      (id) => lines[id]
    )
    assert.deepEqual(found, ['b', 'c'])
  })

  test("a pro page's game reads carry no time, queue or role condition", ({ assert }) => {
    for (const sql of [LISTED_LENGTHS_SQL, LISTED_SIDES_SQL, GAME_PLAYERS_SQL]) {
      assert.equal(whereOf(sql), 'match_id IN {ids:Array(String)}')
    }
    assert.equal(whereOf(BOARD_SQL), 'match_id = {id:String}')
  })
})
