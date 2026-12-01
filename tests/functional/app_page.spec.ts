import { test } from '@japa/runner'
import { desktopReleases } from '#services/desktop_release'
import { APP_FAQ } from '../../inertia/lib/app_faq.js'

test.group('Desktop app page', (group) => {
  const latest = desktopReleases.latest
  group.each.teardown(() => {
    desktopReleases.latest = latest
  })

  test('renders with the newest version and its own social card', async ({ client }) => {
    desktopReleases.latest = async () => ({ version: '0.2.2', urls: {} })
    const response = await client.get('/app')
    response.assertStatus(200)
    response.assertTextIncludes('Invade for desktop')
    response.assertTextIncludes('0.2.2')
    response.assertTextIncludes('property="og:type" content="website"')
    response.assertTextIncludes('name="twitter:site" content="@invadedotlol"')
    response.assertTextIncludes('https://invade.lol/og/app.jpg')
  })

  test('has one canonical address, its questions and their structured data', async ({
    client,
    assert,
  }) => {
    desktopReleases.latest = async () => ({ version: '0.2.2', urls: {} })
    const response = await client.get('/app')
    response.assertStatus(200)
    const html = response.text()
    assert.equal(html.split('rel="canonical"').length - 1, 1)
    const data = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map(
      (m) => JSON.parse(m[1])
    )
    const faq = data.find((d) => d['@type'] === 'FAQPage')
    assert.lengthOf(faq.mainEntity, APP_FAQ.length)
    for (const item of APP_FAQ) {
      // The page shows every question it describes.
      response.assertTextIncludes(item.q.replaceAll("'", '&#39;'))
      assert.isTrue(
        faq.mainEntity.some(
          (q: { name: string; acceptedAnswer: { text: string } }) =>
            q.name === item.q && q.acceptedAnswer.text === item.a
        )
      )
    }
    const software = data.find((d) => d['@type'] === 'SoftwareApplication')
    assert.equal(software.offers.price, '0')
    if (software.dateModified) assert.match(software.dateModified, /^\d{4}-\d{2}-\d{2}$/)
  })

  test('still renders when the release cannot be read', async ({ client }) => {
    desktopReleases.latest = async () => null
    const response = await client.get('/app')
    response.assertStatus(200)
    response.assertTextIncludes('Invade for desktop')
  })
})
