import { test } from '@japa/runner'
import { MAX_SKEW_SECONDS, publicKeyFrom, signedByDiscord } from '#services/discord/signature'
import { discordKeys, signInteraction } from '#tests/fixtures/discord'

test.group('Discord interaction signatures', () => {
  const keys = discordKeys()
  const key = publicKeyFrom(keys.hex)
  const now = Date.UTC(2026, 11, 2, 12)
  const timestamp = Math.floor(now / 1000)
  const body = JSON.stringify({ type: 1, id: '1', token: 't' })
  const signature = signInteraction(keys.privateKey, body, timestamp)

  test('accepts what the key signed: the timestamp, then the raw body', ({ assert }) => {
    assert.isTrue(signedByDiscord(key, signature, String(timestamp), body, now))
    assert.isTrue(signedByDiscord(key, signature, String(timestamp), Buffer.from(body), now))
    assert.isTrue(signedByDiscord(key, signature.toUpperCase(), String(timestamp), body, now))
  })

  test('refuses a body or a timestamp that changed after signing', ({ assert }) => {
    assert.isFalse(signedByDiscord(key, signature, String(timestamp), body.replace('1', '2'), now))
    assert.isFalse(signedByDiscord(key, signature, String(timestamp), `${body} `, now))
    assert.isFalse(signedByDiscord(key, signature, String(timestamp + 1), body, now))
  })

  test('refuses a signature made with another key', ({ assert }) => {
    const other = discordKeys()
    const forged = signInteraction(other.privateKey, body, timestamp)
    assert.isFalse(signedByDiscord(key, forged, String(timestamp), body, now))
  })

  test('refuses an old or future timestamp, even correctly signed', ({ assert }) => {
    const old = timestamp - MAX_SKEW_SECONDS - 1
    const late = signInteraction(keys.privateKey, body, old)
    assert.isFalse(signedByDiscord(key, late, String(old), body, now))
    const ahead = timestamp + MAX_SKEW_SECONDS + 1
    const early = signInteraction(keys.privateKey, body, ahead)
    assert.isFalse(signedByDiscord(key, early, String(ahead), body, now))
    const edge = timestamp - MAX_SKEW_SECONDS + 1
    assert.isTrue(
      signedByDiscord(key, signInteraction(keys.privateKey, body, edge), String(edge), body, now)
    )
  })

  test('refuses missing or malformed headers without throwing', ({ assert }) => {
    assert.isFalse(signedByDiscord(key, undefined, String(timestamp), body, now))
    assert.isFalse(signedByDiscord(key, signature, undefined, body, now))
    assert.isFalse(signedByDiscord(key, signature.slice(2), String(timestamp), body, now))
    assert.isFalse(signedByDiscord(key, `zz${signature.slice(2)}`, String(timestamp), body, now))
    assert.isFalse(signedByDiscord(key, signature, `${timestamp}a`, body, now))
    assert.isFalse(signedByDiscord(null, signature, String(timestamp), body, now))
  })

  test('reads a public key from its 64 hex characters only', ({ assert }) => {
    assert.isNotNull(publicKeyFrom(keys.hex))
    assert.isNull(publicKeyFrom(''))
    assert.isNull(publicKeyFrom(undefined))
    assert.isNull(publicKeyFrom(keys.hex.slice(2)))
    assert.isNull(publicKeyFrom(`${keys.hex.slice(2)}zz`))
  })
})
