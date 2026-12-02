import { createPublicKey, verify, type KeyObject } from 'node:crypto'

/**
 * Discord signs every interaction it sends to the endpoint with the application's Ed25519 key:
 * `X-Signature-Ed25519` covers `X-Signature-Timestamp` followed by the raw body. A request that
 * fails the check is answered 401, which is also how Discord tests the endpoint when it is set.
 */

/** How far a signed timestamp may be from our clock, either way, before the request is refused. */
export const MAX_SKEW_SECONDS = 5 * 60

const HEX_KEY = /^[0-9a-f]{64}$/i
const HEX_SIGNATURE = /^[0-9a-f]{128}$/i
const TIMESTAMP = /^\d{1,12}$/

/** The application's public key (64 hex characters, `verify_key`) as a key object; null when malformed. */
export function publicKeyFrom(hex: string | undefined | null): KeyObject | null {
  if (!hex || !HEX_KEY.test(hex)) return null
  const x = Buffer.from(hex, 'hex').toString('base64url')
  return createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x }, format: 'jwk' })
}

/**
 * Whether Discord signed this request. The Ed25519 check runs in constant time in OpenSSL; the
 * cheap format checks before it only look at lengths and character sets, never at the secret.
 */
export function signedByDiscord(
  key: KeyObject | null,
  signature: string | undefined | null,
  timestamp: string | undefined | null,
  body: string | Buffer,
  now = Date.now()
): boolean {
  if (!key || !signature || !timestamp) return false
  if (!HEX_SIGNATURE.test(signature) || !TIMESTAMP.test(timestamp)) return false
  if (Math.abs(now / 1000 - Number(timestamp)) > MAX_SKEW_SECONDS) return false
  const message = Buffer.concat([Buffer.from(timestamp, 'utf8'), Buffer.from(body)])
  try {
    return verify(null, message, key, Buffer.from(signature, 'hex'))
  } catch {
    return false
  }
}
