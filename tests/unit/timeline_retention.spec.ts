import { test } from '@japa/runner'
import { timelineKeepDays, timelineKept } from '#services/timeline_retention'

const DAY = 24 * 3600_000

test.group('Timeline retention', () => {
  test('unset, every timeline is kept', ({ assert }) => {
    assert.isNull(timelineKeepDays())
    assert.isTrue(timelineKept(0))
    assert.isTrue(timelineKept(Date.now() - 400 * DAY))
  })

  test('set, a game past the window is not fetched again', ({ assert }) => {
    const now = Date.UTC(2026, 11, 13)
    assert.isTrue(timelineKept(now - 29 * DAY, now, 30))
    assert.isFalse(timelineKept(now - 30 * DAY, now, 30))
    assert.isFalse(timelineKept(now - 90 * DAY, now, 30))
  })
})
