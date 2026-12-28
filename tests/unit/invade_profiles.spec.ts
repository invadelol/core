import { test } from '@japa/runner'
import {
  effectiveSettings,
  orderedShowcases,
  parseSettings,
  settingsFromRow,
} from '#services/profiles/profile_settings'
import { avatarUrl } from '#services/profiles/people'
import { Catalogue, parseSkins } from '#services/skins/skin_catalogue'
import { fakeCatalogue, SKINS } from '#tests/fixtures/profiles'
import { DEFAULT_SHOWCASES, SHOWCASES } from '../../inertia/lib/invade_profile.js'
import {
  bestGame,
  filled,
  moveShowcase,
  overviewClips,
  overviewLayout,
  previewHead,
  previewOverview,
  switchShowcase,
} from '../../inertia/lib/profile_view.js'
import type { OverviewData, ProfileGame, ShowcaseKey } from '../../inertia/lib/invade_profile.js'
import { ordinal, shortCount, starsWords } from '../../inertia/lib/skins.js'

/** The promise is refused with a message matching `message`. */
async function refused(work: Promise<unknown>, message: RegExp) {
  try {
    await work
  } catch (error) {
    if (!message.test((error as Error).message)) throw error
    return
  }
  throw new Error(`expected a refusal matching ${message}`)
}

const context = { premium: false, owned: new Set<number>(), known: () => true }
const valid = () => ({
  bio: '',
  links: [],
  backdrop: null,
  avatar: 'backdrop',
  accent: 'violet',
  frame: false,
  showcases: DEFAULT_SHOWCASES,
  favorites: [],
})

test.group('Invade profile settings', () => {
  test('showcases keep the owner order, drop unknown keys and add new ones off', ({ assert }) => {
    const order = orderedShowcases([
      { key: 'season', on: true },
      { key: 'gone', on: true },
      { key: 'pinned', on: false },
      { key: 'season', on: false },
    ])
    assert.deepEqual(order.slice(0, 3), [
      { key: 'games', on: true },
      { key: 'season', on: true },
      { key: 'pinned', on: false },
    ])
    assert.lengthOf(order, SHOWCASES.length)
    assert.isTrue(order.slice(3).every((s) => !s.on))
    assert.deepEqual(orderedShowcases(null), DEFAULT_SHOWCASES)
  })

  test('the games lead a list saved before they could be moved, and stay where they are put', ({
    assert,
  }) => {
    assert.deepEqual(orderedShowcases([{ key: 'friends', on: true }])[0], {
      key: 'games',
      on: true,
    })
    const moved = orderedShowcases([
      { key: 'friends', on: true },
      { key: 'games', on: false },
    ])
    assert.deepEqual(moved.slice(0, 2), [
      { key: 'friends', on: true },
      { key: 'games', on: false },
    ])
  })

  test('only the favourite champion and the best game carry a choice', ({ assert }) => {
    const list = orderedShowcases([
      { key: 'champion', on: true, champion: 81, note: '  Since\n season 3 ', match: 'EUW1_1' },
      { key: 'match', on: true, match: 'EUW1_7998180573', champion: 81 },
      { key: 'friends', on: true, champion: 81, note: 'x', match: 'EUW1_1' },
    ])
    assert.deepEqual(list.slice(1, 4), [
      { key: 'champion', on: true, champion: 81, note: 'Since season 3' },
      { key: 'match', on: true, match: 'EUW1_7998180573' },
      { key: 'friends', on: true },
    ])
    assert.deepEqual(
      orderedShowcases([
        { key: 'champion', on: true, champion: 'x' },
        { key: 'match', on: true, match: '../../x' },
      ]).slice(1, 3),
      [
        { key: 'champion', on: true },
        { key: 'match', on: true },
      ]
    )
  })

  test('a stored row is read defensively', ({ assert }) => {
    const settings = settingsFromRow({
      bio: 'hi',
      links: [
        { kind: 'x', handle: 'ok_name' },
        { kind: 'myspace', handle: 'x' },
        { kind: 'x', handle: 'bad name' },
      ],
      backdrop_skin: 81033,
      avatar: 'weird',
      accent: 'neon',
      frame: true,
      showcases: 'nope',
      favorite_skins: [1, 2, 3, 4, 5],
    })
    assert.deepEqual(settings.links, [{ kind: 'x', handle: 'ok_name' }])
    assert.equal(settings.avatar, 'backdrop')
    assert.equal(settings.accent, 'violet')
    assert.lengthOf(settings.favorites, 4)
    assert.deepEqual(settingsFromRow(null).showcases, DEFAULT_SHOWCASES)
  })

  test('without Invade+ the page shows the free choices only', ({ assert }) => {
    const stored = {
      ...settingsFromRow(null),
      accent: 'gold' as const,
      frame: true,
      showcases: DEFAULT_SHOWCASES.map((s) => ({ ...s, on: true })),
    }
    const free = effectiveSettings(stored, false)
    assert.equal(free.accent, 'violet')
    assert.isFalse(free.frame)
    assert.deepEqual(
      free.showcases.filter((s) => s.on).map((s) => s.key),
      ['games', 'tierList', 'pinned', 'favorites', 'signature', 'friends', 'champion', 'match']
    )
    assert.strictEqual(effectiveSettings(stored, true), stored)
  })

  test('parsing cleans what it keeps and refuses the rest', async ({ assert }) => {
    const parsed = await parseSettings(
      {
        ...valid(),
        bio: ' a\n\n b ',
        links: [
          { kind: 'youtube', handle: '@Channel.Name' },
          { kind: 'x', handle: '' },
        ],
      },
      context
    )
    assert.equal(parsed.bio, 'a b')
    assert.deepEqual(parsed.links, [{ kind: 'youtube', handle: 'Channel.Name' }])
    const picked = await parseSettings(
      {
        ...valid(),
        showcases: [
          { key: 'champion', on: true, champion: 81, note: 'Since season 3' },
          { key: 'from-a-newer-page', on: true, extra: { any: 'thing' } },
        ],
      },
      context
    )
    assert.deepInclude(picked.showcases, {
      key: 'champion',
      on: true,
      champion: 81,
      note: 'Since season 3',
    })
    assert.lengthOf(picked.showcases, SHOWCASES.length)
    await refused(
      parseSettings(
        { ...valid(), showcases: [{ key: 'champion', on: true, note: 'a'.repeat(91) }] },
        context
      ),
      /Keep the line to 90/
    )
    await refused(
      parseSettings({ ...valid(), showcases: [{ key: 'match', on: true, match: 'x' }] }, context),
      /could not be read/
    )
    await refused(parseSettings({ ...valid(), avatar: 'photo' }, context), /could not be read/)
    await refused(parseSettings('nope', context), /could not be read/)
    await refused(
      parseSettings(
        {
          ...valid(),
          showcases: [
            { key: 'clips', on: true },
            { key: 'clips', on: false },
          ],
        },
        context
      ),
      /Each showcase once/
    )
    await refused(
      parseSettings({ ...valid(), favorites: [SKINS.kdaAhri] }, { ...context, known: () => false }),
      /four different skins/
    )
  })
})

