import { test } from '@japa/runner'
import { windowReads } from '#services/analytics/match_repository'
import {
  BOARD_SQL,
  GAME_PLAYERS_SQL,
  LISTED_LENGTHS_SQL,
  LISTED_SIDES_SQL,
} from '#services/pro_service'

/**
 * Reads of games by match id say which games with the ids and nothing else: a start time, queue
 * or role next to them made ClickHouse 25.11 leave out a few rows of some games.
 */
const whereOf = (sql: string) => {
  const where = sql.slice(sql.lastIndexOf('WHERE') + 'WHERE'.length)
  return where
    .split(/\b(?:GROUP BY|LIMIT|ORDER BY)\b/)[0]
    .replace(/\s+/g, ' ')
    .trim()
}

test.group('Reads by match id', () => {
  test('a window of games reads its matches and participants by id alone', ({ assert }) => {
    const reads = windowReads("SELECT arrayJoin(['EUW1_1']) AS match_id", 'match_id, puuid')
    assert.equal(whereOf(reads.matches), 'match_id IN (SELECT match_id FROM match_window)')
    assert.equal(whereOf(reads.participants), 'match_id IN (SELECT match_id FROM match_window)')
    assert.notInclude(reads.participants, 'game_start_ms >=')
  })

  test("a pro page's game reads carry no time, queue or role condition", ({ assert }) => {
    for (const sql of [LISTED_LENGTHS_SQL, LISTED_SIDES_SQL, GAME_PLAYERS_SQL]) {
      assert.equal(whereOf(sql), 'match_id IN {ids:Array(String)}')
    }
    assert.equal(whereOf(BOARD_SQL), 'match_id = {id:String}')
    for (const sql of [LISTED_LENGTHS_SQL, LISTED_SIDES_SQL, GAME_PLAYERS_SQL, BOARD_SQL]) {
      assert.notMatch(whereOf(sql), /game_start_ms|queue_id|team_position|patch/)
    }
  })
})
