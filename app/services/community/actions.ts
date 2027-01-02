import db from '@adonisjs/lucid/services/db'
import { AccountError } from '#services/accounts/errors'
import type { SignedIn } from '#services/accounts/session_service'
import clipService from '#services/clips/clip_service'
import commentService from '#services/clips/comments'
import followService from '#services/social/follows'
import reportService, { type ReportInput } from '#services/moderation/reports'
import { absolute, UUID } from '#services/social/cards'
import { clipKey, clipStore, READ_SECONDS } from '#services/clips/storage'
import { servedVideoKey } from '#services/clips/compression'
import communityPeople, { PERSON_JOIN } from '#services/community/people'
import communityItems, { ITEM_ID, type ItemRow } from '#services/community/items'
import communityThreads, { cleanText, threadKey, type ThreadRef } from '#services/community/threads'
import communityGames from '#services/community/games'
import notify from '#services/community/notify'
import { COMMUNITY_LIMITS, type Comment } from '#services/community/types'
import type { Clip } from '../../../inertia/lib/clip_types.js'

/**
 * What people do in the feed: comment (one level of replies), GG, follow, block, report. A thread
 * is a clip's (its comments live with the clip, the same on its page), a feed item's, or a game's
 * (the post-game: only that game's players read and write there).
 */

/** A thread the person may read, and what writing in it takes. */
interface Thread {
  ref: ThreadRef
  /** Who wrote what the thread is about. */
  owner: string | null
  clip: Clip | null
  item: ItemRow | null
  matchId: string | null
}

const gone = () => AccountError.notFound('This is gone.')

class CommunityActions {
  /**
   * `<item id>` (a clip shared in the feed answers with its clip's thread) or `clip:<id>`, as the
   * person may see it.
   */
  async thread(user: SignedIn, ref: unknown): Promise<Thread> {
    if (typeof ref !== 'string') throw gone()
    if (ref.startsWith('clip:')) {
      const clip = await clipService.find(ref.slice(5), user.id)
      if (!clip || (await communityPeople.blocked(user.id, clip.author.id))) throw gone()
      return {
        ref: { kind: 'clip', id: clip.id },
        owner: clip.author.id,
        clip,
        item: null,
        matchId: clip.matchId,
      }
    }
    if (!ITEM_ID.test(ref)) throw gone()
    const row = await db.from('invade_feed_item').where('id', ref).first()
    if (!row) throw gone()
    if (row.kind === 'game' && !row.group_id) {
      await this.playedIn(user.id, row.match_id)
      const [item] = await db
        .rawQuery(
          `SELECT i.*, i.id::text AS id, i.mentions::text[] AS mentions FROM invade_feed_item i WHERE i.id = ?`,
          [ref]
        )
        .then((r) => r.rows as ItemRow[])
      return {
        ref: { kind: 'item', id: ref },
        owner: null,
        clip: null,
        item,
        matchId: row.match_id,
      }
    }
    const item = await communityItems.seen(ref, user.id)
    if (!item) throw gone()
    // A group's item keeps its own thread, its clip's stays public.
    if (item.clip_id && !item.group_id) {
      const clip = await clipService.find(item.clip_id, user.id)
      if (!clip) throw gone()
      return {
        ref: { kind: 'clip', id: clip.id },
        owner: clip.author.id,
        clip,
        item,
        matchId: clip.matchId,
      }
    }
    return {
      ref: { kind: 'item', id: item.id },
      owner: item.author_id,
      clip: null,
      item,
      matchId: item.match_id,
    }
  }

  /**
   * A clip's whole thread as its page in the app reads it: the comments (with the moments they
   * name), the GGs on the clip and whether one is the viewer's.
   */
  async clipThread(user: SignedIn, id: unknown) {
    if (typeof id !== 'string') throw gone()
    const thread = await this.thread(user, `clip:${id}`)
    const comments = await this.comments(user, `clip:${id}`)
    return { comments, gg: thread.clip!.gg, mine: thread.clip!.ggByViewer }
  }

  /**
   * A clip's poster and video as the app's player loads them: addresses for this viewer (a clip
   * shared with friends included), straight to the clip storage when it signs reads, valid until
   * `expires` (epoch ms). The public `/clips/<id>.mp4` only knows the website's signed-in visitor,
   * and the app's window is never signed in there.
   */
  async clipMedia(user: SignedIn, id: unknown) {
    if (typeof id !== 'string') throw gone()
    const thread = await this.thread(user, `clip:${id}`)
    const clipId = thread.clip!.id
    const store = clipStore()
    const [video, poster] = await Promise.all([
      servedVideoKey(clipId).then((key) => store.url(key)),
      store.url(clipKey(clipId, 'poster')),
    ])
    return {
      video: video ?? absolute(`/clips/${clipId}.mp4`),
      poster: poster ?? absolute(`/clips/${clipId}.jpg`),
      // A minute short of the signature's end, so a player never starts on an address about to lapse.
      expires: video ? Date.now() + (READ_SECONDS - 60) * 1000 : null,
    }
  }

