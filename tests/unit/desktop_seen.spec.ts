import { test } from '@japa/runner'
import { DateTime } from 'luxon'
import { deviceDay } from '#services/desktop/device_service'
import { seenValidator } from '#validators/desktop'

const at = (iso: string) => DateTime.fromISO(iso, { zone: 'utc' })

test.group('Desktop daily ping (§2.7)', (group) => {
  group.tap((t) => t.tags(['@desktop']))

  test('a device counts for the day in Paris', ({ assert }) => {
    // Winter (UTC+1): midnight in Paris is 23:00 UTC.
    assert.equal(deviceDay(at('2026-11-29T22:59:59Z')), '2026-11-29')
    assert.equal(deviceDay(at('2026-11-29T23:00:00Z')), '2026-11-30')
    // Summer (UTC+2): midnight in Paris is 22:00 UTC.
    assert.equal(deviceDay(at('2026-07-14T21:59:59Z')), '2026-07-14')
    assert.equal(deviceDay(at('2026-07-14T22:00:00Z')), '2026-07-15')
    // The night the clocks go forward (29 March 2026) still starts at 23:00 UTC.
    assert.equal(deviceDay(at('2026-03-28T23:00:00Z')), '2026-03-29')
    assert.equal(deviceDay(at('2026-03-29T21:59:59Z')), '2026-03-29')
    // The zone of the time given does not matter, only the instant.
    assert.equal(
      deviceDay(DateTime.fromISO('2026-11-30T08:00:00', { zone: 'Asia/Seoul' })),
      '2026-11-30'
    )
  })

  test('the ping takes a version and a system, and nothing else', async ({ assert }) => {
    assert.deepEqual(await seenValidator.validate({ app: '0.3.9', os: 'windows' }), {
      app: '0.3.9',
      os: 'windows',
    })
    assert.deepEqual(await seenValidator.validate({ app: ' 0.3.5-beta.1 ', os: 'macos' }), {
      app: '0.3.5-beta.1',
      os: 'macos',
    })
    // Anything else in the body is dropped, never stored.
    const extra = await seenValidator.validate({
      app: '0.3.9',
      os: 'windows',
      puuid: '5c8a7c0e-7f1d-5b8e-9a43-0d1e2f3a4b03',
      gameName: 'Someone',
    })
    assert.deepEqual(extra, { app: '0.3.9', os: 'windows' })
  })

  test('the ping refuses an unknown system or a version that is not one', async ({ assert }) => {
    for (const body of [
      {},
      { app: '0.3.9' },
      { os: 'windows' },
      { app: '0.3.9', os: 'linux' },
      { app: '0.3.9', os: 'Windows 11' },
      { app: '', os: 'windows' },
      { app: '0.3.9 (beta)', os: 'windows' },
      { app: '1'.repeat(33), os: 'windows' },
      { app: 39, os: 'windows' },
    ]) {
      await assert.rejects(() => seenValidator.validate(body))
    }
  })
})