test.group('Invade profile page', () => {
  test('the first showcase leads the page, the others follow in two columns', ({ assert }) => {
    assert.deepEqual(overviewLayout(['games', 'pinned', 'signature', 'friends']), {
      lead: null,
      wide: ['games', 'friends'],
      narrow: ['pinned', 'signature'],
    })
    assert.deepEqual(overviewLayout(['champion', 'signature', 'games', 'favorites']), {
      lead: 'champion',
      wide: ['games'],
      narrow: ['signature', 'favorites'],
    })
    // One that fits both columns goes to the shorter.
    assert.deepEqual(overviewLayout(['match', 'season', 'favorites', 'pinned']), {
      lead: 'match',
      wide: ['favorites'],
      narrow: ['season', 'pinned'],
    })
    // Never an empty column beside a full one.
    assert.deepEqual(overviewLayout(['favorites', 'signature', 'season', 'builds']), {
      lead: 'favorites',
      wide: ['signature', 'builds'],
      narrow: ['season'],
    })
    assert.deepEqual(overviewLayout([]), { lead: null, wide: [], narrow: [] })
  })

  const game = (matchId: string, k: number, d: number, win = true) =>
    ({ matchId, kills: k, deaths: d, assists: 0, win, durationSec: 1800 }) as ProfileGame
  const overview = (over: Partial<OverviewData> = {}) =>
    ({
      games: null,
      showcases: [],
      champion: null,
      match: null,
      pinned: null,
      clips: [],
      favorites: [],
      signature: [],
      tierList: null,
      builds: [],
      friends: [],
      season: null,
      ...over,
    }) as OverviewData

  test('a showcase with nothing to show is left out', ({ assert }) => {
    const empty = overview()
    assert.isTrue(SHOWCASES.every((key) => !filled(key, empty, [...SHOWCASES])))
    const clip = (id: string) => ({ id }) as OverviewData['clips'][number]
    const clips = overview({ pinned: clip('p'), clips: ['a', 'b', 'c', 'p'].map(clip) })
    const both: ShowcaseKey[] = ['pinned', 'clips']
    const ids = (list: { id: string }[]) => list.map((c) => c.id)
    assert.deepEqual(ids(overviewClips(clips, both).pinned), ['p', 'a', 'b'])
    assert.deepEqual(ids(overviewClips(clips, both).clips), ['c'])
    assert.deepEqual(ids(overviewClips(clips, ['clips']).clips), ['p', 'a', 'b', 'c'])
    assert.isFalse(filled('clips', overview({ clips: [clip('a')] }), both))
  })

  test('the owner moves, adds and takes off showcases; the ones left out stay last', ({
    assert,
  }) => {
    const on = (list: typeof DEFAULT_SHOWCASES) => list.filter((s) => s.on).map((s) => s.key)
    const moved = moveShowcase(DEFAULT_SHOWCASES, 'friends', 0)
    assert.deepEqual(on(moved), [
      'friends',
      'games',
      'tierList',
      'pinned',
      'favorites',
      'signature',
    ])
    assert.deepEqual(moveShowcase(moved, 'friends', 99)[5], { key: 'friends', on: true })
    assert.deepEqual(moveShowcase(moved, 'season', 0), moved)
    const added = switchShowcase(moved, 'champion', true, { champion: 81 })
    assert.equal(on(added).at(-1), 'champion')
    const off = switchShowcase(added, 'champion', false)
    assert.deepEqual(on(off), on(moved))
    // Taken off, it keeps its choice for the next time.
    assert.deepInclude(off, { key: 'champion', on: false, champion: 81 })
    assert.lengthOf(off, SHOWCASES.length)
  })

  test('the preview draws the picked champion and game before they are saved', ({ assert }) => {
    const games = {
      games: [game('EUW1_1', 9, 1), game('EUW1_2', 20, 1, false), game('EUW1_3', 3, 3)],
    } as OverviewData['games']
    assert.equal(bestGame(games)?.matchId, 'EUW1_1')
    assert.isNull(bestGame(null))
    const draft = {
      ...settingsFromRow(null),
      showcases: orderedShowcases([
        { key: 'champion', on: true, champion: 81, note: 'Mine' },
        { key: 'match', on: true, match: 'EUW1_2' },
      ]),
    }
    const customize = {
      settings: draft,
      backdrops: [],
      champions: [{ championId: 81, name: 'Ezreal', games: 40, wins: 22 }],
      fallbackChampion: null,
      iconId: null,
    }
    const shown = previewOverview(overview({ games }), draft, customize, { 81: 'Ezreal' })
    assert.deepEqual(shown.champion, {
      championId: 81,
      name: 'Ezreal',
      games: 40,
      wins: 22,
      note: 'Mine',
    })
    assert.equal(shown.match?.matchId, 'EUW1_2')
    assert.deepEqual(shown.showcases, ['games', 'champion', 'match'])
  })

  test('the preview draws the draft: an owned backdrop, its tile, the accent', ({ assert }) => {
    const head = {
      avatarUrl: '/cdn/profile-icon/1.png',
      pro: null,
    } as unknown as Parameters<typeof previewHead>[0]
    const customize = {
      settings: settingsFromRow(null),
      backdrops: [
        {
          id: 81033,
          championId: 81,
          num: 33,
          name: 'Faerie Court Ezreal',
          championName: 'Ezreal',
          lines: ['Faerie Court'],
        },
      ],
      champions: [],
      fallbackChampion: 81,
      iconId: 4025,
    }
    const draft = { ...settingsFromRow(null), backdrop: 81033, accent: 'rose' as const }
    const preview = previewHead(head, draft, customize)
    assert.deepEqual(preview.backdrop, { url: '/cdn/splash/81-33.jpg', skin: 81033 })
    assert.equal(preview.avatarUrl, '/cdn/tile/81-33.jpg')
    assert.equal(preview.accent, 'rose')
    const icon = previewHead(head, { ...draft, avatar: 'icon' }, customize)
    assert.equal(icon.avatarUrl, '/cdn/profile-icon/4025.png')
    const unowned = previewHead(head, { ...draft, backdrop: 1 }, customize)
    assert.deepEqual(unowned.backdrop, { url: '/cdn/splash/81.jpg', skin: null })
  })

  test('an avatar is the backdrop tile, else the main icon, else nothing', ({ assert }) => {
    assert.equal(
      avatarUrl({ avatar: 'backdrop', backdropSkin: 103097, iconId: 7 }),
      '/cdn/tile/103-97.jpg'
    )
    assert.equal(
      avatarUrl({ avatar: 'icon', backdropSkin: 103097, iconId: 7 }),
      '/cdn/profile-icon/7.png'
    )
    assert.equal(
      avatarUrl({ avatar: 'backdrop', backdropSkin: null, iconId: 7 }),
      '/cdn/profile-icon/7.png'
    )
    assert.isNull(avatarUrl({ avatar: 'backdrop', backdropSkin: null, iconId: null }))
  })
})

