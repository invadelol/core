import db from '@adonisjs/lucid/services/db'
import logger from '@adonisjs/core/services/logger'
import type { TransactionClientContract } from '@adonisjs/lucid/types/database'
import matchRepository from '#services/analytics/match_repository'
import { AccountError } from '#services/accounts/errors'
import type { SignedIn } from '#services/accounts/session_service'
import savedService, { forgetRemoval, rememberRemoval } from '#services/social/saved'
import {
  FAVORITE_LIMITS,
  favoriteOp,
  isPageKind,
  stands,
  type FavoriteGame,
  type FavoriteKind,
  type FavoriteOp,
  type GameData,
} from '#services/social/favorite_rules'
import { UUID, iso } from '#services/social/cards'
import { ACCOUNT_LIMITS } from '../../../inertia/lib/account_types.js'
import { isRemake } from '../../../inertia/lib/match.js'
import type { ClipCard } from '../../../inertia/lib/profile_types.js'
import type { Match } from '../../../inertia/lib/types.js'

/** A favorite as the app reads it (docs/desktop-sync.md §10.7). */
export interface AccountFavorite {
  kind: FavoriteKind
  id: string
  /** ISO: when it was starred. */
  added: string
  /** What its row is called; empty when the app names it itself. */
  label?: string
  /** A match: whose game it is (API PUUID), and that player as the app named them. */
  puuid?: string | null
  player?: string | null
  /** A match: what its row shows; null when core cannot tell yet. */
  game?: FavoriteGame | null
  /** A clip: what its row shows; null when it may not be watched now. */
  clip?: Pick<ClipCard, 'title' | 'championId' | 'durationMs' | 'postedAt'> | null
}

export interface AccountFavorites {
  /** The account these are of. */
  user: string
  rev: string
  /** Newest first. */
  favorites: AccountFavorite[]
  /** Clips let go of on purpose, as opposed to clips that went away. */
  removedClips: string[]
}

export interface RefusedChange {
  op: unknown
  kind: unknown
  id: unknown
  code: string
}

type Row = Record<string, any>

/** Matches saved from the site that one read draws for the app, by chunks the repository takes. */
const DRAWN = { chunk: 100, chunks: 3 }

/**
 * The app's favorites on the account (docs/desktop-sync.md §10.7), every kind. Clips and matches
 * are the site's saved items (`invade_saved`); the kinds that only the app draws have their own
 * table, so the site's Favorites page, counts and stars are what they were.
 */
class FavoritesService {
  /**
   * Changes when any favorite does, the site's included: the app reads the list again only then.
   */
  async rev(userId: string): Promise<string> {
    const found = await db.rawQuery(
      `SELECT md5(coalesce(string_agg(concat_ws(' ', kind, target_id, at, puuid), ','
         ORDER BY kind, target_id), '')) AS rev
       FROM (
         SELECT kind, target_id, extract(epoch FROM created_at) AS at, puuid
         FROM invade_saved WHERE user_id = ?
         UNION ALL
         SELECT kind, target_id, extract(epoch FROM created_at), NULL
         FROM invade_favorite WHERE user_id = ?
       ) f`,
      [userId, userId]
    )
    return String(found.rows[0].rev)
  }

  async list(userId: string): Promise<AccountFavorites> {
    // Before the list: a change made between the two is read again rather than missed.
    const rev = await this.rev(userId)
    const [pages, saved, clips, removed] = await Promise.all([
      db.from('invade_favorite').where('user_id', userId),
      db.from('invade_saved').where('user_id', userId).orderBy('created_at', 'desc'),
      savedService.clips(userId, ACCOUNT_LIMITS.saved),
      db
        .from('invade_favorite_removed')
        .where({ user_id: userId, kind: 'clip' })
        .orderBy('removed_at', 'desc')
        .limit(ACCOUNT_LIMITS.saved)
        .select('target_id'),
    ])
    const matches = saved.filter((r) => r.kind === 'match')
    await this.draw(userId, matches)
    const watchable = new Map(clips.map((c) => [c.clip.id, c.clip]))

    const favorites: AccountFavorite[] = pages.map((r) => ({
      kind: r.kind,
      id: r.target_id,
      added: iso(r.created_at),
      label: r.label,
    }))
    for (const r of matches) favorites.push(this.matchOf(r))
    for (const r of saved) {
      if (r.kind !== 'clip') continue
      const clip = watchable.get(r.target_id)
      favorites.push({
        kind: 'clip',
        id: r.target_id,
        added: iso(r.created_at),
        clip: clip
          ? {
              title: clip.title,
              championId: clip.championId,
              durationMs: clip.durationMs,
              postedAt: clip.postedAt,
            }
          : null,
      })
    }
    favorites.sort((a, b) => (a.added < b.added ? 1 : a.added > b.added ? -1 : 0))
    return { user: userId, rev, favorites, removedClips: removed.map((r) => r.target_id) }
  }

