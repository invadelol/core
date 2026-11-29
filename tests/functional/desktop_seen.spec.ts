import { test } from '@japa/runner'
import { randomUUID } from 'node:crypto'
import { DateTime } from 'luxon'
import db from '@adonisjs/lucid/services/db'
import rateLimiter from '#services/desktop/rate_limiter'
import { deviceDay } from '#services/desktop/device_service'
import { DesktopSeed } from '#tests/fixtures/desktop_db'
import { desktopClient } from '#tests/fixtures/desktop_http'

const PATH = '/api/desktop/devices/me/seen'

/** The days a device was seen, oldest first. */
function days(deviceId: string) {
  return db
    .from('desktop_device_day')
    .where('device_id', deviceId)
    .select(db.raw('day::text AS day'), 'app', 'os')
    .orderBy('day')
}

/**
 * `POST /api/desktop/devices/me/seen` end to end (docs/desktop-sync.md §2.7):
 * the daily ping keeps the device's version and system current, and every
 * signed request leaves one row per device per day.
 */
test.group('Desktop daily ping API', (group) => {
  group.tap((t) => t.tags(['@desktop']))
  const prefix = rateLimiter.prefix
  let seed: DesktopSeed

  group.each.setup(() => {
    seed = new DesktopSeed()
    rateLimiter.prefix = `desktop:rl:test:${randomUUID()}:`
  })
  group.each.teardown(async () => {
    rateLimiter.prefix = prefix
    await seed.cleanup()
  })

  test('the ping keeps the version the app runs, one row a day', async ({
    client: http,
    assert,
  }) => {
    const credentials = await seed.device()
    const id = credentials.device.id
    const today = deviceDay()
    assert.deepEqual(await days(id), [{ day: today, app: '0.2.7', os: 'macos' }], 'registered')

    const client = desktopClient(http, credentials)
    const response = await client.post(PATH, { app: '0.3.9', os: 'windows', puuid: 'ignored' })
    response.assertStatus(204)
    const device = await db.from('desktop_device').where('id', id).first()
    assert.deepInclude(device, { app: '0.3.9', os: 'windows' })
    assert.isNotNull(device.last_seen_at)
    assert.deepEqual(await days(id), [{ day: today, app: '0.3.9', os: 'windows' }])
    const again = await client.post(PATH, { app: '0.3.9', os: 'windows' })
    again.assertStatus(204)
    assert.lengthOf(await days(id), 1, 'one row per device per day')
  })

  test('earlier days stay as they were', async ({ client: http, assert }) => {
    const credentials = await seed.device()
    const id = credentials.device.id
    const yesterday = DateTime.now().setZone('Europe/Paris').minus({ days: 1 }).toISODate()!
    await db
      .table('desktop_device_day')
      .insert({ device_id: id, day: yesterday, app: '0.3.8', os: 'macos' })

    const response = await desktopClient(http, credentials).post(PATH, {
      app: '0.3.9',
      os: 'macos',
    })
    response.assertStatus(204)
    assert.deepEqual(await days(id), [
      { day: yesterday, app: '0.3.8', os: 'macos' },
      { day: deviceDay(), app: '0.3.9', os: 'macos' },
    ])
  })

  test('any signed request counts the device that day', async ({ client: http, assert }) => {
    const credentials = await seed.device()
    const id = credentials.device.id
    const marker = `test ${randomUUID()}`
    // Seen two minutes ago, before the day table existed.
    await db.from('desktop_device_day').where('device_id', id).delete()
    await db
      .from('desktop_device')
      .where('id', id)
      .update({ last_seen_at: DateTime.now().minus({ minutes: 2 }).toJSDate() })

    const response = await desktopClient(http, credentials).post('/api/desktop/crashes', {
      reports: [
        {
          kind: 'panic',
          process: 'core',
          app: '0.2.7',
          os: 'macos',
          message: marker,
          at: Date.now() - 60_000,
        },
      ],
    })
    response.assertStatus(202)
    assert.deepEqual(await days(id), [{ day: deviceDay(), app: '0.2.7', os: 'macos' }])
    await db.from('desktop_crash_report').where('message', marker).delete()
  })

  test('only a signed request from a known device gets in', async ({ client: http, assert }) => {
    const unsigned = await http.post(PATH).json({ app: '0.3.9', os: 'windows' })
    unsigned.assertStatus(401)
    assert.equal(unsigned.body().errors[0].code, 'E_DEVICE_UNAUTHORIZED')
  })

  test('anything but a version and a known system is refused', async ({ client: http, assert }) => {
    const credentials = await seed.device()
    const client = desktopClient(http, credentials)
    for (const body of [
      {},
      { app: '0.3.9', os: 'linux' },
      { app: '0.3.9 (beta)', os: 'windows' },
      { app: '1'.repeat(33), os: 'windows' },
    ]) {
      const response = await client.post(PATH, body)
      response.assertStatus(422)
      assert.equal(response.body().errors[0].code, 'E_VALIDATION_ERROR')
    }
    const device = await db.from('desktop_device').where('id', credentials.device.id).first()
    assert.deepInclude(device, { app: '0.2.7', os: 'macos' })
  })

  test('a device pings 10 times an hour at most', async ({ client: http, assert }) => {
    const credentials = await seed.device()
    const client = desktopClient(http, credentials)
    for (let i = 0; i < 10; i++) {
      const response = await client.post(PATH, { app: '0.3.9', os: 'windows' })
      response.assertStatus(204)
    }
    const limited = await client.post(PATH, { app: '0.3.9', os: 'windows' })
    limited.assertStatus(429)
    assert.equal(limited.body().errors[0].code, 'E_RATE_LIMITED')
  })
})
