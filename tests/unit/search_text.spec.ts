import { test } from '@japa/runner'
import {
  championTitle,
  hardestLanes,
  laneVerdict,
  matchupDescription,
  matchupIntro,
  matchupTitle,
  opponentList,
  type MatchupFacts,
} from '../../inertia/lib/search_text.js'

const facts = (over: Partial<MatchupFacts> = {}): MatchupFacts => ({
  champion: 'Sett',
  opponent: 'Garen',
  role: 'top',
  bracket: 'Emerald+',
  patch: 'patch 26.23',
  pair: { games: 2147, win: 0.5026 },
  expected: 0.4987,
  lane: null,
  ...over,
})

test.group('Search text | matchups', () => {
  test('a lane is even inside the margin of its games, else it favours a side', ({ assert }) => {
    assert.equal(laneVerdict({ games: 2147, win: 0.5026 }), 'even')
    assert.equal(laneVerdict({ games: 5000, win: 0.53 }), 'ahead')
    assert.equal(laneVerdict({ games: 5000, win: 0.47 }), 'behind')
    // 54 % of 100 games is inside the margin (about 10 points).
    assert.equal(laneVerdict({ games: 100, win: 0.54 }), 'even')
    // Under a point is even however many games.
    assert.equal(laneVerdict({ games: 1_000_000, win: 0.505 }), 'even')
  })

  test('the title names the role only off the main one', ({ assert }) => {
    const o = { champion: 'Sett', opponent: 'Garen', role: 'top', patch: 'patch 26.23' }
    assert.equal(
      matchupTitle({ ...o, withRole: false }),
      'Sett vs Garen: matchup, counters and win rate, patch 26.23'
    )
    assert.equal(
      matchupTitle({ ...o, role: 'mid', withRole: true }),
      'Sett vs Garen mid: matchup, counters and win rate, patch 26.23'
    )
    assert.equal(
      matchupTitle({ ...o, withRole: false, patch: null }),
      'Sett vs Garen: matchup, counters and win rate'
    )
  })

  test('the opening line answers with the pair and its expectation', ({ assert }) => {
    assert.equal(
      matchupIntro(facts()),
      'Sett wins 50.3% of 2,147 top lane games against Garen (Emerald+, patch 26.23): an even matchup. That is about what their win rates against everyone predict (49.9%).'
    )
    assert.equal(
      matchupIntro(facts({ pair: { games: 4000, win: 0.553 }, expected: 0.512 })),
      'Sett wins 55.3% of 4,000 top lane games against Garen (Emerald+, patch 26.23): the lane favours Sett. Their win rates against everyone predict 51.2%, so Sett does 4.1 points better in this lane.'
    )
    assert.include(
      matchupIntro(facts({ pair: { games: 4000, win: 0.46 }, expected: 0.49 }))!,
      'the lane favours Garen. Their win rates against everyone predict 49.0%, so Sett does 3.0 points worse'
    )
  })

  test('the lane at 15 minutes joins the line once counted on enough games', ({ assert }) => {
    const lane = { games: 1800, goldDiff: -212.4, csDiff: -3.04, ahead: 0.441 }
    assert.include(
      matchupIntro(facts({ lane }))!,
      'At 15 minutes Sett leads in gold in 44% of these games, 212 gold and 3.0 CS behind on average.'
    )
    assert.include(
      matchupIntro(facts({ lane: { ...lane, goldDiff: 1350, csDiff: 4.5, ahead: 0.6 } }))!,
      '1,350 gold and 4.5 CS ahead on average.'
    )
    assert.notInclude(matchupIntro(facts({ lane: { ...lane, games: 40 } }))!, '15 minutes')
  })

  test('no line without the pair, and a plain description then', ({ assert }) => {
    assert.isNull(matchupIntro(facts({ pair: null })))
    assert.isNull(matchupIntro(facts({ pair: { games: 0, win: 0 } })))
    assert.equal(
      matchupDescription(facts({ pair: null })),
      'Sett against Garen in the top lane: win rate, builds, runes and lane statistics side by side.'
    )
    assert.equal(
      matchupDescription(facts()),
      "Sett wins 50.3% of 2,147 top lane games against Garen (Emerald+, patch 26.23): an even matchup. Builds, runes and lane statistics side by side, and each champion's hardest lanes."
    )
  })

  test('no dash or middle dot in what search engines show', ({ assert }) => {
    const text = [
      matchupIntro(facts({ lane: { games: 900, goldDiff: 10, csDiff: 0, ahead: 0.5 } })),
      matchupDescription(facts()),
      matchupTitle({
        champion: "Kai'Sa",
        opponent: 'Ezreal',
        role: 'bot',
        withRole: false,
        patch: 'patches 26.22–26.23',
      }),
    ].join(' ')
    assert.notMatch(text, /—|·/)
  })
})

test.group('Search text | champions', () => {
  const lanes = [
    { champion: 1, games: 900, win: 0.47 },
    { champion: 2, games: 800, win: 0.44 },
    { champion: 3, games: 20, win: 0.3 }, // too few games to count
    { champion: 4, games: 700, win: 0.52 },
    { champion: 5, games: 600, win: 0.45 },
  ]

  test('the hardest lanes are the worst records among common opponents', ({ assert }) => {
    assert.deepEqual(
      hardestLanes(lanes).map((m) => m.champion),
      [2, 5, 1]
    )
    assert.deepEqual(hardestLanes([]), [])
  })

  test('they read as a list with their win rates', ({ assert }) => {
    const names: Record<number, string> = { 1: 'Jayce', 2: 'Teemo', 5: 'Vayne' }
    assert.equal(
      opponentList(hardestLanes(lanes), (id) => names[id]),
      'Teemo (44.0%), Vayne (45.0%) and Jayce (47.0%)'
    )
    assert.equal(
      opponentList(hardestLanes(lanes, 1), (id) => names[id]),
      'Teemo (44.0%)'
    )
  })

  test('the champion title names the role and the patch', ({ assert }) => {
    assert.equal(
      championTitle({ champion: 'Kayle', role: 'top', patch: 'patch 26.23' }),
      'Kayle top build, runes and counters, patch 26.23'
    )
    assert.equal(
      championTitle({ champion: 'Kayle', role: 'mid', patch: null }),
      'Kayle mid build, runes and counters'
    )
  })
})

test.group('Search text | small samples', () => {
  test('a gap inside the margin of the games is not called better or worse', ({ assert }) => {
    const line = matchupIntro({
      champion: 'Sett',
      opponent: 'Garen',
      role: 'top',
      bracket: 'Emerald+',
      patch: 'patch 26.23',
      pair: { games: 39, win: 0.538 },
      expected: 0.492,
      lane: null,
    })
    assert.equal(
      line,
      'Sett wins 53.8% of 39 top lane games against Garen (Emerald+, patch 26.23): an even matchup.'
    )
  })
})
