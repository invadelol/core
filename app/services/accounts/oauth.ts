import { createHash, randomBytes } from 'node:crypto'
import env from '#start/env'
import { accountOrigin, type IdentityDetails } from '#services/accounts/session_service'
import type { AccountProvider } from '../../../inertia/lib/account_types.js'

/**
 * Sign-in with Discord and Google (OAuth 2.0 authorization code). Read: the provider's stable id, a
 * display name, the e-mail address the provider has verified, and the username, full name, picture
 * and language it gives (Discord's `identify email`, Google's `openid email profile`). No token is
 * kept: the access token is used once, for the identity, and dropped.
 */

interface ProviderConfig {
  authorize: string
  token: string
  identity: string
  scope: string
  /** Discord goes straight through once allowed; Google asks which of its accounts. */
  prompt: string
  /** Google takes PKCE; Discord's confidential clients use the secret and `state`. */
  pkce: boolean
}

const PROVIDERS: Record<AccountProvider, ProviderConfig> = {
  discord: {
    authorize: 'https://discord.com/oauth2/authorize',
    token: 'https://discord.com/api/oauth2/token',
    identity: 'https://discord.com/api/users/@me',
    scope: 'identify email',
    prompt: 'none',
    pkce: false,
  },
  google: {
    authorize: 'https://accounts.google.com/o/oauth2/v2/auth',
    token: 'https://oauth2.googleapis.com/token',
    identity: 'https://openidconnect.googleapis.com/v1/userinfo',
    scope: 'openid email profile',
    prompt: 'select_account',
    pkce: true,
  },
}

export const isProvider = (value: unknown): value is AccountProvider =>
  value === 'discord' || value === 'google'

/**
 * A local stand-in for both providers (`OAUTH_MOCK_ORIGIN`, e.g. `http://127.0.0.1:3364` served by
 * `scripts/oauth_mock.mjs`), never in production: the whole flow runs, minus the providers.
 */
function mockOrigin() {
  const origin = env.get('OAUTH_MOCK_ORIGIN')
  return origin && env.get('NODE_ENV') !== 'production' ? origin.replace(/\/+$/, '') : null
}

function credentials(provider: AccountProvider) {
  const [clientId, secret] =
    provider === 'discord'
      ? [env.get('DISCORD_CLIENT_ID'), env.get('DISCORD_CLIENT_SECRET')]
      : [env.get('GOOGLE_CLIENT_ID'), env.get('GOOGLE_CLIENT_SECRET')]
  if (mockOrigin()) return { clientId: clientId || 'mock-client', secret: secret || 'mock-secret' }
  return clientId && secret ? { clientId, secret } : null
}

function providerConfig(provider: AccountProvider): ProviderConfig {
  const mock = mockOrigin()
  if (!mock) return PROVIDERS[provider]
  return {
    ...PROVIDERS[provider],
    authorize: `${mock}/${provider}/authorize`,
    token: `${mock}/${provider}/token`,
    identity: `${mock}/${provider}/identity`,
  }
}

/** The providers this server can sign people in with (both env variables set, or the mock). */
export const availableProviders = () =>
  (Object.keys(PROVIDERS) as AccountProvider[]).filter((provider) => credentials(provider))

/** The redirect URL registered with the provider. */
export const callbackUrl = (provider: AccountProvider) =>
  `${accountOrigin()}/auth/${provider}/callback`

/** What the short-lived flow cookie remembers between the redirect and the callback. */
export interface OAuthFlow {
  provider: AccountProvider
  state: string
  /** PKCE's secret half, for the providers that take it. */
  verifier: string | null
  next: string
  /** The signed-in account this adds a sign-in method to; null for a plain sign-in. */
  linkTo: string | null
  expires: number
}

