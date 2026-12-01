import { BaseSchema } from '@adonisjs/lucid/schema'

/**
 * The community: posts and the feed's automatic items, the notifications people get, their
 * privacy choices for the feed, blocks, and the League friends matched once.
 *
 * Mostly new tables. The existing ones are only widened, never narrowed, and no row of them
 * changes meaning:
 *
 * - `invade_clip_comment` also holds the comments on a feed item (`item_id`, the clip left null)
 *   and the people a comment mentions;
 * - `invade_gg` also takes a GG on a feed item (`target_kind = 'item'`);
 * - a clip, and a person's default for new clips, may also be for their friends
 *   (`visibility = 'friends'`); `everyone`, `link` and `private` keep their meaning;
 * - `invade_report` also takes a report on a feed item (its clip then null).
 *
 * What already happened (comments, replies, GGs, follows, clips everyone may watch) is copied
 * into the notifications and the feed so both start complete. Each step is idempotent.
 */
export default class CreateInvadeCommunity extends BaseSchema {
  async up() {
    /**
     * One thing in the feed: a post (text, with a clip or a game attached), a game's thread (the
     * post-game's comments, `kind = 'game'`, never listed), or an item made by core from what is
     * already stored (a sitting, a promotion, a pro's game, a champion that moved this patch).
     *
     * `facet` is what the feed's filters pick; `data` the kind's own fields, written once (a game
     * never changes once played). `dedupe` keeps an automatic item from being made twice.
     */
    this.schema.createTable('invade_feed_item', (t) => {
      t.bigIncrements('id').primary()
      t.uuid('author_id').nullable().references('id').inTable('invade_user').onDelete('CASCADE')
      // A pro's game: the pro, who may have no Invade account.
      t.string('pro_slug', 64).nullable()
      t.string('kind', 8).notNullable()
      t.string('facet', 5).notNullable()
      t.string('audience', 8).notNullable().defaultTo('everyone')
      t.string('text', 500).notNullable().defaultTo('')
      t.string('clip_id', 16).nullable().references('id').inTable('invade_clip').onDelete('CASCADE')
      t.text('match_id').nullable()
      t.text('puuid').nullable()
      t.integer('champion_id').nullable()
      t.integer('queue_id').nullable()
      t.jsonb('data').notNullable().defaultTo('{}')
      t.specificType('mentions', 'uuid[]').notNullable().defaultTo('{}')
      t.string('dedupe', 160).nullable().unique()
      t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(this.now())
      t.check(
        `kind IN ('post', 'game', 'sitting', 'rank', 'pro', 'patch', 'line', 'thread')`,
        [],
        'invade_feed_item_kind'
      )
      t.check(`facet IN ('post', 'clip', 'game', 'rank', 'none')`, [], 'invade_feed_item_facet')
      t.check(`audience IN ('everyone', 'friends')`, [], 'invade_feed_item_audience')
      t.check(`author_id IS NOT NULL OR kind IN ('pro', 'patch')`, [], 'invade_feed_item_author')
    })
    // A person's items, newest first (their posts; the Friends feed reads one range per author),
    // and the same split by filter.
    this.schema.raw(`
      CREATE INDEX invade_feed_item_author_idx
      ON invade_feed_item (author_id, created_at DESC, id DESC)
    `)
    this.schema.raw(`
      CREATE INDEX invade_feed_item_author_facet_idx
      ON invade_feed_item (author_id, facet, created_at DESC, id DESC)
    `)
    // Recommended's candidates: the recent items everyone may see.
    this.schema.raw(`
      CREATE INDEX invade_feed_item_public_idx
      ON invade_feed_item (created_at DESC, id DESC)
      WHERE audience = 'everyone' AND facet <> 'none'
    `)
    // A pro's items.
    this.schema.raw(`
      CREATE INDEX invade_feed_item_pro_idx
      ON invade_feed_item (pro_slug, created_at DESC, id DESC)
      WHERE pro_slug IS NOT NULL
    `)
    // One item per clip; the items of a game.
    this.schema.raw(`
      CREATE UNIQUE INDEX invade_feed_item_clip_uq
      ON invade_feed_item (clip_id) WHERE clip_id IS NOT NULL
    `)
    this.schema.raw(`
      CREATE INDEX invade_feed_item_match_idx
      ON invade_feed_item (match_id) WHERE match_id IS NOT NULL
    `)
    // Search in what was written.
    this.schema.raw(`
      CREATE INDEX invade_feed_item_text_idx
      ON invade_feed_item USING gin (to_tsvector('simple', text))
      WHERE text <> ''
    `)

    /** Comments on feed items, beside the comments on clips; who a comment mentions. */
    this.schema.raw(`
      ALTER TABLE invade_clip_comment
        ALTER COLUMN clip_id DROP NOT NULL,
        ADD COLUMN IF NOT EXISTS item_id bigint NULL
          REFERENCES invade_feed_item (id) ON DELETE CASCADE,
        ADD COLUMN IF NOT EXISTS mentions uuid[] NOT NULL DEFAULT '{}'
    `)
    this.schema.raw(`
      ALTER TABLE invade_clip_comment
        ADD CONSTRAINT invade_clip_comment_thread CHECK (num_nonnulls(clip_id, item_id) = 1)
    `)
    this.schema.raw(`
      CREATE INDEX IF NOT EXISTS invade_clip_comment_item_idx
      ON invade_clip_comment (item_id, created_at) WHERE item_id IS NOT NULL
    `)
    this.schema.raw(`
      CREATE INDEX IF NOT EXISTS invade_clip_comment_text_idx
      ON invade_clip_comment USING gin (to_tsvector('simple', body))
    `)

    // The newest GGs of one thing first (the faces under an item).
    this.schema.raw(`
      CREATE INDEX IF NOT EXISTS invade_gg_target_time_idx
      ON invade_gg (target_kind, target_id, created_at DESC)
    `)

    // People by the start of their handle or name (the community's search).
    this.schema.raw(`
      CREATE INDEX IF NOT EXISTS invade_user_handle_prefix_idx
      ON invade_user (handle text_pattern_ops)
    `)
    this.schema.raw(`
      CREATE INDEX IF NOT EXISTS invade_user_name_prefix_idx
      ON invade_user (lower(display_name) text_pattern_ops)
    `)

    /** A GG on a feed item. */
    this.schema.raw(`
      ALTER TABLE invade_gg
        DROP CONSTRAINT IF EXISTS invade_gg_target_kind,
        ADD CONSTRAINT invade_gg_target_kind CHECK (target_kind IN ('clip', 'comment', 'item'))
    `)

    /** A clip, and the default for new clips, may be for friends only. */
    this.schema.raw(`
      ALTER TABLE invade_clip
        DROP CONSTRAINT IF EXISTS invade_clip_visibility,
        ADD CONSTRAINT invade_clip_visibility
          CHECK (visibility IN ('everyone', 'friends', 'link', 'private'))
    `)
    this.schema.raw(`
      ALTER TABLE invade_user
        DROP CONSTRAINT IF EXISTS invade_user_clip_visibility,
        ADD CONSTRAINT invade_user_clip_visibility
          CHECK (clip_visibility IN ('everyone', 'friends', 'link', 'private'))
    `)

    /** A report on a feed item. */
    this.schema.raw(`
      ALTER TABLE invade_report
        ALTER COLUMN clip_id DROP NOT NULL,
        DROP CONSTRAINT IF EXISTS invade_report_target_kind,
        ADD CONSTRAINT invade_report_target_kind CHECK (target_kind IN ('clip', 'comment', 'item'))
    `)

    /**
     * What a person is told about: a GG, a comment on what they posted, a reply, a mention, a
     * new follower. Written when it happens (one row per person told), read newest first. A GG
     * or a follow taken back takes its row; a deleted comment, item or clip takes its rows.
     */
    this.schema.createTable('invade_notification', (t) => {
      t.bigIncrements('id').primary()
      t.uuid('user_id').notNullable().references('id').inTable('invade_user').onDelete('CASCADE')
      t.uuid('actor_id').notNullable().references('id').inTable('invade_user').onDelete('CASCADE')
      t.string('kind', 8).notNullable()
      t.bigInteger('item_id')
        .nullable()
        .references('id')
        .inTable('invade_feed_item')
        .onDelete('CASCADE')
      t.string('clip_id', 16).nullable().references('id').inTable('invade_clip').onDelete('CASCADE')
      // The comment written (a comment, a reply, a mention in it), or the comment a GG is on.
      t.uuid('comment_id')
        .nullable()
        .references('id')
        .inTable('invade_clip_comment')
        .onDelete('CASCADE')
      // What a GG is on: `item`, `clip` or `comment`, and its id.
      t.string('target_kind', 8).nullable()
      t.text('target_id').nullable()
      t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(this.now())
      t.check(
        `kind IN ('gg', 'comment', 'reply', 'mention', 'follow')`,
        [],
        'invade_notification_kind'
      )
    })
    this.schema.raw(`
      CREATE INDEX invade_notification_user_idx
      ON invade_notification (user_id, created_at DESC, id DESC)
    `)
    this.schema.raw(`
      CREATE UNIQUE INDEX invade_notification_gg_uq
      ON invade_notification (user_id, actor_id, target_kind, target_id) WHERE kind = 'gg'
    `)
    this.schema.raw(`
      CREATE UNIQUE INDEX invade_notification_follow_uq
      ON invade_notification (user_id, actor_id) WHERE kind = 'follow'
    `)
    // The foreign keys' deletes, and an actor's rows when their account goes.
    this.schema.raw(`
      CREATE INDEX invade_notification_actor_idx ON invade_notification (actor_id)
    `)
    this.schema.raw(`
      CREATE INDEX invade_notification_item_idx
      ON invade_notification (item_id) WHERE item_id IS NOT NULL
    `)
    this.schema.raw(`
      CREATE INDEX invade_notification_clip_idx
      ON invade_notification (clip_id) WHERE clip_id IS NOT NULL
    `)
    this.schema.raw(`
      CREATE INDEX invade_notification_comment_idx
      ON invade_notification (comment_id) WHERE comment_id IS NOT NULL
    `)

    /**
     * A person's choices for the feed (Settings > Privacy) and its bookkeeping. No row: the
     * defaults. `reach` is who sees their games, posts and clips in the feed: it caps the
     * audience of everything they post. `presence`: people their reach allows see them in game.
     */
    this.schema.createTable('invade_social_settings', (t) => {
      t.uuid('user_id').primary().references('id').inTable('invade_user').onDelete('CASCADE')
      t.string('reach', 8).notNullable().defaultTo('friends')
      t.string('audience', 8).notNullable().defaultTo('friends')
      t.boolean('share_clips').notNullable().defaultTo(true)
      t.boolean('best_game').notNullable().defaultTo(true)
      t.boolean('promotions').notNullable().defaultTo(true)
      t.boolean('casual').notNullable().defaultTo(false)
      t.boolean('presence').notNullable().defaultTo(true)
      t.timestamp('private_until', { useTz: true }).nullable()
      t.boolean('approve').notNullable().defaultTo(false)
      // Notifications older than this are read.
      t.timestamp('notifications_seen_at', { useTz: true }).nullable()
      // When the League client's friends were last matched, and how many there were.
      t.timestamp('league_matched_at', { useTz: true }).nullable()
      t.integer('league_total').nullable()
      t.timestamp('updated_at', { useTz: true }).notNullable().defaultTo(this.now())
      t.check(`reach IN ('everyone', 'friends', 'none')`, [], 'invade_social_settings_reach')
      t.check(`audience IN ('everyone', 'friends')`, [], 'invade_social_settings_audience')
    })

    /** A follow waiting for the person followed to say yes (they approve new followers). */
    this.schema.createTable('invade_follow_request', (t) => {
      t.uuid('follower_id')
        .notNullable()
        .references('id')
        .inTable('invade_user')
        .onDelete('CASCADE')
      t.uuid('target_id').notNullable().references('id').inTable('invade_user').onDelete('CASCADE')
      t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(this.now())
      t.primary(['follower_id', 'target_id'])
      t.index(['target_id', 'created_at'])
    })

    /** A person blocks another: neither sees the other's posts, comments or presence. */
    this.schema.createTable('invade_block', (t) => {
      t.uuid('user_id').notNullable().references('id').inTable('invade_user').onDelete('CASCADE')
      t.uuid('blocked_id').notNullable().references('id').inTable('invade_user').onDelete('CASCADE')
      t.timestamp('created_at', { useTz: true }).notNullable().defaultTo(this.now())
      t.primary(['user_id', 'blocked_id'])
      t.index(['blocked_id'])
      t.check(`user_id <> blocked_id`, [], 'invade_block_self')
    })

    /**
     * The people on Invade a person's League client lists as friends, from the one match they
     * asked for. Only Invade accounts are kept: nothing about the other friends.
     */
    this.schema.createTable('invade_league_friend', (t) => {
      t.uuid('user_id').notNullable().references('id').inTable('invade_user').onDelete('CASCADE')
      t.uuid('friend_id').notNullable().references('id').inTable('invade_user').onDelete('CASCADE')
      t.timestamp('matched_at', { useTz: true }).notNullable().defaultTo(this.now())
      t.primary(['user_id', 'friend_id'])
      t.index(['friend_id'])
    })

    this.defer(async (db) => {
      // Clips everyone may watch were shared: they start in the feed.
      await db.rawQuery(`
        INSERT INTO invade_feed_item
          (author_id, kind, facet, audience, clip_id, match_id, puuid, champion_id, created_at)
        SELECT c.user_id, 'post', 'clip', 'everyone', c.id, c.match_id, c.puuid, c.champion_id,
               COALESCE(c.ready_at, c.created_at)
        FROM invade_clip c
        WHERE c.status = 'ready' AND c.visibility = 'everyone'
        ON CONFLICT DO NOTHING
      `)
      // What people were already told about, from what is stored.
      await db.rawQuery(`
        INSERT INTO invade_notification (user_id, actor_id, kind, clip_id, comment_id, created_at)
        SELECT c.user_id, cc.user_id, 'comment', cc.clip_id, cc.id, cc.created_at
        FROM invade_clip_comment cc JOIN invade_clip c ON c.id = cc.clip_id
        WHERE cc.parent_id IS NULL AND cc.user_id <> c.user_id
      `)
      await db.rawQuery(`
        INSERT INTO invade_notification (user_id, actor_id, kind, clip_id, comment_id, created_at)
        SELECT p.user_id, r.user_id, 'reply', r.clip_id, r.id, r.created_at
        FROM invade_clip_comment r JOIN invade_clip_comment p ON p.id = r.parent_id
        WHERE r.user_id <> p.user_id
      `)
      await db.rawQuery(`
        INSERT INTO invade_notification
          (user_id, actor_id, kind, clip_id, target_kind, target_id, created_at)
        SELECT c.user_id, g.user_id, 'gg', c.id, 'clip', c.id, g.created_at
        FROM invade_gg g JOIN invade_clip c ON g.target_kind = 'clip' AND c.id = g.target_id
        WHERE g.user_id <> c.user_id
        ON CONFLICT DO NOTHING
      `)
      await db.rawQuery(`
        INSERT INTO invade_notification
          (user_id, actor_id, kind, clip_id, comment_id, target_kind, target_id, created_at)
        SELECT cc.user_id, g.user_id, 'gg', cc.clip_id, cc.id, 'comment', g.target_id, g.created_at
        FROM invade_gg g
        JOIN invade_clip_comment cc ON g.target_kind = 'comment' AND cc.id::text = g.target_id
        WHERE g.user_id <> cc.user_id
        ON CONFLICT DO NOTHING
      `)
      await db.rawQuery(`
        INSERT INTO invade_notification (user_id, actor_id, kind, created_at)
        SELECT f.target_id::uuid, f.follower_id, 'follow', f.created_at
        FROM invade_follow f JOIN invade_user u ON u.id::text = f.target_id
        WHERE f.target_kind = 'user'
        ON CONFLICT DO NOTHING
      `)
    })
  }

