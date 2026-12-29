import { test } from '@japa/runner'
import {
  boardEvents,
  boardMembers,
  boardSince,
  dayStart,
  eveningBefore,
  laddersAt,
  type BoardGame,
} from '#services/community/group_board'
import type { RankSnapshot } from '#services/community/group_recap'

const HOUR = 3_600_000
const DAY = 24 * HOUR
/** A Wednesday, 15:00 UTC. */
const NOW = Date.UTC(2027, 0, 20, 15, 0)

const snap = (
  puuid: string,
  tier: string,
  division: string | null,
  lp: number,
  at: number
): RankSnapshot => ({
  puuid,
  tier,
  division,
  lp,
  at,
})

const game = (hoursAgo: number, win: boolean, championId = 103, role = 'MIDDLE'): BoardGame => ({
  at: NOW - hoursAgo * HOUR,
  win,
  championId,
  role,
})

test.group('Community groups: board', () => {
  test('a period starts at the viewer’s midnight, 7 days ago or at the season', ({ assert }) => {
    assert.equal(dayStart(NOW, 0), Date.UTC(2027, 0, 20))
    // UTC+1: midnight there is 23:00 UTC the day before.
    assert.equal(dayStart(NOW, 60), Date.UTC(2027, 0, 19, 23))
    // UTC-10 at 15:00 UTC is 05:00 the same day.
    assert.equal(dayStart(NOW, -600), Date.UTC(2027, 0, 20, 10))
    assert.equal(boardSince('day', NOW, 0, 1), Date.UTC(2027, 0, 20))
    assert.equal(boardSince('week', NOW, 60, 1), NOW - 7 * DAY)
    assert.equal(boardSince('season', NOW, 60, 1234), 1234)
    assert.equal(eveningBefore(NOW, 0), Date.UTC(2027, 0, 19, 18))
    assert.equal(eveningBefore(NOW, 60), Date.UTC(2027, 0, 19, 17))
  })

  test('the ladder at a time is each member’s last snapshot by then', ({ assert }) => {
    const snapshots = [
      snap('a', 'SILVER', 'I', 60, NOW - 2 * DAY),
      snap('a', 'GOLD', 'IV', 10, NOW - HOUR),
      snap('b', 'GOLD', 'IV', 0, NOW + HOUR),
    ]
    const then = laddersAt(snapshots, NOW - DAY)
    assert.equal(then.get('a'), 1160)
    assert.isFalse(then.has('b'))
    assert.equal(laddersAt(snapshots, NOW).get('a'), 1210)
  })

  test('each row: LP won, ladders, record, last games, the main champion', ({ assert }) => {
    const since = NOW - 7 * DAY
    const snapshots = [
      snap('a', 'SILVER', 'I', 60, NOW - 10 * DAY),
      snap('a', 'GOLD', 'IV', 30, NOW - HOUR),
      snap('b', 'GOLD', 'II', 40, NOW - 10 * DAY),
      snap('c', 'IRON', 'IV', 0, NOW - 2 * DAY),
    ]
    const forms = new Map([
      [
        'a',
        { games: 4, wins: 3, kills: 30, deaths: 10, assists: 20, championId: 103, role: 'MIDDLE' },
      ],
    ])
    const last = new Map([
      ['a', [game(1, true), game(2, true), game(3, false), game(4, true)]],
      [
        'c',
        [
          game(50, false, 412, 'UTILITY'),
          game(51, true, 412, 'UTILITY'),
          game(52, true, 89, 'UTILITY'),
        ],
      ],
    ])
    const rows = boardMembers({
      puuids: ['a', 'b', 'c', 'd'],
      since,
      now: NOW,
      snapshots,
      forms,
      last,
    })
    const [a, b, c, d] = rows
    assert.deepInclude(a, {
      puuid: 'a',
      gain: 70,
      ladder: 1230,
      ladderBefore: 1160,
      games: 4,
      wins: 3,
      championId: 103,
      role: 'MIDDLE',
    })
    assert.deepEqual(a.last, [true, true, false, true])
    // Known before and now, no change: 0, not unknown.
    assert.equal(b.gain, 0)
    assert.equal(b.games, 0)
    // First seen during the period: no start, so no gain; champion from their last games.
    assert.isNull(c.gain)
    assert.isNull(c.ladderBefore)
    assert.equal(c.championId, 412)
    assert.equal(c.role, 'UTILITY')
    assert.deepInclude(d, { gain: null, ladder: null, championId: null, role: null, games: 0 })
    assert.deepEqual(d.last, [])
  })

  test('since last evening: a new tier, a streak still going, one passing another', ({
    assert,
  }) => {
    const since = eveningBefore(NOW, 0)
    const snapshots = [
      snap('a', 'SILVER', 'I', 80, since - HOUR),
      snap('a', 'GOLD', 'IV', 5, NOW - 2 * HOUR),
      snap('b', 'GOLD', 'IV', 50, since - HOUR),
      snap('b', 'SILVER', 'I', 90, NOW - 3 * HOUR),
      // An old promotion, before the evening: not an event.
      snap('c', 'BRONZE', 'I', 90, since - 3 * DAY),
      snap('c', 'SILVER', 'IV', 0, since - 2 * DAY),
    ]
    const last = new Map([
      ['a', [game(2, true), game(3, true), game(4, true), game(30, false)]],
      // Lost three, but the newest is before the evening: not an event.
      ['c', [game(30, false), game(31, false), game(32, false)]],
      // Two only: not a streak.
      ['b', [game(3, false), game(4, false), game(5, true)]],
    ])
    const events = boardEvents({ since, now: NOW, snapshots, last })
    assert.deepEqual(
      events.map((e) => [e.kind, e.puuid]),
      [
        ['passed', 'a'],
        ['promoted', 'a'],
        ['streak', 'a'],
        ['demoted', 'b'],
      ]
    )
    assert.deepInclude(events[1], { tier: 'GOLD', division: 'IV' })
    assert.deepInclude(events[2], { win: true, count: 3 })
    assert.deepInclude(events[0], { other: 'b' })
  })

  test('Master and up have no division in an event', ({ assert }) => {
    const since = NOW - DAY
    const events = boardEvents({
      since,
      now: NOW,
      snapshots: [
        snap('a', 'DIAMOND', 'I', 90, since - HOUR),
        snap('a', 'MASTER', 'I', 10, NOW - HOUR),
      ],
      last: new Map(),
    })
    assert.deepEqual(events, [
      { kind: 'promoted', puuid: 'a', at: NOW - HOUR, tier: 'MASTER', division: null },
    ])
  })
})