  /** Its owner changes who may watch a clip: everyone, friends, the link (its feed item follows). */
  async clipAudience(user: SignedIn, id: unknown, visibility: unknown) {
    if (!['everyone', 'friends', 'link'].includes(visibility as string)) {
      throw AccountError.invalid('Choose who can watch it.')
    }
    await clipService.edit(user, id, { visibility })
  }

  /** The person played in the game (one of their League accounts is among its players). */
  private async playedIn(userId: string, matchId: string | null) {
    const owned = await this.owned(userId)
    const seats = matchId ? await communityGames.seats(matchId, owned) : []
    if (!seats.length) {
      throw new AccountError(
        'Only the players of this game can read and write here.',
        403,
        'E_NOT_IN_GAME'
      )
    }
    return seats
  }

  private async owned(userId: string) {
    const rows = await db
      .from('invade_owned_account')
      .where('user_id', userId)
      .whereNull('removed_at')
      .select('puuid')
    return rows.map((r) => String(r.puuid))
  }

  /** A thread's comments, whole (200 conversations, every reply). */
  async comments(user: SignedIn, ref: unknown): Promise<Comment[]> {
    const thread = await this.thread(user, ref)
    const key = threadKey(thread.ref)
    const loaded = await communityThreads.load([thread.ref], user.id, {
      top: COMMUNITY_LIMITS.thread,
      replies: 50,
      owners: new Map([[key, thread.owner]]),
    })
    return loaded.get(key) ?? []
  }

  /**
   * A comment, or a reply to a conversation (never to a reply). A clip keeps its own rule (its
   * owner may turn comments off or keep them to the game's players). Mentions: the ids given, or
   * the `@names` of people the writer follows or is followed by.
   */
  async comment(
    user: SignedIn,
    input: { item?: unknown; text?: unknown; parent?: unknown; mentions?: unknown; atMs?: unknown }
  ): Promise<Comment> {
    const thread = await this.thread(user, input.item)
    const text = cleanText(input.text)
    if (!text) throw AccountError.invalid(`Write 1 to ${COMMUNITY_LIMITS.text} characters.`)
    // A group's thread tells no one outside it: no mentions there.
    const mentions = thread.item?.group_id
      ? []
      : Array.isArray(input.mentions)
        ? await communityItems.mentionable(user.id, input.mentions)
        : await this.mentionsIn(user.id, text)
    let id: string
    let parentWriter: string | null = null
    if (thread.clip) {
      id = await commentService.add(user, thread.clip, {
        body: text,
        parentId: input.parent ?? null,
        atMs: input.atMs,
        mentions,
      })
      if (input.parent)
        parentWriter = await commentService
          .find(thread.clip.id, String(input.parent))
          .then((parent) => parent?.userId ?? null)
    } else {
      let parentId: string | null = null
      if (input.parent !== undefined && input.parent !== null) {
        const parent =
          typeof input.parent === 'string' && UUID.test(input.parent)
            ? await db
                .from('invade_clip_comment')
                .where({ id: input.parent, item_id: thread.ref.id })
                .first()
            : null
        if (!parent || parent.parent_id) throw AccountError.notFound('This comment is gone.')
        parentId = parent.id
        parentWriter = parent.user_id
      }
      const [{ total }] = await db
        .from('invade_clip_comment')
        .where('item_id', thread.ref.id)
        .count('* as total')
      if (Number(total) >= 2000) throw AccountError.limit('This cannot take more comments.')
      const champion = thread.matchId
        ? await commentService.championIn(user.id, thread.matchId)
        : null
      const [row] = await db
        .table('invade_clip_comment')
        .insert({
          item_id: thread.ref.id,
          user_id: user.id,
          parent_id: parentId,
          body: text,
          champion_id: champion,
          mentions: `{${mentions.join(',')}}`,
        })
        .returning('id')
      id = String(row.id ?? row)
      const told = parentId ? parentWriter : thread.owner
      await notify.send([
        ...(told
          ? [
              {
                to: told,
                actor: user.id,
                kind: parentId ? ('reply' as const) : ('comment' as const),
                itemId: thread.ref.id,
                commentId: id,
              },
            ]
          : []),
        ...mentions
          .filter((m) => m !== told)
          .map((m) => ({
            to: m,
            actor: user.id,
            kind: 'mention' as const,
            itemId: thread.ref.id,
            commentId: id,
          })),
      ])
    }
    const loaded = await this.comments(user, input.item)
    const found = loaded.flatMap((c) => [c, ...c.replies]).find((c) => c.id === id)
    if (!found) throw gone()
    return found
  }

