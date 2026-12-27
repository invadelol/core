import { createHash, randomBytes } from 'node:crypto'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import env from '#start/env'
import { SITE_ORIGIN } from '#services/sitemap'
import type { AccountProvider } from '../../../inertia/lib/account_types.js'
import { freeHandle } from '#services/accounts/handles'
import moderation from '#services/moderation/moderation'

/** The person behind a request, once their session cookie checks out. */
export interface SignedIn {
  id: string
  name: string
}

export const SESSION_COOKIE = 'invade_session'

/**
 * What a provider says of the person besides their id and name. Private: kept with the sign-in,
 * in no answer of the site or the app but their e-mail on their own settings page.
 */
export interface IdentityDetails {
  /** Verified by the provider. */
  email: string | null
  username: string | null
  fullName: string | null
  avatarUrl: string | null
  locale: string | null
}

const NO_DETAILS: IdentityDetails = {
  email: null,
  username: null,
  fullName: null,
  avatarUrl: null,
  locale: null,
}

const columnsOf = (details: IdentityDetails) => ({
  email: details.email,
  username: details.username,
  full_name: details.fullName,
  avatar_url: details.avatarUrl,
  locale: details.locale,
})

/** How long a session lasts without a visit; each visit past half of it starts it again. */
const SESSION_DAYS = 60
const DAY_MS = 86_400_000

export const digest = (token: string) => createHash('sha256').update(token).digest('hex')

/**
 * The site's own origin, the only one browser account requests may come from. `ACCOUNT_ORIGIN`
 * per deployment (`https://nightly.invade.lol`, `http://localhost:3333`); OAuth callbacks are built on
 * it too, so it must match the redirect URLs registered with Discord and Google.
 */
export function accountOrigin() {
  return (env.get('ACCOUNT_ORIGIN') || SITE_ORIGIN).replace(/\/+$/, '')
}

/** Whether cookies need `Secure`: everywhere but a plain-http local server. */
export const secureCookies = () => accountOrigin().startsWith('https:')

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: secureCookies(),
    sameSite: 'lax' as const,
    path: '/',
    maxAge: SESSION_DAYS * 86_400,
  }
}

class SessionService {
  /**
   * The signed-in person for a session token, or null (unknown, expired, malformed, or the
   * account is suspended: its sessions stay, and work again once the suspension is lifted).
   */
  async authenticate(token: unknown): Promise<SignedIn | null> {
    if (typeof token !== 'string' || token.length < 20 || token.length > 128) return null
    const hash = digest(token)
    const visible = await moderation.visibility()
    const row = await db
      .from('invade_session as s')
      .join('invade_user as u', 'u.id', 's.user_id')
      .where('s.token_hash', hash)
      .where('s.expires_at', '>', new Date())
      .whereRaw(visible.person('u.id'))
      .select('u.id', 'u.display_name', 's.expires_at', 'u.last_seen_at')
      .first()
    if (!row) return null

    // Sliding expiry and a coarse "last seen", at most one write a day per session.
    const now = Date.now()
    if (new Date(row.expires_at).getTime() - now < (SESSION_DAYS - 1) * DAY_MS) {
      await db
        .from('invade_session')
        .where('token_hash', hash)
        .update({ expires_at: new Date(now + SESSION_DAYS * DAY_MS) })
      await db
        .from('invade_user')
        .where('id', row.id)
        .update({ last_seen_at: new Date(now) })
    }
    return { id: row.id, name: row.display_name }
  }

  /** A new session for a person; the token goes into the cookie, only its hash is stored. */
  async create(userId: string) {
    const token = randomBytes(32).toString('base64url')
    await db.table('invade_session').insert({
      token_hash: digest(token),
      user_id: userId,
      expires_at: new Date(Date.now() + SESSION_DAYS * DAY_MS),
    })
    // Old sessions of this person that ran out go with each new sign-in.
    await db
      .from('invade_session')
      .where('user_id', userId)
      .where('expires_at', '<', new Date())
      .delete()
    await db.from('invade_user').where('id', userId).update({ last_seen_at: new Date() })
    return token
  }

  async destroy(token: unknown) {
    if (typeof token !== 'string' || token.length > 128) return
    await db.from('invade_session').where('token_hash', digest(token)).delete()
  }

  /**
   * The Invade account a provider identity belongs to, created with its handle on the first
   * sign-in. Later sign-ins keep the account as it is and only note the name and the details
   * the provider gives now.
   */
  async signIn(
    provider: AccountProvider,
    subject: string,
    name: string,
    details: IdentityDetails = NO_DETAILS
  ): Promise<string> {
    const providerName = name.slice(0, 100)
    return db.transaction(async (trx) => {
      const owner = await this.#ownerOf(trx, provider, subject, providerName, details)
      if (owner) return owner
      const displayName = name.replace(/\s+/g, ' ').trim().slice(0, 32) || 'Player'
      const [user] = await trx
        .table('invade_user')
        .insert({ display_name: displayName, handle: await freeHandle(trx, displayName) })
        .returning('id')
      const userId: string = typeof user === 'object' ? user.id : user
      await trx.table('invade_identity').insert({
        provider,
        subject,
        user_id: userId,
        display_name: providerName,
        ...columnsOf(details),
      })
      return userId
    })
  }

  /**
   * Adds a provider identity to a signed-in account, so both sign-ins land in the same place.
   * `taken`: the identity already opens another Invade account, or this account has another
   * identity of the provider. Nothing moves then: accounts are never merged.
   */
  async link(
    userId: string,
    provider: AccountProvider,
    subject: string,
    name: string,
    details: IdentityDetails = NO_DETAILS
  ): Promise<'linked' | 'taken'> {
    const providerName = name.slice(0, 100)
    return db.transaction(async (trx) => {
      const owner = await this.#ownerOf(trx, provider, subject, providerName, details)
      if (owner) return owner === userId ? 'linked' : 'taken'
      const added = await trx
        .knexQuery()
        .table('invade_identity')
        .insert({
          provider,
          subject,
          user_id: userId,
          display_name: providerName,
          ...columnsOf(details),
        })
        .onConflict()
        .ignore()
        .returning('subject')
      return added.length ? 'linked' : 'taken'
    })
  }

  /**
   * The e-mail address each sign-in gave, for the person's own settings page only: it is in no
   * other answer of the site or the app.
   */
  async emails(userId: string): Promise<Partial<Record<AccountProvider, string>>> {
    const rows = await db
      .from('invade_identity')
      .where('user_id', userId)
      .whereNotNull('email')
      .select('provider', 'email')
    return Object.fromEntries(rows.map((row) => [row.provider, row.email]))
  }

  /** Whose identity this is, its name and details refreshed; null when nobody used it yet. */
  async #ownerOf(
    trx: TransactionClientContract,
    provider: AccountProvider,
    subject: string,
    providerName: string,
    details: IdentityDetails
  ) {
    const existing = await trx
      .from('invade_identity')
      .where({ provider, subject })
      .forUpdate()
      .first()
    if (!existing) return null
    await trx
      .from('invade_identity')
      .where({ provider, subject })
      .update({ display_name: providerName, ...columnsOf(details) })
    return existing.user_id as string
  }
}

export default new SessionService()
