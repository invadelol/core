import { test } from '@japa/runner'
import { AccountError } from '#services/accounts/errors'
import { cleanLabel, favoriteOp, stands } from '#services/social/favorite_rules'

const NOW = Date.UTC(2026, 11, 28, 12)
const GAME = {
  championId: 81,
  queueId: 420,
  win: true,
  remake: false,
  kills: 8,
  deaths: 2,
  assists: 11,
  creation: NOW - 86_400_000,
  duration: 1804,
}
const save = (more: Record<string, unknown>) => favoriteOp({ op: 'save', ...more }, NOW)

test.group('Favorites: what the app may send', () => {
  test('every kind by its own shape of id', ({ assert }) => {
    for (const [kind, id] of [
      ['champion', '103'],
      ['build', '103:MID:8112'],
      ['runes', '103:MID:0'],
      ['matchup', '103:MID:157'],
      ['match', 'EUW1_7998180573'],
      ['clip', 'Kq7Zr2mXa9'],
    ]) {
      assert.equal(save({ kind, id }).id, id)
    }
    for (const [kind, id] of [
      ['champion', '0'],
      ['champion', '103:MID'],
      ['build', '103:RIVER:8112'],
      ['build', '103'],
      ['matchup', '103:MID:'],
      ['match', '/Users/someone/clip.mp4'],
      ['clip', 'C:\\Videos\\clip.mp4'],
      ['clip', "a' OR 1=1"],
      ['folder', 'x'],
      ['constructor', 'x'],
    ]) {
      assert.throws(() => save({ kind, id }), AccountError as never)
    }
    assert.throws(() => save({ kind: 'champion', id: 103 }), AccountError as never)
    assert.throws(() => favoriteOp(null, NOW), AccountError as never)
    assert.throws(() => favoriteOp({ op: 'follow', kind: 'clip', id: 'Kq7Zr2mXa9' }, NOW))
  })

  test('when it happened is counted back from this server’s clock', ({ assert }) => {
    const at = (ago: unknown) => save({ kind: 'champion', id: '103', ago }).at.getTime()
    assert.equal(at(undefined), NOW)
    assert.equal(at(60_000), NOW - 60_000)
    // A clock set back since: never in the future.
    assert.equal(at(-5000), NOW)
    assert.isAbove(at(1e300), 0)
    assert.throws(() => at('yesterday'), AccountError as never)
    assert.throws(() => at(Number.NaN), AccountError as never)
  })

  test('a match carries its row, whole or refused, and nothing else', ({ assert }) => {
    const op = save({
      kind: 'match',
      id: 'EUW1_1',
      player: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
      game: { ...GAME, path: '/Users/someone/x.mp4' },
    })
    assert.deepEqual(op.game, GAME)
    assert.equal(op.player, '7c9e6679-7425-40de-944b-e07fc1f90ae7')
    assert.isNull(save({ kind: 'match', id: 'EUW1_1', player: 'x y' }).player)
    for (const bad of [{ kills: -1 }, { win: 'yes' }, { duration: 1e9 }, { creation: 1.5 }]) {
      assert.throws(
        () => save({ kind: 'match', id: 'EUW1_1', game: { ...GAME, ...bad } }),
        AccountError as never
      )
    }
    // Only a match has one.
    assert.isNull(save({ kind: 'clip', id: 'Kq7Zr2mXa9', game: GAME }).game)
  })

  test('a label is one short line the database takes', ({ assert }) => {
    assert.equal(cleanLabel('  Ahri\n vs\tYasuo '), 'Ahri vs Yasuo')
    assert.equal(cleanLabel('a\u0000b\ud800c'), 'abc')
    assert.lengthOf(Array.from(cleanLabel('🦊'.repeat(200))), 80)
    assert.equal(cleanLabel({}), '')
  })
})

test.group('Favorites: the latest change stands', () => {
  const [older, newer] = [new Date(NOW - 1000), new Date(NOW)]
  test('an old star does not undo a later removal; a new one does', ({ assert }) => {
    assert.isFalse(stands({ op: 'save', at: older }, { savedAt: null, removedAt: newer }))
    assert.isTrue(stands({ op: 'save', at: newer }, { savedAt: null, removedAt: older }))
    assert.isTrue(stands({ op: 'save', at: older }, { savedAt: newer, removedAt: null }))
  })
  test('an old removal does not undo a later star; a new one does', ({ assert }) => {
    assert.isFalse(stands({ op: 'unsave', at: older }, { savedAt: newer, removedAt: null }))
    assert.isTrue(stands({ op: 'unsave', at: newer }, { savedAt: older, removedAt: null }))
    assert.isTrue(stands({ op: 'unsave', at: older }, { savedAt: null, removedAt: null }))
  })
  test('at the same moment, it is removed', ({ assert }) => {
    assert.isFalse(stands({ op: 'save', at: newer }, { savedAt: null, removedAt: newer }))
    assert.isTrue(stands({ op: 'unsave', at: newer }, { savedAt: newer, removedAt: null }))
  })
})
