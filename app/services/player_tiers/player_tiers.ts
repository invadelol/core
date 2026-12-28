import { randomInt } from 'node:crypto'
import db from '@adonisjs/lucid/services/db'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import { AccountError } from '#services/accounts/errors'
import { accountOrigin, type SignedIn } from '#services/accounts/session_service'
import { mutual, notBlocked } from '#services/community/people'
import moderation from '#services/moderation/moderation'
import reportService, { type ReportInput } from '#services/moderation/reports'
import { championRoster } from '#services/player_tiers/champions'
import { parseContent } from '#services/player_tiers/content'
import { PERSON_COLUMNS, PERSON_JOINS, personOf } from '#services/profiles/people'
import {
  PINNED_CHAMPIONS,
  PINNED_ROWS,
  PLAYER_TIER_LIMITS as LIMITS,
  canPin,
  championsIn,
  sameContent,
  type PinnedTierList,
  type PlayerTierList,
  type TierAuthor,
  type TierVisibility,
} from '../../../inertia/lib/player_tiers.js'

export const TIER_LIST_ID = /^[A-Za-z0-9]{10}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const BASE62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
const VISIBILITIES: TierVisibility[] = ['everyone', 'friends', 'link', 'private']

/** Drawn at random and never listed: what keeps a "with the link" list to those who have it. */
const newId = () => Array.from({ length: 10 }, () => BASE62[randomInt(BASE62.length)]).join('')

type Row = Record<string, any>

const gone = () => AccountError.notFound('This tier list is gone.')
/** The list was saved somewhere else since: nothing is written, the sender reads it again. */
const changed = () =>
  new AccountError('This list was changed somewhere else.', 409, 'E_TIER_LIST_CHANGED')

export const tierListPath = (handle: string, id: string) => `/u/${handle}/tierlist/${id}`

function view(row: Row): PlayerTierList {
  return {
    id: row.id,
    name: row.name,
    role: row.role ?? null,
    rows: row.rows ?? [],
    visibility: row.visibility,
    pinned: row.pinned_at !== null,
    revision: Number(row.revision),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    url: `${accountOrigin()}${tierListPath(row.person_handle ?? row.handle, row.id)}`,
  }
}

const COLUMNS = `l.id, l.name, l.role, l.rows, l.visibility, l.pinned_at, l.revision, l.created_at,
  l.updated_at`

/** SQL: the viewer (`:viewer`) finds the list on its owner's profile. */
const LISTED = `(l.user_id = :viewer::uuid OR l.visibility = 'everyone'
  OR (l.visibility = 'friends' AND ${mutual('l.user_id', ':viewer')}))`

/**
 * Player tier lists: the owner's writes, and what a visitor may read. Every read leaves out
 * suspended people, lists the team took down and, for someone signed in, people blocked either
 * way. A list one may not see answers as one that does not exist.
 */
class PlayerTierLists {
  /** The champions of the game (tests stand in for it). */
  roster = championRoster

  /** A list by its id, for its page: with its author, null when this viewer may not see it. */
  async find(
    id: string,
    viewerId: string | null
  ): Promise<{ list: PlayerTierList; author: TierAuthor; mine: boolean } | null> {
    if (!TIER_LIST_ID.test(id)) return null
    const visible = await moderation.visibility()
    const result = await db.rawQuery(
      `SELECT ${COLUMNS}, ${PERSON_COLUMNS}
       FROM invade_player_tier_list l
       JOIN invade_user u ON u.id = l.user_id
       ${PERSON_JOINS}
       WHERE l.id = :id AND (l.visibility = 'link' OR ${LISTED})
         AND ${notBlocked('l.user_id')}
         AND ${visible.person('l.user_id')} AND ${visible.tierList('l.id')}`,
      { id, viewer: viewerId }
    )
    const row = result.rows[0] as Row | undefined
    if (!row) return null
    const { id: personId, name, handle, avatarUrl } = personOf(row)
    return {
      list: view(row),
      author: { id: personId, name, handle, avatarUrl },
      mine: personId === viewerId,
    }
  }

