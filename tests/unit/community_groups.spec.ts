import { test } from '@japa/runner'
import { gamesPage, rankValue, ranking } from '#services/community/groups'

const rank = (tier: string, division: string | null, lp: number) => ({
  tier,
  division,
  lp,
  wins: 10,
  losses: 10,
})

test.group('Community groups: ranking', () => {
  test('ranks order by tier, then division, then LP; Master and up by LP', ({ assert }) => {
    assert.isAbove(rankValue(rank('GOLD', 'IV', 0)), rankValue(rank('SILVER', 'I', 99)))
    assert.isAbove(rankValue(rank('GOLD', 'II', 0)), rankValue(rank('GOLD', 'III', 99)))
    assert.isAbove(rankValue(rank('GOLD', 'II', 50)), rankValue(rank('GOLD', 'II', 49)))
    assert.isAbove(rankValue(rank('MASTER', 'I', 10)), rankValue(rank('DIAMOND', 'I', 99)))
    assert.isAbove(rankValue(rank('GRANDMASTER', null, 0)), rankValue(rank('MASTER', 'I', 900)))
    assert.equal(rankValue(null), -1)
  })

  test('Solo/Duo first, Flex breaks ties, the unranked last by name', ({ assert }) => {
    const members = [
      { name: 'zed', solo: null, flex: null },
      { name: 'amy', solo: null, flex: null },
      { name: 'flexer', solo: null, flex: rank('PLATINUM', 'I', 0) },
      { name: 'gold', solo: rank('GOLD', 'I', 20), flex: null },
      { name: 'gold2', solo: rank('GOLD', 'I', 20), flex: rank('IRON', 'IV', 0) },
      { name: 'dia', solo: rank('DIAMOND', 'IV', 0), flex: null },
    ]
    assert.deepEqual(
      ranking(members).map((m) => m.name),
      ['dia', 'gold2', 'gold', 'flexer', 'amy', 'zed']
    )
  })
})

test.group('Community groups: games page', () => {
  const row = (matchId: string, puuid: string, at: number) => ({ matchId, puuid, at, queueId: 420 })

  test('a game with two members is one game; the cursor is the last game kept', ({ assert }) => {
    const rows = [row('A', 'p1', 50), row('A', 'p2', 50), row('B', 'p1', 40), row('C', 'p3', 30)]
    const page = gamesPage(rows, 2, false)
    assert.deepEqual(
      page.games.map((g) => [g.matchId, g.puuids]),
      [
        ['A', ['p1', 'p2']],
        ['B', ['p1']],
      ]
    )
    assert.equal(page.next, 40)
  })

  test('no cursor when everything fit and nothing more was read', ({ assert }) => {
    const page = gamesPage([row('A', 'p1', 50)], 20, false)
    assert.lengthOf(page.games, 1)
    assert.isNull(page.next)
    assert.equal(gamesPage([row('A', 'p1', 50)], 20, true).next, 50)
    assert.isNull(gamesPage([], 20, true).next)
  })
})