  /** The `@names` in a text that are people the writer follows or is followed by. */
  private async mentionsIn(userId: string, text: string): Promise<string[]> {
    if (!text.includes('@')) return []
    const result = await db.rawQuery(
      `SELECT DISTINCT u.id FROM (
         SELECT target_id::uuid AS id FROM invade_follow
         WHERE follower_id = :me AND target_kind = 'user'
         UNION SELECT follower_id FROM invade_follow
         WHERE target_kind = 'user' AND target_id = :me::text
       ) r
       JOIN invade_user u ON u.id = r.id
       ${PERSON_JOIN}
       WHERE position(lower('@' || COALESCE(m.game_name::text, u.display_name)) IN lower(:words)) > 0
          OR position(lower('@' || u.handle) IN lower(:words)) > 0
       LIMIT ${COMMUNITY_LIMITS.mentions}`,
      { me: userId, words: text }
    )
    return communityItems.mentionable(
      userId,
      result.rows.map((r: { id: string }) => r.id)
    )
  }

  /** Deletes a comment (and its replies): its writer, or the owner of what it is about. */
  async deleteComment(user: SignedIn, id: unknown) {
    const row =
      typeof id === 'string' && UUID.test(id)
        ? await db.from('invade_clip_comment').where('id', id).first()
        : null
    if (!row) throw AccountError.notFound('This comment is gone.')
    if (row.clip_id) {
      const clip = await clipService.find(row.clip_id, user.id)
      if (!clip) throw gone()
      return commentService.remove(user, clip, id)
    }
    const item = await db.from('invade_feed_item').where('id', row.item_id).first()
    if (row.user_id !== user.id && item?.author_id !== user.id) {
      throw new AccountError(
        'Only its writer or the post’s author can delete it.',
        403,
        'E_NOT_YOURS'
      )
    }
    await commentService.purge([row.id])
  }

  /**
   * A GG on an item (its clip's, for a shared clip) or on a comment, given or taken back; never on
   * one's own. Answers how many it now has.
   */
  async gg(user: SignedIn, input: { item?: unknown; comment?: unknown; on?: unknown }) {
    const on = input.on !== false
    const thread = await this.thread(user, input.item)
    if (thread.clip) {
      const target =
        typeof input.comment === 'string'
          ? ({ kind: 'comment', id: input.comment } as const)
          : ({ kind: 'clip', id: thread.clip.id } as const)
      const answer = await commentService.gg(user, thread.clip, target, on)
      return { gg: answer.gg, mine: on }
    }
    let target: {
      kind: 'item' | 'comment'
      id: string
      owner: string | null
      commentId: string | null
    }
    if (typeof input.comment === 'string') {
      const row = UUID.test(input.comment)
        ? await db
            .from('invade_clip_comment')
            .where({ id: input.comment, item_id: thread.ref.id })
            .first()
        : null
      if (!row) throw AccountError.notFound('This comment is gone.')
      target = { kind: 'comment', id: row.id, owner: row.user_id, commentId: row.id }
    } else {
      target = { kind: 'item', id: thread.ref.id, owner: thread.owner, commentId: null }
    }
    if (target.owner === user.id) throw AccountError.invalid('This is your own.')
    const key = { user_id: user.id, target_kind: target.kind, target_id: target.id }
    if (on) {
      const inserted = await db
        .knexQuery()
        .table('invade_gg')
        .insert(key)
        .onConflict(['user_id', 'target_kind', 'target_id'])
        .ignore()
        .returning('user_id')
      if (inserted.length && target.owner) {
        await notify.send([
          {
            to: target.owner,
            actor: user.id,
            kind: 'gg',
            itemId: thread.ref.id,
            commentId: target.commentId,
            target: { kind: target.kind, id: target.id },
          },
        ])
      }
    } else {
      await db.from('invade_gg').where(key).delete()
      await notify.retract({
        actor: user.id,
        kind: 'gg',
        target: { kind: target.kind, id: target.id },
      })
    }
    const [{ total }] = await db
      .from('invade_gg')
      .where({ target_kind: target.kind, target_id: target.id })
      .count('* as total')
    return { gg: Number(total), mine: on }
  }

