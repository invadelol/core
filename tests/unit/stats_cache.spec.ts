import { test } from '@japa/runner'
import { StatsCache, type StatsStore } from '#services/stats_cache'

/** Redis as a map, with expiries on the given clock. */
function memoryStore(time: { now: () => number }) {
  const data = new Map<string, { value: string; until: number }>()
  const held = (key: string) => (data.get(key)?.until ?? 0) > time.now()
  const store: StatsStore & { data: typeof data } = {
    data,
    async get(key) {
      return held(key) ? data.get(key)!.value : null
    },
    async set(key, value, ttlMs, nx = false) {
      // In one step, as Redis does: two processes never both get the lock.
      if (nx && held(key)) return false
      data.set(key, { value, until: time.now() + ttlMs })
      return true
    },
    async del(key) {
      data.delete(key)
    },
  }
  return store
}

function clock(start = 1_000_000) {
  let now = start
  return { now: () => now, advance: (ms: number) => (now += ms) }
}

const MINUTE = 60_000
const HOUR = 3600_000
const settle = () => new Promise((resolve) => setTimeout(resolve, 5))

test.group('Stats cache', () => {
  test('loads once, then answers from this process', async ({ assert }) => {
    const time = clock()
    const cache = new StatsCache('t', { store: memoryStore(time), now: time.now })
    let loads = 0
    const load = async () => ++loads
    assert.equal(await cache.get('k', load), 1)
    assert.equal(await cache.get('k', load), 1)
    assert.equal(loads, 1)
  })

  test('a burst of requests for a missing answer costs one load', async ({ assert }) => {
    const time = clock()
    const cache = new StatsCache('t', { store: memoryStore(time), now: time.now })
    let loads = 0
    const load = async () => {
      loads++
      await settle()
      return 'v'
    }
    const answers = await Promise.all(Array.from({ length: 20 }, () => cache.get('k', load)))
    assert.deepEqual(new Set(answers), new Set(['v']))
    assert.equal(loads, 1)
  })

  test('another process reads the answer from the store instead of loading it', async ({
    assert,
  }) => {
    const time = clock()
    const store = memoryStore(time)
    const a = new StatsCache('t', { store, now: time.now })
    const b = new StatsCache('t', { store, now: time.now })
    await a.get('k', async () => ({ games: 3 }))
    let loaded = false
    const answer = await b.get('k', async () => {
      loaded = true
      return { games: 4 }
    })
    assert.deepEqual(answer, { games: 3 })
    assert.isFalse(loaded)
  })

  test('a stale answer is served at once while it is refreshed in the background', async ({
    assert,
  }) => {
    const time = clock()
    const cache = new StatsCache('t', {
      store: memoryStore(time),
      now: time.now,
      freshMs: 24 * HOUR,
      keepMs: 48 * HOUR,
    })
    await cache.get('k', async () => 'old')
    time.advance(25 * HOUR)
    assert.equal(await cache.get('k', async () => 'new'), 'old')
    await settle()
    assert.equal(await cache.get('k', async () => 'newer'), 'new')
  })

  test('a stale answer another process refreshed is taken from the store, not loaded', async ({
    assert,
  }) => {
    const time = clock()
    const store = memoryStore(time)
    const a = new StatsCache('t', { store, now: time.now })
    const b = new StatsCache('t', { store, now: time.now })
    await a.get('k', async () => 'old')
    await b.get('k', async () => 'unused')
    time.advance(25 * HOUR)
    await a.get('k', async () => 'new')
    await settle()

    let loads = 0
    const load = async () => `loaded ${++loads}`
    // Its own copy is still the old one: served at once, then replaced by the store's.
    assert.equal(await b.get('k', load), 'old')
    await settle()
    assert.equal(await b.get('k', load), 'new')
    assert.equal(loads, 0)
    assert.lengthOf(store.data, 1, 'the lock is released')

    // It keeps the age it has in the store: a day after `a` loaded it, it is stale here too.
    time.advance(25 * HOUR)
    assert.equal(await b.get('k', load), 'new')
    await settle()
    assert.equal(await b.get('k', load), 'loaded 1')
  })

  test('an answer stale in every process and in the store is loaded once', async ({ assert }) => {
    const time = clock()
    const store = memoryStore(time)
    const caches = [1, 2, 3].map(() => new StatsCache('t', { store, now: time.now }))
    for (const cache of caches) await cache.get('k', async () => 'old')
    time.advance(25 * HOUR)

    let loads = 0
    const load = async () => {
      loads++
      await settle()
      return 'new'
    }
    const ask = () => Promise.all(caches.map((cache) => cache.get('k', load)))
    assert.deepEqual(await ask(), ['old', 'old', 'old'])
    await new Promise((resolve) => setTimeout(resolve, 30))
    // The ones that did not load it take it from the store after their next request.
    for (const cache of caches) {
      await cache.get('k', load)
      await settle()
    }
    assert.deepEqual(await ask(), ['new', 'new', 'new'])
    assert.equal(loads, 1)
    assert.lengthOf(store.data, 1, 'the lock is released')
  })

  test('a refresh of several minutes is not started again by another process', async ({
    assert,
  }) => {
    const time = clock()
    const store = memoryStore(time)
    const a = new StatsCache('t', { store, now: time.now })
    const b = new StatsCache('t', { store, now: time.now })
    await a.get('k', async () => 'old')
    await b.get('k', async () => 'unused')
    time.advance(25 * HOUR)
    let finish!: (value: string) => void
    await a.get('k', () => new Promise<string>((resolve) => (finish = resolve)))
    await settle()

    time.advance(5 * MINUTE)
    let loaded = false
    const load = async () => {
      loaded = true
      return 'twice'
    }
    assert.equal(await b.get('k', load), 'old')
    await settle()
    assert.isFalse(loaded)

    finish('new')
    await settle()
    await b.get('k', load)
    await settle()
    assert.equal(await b.get('k', load), 'new')
    assert.isFalse(loaded)
  })

  test('an answer past keepMs is never served', async ({ assert }) => {
    const time = clock()
    const cache = new StatsCache('t', {
      store: memoryStore(time),
      now: time.now,
      freshMs: HOUR,
      keepMs: 2 * HOUR,
    })
    await cache.get('k', async () => 'old')
    time.advance(3 * HOUR)
    assert.equal(await cache.get('k', async () => 'new'), 'new')
  })

  test('a new generation starts over', async ({ assert }) => {
    const time = clock()
    let patch = '16.20'
    const cache = new StatsCache('t', {
      store: memoryStore(time),
      now: time.now,
      generation: async () => patch,
    })
    assert.equal(await cache.get('k', async () => 'a'), 'a')
    patch = '16.21'
    assert.equal(await cache.get('k', async () => 'b'), 'b')
  })

  test('a failed load is not kept, and a failed refresh keeps the stale answer', async ({
    assert,
  }) => {
    const time = clock()
    const cache = new StatsCache('t', {
      store: memoryStore(time),
      now: time.now,
      freshMs: HOUR,
      keepMs: 4 * HOUR,
    })
    await assert.rejects(() => cache.get('k', async () => Promise.reject(new Error('down'))))
    assert.equal(await cache.get('k', async () => 'v'), 'v')

    time.advance(2 * HOUR)
    assert.equal(await cache.get('k', async () => Promise.reject(new Error('down'))), 'v')
    await settle()
    assert.equal(await cache.get('k', async () => 'w'), 'v')
  })

  test('works without the store', async ({ assert }) => {
    const time = clock()
    const broken: StatsStore = {
      get: async () => Promise.reject(new Error('redis down')),
      set: async () => Promise.reject(new Error('redis down')),
      del: async () => Promise.reject(new Error('redis down')),
    }
    const cache = new StatsCache('t', { store: broken, now: time.now })
    let loads = 0
    assert.equal(await cache.get('k', async () => ++loads), 1)
    assert.equal(await cache.get('k', async () => ++loads), 1)
    // Its refresh too: neither the lock nor the store's copy can be read.
    time.advance(25 * HOUR)
    assert.equal(await cache.get('k', async () => ++loads), 1)
    await settle()
    assert.equal(await cache.get('k', async () => ++loads), 2)
  })

  test('peek never loads; fill loads once and keeps it for peek', async ({ assert }) => {
    const time = clock()
    const cache = new StatsCache('t', { store: memoryStore(time), now: time.now })
    assert.isNull(await cache.peek('k'))
    let loads = 0
    const load = async () => ++loads
    assert.equal(await cache.fill('k', load), 1)
    // A fresh answer is not loaded again.
    assert.equal(await cache.fill('k', load), 1)
    assert.deepEqual(await cache.peek('k'), { value: 1, fresh: true })
    // A day on it is stale, still served by peek; fill loads it again.
    time.advance(25 * HOUR)
    assert.deepEqual(await cache.peek('k'), { value: 1, fresh: false })
    assert.equal(await cache.fill('k', load), 2)
    assert.deepEqual(await cache.peek('k'), { value: 2, fresh: true })
    // Past two days it is gone.
    time.advance(49 * HOUR)
    assert.isNull(await cache.peek('k'))
  })
})