  /** A person's lists as this viewer finds them: the pinned one, then the newest changed. */
  async of(userId: string, viewerId: string | null): Promise<PlayerTierList[]> {
    const visible = await moderation.visibility()
    const result = await db.rawQuery(
      `SELECT ${COLUMNS}, u.handle
       FROM invade_player_tier_list l JOIN invade_user u ON u.id = l.user_id
       WHERE l.user_id = :user::uuid AND ${LISTED} AND ${notBlocked('l.user_id')}
         AND ${visible.person('l.user_id')} AND ${visible.tierList('l.id')}
       ORDER BY l.pinned_at IS NULL, l.updated_at DESC`,
      { user: userId, viewer: viewerId }
    )
    return result.rows.map(view)
  }

  /** The list a person pinned, ready to draw; null when there is none this viewer may see. */
  async pinned(userId: string, viewerId: string | null) {
    return this.pinnedIn(await this.of(userId, viewerId))
  }

  /** The pinned one among lists the viewer may see. An empty one shows nothing. */
  async pinnedIn(lists: PlayerTierList[]): Promise<PinnedTierList | null> {
    const list = lists.find((l) => l.pinned)
    const rows = list?.rows.filter((row) => row.champions.length) ?? []
    if (!list || !rows.length) return null
    const roster = await this.roster().catch(() => new Map<number, string>())
    return {
      id: list.id,
      name: list.name,
      role: list.role,
      url: list.url,
      updatedAt: list.updatedAt,
      total: championsIn(rows),
      rows: rows.slice(0, PINNED_ROWS).map((row) => ({
        name: row.name,
        total: row.champions.length,
        champions: row.champions
          .slice(0, PINNED_CHAMPIONS)
          .map((champion) => ({ id: champion, name: roster.get(champion) ?? '' })),
      })),
    }
  }

  /**
   * A new list, for its owner's eyes only. `key` is the sender's own for this list: the same
   * create sent again (its answer was lost) finds the list it already made.
   */
  async create(user: SignedIn, input: unknown): Promise<PlayerTierList> {
    const key = (input as Row | null)?.key
    if (typeof key !== 'string' || !UUID.test(key)) {
      throw AccountError.invalid('This new list has no key.')
    }
    const content = parseContent(input, await this.known())
    const id = await db.transaction(async (trx) => {
      await this.lockUser(trx, user.id)
      const made = await trx
        .from('invade_player_tier_list')
        .where({ user_id: user.id, draft_key: key })
        .first()
      if (made) return String(made.id)
      const [{ n }] = await trx
        .from('invade_player_tier_list')
        .where('user_id', user.id)
        .count('* as n')
      if (Number(n) >= LIMITS.lists) {
        throw AccountError.limit(`You have ${LIMITS.lists} tier lists already. Delete one first.`)
      }
      const fresh = newId()
      await trx.table('invade_player_tier_list').insert({
        id: fresh,
        user_id: user.id,
        draft_key: key,
        name: content.name,
        role: content.role,
        rows: JSON.stringify(content.rows),
      })
      return fresh
    })
    return this.mine(user, id)
  }

