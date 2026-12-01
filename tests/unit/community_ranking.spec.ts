import { test } from '@japa/runner'
import {
  PER_AUTHOR,
  before,
  eligible,
  heat,
  lift,
  pageAfter,
  rank,
  type Candidate,
  type Viewer,
} from '#services/community/ranking'
import { isPromotion, patchMovers, rankValue, sittingWith } from '#services/community/generator'
import { decodeCursor, encodeCursor, isoMicros, momentOf } from '#services/community/items'
import { mondayOf, prefixQuery } from '#services/community/discover'

const NOW = Date.UTC(2026, 11, 1, 12)
const HOUR = 3_600_000

function candidate(id: number, overrides: Partial<Candidate> = {}): Candidate {
  return {
    id: String(id),
    author: `author-${id}`,
    kind: 'post',
    facet: 'post',
    champion: null,
    at: NOW - HOUR,
    gg: 0,
    comments: 0,
    ...overrides,
  }
}

const viewer = (overrides: Partial<Viewer> = {}): Viewer => ({
  id: 'me',
  following: new Set(),
  blocked: new Set(),
  champions: new Set(),
  ...overrides,
})

test.group('Community ranking', () => {
  test('heat grows with GGs, comments count double, and cools with age', ({ assert }) => {
    const base = heat(candidate(1), NOW)
    assert.isAbove(heat(candidate(1, { gg: 3 }), NOW), base)
    assert.equal(heat(candidate(1, { comments: 1 }), NOW), heat(candidate(1, { gg: 2 }), NOW))
    assert.isBelow(heat(candidate(1, { at: NOW - 24 * HOUR }), NOW), base)
    // An item from the future is never hotter than a new one.
    assert.equal(heat(candidate(1, { at: NOW + HOUR }), NOW), heat(candidate(1, { at: NOW }), NOW))
  })

  test('a champion the viewer plays and a clip lift an item; patch and pro items wait', ({
    assert,
  }) => {
    const me = viewer({ champions: new Set([103]) })
    assert.equal(lift(candidate(1), me), 1)
    assert.closeTo(lift(candidate(1, { champion: 103 }), me), 1.6, 1e-9)
    assert.closeTo(lift(candidate(1, { champion: 103, facet: 'clip' }), me), 1.92, 1e-9)
    assert.closeTo(lift(candidate(1, { kind: 'patch', author: null }), me), 0.8, 1e-9)
  })

  test('never one’s own, someone followed or someone blocked', ({ assert }) => {
    const me = viewer({ following: new Set(['author-2']), blocked: new Set(['author-3']) })
    assert.isTrue(eligible(candidate(1), me))
    assert.isFalse(eligible(candidate(2), me))
    assert.isFalse(eligible(candidate(3), me))
    assert.isFalse(eligible(candidate(4, { author: 'me' }), me))
    assert.isTrue(eligible(candidate(5, { author: null, kind: 'patch' }), me))
  })

  test('one total order: score, then the newer id', ({ assert }) => {
    assert.isBelow(before({ score: 2, id: '1' }, { score: 1, id: '9' }), 0)
    assert.isBelow(before({ score: 1, id: '10' }, { score: 1, id: '9' }), 0)
    assert.equal(before({ score: 1, id: '7' }, { score: 1, id: '7' }), 0)
  })

  test('no author fills a page: extra items wait for the next stretch', ({ assert }) => {
    const items = [
      ...Array.from({ length: 5 }, (_, i) => candidate(i + 1, { author: 'loud', gg: 50 - i })),
      ...Array.from({ length: 5 }, (_, i) => candidate(i + 11, { gg: 1 })),
    ]
    const ordered = rank(items, viewer(), NOW, 4)
    assert.lengthOf(ordered, 10)
    const firstPage = ordered.slice(0, 4).filter((c) => c.author === 'loud')
    assert.lengthOf(firstPage, PER_AUTHOR)
    // Nothing is lost, nothing repeats.
    assert.lengthOf(new Set(ordered.map((c) => c.id)), 10)
  })

  test('pages follow each other by key, and survive their item leaving the list', ({ assert }) => {
    const list = rank(
      Array.from({ length: 25 }, (_, i) => candidate(i + 1, { gg: i })),
      viewer(),
      NOW,
      100
    )
    const one = pageAfter(list, null, 10)
    assert.lengthOf(one.items, 10)
    assert.isTrue(one.more)
    const last = one.items.at(-1)!
    const two = pageAfter(list, { score: last.score, id: last.id }, 10)
    assert.equal(two.items[0].id, list[10].id)
    // The cursor's item is gone from a rebuilt list: start after where it would stand.
    const rebuilt = list.filter((c) => c.id !== last.id)
    const three = pageAfter(rebuilt, { score: last.score, id: last.id }, 10)
    assert.equal(three.items[0].id, list[10].id)
    const end = pageAfter(list, { score: -1, id: '0' }, 10)
    assert.deepEqual(end, { items: [], more: false })
  })
})