export function startFlow(provider: AccountProvider, next: string, linkTo: string | null = null) {
  const creds = credentials(provider)
  if (!creds) return null
  const config = providerConfig(provider)
  const flow: OAuthFlow = {
    provider,
    state: randomBytes(32).toString('base64url'),
    verifier: config.pkce ? randomBytes(32).toString('base64url') : null,
    next,
    linkTo,
    expires: Date.now() + 10 * 60_000,
  }
  const url = new URL(config.authorize)
  url.searchParams.set('client_id', creds.clientId)
  url.searchParams.set('redirect_uri', callbackUrl(provider))
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('scope', config.scope)
  url.searchParams.set('state', flow.state)
  url.searchParams.set('prompt', config.prompt)
  if (flow.verifier) {
    url.searchParams.set(
      'code_challenge',
      createHash('sha256').update(flow.verifier).digest('base64url')
    )
    url.searchParams.set('code_challenge_method', 'S256')
  }
  return { flow, url: url.href }
}

/** The person the provider vouches for: their stable id, the name they go by, the details. */
export async function identify(flow: OAuthFlow, code: string) {
  const { provider } = flow
  const creds = credentials(provider)
  if (!creds) throw new Error('Sign-in provider is not configured')
  const config = providerConfig(provider)
  const exchange = await fetch(config.token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' },
    body: new URLSearchParams({
      client_id: creds.clientId,
      client_secret: creds.secret,
      grant_type: 'authorization_code',
      code,
      redirect_uri: callbackUrl(provider),
      ...(flow.verifier ? { code_verifier: flow.verifier } : {}),
    }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!exchange.ok) throw new Error(`OAuth code exchange failed (${exchange.status})`)
  const token = (await exchange.json()) as { access_token?: unknown }
  if (typeof token.access_token !== 'string') throw new Error('OAuth exchange gave no token')

  const response = await fetch(config.identity, {
    headers: { Authorization: `Bearer ${token.access_token}`, Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  })
  if (!response.ok) throw new Error(`OAuth identity failed (${response.status})`)
  const data = (await response.json()) as Record<string, unknown>
  const subject = provider === 'google' ? data.sub : data.id
  if (typeof subject !== 'string' || !subject || subject.length > 255) {
    throw new Error('OAuth identity has no subject')
  }
  // Google's `name` is a full legal name more often than not, and the first name given here makes
  // a public handle: the given name is enough.
  const name =
    provider === 'google' ? (data.given_name ?? data.name) : (data.global_name ?? data.username)
  return {
    subject,
    name: typeof name === 'string' && name.trim() ? name : 'Player',
    details: provider === 'google' ? googleDetails(data) : discordDetails(data),
  }
}

/** A text the provider gave, when it is one and fits its column. */
const text = (value: unknown, max: number) =>
  typeof value === 'string' && value.trim() && value.length <= max ? value.trim() : null

/** An address nobody proved is theirs is worth nothing: only a verified one is kept. */
const verifiedEmail = (data: Record<string, unknown>, verified: unknown) =>
  verified === true ? text(data.email, 320) : null

function googleDetails(data: Record<string, unknown>): IdentityDetails {
  const picture = text(data.picture, 500)
  return {
    email: verifiedEmail(data, data.email_verified),
    username: null,
    fullName: text(data.name, 200),
    avatarUrl: picture?.startsWith('https://') ? picture : null,
    locale: text(data.locale, 16),
  }
}

function discordDetails(data: Record<string, unknown>): IdentityDetails {
  const avatar = text(data.avatar, 64)
  return {
    email: verifiedEmail(data, data.verified),
    username: text(data.username, 100),
    fullName: null,
    avatarUrl:
      avatar && /^\w+$/.test(avatar)
        ? `https://cdn.discordapp.com/avatars/${data.id}/${avatar}.png`
        : null,
    locale: text(data.locale, 16),
  }
}

/** Only a path on this site, never another host (`//evil`, `/\evil`). */
export function safeNext(value: unknown) {
  return typeof value === 'string' &&
    value.length <= 300 &&
    /^\/(?![/\\])[A-Za-z0-9_\-./%#?=&]*$/.test(value)
    ? value
    : '/account'
}
