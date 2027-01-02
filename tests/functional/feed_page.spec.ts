import { test } from '@japa/runner'
import { randomUUID } from 'node:crypto'
import db from '@adonisjs/lucid/services/db'
import env from '#start/env'
import { writeLimiter } from '#services/profiles/browser_writes'
import { DesktopSeed } from '#tests/fixtures/desktop_db'
import { AccountSeed, pageProps, site } from '#tests/fixtures/accounts'

/**
 * The feed on the site (`/feed`): signed in only; the Friends tab with what the people followed
 * posted, the next page as JSON, a GG given and taken back, a few words posted from the page.
 */
test.group('Site feed', (group) => {
  group.tap((t) => t.tags(['@feed']))
  const prefix = writeLimiter.prefix
  let seed: DesktopSeed
  let accounts: AccountSeed

  group.each.setup(() => {
    env.set('FEED_ENABLED', true)
    seed = new DesktopSeed()
    accounts = new AccountSeed(seed)
    writeLimiter.prefix = `profile:rl:test:${randomUUID()}:`
  })
  group.each.teardown(async () => {
    env.set('FEED_ENABLED', undefined as never)
    writeLimiter.prefix = prefix
    await accounts.cleanup()
    await seed.cleanup()
  })

  test('where the feed is off, its page and routes do not exist', async ({ client: http }) => {
    env.set('FEED_ENABLED', false)
    const page = await http.get('/feed').redirects(0)
    page.assertStatus(404)
    const api = await http.get('/api/feed')
    api.assertStatus(404)
  })

  test('signed out, the page asks to sign in first', async ({ client: http, assert }) => {
    const page = await http.get('/feed').redirects(0)
    page.assertStatus(302)
    assert.equal(page.header('location'), '/signin?next=%2Ffeed')
    const api = await http.get('/api/feed')
    api.assertStatus(401)
  })

  test('the Friends tab shows what the people followed post; GG and post from the page', async ({
    client: http,
    assert,
  }) => {
    const ember = await accounts.person('Ember')
    const briar = await accounts.person('Briar')
    await db.table('invade_follow').multiInsert([
      { follower_id: ember.id, target_kind: 'user', target_id: briar.id },
      { follower_id: briar.id, target_kind: 'user', target_id: ember.id },
    ])
    const [row] = await db
      .table('invade_feed_item')
      .insert({
        author_id: briar.id,
        kind: 'post',
        facet: 'post',
        audience: 'friends',
        text: 'flex at ten?',
      })
      .returning('id')
    const id = String(row.id ?? row)

    const page = await site(http, ember).get('/feed')
    page.assertStatus(200)
    const props = pageProps(page.text())
    assert.equal(props.tab, 'friends')
    assert.deepEqual(
      props.page.items.map((i: { text: string }) => i.text),
      ['flex at ten?']
    )
    assert.equal(props.me.id, ember.id)

    const json = await site(http, ember).get('/api/feed?tab=friends&filter=posts')
    json.assertStatus(200)
    assert.lengthOf(json.body().items, 1)

    const gg = await site(http, ember).post('/api/feed/gg').json({ item: id, on: true })
    gg.assertStatus(200)
    assert.include(gg.body(), { gg: 1, mine: true })
    const back = await site(http, ember).post('/api/feed/gg').json({ item: id, on: false })
    assert.include(back.body(), { gg: 0, mine: false })
    // A GG on one's own item is refused.
    const own = await site(http, briar).post('/api/feed/gg').json({ item: id, on: true })
    own.assertStatus(422)

    const posted = await site(http, ember)
      .post('/api/feed/posts')
      .json({ text: 'sure', audience: 'friends' })
    posted.assertStatus(201)
    assert.equal(posted.body().text, 'sure')
    // From another site, nothing is written.
    const foreign = await http
      .post('/api/feed/posts')
      .withCookie('invade_session', ember.token)
      .header('Origin', 'https://evil.example')
      .json({ text: 'nope' })
    foreign.assertStatus(403)
    const recommended = await site(http, briar).get('/feed?tab=recommended')
    recommended.assertStatus(200)
  })
})