test.group('Skins catalogue', () => {
  test("Community Dragon's file keeps champions' skins only, trimmed", ({ assert }) => {
    const skins = parseSkins({
      '103000': { id: 103000, isBase: true, name: 'Ahri', skinClassification: 'kChampion' },
      '103097': {
        id: 103097,
        name: ' K/DA FIRESTARTER Ahri ',
        skinClassification: 'kChampion',
        rarity: 'kEpic',
        isLegacy: false,
        skinLines: [{ id: 91 }, { id: 'x' }],
        chromas: [
          { name: 'K/DA FIRESTARTER Ahri (Ruby)', colors: ['#D33528', 'red'] },
          { name: '' },
        ],
        description: '  As K/DA founder  ',
      },
      '555000': { id: 555000, name: 'Pyke', skinClassification: 'kGeneric' },
      '60114301': { id: 60114301, name: 'Tier', skinClassification: 'kChampion' },
      '84102': {
        id: 84102,
        name: 'Ignition Akali',
        skinClassification: 'kChampion',
        rarity: 'kWeird',
      },
    })
    assert.deepEqual(skins, [
      {
        id: 84102,
        name: 'Ignition Akali',
        rarity: 'standard',
        legacy: false,
        lines: [],
        chromas: [],
        description: null,
      },
      {
        id: 103097,
        name: 'K/DA FIRESTARTER Ahri',
        rarity: 'epic',
        legacy: false,
        lines: [91],
        chromas: [{ name: 'K/DA FIRESTARTER Ahri (Ruby)', colors: ['#D33528'] }],
        description: 'As K/DA founder',
      },
    ])
    assert.isNull(parseSkins({}))
    assert.isNull(parseSkins('nope'))
  })

  test('search finds every word in a name, a champion or a line, best first', ({ assert }) => {
    const catalogue = fakeCatalogue()
    assert.deepEqual(
      catalogue.search('kda ahri', 10).map((s) => s.id),
      [SKINS.kdaAhri, SKINS.firestarterAhri]
    )
    assert.deepEqual(
      catalogue.search('faerie', 10).map((s) => s.id),
      [SKINS.faerieCourtEzreal]
    )
    assert.lengthOf(catalogue.search('   ', 10), 0)
    assert.deepEqual(
      catalogue.byLine
        .get(91)!
        .map((s) => s.id)
        .sort(),
      [SKINS.kdaAhri, SKINS.firestarterAhri, SKINS.kdaKaisa, SKINS.firestarterEvelynn].sort()
    )
  })

  test('words for stars, counts and places', ({ assert }) => {
    assert.equal(starsWords(7), '3.5 stars')
    assert.equal(starsWords(2), '1 star')
    assert.equal(shortCount(1204), '1.2k')
    assert.equal(shortCount(52_400), '52.4k')
    assert.equal(shortCount(184_600), '185k')
    assert.equal(shortCount(980), '980')
    assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 103].map(ordinal), [
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '103rd',
    ])
  })
})

