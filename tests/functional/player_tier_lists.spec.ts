import { test } from '@japa/runner'
import { randomUUID } from 'node:crypto'
import type { ApiClient } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import rateLimiter from '#services/desktop/rate_limiter'
import replayGuard from '#services/desktop/signing'
import { REMOVAL_GRACE_MS, purgeRemoved } from '#services/moderation/sweep'
import playerTierLists from '#services/player_tiers/player_tiers'
import riotAssets from '#services/riot/assets'
import skinCatalogue from '#services/skins/skin_catalogue'
import { DesktopSeed } from '#tests/fixtures/desktop_db'
import { AccountSeed, pageProps, site, type Person } from '#tests/fixtures/accounts'
import { TeamDecisions, moderationSchema } from '#tests/fixtures/moderation'
import { fakeCatalogue } from '#tests/fixtures/profiles'
import {
  LETTER_ROWS,
  PLAYER_TIER_LIMITS,
  READY_ROWS,
  type PlayerTierList,
} from '../../inertia/lib/player_tiers.js'

const API = '/api/player-tier-lists'
const CHAMPIONS = [
  { id: 103, name: 'Ahri', alias: 'Ahri', roles: [] },
  { id: 61, name: 'Orianna', alias: 'Orianna', roles: [] },
  { id: 134, name: 'Syndra', alias: 'Syndra', roles: [] },
  { id: 238, name: 'Zed', alias: 'Zed', roles: [] },
]

const content = (rows: [string, number[]][] = [['Main', [103, 61]]], name = 'My mids') => ({
  name,
  role: 'MID',
  rows: rows.map(([row, champions]) => ({ name: row, champions })),
})

/**
 * Player tier lists end to end: a person makes, saves, shares, pins and deletes theirs; who may
 * see one; what happens to a pin when its list closes; two editors at once; what the team takes
 * down; the desktop app's routes. The game's champion list is stood in for.
 */