  private matchOf(row: Row): AccountFavorite {
    const { label = '', player = null, ...game } = (row.data ?? {}) as Partial<GameData>
    return {
      kind: 'match',
      id: row.target_id,
      added: iso(row.created_at),
      label,
      puuid: row.puuid ?? null,
      player,
      game: row.data ? (game as FavoriteGame) : null,
    }
  }

  /**
   * Matches saved from the site carry no row for the app: made once from the stored games, from
   * the saved player's side (as the site draws them), and kept. One core does not store stays
   * without; it is still listed, so the app never takes it for a removed one.
   */
  private async draw(userId: string, matches: Row[]) {
    const missing = matches.filter((r) => !r.data).slice(0, DRAWN.chunk * DRAWN.chunks)
    if (!missing.length) return
    try {
      const owned = await db
        .from('invade_owned_account')
        .where('user_id', userId)
        .whereNull('removed_at')
        .select('puuid')
      const own = new Set(owned.map((o) => o.puuid as string))
      for (let i = 0; i < missing.length; i += DRAWN.chunk) {
        const rows = missing.slice(i, i + DRAWN.chunk)
        const games = (await matchRepository.getByIds(rows.map((r) => r.target_id))) as Match[]
        const byId = new Map(games.map((g) => [g.matchId, g]))
        for (const row of rows) {
          const match = byId.get(row.target_id)
          const player =
            match?.participants.find((p) => p.puuid === row.puuid) ??
            match?.participants.find((p) => own.has(p.puuid)) ??
            match?.participants[0]
          if (!match || !player) continue
          const data: GameData = {
            label: '',
            player: null,
            championId: player.championId,
            queueId: match.queueId,
            win: Boolean(player.win),
            remake: isRemake(match),
            kills: player.kills,
            deaths: player.deaths,
            assists: player.assists,
            creation: match.gameStartMs,
            duration: match.duration,
          }
          // Only what nobody wrote meanwhile: the app's own row is never replaced.
          await db
            .from('invade_saved')
            .where('id', row.id)
            .whereNull('data')
            .update({ data: JSON.stringify(data), puuid: player.puuid })
          row.data = data
          row.puuid = player.puuid
        }
      }
    } catch (error) {
      // The games are read again next time; the list goes without them.
      logger.warn({ err: error }, 'saved matches not drawn for the app')
    }
  }

  /**
   * Applies the app's changes and answers the whole list. Each change stands alone: one that
   * cannot be kept (a clip that is gone, a full account) is refused by itself, so it never holds
   * back the others.
   */
  async sync(
    user: SignedIn,
    input: unknown
  ): Promise<AccountFavorites & { refused: RefusedChange[] }> {
    if (!Array.isArray(input) || input.length > FAVORITE_LIMITS.ops) {
      throw AccountError.invalid(`Send up to ${FAVORITE_LIMITS.ops} changes.`)
    }
    const refused: RefusedChange[] = []
    await db.transaction(async (trx) => {
      await trx.from('invade_user').where('id', user.id).forUpdate().firstOrFail()
      const now = Date.now()
      const kept = await this.totals(trx, user.id)
      for (const raw of input) {
        try {
          await this.apply(trx, user.id, favoriteOp(raw, now), kept)
        } catch (error) {
          if (!(error instanceof AccountError)) throw error
          const { op, kind, id } = (raw ?? {}) as Row
          refused.push({ op, kind, id, code: error.code ?? 'E_ACCOUNT_INVALID' })
        }
      }
      await this.trim(trx, user.id)
    })
    return { ...(await this.list(user.id)), refused }
  }

