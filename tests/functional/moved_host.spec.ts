import { test } from '@japa/runner'
import { accountOrigin } from '#services/accounts/session_service'
import { DesktopSeed } from '#tests/fixtures/desktop_db'
import { desktopClient } from '#tests/fixtures/desktop_http'

/**
 * The preview's old address (`pp.invade.lol`): a browser visit goes to the new one, the desktop
 * builds that only know the old one are answered there. The host is given as the proxy gives it.
 */
test.group('The preview’s old address', (group) => {
  const OLD = 'pp.invade.lol'
  let seed: DesktopSeed
  group.each.setup(() => {
    seed = new DesktopSeed()
  })
  group.each.teardown(() => seed.cleanup())

  test('a page opened in a browser lands on the same page of the new address', async ({
    client: http,
    assert,
  }) => {
    for (const host of [OLD, `www.${OLD}`, 'www.nightly.invade.lol']) {
      for (const path of ['/signin?next=%2Faccount', '/privacy', '/account/link/abc?x=a%20b']) {
        const response = await http
          .get(path)
          .headers({
            'x-forwarded-host': host,
            'sec-fetch-dest': 'document',
            'sec-fetch-mode': 'navigate',
          })
          .redirects(0)
        response.assertStatus(302)
        assert.equal(response.header('location'), `${accountOrigin()}${path}`)
        assert.equal(response.header('cache-control'), 'no-store')
      }
    }
  })

  test('a tab left open follows at its next page', async ({ client: http, assert }) => {
    const response = await http
      .get('/privacy')
      .headers({ 'x-forwarded-host': OLD, 'x-inertia': 'true', 'sec-fetch-mode': 'cors' })
    response.assertStatus(409)
    assert.equal(response.header('x-inertia-location'), `${accountOrigin()}/privacy`)
  })

  test('the desktop app is answered: pages as JSON, pictures, API', async ({
    client: http,
    assert,
  }) => {
    // The app's own HTTP client sends no `Sec-Fetch-*`, and reads the page out of a 409 too.
    const page = await http.get('/privacy').headers({
      'x-forwarded-host': OLD,
      'x-inertia': 'true',
      'x-requested-with': 'XMLHttpRequest',
    })
    assert.notInclude(page.header('x-inertia-location') ?? '', accountOrigin())
    assert.include(page.text(), '"component"')

    // Its webview loads pictures itself: only a page is ever sent elsewhere.
    const picture = await http
      .get('/cdn/none')
      .headers({ 'x-forwarded-host': OLD, 'sec-fetch-dest': 'image', 'sec-fetch-mode': 'no-cors' })
      .redirects(0)
    assert.notEqual(picture.status(), 302)
  })

  test('links in the API’s answers start with the address that was asked', async ({
    client: http,
    assert,
  }) => {
    const { token, secret } = await seed.device()
    const link = (host?: string) => {
      const request = desktopClient(http, { token, secret }).post('/api/desktop/account/pair', {})
      return host ? request.header('x-forwarded-host', host) : request
    }
    const old = await link(OLD)
    old.assertStatus(201)
    assert.match(old.body().url, /^https:\/\/pp\.invade\.lol\/account\/link\/[\w-]{32}$/)

    const now = await link()
    assert.isTrue(now.body().url.startsWith(`${accountOrigin()}/account/link/`))
  })

  test('the new address is served as usual', async ({ client: http }) => {
    const response = await http
      .get('/privacy')
      .headers({ 'x-forwarded-host': 'nightly.invade.lol', 'sec-fetch-dest': 'document' })
      .redirects(0)
    response.assertStatus(200)
  })
})
