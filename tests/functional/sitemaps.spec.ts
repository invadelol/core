import { test } from '@japa/runner'
import { sitemapPlayers, SITEMAP_PAGE_SIZE } from '#services/sitemap'
import { SHOW_RUNES } from '../../inertia/lib/features.js'

test.group('Player sitemap', (group) => {
  const count = sitemapPlayers.count
  const page = sitemapPlayers.page
  group.each.teardown(() => {
    sitemapPlayers.count = count
    sitemapPlayers.page = page
  })

  test('lists canonical player URLs with encoded names and XML-safe text', async ({ client }) => {
    sitemapPlayers.count = async () => 3
    sitemapPlayers.page = async () => [
      { game_name: 'Mirelight', tag_line: '727' },
      { game_name: 'Sable Fox', tag_line: 'SLY' },
      { game_name: "A&B's 玩家", tag_line: 'EUW' },
    ]
    const response = await client.get('/sitemap.xml?page=1')
    response.assertStatus(200)
    response.assertHeader('content-type', 'application/xml; charset=utf-8')
    response.assertHeader('cache-control', 'public, max-age=300')
    response.assertTextIncludes('<loc>https://invade.lol/Mirelight-727</loc>')
    response.assertTextIncludes('<loc>https://invade.lol/Sable%20Fox-SLY</loc>')
    response.assertTextIncludes('A%26B&apos;s%20%E7%8E%A9%E5%AE%B6-EUW')
  })

  test('the index lists the site sections and every page of players', async ({ client }) => {
    sitemapPlayers.count = async () => 3
    const index = await client.get('/sitemap.xml')
    index.assertStatus(200)
    index.assertTextIncludes('<sitemapindex')
    for (const section of ['pages', 'champions', 'pros', 'teams']) {
      index.assertTextIncludes(`https://invade.lol/sitemap.xml?section=${section}`)
    }
    index.assertTextIncludes('https://invade.lol/sitemap.xml?page=1')
  })

  test('the site section lists the champion, stats and pro pages', async ({ client, assert }) => {
    const response = await client.get('/sitemap.xml?section=pages')
    response.assertStatus(200)
    for (const path of [
      '/tier-list?role=mid',
      '/tier-list/items',
      '/tier-list/duos',
      '/tier-list/duos?lane=jungle-support',
      '/stats',
      '/stats/gold-lead-10',
      '/stats/kda',
      '/leaderboards/pros',
      '/leaderboards/pros?league=all',
      '/league/lec',
    ]) {
      response.assertTextIncludes(`<loc>https://invade.lol${path.replace('&', '&amp;')}</loc>`)
    }
    // The pros' page is the pro ladder.
    assert.notInclude(response.text(), '<loc>https://invade.lol/pros</loc>')
    // The old champion directory leads to the tier list.
    assert.notInclude(response.text(), '<loc>https://invade.lol/champions</loc>')
    // A page put away is not listed.
    if (!SHOW_RUNES)
      assert.notInclude(response.text(), '<loc>https://invade.lol/tier-list/runes</loc>')
    // The old explorer views moved to the studio's pages.
    assert.notInclude(response.text(), '/stats?view=')
    const unknown = await client.get('/sitemap.xml?section=nope')
    unknown.assertStatus(404)
  })

  test('large directories use an index and expose the final page', async ({ client, assert }) => {
    sitemapPlayers.count = async () => SITEMAP_PAGE_SIZE + 1
    sitemapPlayers.page = async (number) => {
      assert.equal(number, 2)
      return [{ game_name: 'Last', tag_line: 'EUW' }]
    }
    const index = await client.get('/sitemap.xml')
    index.assertStatus(200)
    index.assertTextIncludes('<sitemapindex')
    index.assertTextIncludes('https://invade.lol/sitemap.xml?page=2')
    const last = await client.get('/sitemap.xml?page=2')
    last.assertStatus(200)
    last.assertTextIncludes('<loc>https://invade.lol/Last-EUW</loc>')
    for (const invalid of ['0', '-1', '1.5', 'abc', '3', '9007199254740992']) {
      const response = await client.get(`/sitemap.xml?page=${invalid}`)
      response.assertStatus(404)
    }
  })

  test('an empty database still includes the homepage', async ({ client }) => {
    sitemapPlayers.count = async () => 0
    sitemapPlayers.page = async () => []
    const response = await client.get('/sitemap.xml?page=1')
    response.assertStatus(200)
    response.assertTextIncludes('<loc>https://invade.lol/</loc>')
  })

  test('robots advertises the public sitemap', async ({ client }) => {
    const response = await client.get('/robots.txt')
    response.assertStatus(200)
    response.assertTextIncludes('Sitemap: https://invade.lol/sitemap.xml')
    // AI answer engines are named, with the same rules as everyone.
    response.assertTextIncludes('User-agent: OAI-SearchBot')
    response.assertTextIncludes('User-agent: PerplexityBot')
    response.assertTextIncludes('Disallow: /api/')
    // A crawler never reads a robots.txt older than an hour.
    response.assertHeader('cache-control', 'public, max-age=3600')
  })

  test('llms.txt describes the site for language models', async ({ client }) => {
    const response = await client.get('/llms.txt')
    response.assertStatus(200)
    response.assertHeader('content-type', 'text/plain; charset=utf-8')
    response.assertHeader('cache-control', 'public, max-age=3600')
    response.assertTextIncludes('# invade.lol')
    response.assertTextIncludes('(https://invade.lol/stats/game-length)')
    response.assertTextIncludes('(https://invade.lol/app)')
  })

  test('the app pages carry the day of the release that changed them', async ({
    client,
    assert,
  }) => {
    const response = await client.get('/sitemap.xml?section=pages')
    response.assertStatus(200)
    const app = /<loc>https:\/\/invade\.lol\/app<\/loc>(<lastmod>[^<]*<\/lastmod>)?/.exec(
      response.text()
    )
    assert.isNotNull(app)
    // The contact page does not change daily, so it says nothing rather than today.
    response.assertTextIncludes('<url><loc>https://invade.lol/contact</loc></url>')
  })
})
