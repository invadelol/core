import { test } from '@japa/runner'
import {
  DRAFT_ROUTES,
  DraftService,
  draftBase,
  type DraftConfig,
} from '#services/desktop/draft_service'

type Call = { url: string; method: string; headers: Record<string, string>; body: string | null }

const CONFIG: DraftConfig = {
  url: 'https://draft.test',
  token: 'k-1',
  enabled: true,
  timeoutMs: 1000,
  cacheSeconds: 600,
}

/** A draft server that answers with `answer` and remembers what it was asked. */
function server(answer: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = []
  const send = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const call: Call = {
      url: String(input),
      method: init?.method ?? 'GET',
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === 'string' ? init.body : null,
    }
    calls.push(call)
    return answer(call)
  }) as typeof fetch
  return { calls, send }
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

/** The desktop app's draft advice goes through core, which adds the draft server's key. */
test.group('Draft advice', () => {
  test('a call goes to the draft server with the key, and its answer comes back as it is', async ({
    assert,
  }) => {
    const advice = { candidats: [{ champion_id: 96, nom: "Kog'Maw", victoire: 52 }] }
    const { calls, send } = server(() => json(200, advice))
    const draft = new DraftService(() => CONFIG, send)
    const body = { draft: { camp: 'blue', role: 'bottom' }, rapide: true }

    const reply = await draft.forward('POST', DRAFT_ROUTES.advice, { body })

    assert.deepEqual(reply, { ok: true, status: 200, body: advice })
    assert.lengthOf(calls, 1)
    assert.equal(calls[0].url, 'https://draft.test/api/conseil')
    assert.equal(calls[0].method, 'POST')
    assert.equal(calls[0].headers.Authorization, 'Bearer k-1')
    assert.deepEqual(JSON.parse(calls[0].body!), body)
  })

  test('a lane goes to its own route, body and answer untouched', async ({ assert }) => {
    const lane = { lane: 'top', niveaux: [{ niveau: 1, note: 34, or: -9 }] }
    const { calls, send } = server(() => json(200, lane))
    const body = { role: 'top', allies: { top: 10 }, adversaires: { top: 58 } }

    const reply = await new DraftService(() => CONFIG, send).forward('POST', DRAFT_ROUTES.lane, {
      body,
    })

    assert.deepEqual(reply, { ok: true, status: 200, body: lane })
    assert.equal(calls[0].url, 'https://draft.test/api/lane')
    assert.deepEqual(JSON.parse(calls[0].body!), body)
  })

  test('the champions to learn go to their own route, body and answer untouched', async ({
    assert,
  }) => {
    const learn = { role: 'middle', pret: true, champions: [{ champion_id: 910, gain: 1.6 }] }
    const { calls, send } = server(() => json(200, learn))
    const body = { role: 'middle', joueur: { riot_id: 'Name#TAG', plateforme: 'EUW1' } }

    const reply = await new DraftService(() => CONFIG, send).forward('POST', DRAFT_ROUTES.learn, {
      body,
    })

    assert.deepEqual(reply, { ok: true, status: 200, body: learn })
    assert.equal(calls[0].url, 'https://draft.test/api/apprendre')
    assert.deepEqual(JSON.parse(calls[0].body!), body)
  })

  test('a draft server without a route yet is a refusal the app can read', async ({ assert }) => {
    const old = server(() => json(404, { erreur: 'route inconnue : POST /api/apprendre' }))

    assert.deepInclude(
      await new DraftService(() => CONFIG, old.send).forward('POST', DRAFT_ROUTES.learn, {
        body: {},
      }),
      { ok: false, status: 404, code: 'E_DRAFT_REFUSED' }
    )
  })

  test('a Riot ID goes in the query, encoded', async ({ assert }) => {
    const { calls, send } = server(() => json(202, { pret: false, en_cours: true }))
    const draft = new DraftService(() => CONFIG, send)

    const reply = await draft.forward('GET', DRAFT_ROUTES.player, {
      query: { riot_id: 'Hide on bush#KR1', plateforme: 'KR' },
    })

    assert.isTrue(reply.ok)
    assert.equal(reply.status, 202)
    assert.equal(
      calls[0].url,
      'https://draft.test/api/joueur?riot_id=Hide+on+bush%23KR1&plateforme=KR'
    )
    assert.isNull(calls[0].body)
  })

  test('without an address, or switched off, nothing is asked', async ({ assert }) => {
    const { calls, send } = server(() => json(200, {}))
    for (const config of [
      { ...CONFIG, url: null, enabled: false },
      { ...CONFIG, enabled: false },
    ]) {
      const draft = new DraftService(() => config, send)
      const reply = await draft.health()
      assert.deepInclude(reply, { ok: false, status: 503, code: 'E_DRAFT_OFF' })
      assert.isFalse(draft.enabled())
    }
    assert.lengthOf(calls, 0)
  })

  test('a server without a key is asked without one', async ({ assert }) => {
    const { calls, send } = server(() => json(200, { pret: true }))
    await new DraftService(() => ({ ...CONFIG, token: null }), send).health()
    assert.notProperty(calls[0].headers, 'Authorization')
  })

  test('a refused key is an outage for the app, never a 401', async ({ assert }) => {
    const { send } = server(() => json(401, { erreur: "clé d'API absente ou refusée" }))
    const reply = await new DraftService(() => CONFIG, send).forward('GET', DRAFT_ROUTES.champions)
    assert.deepInclude(reply, { ok: false, status: 503, code: 'E_DRAFT_UNAVAILABLE' })
    assert.notInclude(JSON.stringify(reply), 'clé')
  })

  test("the draft server's own refusal keeps its message", async ({ assert }) => {
    const { send } = server((call) =>
      call.url.includes('/api/joueur')
        ? json(404, { erreur: 'joueur inconnu' })
        : json(400, { erreur: 'draft illisible : camp' })
    )
    const draft = new DraftService(() => CONFIG, send)
    assert.deepEqual(await draft.forward('POST', DRAFT_ROUTES.advice, { body: {} }), {
      ok: false,
      status: 400,
      code: 'E_DRAFT_REFUSED',
      message: 'draft illisible : camp',
    })
    assert.deepInclude(await draft.forward('GET', DRAFT_ROUTES.player), {
      status: 404,
      code: 'E_DRAFT_REFUSED',
      message: 'joueur inconnu',
    })
  })

  test('loading models, a failure and no answer ask the app to try again', async ({ assert }) => {
    const loading = server(() => json(503, { erreur: 'modèles en chargement' }))
    assert.deepEqual(await new DraftService(() => CONFIG, loading.send).health(), {
      ok: false,
      status: 503,
      code: 'E_DRAFT_UNAVAILABLE',
      message: 'modèles en chargement',
      retryAfter: 5,
    })

    const broken = server(() => new Response('<html>bad gateway</html>', { status: 500 }))
    assert.deepInclude(
      await new DraftService(() => CONFIG, broken.send).forward('GET', DRAFT_ROUTES.settings),
      { ok: false, status: 502, code: 'E_DRAFT_UNAVAILABLE' }
    )

    const garbled = server(() => new Response('not json', { status: 200 }))
    assert.deepInclude(
      await new DraftService(() => CONFIG, garbled.send).forward('GET', DRAFT_ROUTES.settings),
      { ok: false, status: 502, code: 'E_DRAFT_UNAVAILABLE' }
    )

    const down = server(() => {
      throw new TypeError('fetch failed')
    })
    assert.deepInclude(
      await new DraftService(() => CONFIG, down.send).forward('GET', DRAFT_ROUTES.settings),
      { ok: false, status: 502, code: 'E_DRAFT_UNAVAILABLE' }
    )

    const slow = server(() => {
      throw new DOMException('The operation timed out', 'TimeoutError')
    })
    assert.deepInclude(
      await new DraftService(() => CONFIG, slow.send).forward('GET', DRAFT_ROUTES.settings),
      { ok: false, status: 504, code: 'E_DRAFT_UNAVAILABLE' }
    )
  })

  test('the champion list and the settings are asked once, a failure again', async ({ assert }) => {
    let now = 1_000_000
    let fail = true
    const { calls, send } = server(() =>
      fail ? json(503, { erreur: 'modèles en chargement' }) : json(200, { champions: [] })
    )
    const draft = new DraftService(
      () => CONFIG,
      send,
      () => now
    )

    const failed = await draft.champions()
    fail = false
    const first = await draft.champions()
    const again = await draft.champions()
    assert.deepEqual([failed.ok, first.ok, again.ok], [false, true, true])
    assert.lengthOf(calls, 2, 'the failure was not kept, the list is')

    now += CONFIG.cacheSeconds * 1000 + 1
    await draft.champions()
    assert.lengthOf(calls, 3, 'asked again once it is old')
  })

  test('the health answer is kept a few seconds, whatever it says', async ({ assert }) => {
    let now = 1_000_000
    const { calls, send } = server(() => json(503, { erreur: 'modèles en chargement' }))
    const draft = new DraftService(
      () => CONFIG,
      send,
      () => now
    )
    await draft.health()
    await draft.health()
    assert.lengthOf(calls, 1)
    now += 5001
    await draft.health()
    assert.lengthOf(calls, 2)
  })

  test('the address is http(s) without a trailing slash, anything else is none', ({ assert }) => {
    assert.equal(draftBase('https://draft.test/'), 'https://draft.test')
    assert.equal(draftBase(' https://draft.test/v5// '), 'https://draft.test/v5')
    assert.equal(draftBase('http://127.0.0.1:8080'), 'http://127.0.0.1:8080')
    assert.isNull(draftBase(''))
    assert.isNull(draftBase(undefined))
    assert.isNull(draftBase('draft.test'))
    assert.isNull(draftBase('ftp://draft.test'))
  })
})