test.group('Player tier lists', (group) => {
  group.tap((t) => t.tags(['@player_tiers']))
  const stand = {
    limiter: rateLimiter.prefix,
    replay: replayGuard.prefix,
    list: riotAssets.championList,
    names: riotAssets.names,
  }
  let seed: DesktopSeed
  let accounts: AccountSeed
  let team: TeamDecisions

  group.setup(moderationSchema)
  group.each.setup(() => {
    seed = new DesktopSeed()
    accounts = new AccountSeed(seed)
    team = new TeamDecisions()
    rateLimiter.prefix = `desktop:rl:test:${randomUUID()}:`
    replayGuard.prefix = `desktop:sig:test:${randomUUID()}:`
    riotAssets.championList = async () => CHAMPIONS
    riotAssets.names = (async () => ({ 103: 'Ahri' })) as never
    skinCatalogue.use(fakeCatalogue())
  })
  group.each.teardown(async () => {
    rateLimiter.prefix = stand.limiter
    replayGuard.prefix = stand.replay
    riotAssets.championList = stand.list
    riotAssets.names = stand.names
    skinCatalogue.use(null)
    await team.cleanup()
    await accounts.cleanup()
    await seed.cleanup()
  })

  const make = async (http: ApiClient, person: Person, body = content()) => {
    const made = await site(http, person)
      .post(API)
      .json({ ...body, key: randomUUID() })
    made.assertStatus(201)
    return made.body() as PlayerTierList
  }
  const open = async (http: ApiClient, person: Person, id: string, visibility: string) => {
    const done = await site(http, person).put(`${API}/${id}/visibility`).json({ visibility })
    done.assertStatus(200)
    return done.body() as PlayerTierList
  }
  const page = (person: Person, list: { id: string }) => `/u/${person.handle}/tierlist/${list.id}`
  const status = async (http: ApiClient, path: string, viewer?: Person) =>
    (await (viewer ? site(http, viewer).get(path) : http.get(path))).status()
  const mutual = async (http: ApiClient, a: Person, b: Person) => {
    ;(await site(http, a).put(`/api/follows/user/${b.id}`)).assertStatus(200)
    ;(await site(http, b).put(`/api/follows/user/${a.id}`)).assertStatus(200)
  }
  const pinnedOn = async (http: ApiClient, person: Person, viewer?: Person) => {
    const path = `/u/${person.handle}`
    const response = await (viewer ? site(http, viewer).get(path) : http.get(path))
    response.assertStatus(200)
    return pageProps(response.text()).overview.tierList
  }

  test('a new list is only its owner’s; a save changes it; deleting it ends its page', async ({
    client,
    assert,
  }) => {
    const ember = await accounts.person('Ember')
    const list = await make(client, ember)
    assert.match(list.id, /^[A-Za-z0-9]{10}$/)
    assert.containsSubset(list, { visibility: 'private', pinned: false, revision: 1, role: 'MID' })
    assert.isTrue(list.url.endsWith(page(ember, list)))

    const saved = await site(client, ember)
      .put(`${API}/${list.id}`)
      .json({
        ...content(
          [
            ['Main', [238]],
            ['Learning', [103]],
          ],
          'Mids'
        ),
        revision: 1,
      })
    saved.assertStatus(200)
    assert.containsSubset(saved.body(), {
      name: 'Mids',
      revision: 2,
      rows: [
        { name: 'Main', champions: [238] },
        { name: 'Learning', champions: [103] },
      ],
    })

    assert.equal(await status(client, page(ember, list), ember), 200)
    ;(await site(client, ember).delete(`${API}/${list.id}`)).assertStatus(204)
    assert.equal(await status(client, page(ember, list), ember), 404)
    ;(await site(client, ember).delete(`${API}/${list.id}`)).assertStatus(404)
  })

  test('a create sent twice makes one list', async ({ client, assert }) => {
    const ember = await accounts.person('Ember')
    const body = { ...content(), key: randomUUID() }
    const first = await site(client, ember).post(API).json(body)
    const second = await site(client, ember).post(API).json(body)
    assert.equal(first.body().id, second.body().id)
    assert.lengthOf(await playerTierLists.of(ember.id, ember.id), 1)
  })

  test('nobody else can read, save, open, pin or delete a list', async ({ client, assert }) => {
    const ember = await accounts.person('Ember')
    const wren = await accounts.person('Wren')
    const list = await make(client, ember)
    const as = site(client, wren)
    const answers = [
      await as.get(`${API}/${list.id}`),
      await as.put(`${API}/${list.id}`).json({ ...content(), revision: 1 }),
      await as.put(`${API}/${list.id}/visibility`).json({ visibility: 'everyone' }),
      await as.put(`${API}/${list.id}/pin`).json({ visibility: 'everyone' }),
      await as.delete(`${API}/${list.id}/pin`),
      await as.delete(`${API}/${list.id}`),
      await as.post(`${API}/${list.id}/report`).json({ reason: 'spam' }),
    ]
    assert.deepEqual(
      answers.map((a) => a.status()),
      answers.map(() => 404)
    )
    // An open list is read by others, still written by nobody else.
    await open(client, ember, list.id, 'everyone')
    const write = await as.put(`${API}/${list.id}`).json({ ...content(), revision: 1 })
    write.assertStatus(404)

    const signedOut = await client
      .post(API)
      .header('Origin', new URL(list.url).origin)
      .json({ ...content(), key: randomUUID() })
    signedOut.assertStatus(401)
    const elsewhere = await client
      .post(API)
      .withCookie('invade_session', ember.token)
      .header('Origin', 'https://elsewhere.example')
      .json({ ...content(), key: randomUUID() })
    elsewhere.assertStatus(403)
  })

  test('everyone, friends, with the link, only me', async ({ client, assert }) => {
    const ember = await accounts.person('Ember')
    const friend = await accounts.person('Wren')
    const stranger = await accounts.person('Sable')
    await mutual(client, ember, friend)
    const list = await make(client, ember)
    const at = page(ember, list)
    const seen = async () => [
      await status(client, at),
      await status(client, at, stranger),
      await status(client, at, friend),
      await status(client, at, ember),
      await status(client, `/og/player-tiers/${list.id}.jpg`),
    ]
    const listed = async () => [
      (await playerTierLists.of(ember.id, null)).length,
      (await playerTierLists.of(ember.id, friend.id)).length,
    ]
    // The preview is drawn from the game's art: its status only.
    riotAssets.get = (async () => ({ body: Buffer.alloc(0) })) as never
    try {
      assert.deepEqual(await seen(), [404, 404, 404, 200, 404])
      assert.deepEqual(await listed(), [0, 0])
      await open(client, ember, list.id, 'friends')
      assert.deepEqual(await seen(), [404, 404, 200, 200, 404])
      assert.deepEqual(await listed(), [0, 1])
      await open(client, ember, list.id, 'link')
      assert.deepEqual(await seen(), [200, 200, 200, 200, 200])
      assert.deepEqual(await listed(), [0, 0])
      const unlisted = pageProps((await client.get(at)).text())
      assert.equal(unlisted.robots, 'noindex, nofollow')
      await open(client, ember, list.id, 'everyone')
      assert.deepEqual(await seen(), [200, 200, 200, 200, 200])
      assert.deepEqual(await listed(), [1, 1])
    } finally {
      delete (riotAssets as unknown as Record<string, unknown>).get
    }

    // Someone else's page never carries what the editor needs.
    const visitor = pageProps((await site(client, stranger).get(at)).text())
    assert.isNull(visitor.editor)
    assert.equal(visitor.names[103], 'Ahri')
    const wrongHandle = await client.get(`/u/${friend.handle}/tierlist/${list.id}`).redirects(0)
    wrongHandle.assertStatus(302)
    wrongHandle.assertHeader('location', at)

    // Blocked either way: neither the page nor the list of lists.
    await db.table('invade_block').insert({ user_id: ember.id, blocked_id: stranger.id })
    assert.equal(await status(client, at, stranger), 404)
    assert.lengthOf(await playerTierLists.of(ember.id, stranger.id), 0)

    const bad = await site(client, ember)
      .put(`${API}/${list.id}/visibility`)
      .json({ visibility: 'world' })
    bad.assertStatus(422)
  })

  test('refuses what a list cannot be', async ({ client, assert }) => {
    const ember = await accounts.person('Ember')
    const refuse = async (body: object) => {
      const answer = await site(client, ember)
        .post(API)
        .json({ ...content(), key: randomUUID(), ...body })
      assert.equal(answer.status(), 422, JSON.stringify(body).slice(0, 80))
    }
    const row = (champions: unknown, name: unknown = 'Main') => ({ rows: [{ name, champions }] })
    await refuse({ key: 'not-a-key' })
    await refuse({ name: '' })
    await refuse({ name: '\u200B \u202E' })
    await refuse({ name: 'x'.repeat(PLAYER_TIER_LIMITS.name + 1) })
    await refuse({ role: 'MIDDLE' })
    await refuse({ rows: [] })
    await refuse({ rows: 'S' })
    await refuse({
      rows: Array.from({ length: PLAYER_TIER_LIMITS.rows + 1 }, () => ({
        name: 'S',
        champions: [],
      })),
    })
    await refuse(row([103], ''))
    await refuse(row([103], 'y'.repeat(PLAYER_TIER_LIMITS.row + 1)))
    await refuse(row(null))
    await refuse(row([999999]))
    await refuse(row(['103']))
    await refuse(row([1.5]))
    await refuse(row([103, 103]))
    await refuse({
      rows: [
        { name: 'S', champions: [103] },
        { name: 'A', champions: [103] },
      ],
    })
    assert.lengthOf(await playerTierLists.of(ember.id, ember.id), 0)

    const cleaned = await make(
      client,
      ember,
      content([['  Best \n picks\u202E ', [103]]], ' A  b ')
    )
    assert.equal(cleaned.name, 'A b')
    assert.equal(cleaned.rows[0].name, 'Best picks')
    const noRevision = await site(client, ember).put(`${API}/${cleaned.id}`).json(content())
    noRevision.assertStatus(422)
  })

  test('the champion list out of reach: known ones stay, a new one waits', async ({ client }) => {
    const ember = await accounts.person('Ember')
    const list = await make(client, ember)
    riotAssets.championList = async () => []
    const as = site(client, ember)
    const reorder = await as
      .put(`${API}/${list.id}`)
      .json({ ...content([['Main', [61, 103]]]), revision: 1 })
    reorder.assertStatus(200)
    const adding = await as
      .put(`${API}/${list.id}`)
      .json({ ...content([['Main', [61, 103, 238]]]), revision: 2 })
    adding.assertStatus(503)
  })

  test('no more than 20 lists', async ({ client, assert }) => {
    const ember = await accounts.person('Ember')
    await db.table('invade_player_tier_list').multiInsert(
      Array.from({ length: PLAYER_TIER_LIMITS.lists }, (_, i) => ({
        id: `full${String(i).padStart(2, '0')}${randomUUID().slice(0, 4)}`,
        user_id: ember.id,
        draft_key: randomUUID(),
        name: 'List',
        rows: '[]',
      }))
    )
    const one = await site(client, ember)
      .post(API)
      .json({ ...content(), key: randomUUID() })
    one.assertStatus(422)
    assert.equal(one.body().errors[0].code, 'E_ACCOUNT_LIMIT')
  })

  test('the same list open twice: the older save is refused, a repeated one is not', async ({
    client,
    assert,
  }) => {
    const ember = await accounts.person('Ember')
    const list = await make(client, ember)
    const as = site(client, ember)
    const here = { ...content([['Main', [103, 61, 134]]]), revision: 1 }
    ;(await as.put(`${API}/${list.id}`).json(here)).assertStatus(200)
    // The answer was lost and the page sends it again: already done, nothing moves.
    const again = await as.put(`${API}/${list.id}`).json(here)
    again.assertStatus(200)
    assert.equal(again.body().revision, 2)
    // The other window still has the first version.
    const there = await as
      .put(`${API}/${list.id}`)
      .json({ ...content([['Main', [238]]]), revision: 1 })
    there.assertStatus(409)
    assert.equal(there.body().errors[0].code, 'E_TIER_LIST_CHANGED')
    const now = (await as.get(`${API}/${list.id}`)).body()
    assert.deepEqual(now.rows, [{ name: 'Main', champions: [103, 61, 134] }])
    // Who sees it is not its content: opening it does not refuse the next save.
    await open(client, ember, list.id, 'everyone')
    const next = await as
      .put(`${API}/${list.id}`)
      .json({ ...content([['Main', [238]]]), revision: 2 })
    next.assertStatus(200)

    // Two saves at once from the same version: one wins, one is told.
    const race = await Promise.all(
      [[103], [61]].map((champions) =>
        as.put(`${API}/${list.id}`).json({ ...content([['Main', champions]]), revision: 3 })
      )
    )
    assert.sameMembers(
      race.map((r) => r.status()),
      [200, 409]
    )
  })

  test('one pin per profile, only of a list others can see', async ({ client, assert }) => {
    const ember = await accounts.person('Ember')
    const wren = await accounts.person('Wren')
    const as = site(client, ember)
    const mids = await make(
      client,
      ember,
      content([
        ['Main', [103, 61]],
        ['Later', []],
      ])
    )
    const tops = await make(client, ember, content([['Main', [238]]], 'Tops'))
    ;(await as.put(`${API}/${mids.id}/pin`).json({})).assertStatus(422)
    ;(await as.put(`${API}/${mids.id}/pin`).json({ visibility: 'link' })).assertStatus(422)
    const pin = await as.put(`${API}/${mids.id}/pin`).json({ visibility: 'everyone' })
    pin.assertStatus(200)
    assert.containsSubset(pin.body(), { pinned: true, visibility: 'everyone' })

    const shown = await pinnedOn(client, ember)
    assert.containsSubset(shown, {
      id: mids.id,
      name: 'My mids',
      total: 2,
      rows: [
        {
          name: 'Main',
          total: 2,
          champions: [
            { id: 103, name: 'Ahri' },
            { id: 61, name: 'Orianna' },
          ],
        },
      ],
    })
    // The empty row is not drawn.
    assert.lengthOf(shown.rows, 1)

    await as.put(`${API}/${tops.id}/pin`).json({ visibility: 'friends' })
    assert.isNull(await pinnedOn(client, ember))
    assert.isNull(await pinnedOn(client, ember, wren))
    assert.equal((await pinnedOn(client, ember, ember)).name, 'Tops')
    await mutual(client, ember, wren)
    assert.equal((await pinnedOn(client, ember, wren)).name, 'Tops')
    const pins = (await playerTierLists.of(ember.id, ember.id)).filter((l) => l.pinned)
    assert.lengthOf(pins, 1)
  })

  test('unpinning, closing, emptying or deleting a pinned list leaves the profile clean', async ({
    client,
    assert,
  }) => {
    const ember = await accounts.person('Ember')
    const as = site(client, ember)
    const list = await make(client, ember)
    const pin = () => as.put(`${API}/${list.id}/pin`).json({ visibility: 'everyone' })

    await pin()
    ;(await as.delete(`${API}/${list.id}/pin`)).assertStatus(200)
    assert.isNull(await pinnedOn(client, ember))

    for (const closed of ['private', 'link']) {
      await pin()
      assert.isNotNull(await pinnedOn(client, ember))
      assert.isFalse((await open(client, ember, list.id, closed)).pinned)
      assert.isNull(await pinnedOn(client, ember))
      // Opening it again does not bring the pin back by itself.
      await open(client, ember, list.id, 'everyone')
      assert.isNull(await pinnedOn(client, ember))
    }

    await pin()
    await as.put(`${API}/${list.id}`).json({ ...content([['Main', []]]), revision: 1 })
    assert.isNull(await pinnedOn(client, ember))
    ;(await as.delete(`${API}/${list.id}`)).assertStatus(204)
    assert.isNull(await pinnedOn(client, ember, ember))
  })

  test('pinning shows it on a profile whose order was saved before tier lists', async ({
    client,
    assert,
  }) => {
    const ember = await accounts.person('Ember')
    await db.table('invade_profile').insert({
      user_id: ember.id,
      showcases: JSON.stringify([
        { key: 'friends', on: true },
        { key: 'clips', on: false },
      ]),
    })
    const list = await make(client, ember)
    await site(client, ember).put(`${API}/${list.id}/pin`).json({ visibility: 'everyone' })
    const props = pageProps((await client.get(`/u/${ember.handle}`)).text())
    assert.deepEqual(props.overview.showcases, ['games', 'friends', 'tierList'])
    assert.equal(props.overview.tierList.id, list.id)
  })

  test('reports, a list taken down, a suspended account', async ({ client, assert }) => {
    const ember = await accounts.person('Ember')
    const wren = await accounts.person('Wren')
    const list = await make(
      client,
      ember,
      content([
        ['Main', [103]],
        ['Never', [238]],
      ])
    )
    await site(client, ember).put(`${API}/${list.id}/pin`).json({ visibility: 'everyone' })
    const report = (person: Person, body: object = { reason: 'harassment', note: 'row names' }) =>
      site(client, person).post(`${API}/${list.id}/report`).json(body)
    ;(await report(ember)).assertStatus(403)
    ;(await report(wren, { reason: 'because' })).assertStatus(422)
    ;(await report(wren)).assertStatus(201)
    ;(await report(wren)).assertStatus(409)
    const row = await db.from('invade_report').where('target_id', list.id).firstOrFail()
    assert.containsSubset(row, {
      target_kind: 'tierlist',
      clip_id: null,
      author_id: ember.id,
      excerpt: 'My mids: Main, Never',
    })

    await team.ban(ember.id)
    assert.equal(await status(client, page(ember, list)), 404)
    assert.equal(await status(client, `/og/player-tiers/${list.id}.jpg`), 404)
    await team.lift(ember.id)
    assert.equal(await status(client, page(ember, list)), 200)

    await team.remove({ kind: 'tierlist', id: list.id, clipId: '', authorId: ember.id })
    assert.equal(await status(client, page(ember, list)), 404)
    assert.equal(await status(client, page(ember, list), ember), 404)
    assert.isNull(await pinnedOn(client, ember))
    // Taken down is not editable back into view, and another list can take the pin.
    const edit = await site(client, ember)
      .put(`${API}/${list.id}`)
      .json({ ...content(), revision: 1 })
    edit.assertStatus(404)
    const other = await make(client, ember, content([['Main', [61]]], 'Other'))
    await site(client, ember).put(`${API}/${other.id}/pin`).json({ visibility: 'everyone' })
    assert.equal((await pinnedOn(client, ember)).id, other.id)
    await team.restore('tierlist', list.id)
    assert.equal(await status(client, page(ember, list)), 200)

    await team.remove({ kind: 'tierlist', id: list.id, clipId: '', authorId: ember.id })
    assert.equal((await purgeRemoved()).tierLists, 0)
    assert.equal((await purgeRemoved(Date.now() + REMOVAL_GRACE_MS + 1000)).tierLists, 1)
    assert.isNull(await db.from('invade_player_tier_list').where('id', list.id).first())
  })

  test('deleting the account deletes its lists', async ({ client, assert }) => {
    const ember = await accounts.person('Ember')
    const list = await make(client, ember)
    await open(client, ember, list.id, 'everyone')
    ;(await site(client, ember).delete('/api/account').json({ confirm: 'delete' })).assertStatus(
      204
    )
    assert.isNull(await db.from('invade_player_tier_list').where('id', list.id).first())
    assert.equal(await status(client, page(ember, list)), 404)
  })

  test('the new list’s page puts the person’s champions first', async ({ client, assert }) => {
    const signedOut = await client.get('/account/tier-lists/new').redirects(0)
    signedOut.assertStatus(302)
    signedOut.assertHeader('location', '/signin?next=/account/tier-lists/new')
    const ember = await accounts.person('Ember')
    const player = await seed.player()
    await accounts.owned(ember, player.puuid)
    await db.table('player_mastery').insert({
      puuid: player.puuid,
      entries: JSON.stringify([
        { championId: 134, championLevel: 9, championPoints: 10, lastPlayTime: 0 },
        { championId: 238, championLevel: 30, championPoints: 900, lastPlayTime: 0 },
      ]),
      observed_at: new Date(),
      source: 'riot',
    })
    const props = pageProps((await site(client, ember).get('/account/tier-lists/new')).text())
    assert.isNull(props.list)
    assert.deepEqual(props.editor.played, [238, 134])
    assert.sameMembers(
      props.editor.champions.map((c: { id: number }) => c.id),
      CHAMPIONS.map((c) => c.id)
    )
    for (const name of [...READY_ROWS, ...LETTER_ROWS]) {
      assert.isAtMost(name.length, PLAYER_TIER_LIMITS.row)
    }
  })

  test('the desktop app: its account’s lists, and the one another person pinned', async ({
    client,
    assert,
  }) => {
    const ember = await accounts.person('Ember')
    const wren = await accounts.person('Wren')
    const { app } = await accounts.connected(client, ember)
    const other = await accounts.connected(client, wren)
    const DESK = '/api/desktop/player-tier-lists'

    const made = await app.post(DESK, { ...content(), key: randomUUID() })
    made.assertStatus(201)
    const id = made.body().id
    const saved = await app.put(`${DESK}/${id}`, { ...content([['Main', [238]]]), revision: 1 })
    saved.assertStatus(200)
    const stale = await app.put(`${DESK}/${id}`, { ...content([['Main', [61]]]), revision: 1 })
    stale.assertStatus(409)
    assert.include(stale.text(), 'E_TIER_LIST_CHANGED')
    ;(await other.app.put(`${DESK}/${id}`, { ...content(), revision: 2 })).assertStatus(404)

    const seen = async (person: string) =>
      (await other.app.get(`${DESK}/pinned/${person}`)).body().list
    assert.isNull(await seen(ember.id))
    ;(await app.put(`${DESK}/${id}/pin`, { visibility: 'everyone' })).assertStatus(200)
    assert.equal((await seen(ember.id)).rows[0].champions[0].name, 'Zed')
    // By a League account they show, and not by one they hide.
    const player = await seed.player()
    await accounts.owned(ember, player.puuid)
    assert.equal((await seen(player.puuid)).id, id)
    await db.from('invade_owned_account').where('puuid', player.puuid).update({ shown: false })
    assert.isNull(await seen(player.puuid))

    const own = (await app.get(DESK)).body()
    assert.lengthOf(own.lists, 1)
    assert.deepEqual(own.limits, PLAYER_TIER_LIMITS)
    ;(await other.app.post(`${DESK}/${id}/report`, { reason: 'other' })).assertStatus(201)
    ;(await app.delete(`${DESK}/${id}/pin`)).assertStatus(200)
    assert.isNull(await seen(ember.id))
    ;(await app.delete(`${DESK}/${id}`)).assertStatus(204)

    const alone = await seed.device()
    const { desktopClient } = await import('#tests/fixtures/desktop_http')
    const refused = await desktopClient(client, alone).get(DESK)
    refused.assertStatus(403)
    assert.include(refused.text(), 'E_NOT_CONNECTED')
  })
})
