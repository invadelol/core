import { test } from '@japa/runner'
import { submission } from '#services/indexnow'

test.group('IndexNow', () => {
  test('a submission names the host, the key file and full addresses', ({ assert }) => {
    assert.deepEqual(submission('0123456789abcdef', ['/', '/app']), {
      host: 'invade.lol',
      key: '0123456789abcdef',
      keyLocation: 'https://invade.lol/0123456789abcdef.txt',
      urlList: ['https://invade.lol/', 'https://invade.lol/app'],
    })
  })
})
