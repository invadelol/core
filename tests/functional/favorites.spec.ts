import { test } from '@japa/runner'
import { randomUUID } from 'node:crypto'
import type { ApiClient } from '@japa/api-client'
import db from '@adonisjs/lucid/services/db'
import rateLimiter from '#services/desktop/rate_limiter'
import replayGuard from '#services/desktop/signing'
import matchRepository from '#services/analytics/match_repository'
import { DesktopSeed } from '#tests/fixtures/desktop_db'
import { AccountSeed, pageProps, site, type Person } from '#tests/fixtures/accounts'

const PATH = '/api/desktop/account/favorites'
const MINUTE = 60_000

/** The app's favorites on the account (docs/desktop-sync.md §10.7). */
test.group('Favorites of the app', (group) => {
  group.tap((t) => t.tags(['@accounts']))
  const prefixes = { limiter: rateLimiter.prefix, replay: replayGuard.prefix }
  let seed: DesktopSeed
  let accounts: AccountSeed
  let clips: string[] = []

  group.each.setup(() => {
    seed = new DesktopSeed()
    accounts = new AccountSeed(seed)
    clips = []
    rateLimiter.prefix = `desktop:rl:test:${randomUUID()}:`
    replayGuard.prefix = `desktop:sig:test:${randomUUID()}:`
  })
  group.each.teardown(async () => {
    rateLimiter.prefix = prefixes.limiter
    replayGuard.prefix = prefixes.replay
    if (clips.length) await db.from('invade_clip').whereIn('id', clips).delete()
    await accounts.cleanup()
    await seed.cleanup()
  })

  async function clip(person: Person, visibility = 'everyone') {
    const id = randomUUID().replace(/-/g, '').slice(0, 10)
    clips.push(id)
    const player = await seed.player()
    await db.table('invade_clip').insert({
      id,
      user_id: person.id,
      puuid: player.puuid,
      match_id: `EUW1_${clips.length}`,
      platform: 'EUW1',
      champion_id: 81,
      start_ms: 540_000,
      duration_ms: 21000,
      title: 'he really thought he had me',
      visibility,
      comments: 'everyone',
      status: 'ready',
    })
    return id
  }

  /** One of `person`'s computers. */
  async function computer(http: ApiClient, person: Person) {
    const { app } = await accounts.connected(http, person)
    return {
      app,
      async rev() {
        const answer = await app.get('/api/desktop/account')
        return answer.body().favoritesRev
      },
      async read() {
        const answer = await app.get(PATH)
        answer.assertStatus(200)
        return answer.body()
      },
      async send(...ops: Record<string, unknown>[]) {
        const answer = await app.post(PATH, { user: person.id, ops })
        answer.assertStatus(200)
        return answer.body()
      },
    }
  }
  const ids = (body: { favorites: { kind: string; id: string }[] }) =>
    body.favorites.map((f) => `${f.kind}:${f.id}`)
  const save = (kind: string, id: string, ago = 0, more = {}) => ({
    op: 'save',
    kind,
    id,
    ago,
    label: `${kind} ${id}`,
    ...more,
  })
  const unsave = (kind: string, id: string, ago = 0) => ({ op: 'unsave', kind, id, ago })
  const game = (more = {}) => ({
    championId: 81,
    queueId: 420,
    win: true,
    remake: false,
    kills: 8,
    deaths: 2,
    assists: 11,
    creation: Date.UTC(2026, 11, 20),
    duration: 1804,
    ...more,
  })

  test('every kind starred on one computer is on the other, dates and order kept', async ({
    client: http,
    assert,
  }) => {
    const me = await accounts.person()
    const [desk, laptop] = [await computer(http, me), await computer(http, me)]
    const id = await clip(me)
    const before = Date.now()
    const answer = await desk.send(
      save('champion', '103', 5 * MINUTE),
      save('clip', id, 1 * MINUTE),
      save('build', '103:MID:8112', 4 * MINUTE),
      save('runes', '103:MID:8112', 3 * MINUTE),
      save('match', 'EUW1_42', 6 * MINUTE, { game: game() }),
      save('matchup', '103:MID:157', 2 * MINUTE)
    )
    assert.deepEqual(answer.refused, [])
    const expected = [
      `clip:${id}`,
      'matchup:103:MID:157',
      'runes:103:MID:8112',
      'build:103:MID:8112',
      'champion:103',
      'match:EUW1_42',
    ]
    const there = await laptop.read()
    assert.equal(there.user, me.id)
    assert.deepEqual(ids(there), expected)
    assert.deepEqual(ids(answer), expected)
    const [first, , , , champion, match] = there.favorites
    assert.equal(first.clip.title, 'he really thought he had me')
    assert.equal(champion.label, 'champion 103')
    assert.closeTo(Date.parse(champion.added), before - 5 * MINUTE, 10_000)
    // A game core does not store yet draws from what the app sent.
    assert.deepEqual(match.game, game())
    assert.equal(there.rev, answer.rev)
  })

  test('the same favorite on both sides is kept once, at its latest date', async ({
    client: http,
    assert,
  }) => {
    const me = await accounts.person()
    const [desk, laptop] = [await computer(http, me), await computer(http, me)]
    await desk.send(save('champion', '103', 60 * MINUTE), save('champion', '81', 30 * MINUTE))
    const answer = await laptop.send(
      save('champion', '103', 10 * MINUTE),
      save('champion', '81', 90 * MINUTE)
    )
    assert.deepEqual(ids(answer), ['champion:103', 'champion:81'])
    // An older star of the same thing changes nothing.
    assert.closeTo(Date.parse(answer.favorites[1].added), Date.now() - 30 * MINUTE, 10_000)
  })

  test('a removal stands against an older star that arrives late, not against a newer one', async ({
    client: http,
    assert,
  }) => {
    const me = await accounts.person()
    const [desk, laptop] = [await computer(http, me), await computer(http, me)]
    await desk.send(save('champion', '103', 60 * MINUTE), save('champion', '81', 60 * MINUTE))
    await desk.send(unsave('champion', '103', 20 * MINUTE))

    // The laptop was offline: it still had the star of an hour ago.
    const late = await laptop.send(save('champion', '103', 60 * MINUTE))
    assert.deepEqual(late.refused, [])
    assert.deepEqual(ids(late), ['champion:81'])
    // It was starred again there after the removal: that stands.
    const again = await laptop.send(save('champion', '103', 5 * MINUTE))
    assert.deepEqual(ids(again), ['champion:103', 'champion:81'])
    // And a removal older than that star comes too late.
    const old = await desk.send(unsave('champion', '103', 10 * MINUTE))
    assert.deepEqual(ids(old), ['champion:103', 'champion:81'])
    // The same change sent twice (its answer was lost) is done once.
    await desk.send(unsave('champion', '81', 1 * MINUTE))
    const twice = await desk.send(unsave('champion', '81', 1 * MINUTE))
    assert.deepEqual(ids(twice), ['champion:103'])
  })

  test('the site’s stars and the app’s are the same list', async ({ client: http, assert }) => {
    const [me, briar] = [await accounts.person(), await accounts.person('Briar')]
    const desk = await computer(http, me)
    const id = await clip(briar)
    const [recent] = await matchRepository.getRecent({ since: 0, queueIds: [420], limit: 1 })
    assert.exists(recent, 'the shared ClickHouse holds a ranked game')
    const side = recent.participants[3]
    const rev = await desk.rev()
    await site(http, me).put(`/api/saved/clip/${id}`)
    await site(http, me).put(`/api/saved/match/${recent.matchId}`).json({ puuid: side.puuid })
    assert.notEqual(await desk.rev(), rev)

    // A match saved on the site draws from that player's side.
    const read = await desk.read()
    assert.sameMembers(ids(read), [`clip:${id}`, `match:${recent.matchId}`])
    const match = read.favorites.find((f: { kind: string }) => f.kind === 'match')
    assert.equal(match.puuid, side.puuid)
    assert.equal(match.game.championId, side.championId)
    assert.equal(match.game.kills, side.kills)

    // The kinds only the app draws leave the site's page, counts and stars as they were.
    const more = await desk.send(save('champion', '103'), unsave('clip', id))
    assert.deepEqual(more.removedClips, [id])
    const html = await site(http, me).get('/account')
    const page = pageProps(html.text())
    assert.deepEqual(page.saved.counts, { clips: 0, matches: 1 })
    assert.equal(page.saved.matches[0].puuid, side.puuid)
    assert.equal(page.account.counts.saved, 1)
    // Let go on the site: gone from the app, and an older star does not bring it back.
    await site(http, me).delete(`/api/saved/match/${recent.matchId}`)
    const back = await desk.send(save('match', recent.matchId, 60 * MINUTE, { game: game() }))
    assert.deepEqual(ids(back), ['champion:103'])
    // Kept again on the site: it is back.
    await site(http, me).put(`/api/saved/match/${recent.matchId}`)
    assert.include(ids(await desk.read()), `match:${recent.matchId}`)
  })

  test('an older app’s saves and removals count as they always did', async ({
    client: http,
    assert,
  }) => {
    const me = await accounts.person()
    const [old, desk] = [await computer(http, me), await computer(http, me)]
    const id = await clip(me)
    const change = (op: string) =>
      old.app.post('/api/desktop/account/changes', { ops: [{ op, kind: 'clip', id }] })
    const kept = await change('save')
    kept.assertStatus(200)
    assert.deepEqual(ids(await desk.read()), [`clip:${id}`])
    const letGo = await change('unsave')
    letGo.assertStatus(200)
    assert.deepEqual(ids(await desk.read()), [])
    assert.deepEqual(ids(await desk.send(save('clip', id, 60 * MINUTE))), [])
    // The kinds it does not know are still refused there.
    const refused = await old.app.post('/api/desktop/account/changes', {
      ops: [{ op: 'save', kind: 'champion', id: '103' }],
    })
    refused.assertStatus(422)
  })

  test('one refused change holds back none of the others', async ({ client: http, assert }) => {
    const [me, briar] = [await accounts.person(), await accounts.person('Briar')]
    const desk = await computer(http, me)
    const hidden = await clip(briar, 'private')
    const answer = await desk.send(
      save('clip', hidden),
      save('champion', '103'),
      save('clip', '/Users/someone/clip.mp4'),
      save('match', 'EUW1_1'),
      save('champion', '81')
    )
    assert.sameMembers(ids(answer), ['champion:103', 'champion:81'])
    assert.deepEqual(
      answer.refused.map((r: { kind: string; code: string }) => [r.kind, r.code]),
      [
        ['clip', 'E_ACCOUNT_NOT_FOUND'],
        ['clip', 'E_ACCOUNT_INVALID'],
        ['match', 'E_ACCOUNT_NOT_FOUND'],
      ]
    )
    const many = await desk.app.post(PATH, {
      user: me.id,
      ops: Array.from({ length: 101 }, () => save('champion', '1')),
    })
    many.assertStatus(422)
    const none = await desk.app.post(PATH, { user: me.id })
    none.assertStatus(422)
  })

  test('a full account refuses the next one and keeps the rest', async ({
    client: http,
    assert,
  }) => {
    const me = await accounts.person()
    const desk = await computer(http, me)
    await db.table('invade_favorite').multiInsert(
      Array.from({ length: 999 }, (_, i) => ({
        user_id: me.id,
        kind: 'champion',
        target_id: String(i + 1000),
        label: 'x',
        created_at: new Date(Date.now() - 86_400_000),
      }))
    )
    const answer = await desk.send(save('champion', '1'), save('champion', '2'))
    assert.deepEqual(answer.refused, [
      { op: 'save', kind: 'champion', id: '2', code: 'E_ACCOUNT_LIMIT' },
    ])
    assert.lengthOf(answer.favorites, 1000)
    // One let go makes room, in the same request too.
    const room = await desk.send(unsave('champion', '1000'), save('champion', '2'))
    assert.deepEqual(room.refused, [])
    assert.include(ids(room), 'champion:2')
  })

  test('an app never writes to another account than the one it means', async ({
    client: http,
    assert,
  }) => {
    const [me, briar] = [await accounts.person(), await accounts.person('Briar')]
    const desk = await computer(http, briar)
    const wrong = await desk.app.post(PATH, { user: me.id, ops: [save('champion', '103')] })
    wrong.assertStatus(409)
    assert.equal(wrong.body().error?.code ?? wrong.body().code, 'E_ACCOUNT_CHANGED')
    assert.deepEqual(ids(await desk.read()), [])

    const { app } = await accounts.connected(http, me)
    await app.delete('/api/desktop/account')
    const out = await app.post(PATH, { user: me.id, ops: [save('champion', '103')] })
    out.assertStatus(403)
    const read = await app.get(PATH)
    read.assertStatus(403)
  })

  test('a raw PUUID is mapped through its alias', async ({ client: http, assert }) => {
    const me = await accounts.person()
    const desk = await computer(http, me)
    const player = await seed.player()
    const [raw, unknown] = [randomUUID(), randomUUID()]
    await db.table('riot_puuid_alias').insert({
      raw_puuid: raw,
      puuid: player.puuid,
      game_name: player.game_name,
      tag_line: player.tag_line,
      status: 'verified',
    })
    seed.raws.push(raw)
    const answer = await desk.send(
      save('match', 'EUW1_1', MINUTE, { player: raw, game: game() }),
      save('match', 'EUW1_2', 2 * MINUTE, { player: unknown, game: game() })
    )
    assert.deepEqual(
      answer.favorites.map((f: { puuid: string; player: string }) => [f.puuid, f.player]),
      [
        [player.puuid, raw],
        [null, unknown],
      ]
    )
  })

  test('the account goes with its favorites', async ({ client: http, assert }) => {
    const me = await accounts.person()
    const desk = await computer(http, me)
    await desk.send(save('champion', '103'), save('match', 'EUW1_1', 0, { game: game() }))
    await desk.send(unsave('champion', '81'))
    const gone = await site(http, me).delete('/api/account').json({ confirm: 'delete' })
    gone.assertStatus(204)
    for (const table of ['invade_favorite', 'invade_favorite_removed', 'invade_saved']) {
      assert.lengthOf(await db.from(table).where('user_id', me.id), 0)
    }
  })
})