test.group('Community helpers', () => {
  test('promotions: a new division or tier, never a demotion', ({ assert }) => {
    const change = (bt: string, bd: string | null, at: string, ad: string | null) => ({
      before_tier: bt,
      before_division: bd,
      after_tier: at,
      after_division: ad,
    })
    assert.isTrue(isPromotion(change('EMERALD', 'IV', 'EMERALD', 'III')))
    assert.isTrue(isPromotion(change('DIAMOND', 'I', 'MASTER', null)))
    assert.isFalse(isPromotion(change('EMERALD', 'III', 'EMERALD', 'IV')))
    assert.isFalse(isPromotion(change('EMERALD', 'III', 'EMERALD', 'III')))
    assert.isBelow(rankValue('GOLD', 'I'), rankValue('PLATINUM', 'IV'))
    assert.equal(rankValue('UNRANKED', null), -1)
  })

  test('a sitting keeps its best game first and adds a game once', ({ assert }) => {
    const game = (id: string, score: number, win: boolean, creation: number) => ({
      player: 'me',
      lp: win ? 20 : -15,
      game: {
        matchId: id,
        creation,
        duration: 1800,
        win,
        remake: false,
        championId: 103,
        score: { score },
      } as never,
    })
    const one = sittingWith(null, game('A', 50, true, 1000))!
    const two = sittingWith(one, game('B', 80, false, 3_000_000))!
    assert.deepEqual(
      two.games.map((g) => g.game.matchId),
      ['B', 'A']
    )
    assert.equal(two.won, 1)
    assert.equal(two.lp, 5)
    assert.deepEqual(two.best, { score: 80, champion: 103 })
    assert.equal(two.from, 1000)
    assert.equal(two.to, 3_000_000 + 1_800_000)
    assert.isNull(sittingWith(two, game('A', 50, true, 1000)))
  })

  test('patch moves: the biggest climbs with enough games, never a fall', ({ assert }) => {
    const seat = (
      champion: number,
      previousRank: number | null,
      place: number | null,
      games = 5000
    ) => ({
      champion,
      position: 'MIDDLE',
      previousRank,
      rank: place,
      games,
    })
    const movers = patchMovers([
      seat(1, 37, 3),
      seat(2, 10, 30),
      seat(3, 20, 14),
      seat(4, 40, 2, 300),
      seat(5, null, 1),
      seat(6, 12, 8),
    ])
    assert.deepEqual(
      movers.map((m) => m.champion),
      [1, 3]
    )
    assert.lengthOf(patchMovers([seat(1, 37, 3), seat(3, 20, 14)], 1), 1)
  })

  test('cursors keep the microseconds Postgres sorts by', ({ assert }) => {
    assert.equal(isoMicros('1764590400123456'), '2025-12-01T12:00:00.123456Z')
    const cursor = encodeCursor({ at_us: '1764590400123456', id: '42' })
    assert.deepEqual(decodeCursor(cursor), { at: '2025-12-01T12:00:00.123456Z', id: '42' })
    assert.isNull(decodeCursor('not a cursor'))
    assert.isNull(decodeCursor(Buffer.from('1.x; DROP').toString('base64url')))
  })

  test('a clip’s moment in the app’s words', ({ assert }) => {
    const kill = { t: 552_300, kind: 'kill', killer: 81, victim: 64, assisters: [], detail: null }
    assert.deepEqual(momentOf([kill as never], 81), {
      label: 'Solo kill',
      on: 64,
      at: 552,
      ability: null,
    })
    const triple = {
      t: 600_000,
      kind: 'multikill',
      killer: 81,
      victim: null,
      assisters: [],
      detail: '3',
    }
    assert.equal(momentOf([kill as never, triple as never], 81)?.label, 'Triple kill')
    assert.isNull(momentOf([], 81))
  })

  test('search words become a prefix query, Monday is the week’s start', ({ assert }) => {
    assert.equal(prefixQuery("Kai'Sa  evolve!"), 'kai:* & sa:* & evolve:*')
    assert.isNull(prefixQuery('&&& ::'))
    assert.equal(mondayOf(Date.UTC(2026, 11, 3, 15)), Date.UTC(2026, 10, 30))
    assert.equal(mondayOf(Date.UTC(2026, 10, 30, 0, 0, 1)), Date.UTC(2026, 10, 30))
  })
})
