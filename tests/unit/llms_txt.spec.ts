import { test } from '@japa/runner'
import { llmsTxt } from '#services/llms_txt'
import { APP_FAQ } from '../../inertia/lib/app_faq.js'
import { STATS } from '../../inertia/lib/studio.js'

test.group('llms.txt', () => {
  test('names the current patch and version, and every statistic page', ({ assert }) => {
    const text = llmsTxt({ patch: '16.23', version: '0.3.9' })
    assert.isTrue(text.startsWith('# invade.lol\n\n> '))
    assert.include(text, 'the current patch is 26.23, game version 16.23')
    assert.include(text, '`/patch/26.23`')
    assert.include(text, 'version 0.3.9')
    for (const stat of STATS) assert.include(text, `(https://invade.lol/stats/${stat.slug})`)
    for (const item of APP_FAQ) assert.include(text, item.a)
    // Addresses that only redirect are not listed.
    assert.notInclude(text, 'https://invade.lol/pros)')
    assert.notInclude(text, '?view=')
  })

  test('still reads without a stored patch or a release', ({ assert }) => {
    const text = llmsTxt({ patch: null, version: null })
    assert.include(text, 'patch 26.23 is game version 16.23')
    assert.include(text, '(https://invade.lol/app)')
  })

  test('has no long dash or middle dot', ({ assert }) => {
    const text = llmsTxt({ patch: '16.23', version: '0.3.9' })
    assert.notMatch(text, /[—·]/)
  })
})