  /** Follows a person, or asks to when they approve new followers; or stops. */
  async follow(user: SignedIn, id: unknown, on: boolean) {
    if (typeof id !== 'string') throw AccountError.invalid('Unknown person.')
    const [kind, target] = id.startsWith('pro:')
      ? (['pro', id.slice(4)] as const)
      : (['user', id] as const)
    if (kind === 'user' && (await communityPeople.blocked(user.id, target))) {
      throw AccountError.notFound('This person is not on Invade.')
    }
    await db.transaction(async (trx) => {
      if (on) await followService.follow(trx, user.id, kind, target)
      else {
        await followService.unfollow(trx, user.id, kind, target)
        if (kind === 'user') {
          await trx
            .from('invade_follow_request')
            .where({ follower_id: user.id, target_id: target })
            .delete()
        }
      }
    })
  }

  /** The person approves (or not) a follow they were asked for. */
  async answerRequest(user: SignedIn, follower: unknown, yes: boolean) {
    if (typeof follower !== 'string' || !UUID.test(follower))
      throw AccountError.invalid('Unknown person.')
    const deleted = await db
      .from('invade_follow_request')
      .where({ follower_id: follower, target_id: user.id })
      .delete()
    if (!deleted || !yes) return
    await db
      .knexQuery()
      .table('invade_follow')
      .insert({ follower_id: follower, target_kind: 'user', target_id: user.id })
      .onConflict(['follower_id', 'target_kind', 'target_id'])
      .ignore()
  }

  /**
   * Blocks a person: follows and asks both ways end, neither sees the other's posts, comments or
   * presence, and neither can follow, mention or GG the other until it is lifted.
   */
  async block(user: SignedIn, id: unknown, on: boolean) {
    if (typeof id !== 'string' || !UUID.test(id) || id === user.id) {
      throw AccountError.invalid('Unknown person.')
    }
    if (!on) {
      await db.from('invade_block').where({ user_id: user.id, blocked_id: id }).delete()
      return
    }
    const exists = await db.from('invade_user').where('id', id).first()
    if (!exists) throw AccountError.notFound('This person is not on Invade.')
    await db.transaction(async (trx) => {
      await trx
        .knexQuery()
        .table('invade_block')
        .insert({ user_id: user.id, blocked_id: id })
        .onConflict(['user_id', 'blocked_id'])
        .ignore()
      await trx.rawQuery(
        `DELETE FROM invade_follow WHERE target_kind = 'user'
           AND ((follower_id = :a AND target_id = :b::text) OR (follower_id = :b AND target_id = :a::text))`,
        { a: user.id, b: id }
      )
      await trx.rawQuery(
        `DELETE FROM invade_follow_request
         WHERE (follower_id = :a AND target_id = :b) OR (follower_id = :b AND target_id = :a)`,
        { a: user.id, b: id }
      )
      await trx.rawQuery(
        `DELETE FROM invade_league_friend
         WHERE (user_id = :a AND friend_id = :b) OR (user_id = :b AND friend_id = :a)`,
        { a: user.id, b: id }
      )
    })
  }

  /**
   * Reports an item, a clip or a comment to the team (once each, never one's own), or a person
   * (`person`: their account id, or a League account they show on their profile, by its API
   * PUUID): their name, picture or what they do, with no post to point at.
   */
  async report(
    user: SignedIn,
    input: { item?: unknown; comment?: unknown; person?: unknown } & ReportInput
  ) {
    if (input.item === undefined && typeof input.person === 'string') {
      // Someone the person blocked may still be reported.
      const id = await communityPeople.resolve(input.person)
      if (!id) throw AccountError.notFound('This person is not on Invade.')
      return reportService.person(user, id, input)
    }
    const thread = await this.thread(user, input.item)
    if (thread.clip) {
      if (typeof input.comment === 'string') {
        return reportService.comment(user, thread.clip, input.comment, input)
      }
      return reportService.clip(user, thread.clip, input)
    }
    if (typeof input.comment === 'string') {
      const row = UUID.test(input.comment)
        ? await db
            .from('invade_clip_comment')
            .where({ id: input.comment, item_id: thread.ref.id })
            .first()
        : null
      if (!row) throw AccountError.notFound('This comment is gone.')
      return reportService.save(user, input, {
        kind: 'comment',
        id: row.id,
        clipId: null,
        authorId: row.user_id,
        excerpt: row.body,
      })
    }
    if (!thread.owner) throw AccountError.invalid('This cannot be reported.')
    return reportService.save(user, input, {
      kind: 'item',
      id: thread.ref.id,
      clipId: null,
      authorId: thread.owner,
      excerpt: thread.item?.text || 'A post',
    })
  }
}

export default new CommunityActions()