test.group('Profile backdrops', () => {
  test("a tiered skin's later stages and the champion's base art are backdrops too", ({
    assert,
  }) => {
    const [indie] = parseSkins({
      '147001': {
        id: 147001,
        name: 'K/DA ALL OUT Seraphine Indie',
        skinClassification: 'kChampion',
        questSkinInfo: {
          tiers: [
            { id: 147001, name: 'K/DA ALL OUT Seraphine Indie' },
            { id: 147002, name: 'K/DA ALL OUT Seraphine Rising Star' },
            { id: 147003, name: 'K/DA ALL OUT Seraphine Superstar' },
            { id: 'x', name: 'Broken' },
          ],
        },
      },
    })!
    const catalogue = new Catalogue(
      '16.23',
      new Map([
        [
          147001,
          { ...indie, championId: 147, num: 1, championName: 'Seraphine', lines: [], newIn: null },
        ],
      ]),
      new Map()
    )
    const picked = catalogue
      .backdrops([147001, 999999])
      .map(({ skin, of }) => [skin.id, skin.name, of])
    assert.deepEqual(picked, [
      [147001, 'K/DA ALL OUT Seraphine Indie', 147001],
      [147002, 'K/DA ALL OUT Seraphine Rising Star', 147001],
      [147003, 'K/DA ALL OUT Seraphine Superstar', 147001],
      [147000, 'Seraphine', 147001],
    ])
  })
})
