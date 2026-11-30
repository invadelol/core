import { test } from '@japa/runner'
import {
  GAME_AFTER_MS,
  GAME_BEFORE_MS,
  NOW_MAX_AGE_MS,
  pickRank,
  proOf,
  type RankRead,
} from '#services/match_players_service'

/* Fictional players and pros only. */

const DAY = 86_400_000
const start = Date.UTC(2026, 10, 20, 18, 0)
const game = { startMs: start, endMs: start + 30 * 60_000 }
const now = start + 5 * DAY

const read = (at: number, tier = 'EMERALD', division = 'II', lp: number | null = 40): RankRead => ({
  tier,
  division,
  lp,
  at,
})

test.group('Match players | the rank a scoreboard shows', () => {
  test('nothing is known: nothing is shown', ({ assert }) => {
    assert.isNull(pickRank([], game, now))
  })

  test('the read closest to the game is their rank then', ({ assert }) => {
    const rank = pickRank(
      [
        read(game.endMs - 6 * DAY, 'PLATINUM', 'I', 80),
        read(game.endMs + 2 * 3_600_000, 'EMERALD', 'IV', 12),
        read(now, 'EMERALD', 'II', 55),
      ],
      game,
      now
    )
    assert.deepEqual(rank, { tier: 'EMERALD', division: 'IV', lp: 12, at: 'game' })
  })

  test('reads around the game count up to its window, not past it', ({ assert }) => {
    const before = read(game.startMs - GAME_BEFORE_MS, 'GOLD', 'I', 10)
    assert.equal(pickRank([before], game, now)?.at, 'game')
    const after = read(game.endMs + GAME_AFTER_MS, 'GOLD', 'I', 10)
    assert.equal(pickRank([after], game, now)?.at, 'game')
    // Long before the game, and nothing since: not their rank then, nor now.
    assert.isNull(pickRank([read(game.startMs - GAME_BEFORE_MS - 1)], game, now))
  })

  test('without a read around the game, a recent one is their rank now', ({ assert }) => {
    const later = start + 40 * DAY
    const rank = pickRank([read(later - 3 * DAY, 'DIAMOND', 'III', 7)], game, later)
    assert.deepEqual(rank, { tier: 'DIAMOND', division: 'III', lp: 7, at: 'now' })
  })

  test('a read too old to be their rank now is not shown', ({ assert }) => {
    const later = start + 200 * DAY
    assert.isNull(pickRank([read(later - NOW_MAX_AGE_MS - DAY)], game, later))
  })

  test('apex tiers have no division; LP stays when known', ({ assert }) => {
    const rank = pickRank([read(game.endMs, 'CHALLENGER', 'I', 1_204)], game, now)
    assert.deepEqual(rank, { tier: 'CHALLENGER', division: '', lp: 1_204, at: 'game' })
    const noLp = pickRank([read(game.endMs, 'MASTER', 'I', null)], game, now)
    assert.deepEqual(noLp, { tier: 'MASTER', division: '', lp: null, at: 'game' })
  })

  test('unknown tiers and broken reads are ignored, never guessed', ({ assert }) => {
    assert.isNull(pickRank([read(game.endMs, 'UNRANKED', '', 0)], game, now))
    assert.isNull(pickRank([read(game.endMs, 'GOLD', 'V', 0)], game, now))
    assert.isNull(pickRank([read(Number.NaN)], game, now))
    const rank = pickRank([read(game.endMs, 'gold', 'ii', 33)], game, now)
    assert.deepEqual(rank, { tier: 'GOLD', division: 'II', lp: 33, at: 'game' })
  })
})

test.group('Match players | a pro in a row', () => {
  const tag = {
    slug: 'lumen',
    name: 'Lumen',
    role: 'MID',
    country: null,
    staff: false,
    team: { id: 'team-1', slug: 'fixture', name: 'Fixture Esports', shortName: 'FIX', region: 'EU' },
  }

  test('carries their page, name, team and photo address', ({ assert }) => {
    assert.deepEqual(proOf({ ...tag, photo: 'v1' }), {
      slug: 'lumen',
      name: 'Lumen',
      team: 'Fixture Esports',
      photo: '/cdn/pro/lumen?s=24&v=v1',
    })
  })

  test('without a photo or a team, says so', ({ assert }) => {
    assert.deepEqual(proOf({ ...tag, team: null }), {
      slug: 'lumen',
      name: 'Lumen',
      team: null,
      photo: null,
    })
  })
})