  /**
   * Saves a list's content over the revision it was made from. Changed somewhere else since: 409
   * `E_TIER_LIST_CHANGED`, unless both say the same thing (a save whose answer was lost).
   */
  async save(user: SignedIn, id: string, input: unknown): Promise<PlayerTierList> {
    const revision = (input as Row | null)?.revision
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision)) {
      throw AccountError.invalid('This save does not say which version it changes.')
    }
    const before = await this.mine(user, id)
    const kept = new Set(before.rows.flatMap((row) => row.champions))
    const content = parseContent(input, await this.known(), kept)
    await db.transaction(async (trx) => {
      const row = await this.lockList(trx, user, id)
      if (sameContent(content, view({ ...row, handle: '' }))) return
      if (Number(row.revision) !== revision) throw changed()
      await trx
        .from('invade_player_tier_list')
        .where('id', id)
        .update({
          name: content.name,
          role: content.role,
          rows: JSON.stringify(content.rows),
          revision: revision + 1,
          updated_at: new Date(),
        })
    })
    return this.mine(user, id)
  }

  /** Who may see it. A list others no longer find on the profile leaves its pin. */
  async show(user: SignedIn, id: string, visibility: unknown): Promise<PlayerTierList> {
    if (!VISIBILITIES.includes(visibility as TierVisibility)) {
      throw AccountError.invalid('Choose who can see this list.')
    }
    await db.transaction(async (trx) => {
      await this.lockList(trx, user, id)
      await trx
        .from('invade_player_tier_list')
        .where('id', id)
        .update({
          visibility,
          ...(canPin(visibility as TierVisibility) ? {} : { pinned_at: null }),
        })
    })
    return this.mine(user, id)
  }

  /**
   * Pins the list on the profile in place of the one there, or takes it off. `visibility` opens
   * it in the same step: only a list everyone or friends can see is pinned. Pinning also turns
   * the profile's tier list showcase on, or the person would see nothing happen.
   */
  async pin(user: SignedIn, id: string, on: boolean, visibility?: unknown) {
    if (visibility !== undefined && !canPin(visibility as TierVisibility)) {
      throw AccountError.invalid('A pinned list is for everyone or for friends.')
    }
    await db.transaction(async (trx) => {
      await this.lockUser(trx, user.id)
      const row = await this.lockList(trx, user, id)
      const lists = () => trx.from('invade_player_tier_list')
      if (!on) {
        await lists().where('id', id).update({ pinned_at: null })
        return
      }
      const seen = (visibility ?? row.visibility) as TierVisibility
      if (!canPin(seen)) {
        throw AccountError.invalid('Show this list to everyone or to friends to pin it.')
      }
      await lists()
        .where('user_id', user.id)
        .whereNotNull('pinned_at')
        .whereNot('id', id)
        .update({ pinned_at: null })
      await lists()
        .where('id', id)
        .update({ visibility: seen, pinned_at: row.pinned_at ?? new Date() })
      await this.showcase(trx, user.id)
    })
    return this.mine(user, id)
  }

  async remove(user: SignedIn, id: string) {
    if (!TIER_LIST_ID.test(id)) throw gone()
    const deleted = await db
      .from('invade_player_tier_list')
      .where({ id, user_id: user.id })
      .delete()
    if (!Number(deleted)) throw gone()
  }

  /** Tells the team that a list this person can see breaks the rules. */
  async report(user: SignedIn, id: string, input: ReportInput) {
    const found = await this.find(id, user.id)
    if (!found) throw gone()
    await reportService.tierList(user, found.list, found.author, input)
  }

  /** Deletes for good the lists the team took down (the moderation sweep). */
  async purge(ids: string[]) {
    if (ids.length) await db.from('invade_player_tier_list').whereIn('id', ids).delete()
  }

  /** The owner's own list; 404 for anyone else's. */
  async mine(user: SignedIn, id: string): Promise<PlayerTierList> {
    const found = await this.find(id, user.id)
    if (!found?.mine) throw gone()
    return found.list
  }

  /** Whether the game has a champion. When its list cannot be read, the sender tries again. */
  private async known() {
    const roster = await this.roster().catch(() => new Map<number, string>())
    return (id: number) => {
      if (!roster.size) {
        throw new AccountError('The champion list is not loading. Try again.', 503, 'E_TRY_AGAIN')
      }
      return roster.has(id)
    }
  }

  private lockUser(trx: TransactionClientContract, userId: string) {
    return trx.from('invade_user').where('id', userId).forUpdate().firstOrFail()
  }

  /** The person's list, locked for a change; one the team took down is gone. */
  private async lockList(trx: TransactionClientContract, user: SignedIn, id: string): Promise<Row> {
    if (!TIER_LIST_ID.test(id)) throw gone()
    const visible = await moderation.visibility()
    const row = await trx
      .from('invade_player_tier_list as l')
      .where({ 'l.id': id, 'l.user_id': user.id })
      .whereRaw(visible.tierList('l.id'))
      .select('l.*')
      .forUpdate()
      .first()
    if (!row) throw gone()
    return row
  }

  /**
   * Turns the tier list showcase on where the owner saved their own order: a showcase newer than
   * that order would stay off. It comes after what they already show: they move it up if they
   * want. Without a saved order the defaults already show it.
   */
  private async showcase(trx: TransactionClientContract, userId: string) {
    const row = await trx.from('invade_profile').where('user_id', userId).forUpdate().first()
    const saved: Row[] = Array.isArray(row?.showcases) ? row.showcases : []
    if (!saved.length) return
    if (saved.some((s) => s?.key === 'tierList' && s.on === true)) return
    const others = saved.filter((s) => s?.key !== 'tierList')
    const next = [
      ...others.filter((s) => s?.on === true),
      { key: 'tierList', on: true },
      ...others.filter((s) => s?.on !== true),
    ]
    await trx
      .from('invade_profile')
      .where('user_id', userId)
      .update({ showcases: JSON.stringify(next) })
  }
}

export default new PlayerTierLists()