  async down() {
    this.schema.dropTableIfExists('invade_league_friend')
    this.schema.dropTableIfExists('invade_block')
    this.schema.dropTableIfExists('invade_follow_request')
    this.schema.dropTableIfExists('invade_social_settings')
    this.schema.dropTableIfExists('invade_notification')
    this.schema.raw(`DELETE FROM invade_gg WHERE target_kind = 'item'`)
    this.schema.raw(`
      ALTER TABLE invade_gg
        DROP CONSTRAINT IF EXISTS invade_gg_target_kind,
        ADD CONSTRAINT invade_gg_target_kind CHECK (target_kind IN ('clip', 'comment'))
    `)
    this.schema.raw(`DELETE FROM invade_report WHERE target_kind = 'item'`)
    this.schema.raw(`
      ALTER TABLE invade_report
        DROP CONSTRAINT IF EXISTS invade_report_target_kind,
        ADD CONSTRAINT invade_report_target_kind CHECK (target_kind IN ('clip', 'comment')),
        ALTER COLUMN clip_id SET NOT NULL
    `)
    this.schema.raw(`UPDATE invade_clip SET visibility = 'link' WHERE visibility = 'friends'`)
    this.schema.raw(`
      UPDATE invade_user SET clip_visibility = 'link' WHERE clip_visibility = 'friends'
    `)
    this.schema.raw(`
      ALTER TABLE invade_clip
        DROP CONSTRAINT IF EXISTS invade_clip_visibility,
        ADD CONSTRAINT invade_clip_visibility CHECK (visibility IN ('everyone', 'link', 'private'))
    `)
    this.schema.raw(`
      ALTER TABLE invade_user
        DROP CONSTRAINT IF EXISTS invade_user_clip_visibility,
        ADD CONSTRAINT invade_user_clip_visibility
          CHECK (clip_visibility IN ('everyone', 'link', 'private'))
    `)
    this.schema.raw(`DELETE FROM invade_clip_comment WHERE item_id IS NOT NULL`)
    this.schema.raw(`
      ALTER TABLE invade_clip_comment
        DROP CONSTRAINT IF EXISTS invade_clip_comment_thread,
        DROP COLUMN IF EXISTS mentions,
        DROP COLUMN IF EXISTS item_id,
        ALTER COLUMN clip_id SET NOT NULL
    `)
    this.schema.dropTableIfExists('invade_feed_item')
  }
}
