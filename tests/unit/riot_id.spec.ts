import { test } from '@japa/runner'
import { isRiotIdAddress } from '#services/riot_id'

test.group('Profile addresses', () => {
  test('a Riot ID written as an address is one', ({ assert }) => {
    for (const address of [
      'Ember%20Lark-FR1',
      'Mirelight-727',
      'Sable Fox-SLY',
      encodeURIComponent('玩家-KR1'),
      'a-b-EUW',
    ]) {
      assert.isTrue(isRiotIdAddress(address), address)
    }
  })

  test('anything else is not', ({ assert }) => {
    for (const address of [
      '2026-04-19-some-article-about-something',
      'wp-login.php',
      'favicon.ico',
      'noTagAtAll',
      '-EUW',
      'Name-',
      'Name-TOOLONG',
      'Name-E',
      'A%20name%20far%20too%20long%20for%20riot-EUW',
      '%E0%A4%A',
    ]) {
      assert.isFalse(isRiotIdAddress(address), address)
    }
  })
})