  private async totals(trx: TransactionClientContract, userId: string) {
    const [[saved], [pages]] = [
      await trx.from('invade_saved').where('user_id', userId).count('* as total'),
      await trx.from('invade_favorite').where('user_id', userId).count('* as total'),
    ]
    return { saved: Number(saved.total), pages: Number(pages.total) }
  }

  private async apply(
    trx: TransactionClientContract,
    userId: string,
    change: FavoriteOp,
    kept: { saved: number; pages: number }
  ) {
    const { kind, id, at } = change
    const page = isPageKind(kind)
    const table = page ? 'invade_favorite' : 'invade_saved'
    const where = { user_id: userId, kind, target_id: id }
    const row = await trx.from(table).where(where).first()
    const removed = await trx.from('invade_favorite_removed').where(where).first()
    const known = {
      savedAt: row ? new Date(row.created_at) : null,
      removedAt: removed ? new Date(removed.removed_at) : null,
    }
    // Something later already happened to it: this change is done, and changes nothing.
    if (!stands(change, known)) return

    if (change.op === 'unsave') {
      if (row) {
        await trx.from(table).where(where).delete()
        kept[page ? 'pages' : 'saved']--
      }
      return rememberRemoval(trx, userId, kind, id, at)
    }

    const newer = !row || at > known.savedAt!
    if (page) {
      if (!row) this.room(kept.pages, FAVORITE_LIMITS.kept)
      const values = { label: change.label, created_at: at }
      if (!row) {
        await trx.table(table).insert({ ...where, ...values })
        kept.pages++
      } else if (newer) await trx.from(table).where(where).update(values)
    } else {
      if (!row) {
        if (kind === 'clip') await savedService.checkClip(trx, userId, id)
        // A game of the app's own is kept even before core has it: its row says it all.
        else if (!change.game) await savedService.checkMatch(id)
        this.room(kept.saved, ACCOUNT_LIMITS.saved)
      }
      const values: Row = { created_at: newer ? at : known.savedAt }
      if (kind === 'match' && change.game && (newer || !row.data)) {
        const puuid = await this.side(trx, change.player)
        const data: GameData = { ...change.game, label: change.label, player: change.player }
        // An older star does not turn the game to another player's side.
        if (newer || !row.puuid || row.puuid === puuid) {
          Object.assign(values, { puuid, data: JSON.stringify(data) })
        }
      }
      if (!row) {
        await trx.table(table).insert({ ...where, ...values })
        kept.saved++
      } else await trx.from(table).where(where).update(values)
    }
    if (removed) await forgetRemoval(trx, userId, kind, id)
  }

  private room(total: number, limit: number) {
    if (total >= limit) {
      throw AccountError.limit(`You can keep up to ${limit.toLocaleString('en-US')} of these.`)
    }
  }

  /** A player's API PUUID: a raw one is mapped through its alias (§3), never looked up. */
  private async side(trx: TransactionClientContract, player: string | null) {
    if (!player || !UUID.test(player)) return player
    const alias = await trx
      .from('riot_puuid_alias')
      .where('raw_puuid', player.toLowerCase())
      .whereNot('status', 'conflict')
      .first()
    return (alias?.puuid as string | undefined) ?? null
  }

  /** The oldest removals go once there are many: they only matter to computers long offline. */
  private async trim(trx: TransactionClientContract, userId: string) {
    const oldest = await trx
      .from('invade_favorite_removed')
      .where('user_id', userId)
      .orderBy('removed_at', 'desc')
      .offset(FAVORITE_LIMITS.removed)
      .limit(1)
      .select('removed_at')
      .first()
    if (!oldest) return
    await trx
      .from('invade_favorite_removed')
      .where('user_id', userId)
      .where('removed_at', '<=', oldest.removed_at)
      .delete()
  }
}

export default new FavoritesService()
