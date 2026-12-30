# Deploying 0.3.10

What the `0.3.10` branch adds on top of `preproduction` and `main`: the community API for the
desktop app (`docs/desktop-sync.md` §15, contract v1.9), clips for friends, and the
one-online-clip-per-game rule kept in one transaction. Nothing here has been deployed or migrated
outside a local database.

## What changes

- **Branch.** `0.3.10` = `preproduction` (accounts, clips, follows, saved, builds, profiles,
  moderation) + `main` (merged, its vendored `@invadelol/ui`) + the community.
- **Schema.** Three additive migrations, run in this order after the ones already on the shared
  database:
  1. `1796500000000_create_invade_community`: new tables `invade_feed_item`,
     `invade_notification`, `invade_social_settings`, `invade_follow_request`, `invade_block`,
     `invade_league_friend`; widened checks and nullable columns on `invade_clip_comment`
     (`item_id`, `mentions`, `clip_id` nullable), `invade_gg` (`item`), `invade_clip` and
     `invade_user` (`friends`), `invade_report` (`item`, `clip_id` nullable); a new index on
     `invade_gg (target_kind, target_id, created_at)`. Then it copies what already happened into
     the new tables: clips everyone may watch become feed items, comments, replies, GGs and
     follows become notifications. It runs in one transaction. On the current data (a few hundred
     clips, comments and follows) it takes well under a second. No table is rewritten: every
     column added is nullable or has a constant default.
  2. `1796500000001_add_lp_change_time_index`: `CREATE INDEX CONCURRENTLY` on
     `lp_change (puuid, after_at)`, outside a transaction: writes are never blocked.
  3. `1796500000002_allow_person_reports`: `invade_report` also takes a report on a person
     (`target_kind = 'user'`). A check widened, no row changed.
- **No row changes meaning.** `everyone`, `link` and `private` clips keep their audience; no data
  migration of existing clips is needed.
- **Environment.** No new variable. Redis (already used) keeps presence for three hours at most.
- **Background work.** In production only (`start/moderation.ts`): every ten minutes, a bounded
  catch-up of uploaded games into sittings and promotions, the followed pros' newest games, and
  the patch's biggest climbers from the tier list core already caches.
  Recommended's candidates are rebuilt at most once a minute, on demand.
- **Desktop notifications (§12)** now read the notifications table: same shape, faster.

## Order

1. **Back up** the database (Coolify's scheduled backup, or a manual dump) and note the current
   migration batch (`node ace migration:status`).
2. **Preproduction first.** Point `preproduction` at `0.3.10` (merge, then push: Coolify builds
   it). Run the migrations once, from the preproduction container:
   `node ace migration:run --force`. Each is idempotent if run again.
3. **Verify on preproduction** (below), with a test build of the app pointed at it.
4. **Then main.** Merge `0.3.10` into `main` and push; the migrations already ran (one database),
   so the production container only starts the new code. Run `node ace migration:status` there to
   confirm all three show as completed.

The schema is additive: the code before `0.3.10` keeps working on the migrated database (it
never reads the new tables, and every widened check only allows more). That is what lets the
migration run once for both sites.

## Verify on preproduction

- `node ace migration:status`: the three new migrations completed; `invade_feed_item` holds one row
  per clip everyone may watch; `invade_notification` is not empty if anyone commented or followed.
- With the app connected: `GET /api/desktop/community/me` answers the person; the Friends feed
  shows a followed friend's post; Recommended shows a public post of someone not followed (their
  reach set to Everyone); a GG and a comment reach the author's bell; `Mark all read` clears it.
- Privacy: set reach to No one, the friend's feed no longer shows the posts; set a post to
  Friends, a follower who is not a friend does not see it.
- Clips: post a clip of a game that already has one: 409 `E_CLIP_EXISTS` with the existing clip;
  `replace` swaps it. A clip for Friends answers 404 on its page to someone who is not a friend.
- League friends: send a short list including a friend who shows their account; only they come
  back; `invade_league_friend` holds them and nothing else.
- Moderation: a suspended account's posts disappear from every list; a taken-down clip leaves the
  feed.
- The site still renders `/u/<handle>`, `/clip/<id>`, `/account/settings` (the clip audience
  offers Friends).
- Watch the logs for `feed items made` and `feed item not made`, and the request times of
  `/api/desktop/community/*` (see the timings measured in the pull request).

## Rollback

- **Code:** redeploy the previous commit of the branch. The migrated schema stays compatible with
  it (additive), so a code rollback needs no database step.
- **Schema (only if needed):** `node ace migration:rollback` undoes the last batch: the person
  reports, the index, then the community tables. It deletes every report on a person, post,
  comment on a post, GG on a post, notification, block, follow request and League match, and moves
  clips set to Friends back to Link only. Take a backup first.

## Follow-ups outside this repository

- The moderation dashboard takes down clips and comments; to take down a feed item it writes
  `kind = 'item'` in its removals (its `clip_id` column must then accept an empty value). Core
  already hides removed items. Reports may now name a person (`target_kind = 'user'`): the
  dashboard dismisses them or suspends the person.
- The desktop app's account routes (§10.4.1: remove a League account, sign other apps out) ship
  with this branch; an app before them keeps opening the website for those.
- The desktop app enables the community with a single switch once this is deployed.
