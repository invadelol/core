import { test } from '@japa/runner'
import { appProfile } from '#services/profiles/app_profile'
import type { Person } from '#services/community/types'
import {
  DEFAULT_SHOWCASES,
  type OverviewData,
  type ProfileHead,
} from '../../inertia/lib/invade_profile.js'

const absolute = (path: string) => `https://invade.lol${path}`
const head = (over: Partial<ProfileHead> = {}) =>
  ({
    id: 'a1',
    name: 'Ember',
    handle: 'ember',
    bio: 'Hi',
    links: [],
    accent: 'violet',
    frame: false,
    avatarUrl: '/cdn/tile/81-33.jpg',
    backdrop: { url: '/cdn/splash/81-33.jpg', skin: 81033 },
    followers: 3,
    following: 2,
    pro: null,
    plates: [
      {
        puuid: 'shown',
        gameName: 'Ember',
        tagLine: '0002',
        platform: 'EUW1',
        profileIconId: 1,
        main: true,
        rank: { tier: 'GOLD', division: 'II', lp: 40, wins: 1, losses: 1 },
        line: [],
        champions: [81],
      },
    ],
    ...over,
  }) as unknown as ProfileHead
const overview = (over: Partial<OverviewData> = {}): OverviewData => ({
  games: null,
  showcases: ['games', 'pinned', 'favorites', 'signature', 'friends'],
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
})

test.group('Invade profile in the app', () => {
  test('the blocks follow the owner order, the empty ones left out', ({ assert }) => {
    const profile = appProfile(
      {
        head: head(),
        overview: overview({
          showcases: ['champion', 'season', 'games', 'favorites', 'friends'],
          champion: { championId: 81, name: 'Ezreal', games: 4, wins: 2, note: 'Mine' },
          favorites: [
            { id: 81033, championId: 81, num: 33, name: 'Faerie Court Ezreal' },
          ] as OverviewData['favorites'],
          friends: [{ id: 'gone' }] as OverviewData['friends'],
        }),
      },
      [],
      absolute
    )
    assert.deepEqual(
      profile.blocks.map((b) => b.kind),
      ['champion', 'games', 'favorites']
    )
    assert.isTrue(profile.customised)
    assert.deepEqual(profile.blocks[0], {
      kind: 'champion',
      champion: {
        championId: 81,
        name: 'Ezreal',
        games: 4,
        wins: 2,
        note: 'Mine',
        splash: 'https://invade.lol/cdn/splash/81-0.jpg',
      },
    })
    assert.deepEqual(profile.blocks[2], {
      kind: 'favorites',
      skins: [
        {
          id: 81033,
          name: 'Faerie Court Ezreal',
          championId: 81,
          poster: 'https://invade.lol/cdn/loading/81-33.jpg',
          url: 'https://invade.lol/skins/81033',
        },
      ],
    })
    assert.equal(profile.backdrop, 'https://invade.lol/cdn/splash/81-33.jpg')
    assert.equal(profile.url, 'https://invade.lol/u/ember')
  })

  test('a profile never touched is not customised, and one without accounts has no games', ({
    assert,
  }) => {
    const plain = appProfile({ head: head(), overview: overview() }, [], absolute)
    assert.isFalse(plain.customised)
    assert.deepEqual(plain.blocks, [{ kind: 'games' }])
    const none = appProfile(
      { head: head({ plates: [], backdrop: null, avatarUrl: null }), overview: overview() },
      [{ id: 'b2' } as Person],
      absolute
    )
    assert.deepEqual(none.blocks, [])
    assert.isNull(none.backdrop)
    assert.isNull(none.avatar)
  })

  test('a pinned tier list is a block of its own, and counts as arranged', ({ assert }) => {
    const list = { id: 'aaaaaaaaaa', name: 'What I play', rows: [] } as unknown as NonNullable<
      OverviewData['tierList']
    >
    const showcases = DEFAULT_SHOWCASES.filter((s) => s.on).map((s) => s.key)
    const profile = appProfile(
      { head: head(), overview: overview({ showcases, tierList: list }) },
      [],
      absolute
    )
    assert.deepEqual(profile.blocks, [{ kind: 'games' }, { kind: 'tierList', list }])
    assert.isTrue(profile.customised)
    const without = appProfile({ head: head(), overview: overview({ showcases }) }, [], absolute)
    assert.isFalse(without.customised)
  })

  test("a verified pro puts nothing forward, and their photo's own address is kept", ({
    assert,
  }) => {
    const pro = appProfile(
      {
        head: head({ pro: {} as ProfileHead['pro'], avatarUrl: 'https://cdn.example/pro.png' }),
        overview: overview({ showcases: ['champion'] }),
      },
      [],
      absolute
    )
    assert.deepEqual(pro.blocks, [])
    assert.isFalse(pro.customised)
    assert.equal(pro.avatar, 'https://cdn.example/pro.png')
  })
})
