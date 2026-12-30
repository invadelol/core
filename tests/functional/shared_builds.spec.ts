import { test } from '@japa/runner'
import sharp from 'sharp'
import riotAssets from '#services/riot/assets'
import { pageProps } from '#tests/fixtures/accounts'

const PAGE = '/desktop/build/1/ahri/mid/1056,2003-3020-3118,4646,3089-3157,3102-3135'
/** Electrocute, Inspiration second, as the app writes `r=`. */
const RUNES = '8100,8112,8139,8140,8135,8300,8304,8347,5008,5008,5011'
const TREES = {
  styles: {
    8100: {
      name: 'Domination',
      rows: [
        [8112, 8128, 9923],
        [8126, 8139, 8143],
        [8137, 8140, 8141],
        [8135, 8105, 8106],
      ],
    },
    8300: {
      name: 'Inspiration',
      rows: [
        [8351, 8360, 8369],
        [8306, 8304, 8321],
        [8313, 8352, 8345],
        [8347, 8410, 8316],
      ],
    },
  },
  shards: [
    [5008, 5005, 5007],
    [5008, 5010, 5001],
    [5011, 5013, 5001],
  ],
}

test.group('Shared builds', (group) => {
  const { get, names, championKeys, runeTrees } = riotAssets
  group.each.setup(async () => {
    const art = await sharp({
      create: { width: 1280, height: 720, channels: 3, background: '#335' },
    })
      .jpeg()
      .toBuffer()
    const icon = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#a85' } })
      .png()
      .toBuffer()
    riotAssets.championKeys = async () => ({ ahri: '103', jinx: '222' })
    riotAssets.names = (async (kind: string) =>
      kind === 'champion'
        ? { 103: 'Ahri', 222: 'Jinx' }
        : kind === 'spell'
          ? { 4: 'Flash', 14: 'Ignite' }
          : Object.fromEntries(
              [1056, 2003, 3020, 3118, 4646, 3089, 3157, 3102, 3135].map((id) => [id, `Item ${id}`])
            )) as typeof names
    riotAssets.runeTrees = async () => TREES
    riotAssets.get = (async (kind: string) => ({
      body: kind === 'item' ? icon : art,
      contentType: kind === 'item' ? 'image/png' : 'image/jpeg',
      placeholder: false,
      pinned: false,
    })) as typeof get
  })
  group.each.teardown(() => {
    Object.assign(riotAssets, { get, names, championKeys, runeTrees })
  })

  test('the page carries the link preview, the name escaped', async ({ client, assert }) => {
    const name = 'Burst </title><b>x</b> & "q"'
    const response = await client.get(`${PAGE}?n=${encodeURIComponent(name)}`)
    response.assertStatus(200)
    const html = response.text()
    assert.include(html, 'property="og:image" content="https://invade.lol/og/build/1/ahri/mid/')
    assert.include(html, 'name="twitter:card" content="summary_large_image"')
    assert.include(
      html,
      'content="Burst &lt;/title&gt;&lt;b&gt;x&lt;/b&gt; &amp; &quot;q&quot;: Ahri build"'
    )
    assert.include(html, '<title inertia>Burst ‹/title›‹b›x‹/b›')
    assert.notInclude(html, '<b>x</b>')
    assert.notInclude(html, 'Burst </title>')
  })

  test('a name with a plain comma shows whole, encoded or not', async ({ client, assert }) => {
    for (const query of ['n=Kraken,Dusk', 'n=Kraken%2CDusk']) {
      const response = await client.get(`${PAGE}?${query}&d=4,14`)
      response.assertStatus(200)
      const { build, link } = pageProps(response.text())
      assert.equal(build.name, 'Kraken,Dusk', query)
      assert.deepEqual(build.spells, [4, 14], query)
      assert.equal(new URL(link).searchParams.get('n'), 'Kraken,Dusk', query)
      assert.include(response.text(), '<title inertia>Kraken,Dusk', query)
    }
  })

  test('the picture is a cached JPEG', async ({ client, assert }) => {
    const image = PAGE.replace('/desktop/build', '/og/build') + '.jpg?n=Burst&v=1'
    const response = await client.get(image)
    response.assertStatus(200)
    response.assertHeader('content-type', 'image/jpeg')
    assert.include(response.header('cache-control'), 'max-age=604800')
  })

  test('a version 2 link opens, its picture too', async ({ client, assert }) => {
    const v2 =
      '/desktop/build/2/ahri/mid/s1056,2003.1056-b3020-c3118,4646-l3089-l3157,3102-o3135-mQWE'
    const page = await client.get(`${v2}?n=Burst`)
    page.assertStatus(200)
    assert.include(
      page.text(),
      'property="og:image" content="https://invade.lol/og/build/2/ahri/mid/'
    )
    const image = await client.get(v2.replace('/desktop/build', '/og/build') + '.jpg?n=Burst')
    image.assertStatus(200)
    image.assertHeader('content-type', 'image/jpeg')
  })

  test('the page shows the spells and the rune page the link carries', async ({
    client,
    assert,
  }) => {
    const response = await client.get(`${PAGE}?n=Burst&d=4%2C14&r=${RUNES.replace(/,/g, '%2C')}`)
    response.assertStatus(200)
    const { build, link } = pageProps(response.text())
    assert.deepEqual(build.spells, [4, 14])
    assert.deepEqual(build.spellNames, { 4: 'Flash', 14: 'Ignite' })
    assert.deepEqual(build.runes, RUNES.split(',').map(Number))
    assert.deepEqual(Object.keys(build.runeTrees), ['8100', '8300'])
    assert.equal(new URL(link).searchParams.get('r'), RUNES)
    assert.equal(new URL(link).searchParams.get('d'), '4,14')
  })

  test('unknown or broken spells and runes are left out, the build still shows', async ({
    client,
    assert,
  }) => {
    // The page with one id changed: two runes of one row, the same tree twice, a shard of another row.
    const swap = (at: number, id: string) =>
      RUNES.split(',')
        .map((old, i) => (i === at ? id : old))
        .join(',')
    for (const query of [
      `d=4,4&r=${swap(7, '8306')}`,
      `d=4&r=${swap(5, '8100')}`,
      `d=x&r=${RUNES.split(',').slice(1).join(',')}`,
      `d=4,14,1&r=${swap(8, '5011')}`,
      `d[]=4&r[]=8100`,
    ]) {
      const response = await client.get(`${PAGE}?n=Burst&${query}`)
      response.assertStatus(200)
      const { build, link } = pageProps(response.text())
      assert.isNull(build.runes, query)
      assert.isNull(build.runeTrees, query)
      assert.isNull(new URL(link).searchParams.get('r'), query)
      assert.isNull(build.spells, query)
    }
    // A spell the game data does not know is left out on its own.
    const unknown = await client.get(`${PAGE}?d=4,12&r=${RUNES}`)
    const props = pageProps(unknown.text())
    assert.isNull(props.build.spells)
    assert.deepEqual(props.build.runes, RUNES.split(',').map(Number))
  })

  test('unknown champions, items and broken links are 404', async ({ client }) => {
    for (const path of [
      '/desktop/build/1/teemo/mid/-3020-3118',
      '/desktop/build/1/ahri/mid/-3020-9999',
      '/desktop/build/1/ahri/feeder/-3020-3118',
      '/desktop/build/2/ahri/mid/-3020-3118',
      '/og/build/1/ahri/mid/-3020-9999.jpg',
      '/og/build/1/ahri/mid/-3020-3118.png',
      '/og/build/1/ahri/mid/-3020-31%3C18.jpg',
    ]) {
      const response = await client.get(path)
      response.assertStatus(404)
    }
  })
})
