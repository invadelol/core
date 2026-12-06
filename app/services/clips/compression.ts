import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import db from '@adonisjs/lucid/services/db'
import logger from '@adonisjs/core/services/logger'
import env from '#start/env'
import { encodeFile, verdict, type Encoded } from '#services/clips/encoder'
import { CLIP_FILES, READ_SECONDS, clipKey, clipStore } from '#services/clips/storage'

/**
 * Posted clips made smaller (`encoder.ts`), one at a time, in the background. A clip goes online
 * at once with the video the app sent; its smaller copy is then encoded and served instead
 * (`compact.mp4`) when it saves enough, and the upload is deleted once every read address
 * handed out for it has lapsed. A clip that would not gain keeps its upload.
 *
 * `invade_clip.encode` says where a clip is: null (waiting), `working` (claimed by an encoder:
 * preproduction and production share the database, so the claim is one atomic update),
 * `swapped` (the smaller copy is served, the upload is still there), `smaller` (the upload is
 * gone), `original` (the upload stays: no gain, or the encoder failed twice).
 */

type EncodeState = 'working' | 'swapped' | 'smaller' | 'original'

/** The smaller copy is served from these states on. */
const COMPACT: EncodeState[] = ['swapped', 'smaller']
/** An encode claimed longer ago than this was cut short (a restart): it is tried again. */
const STUCK_MS = 30 * 60_000
/** Tries per clip before its upload is kept as it is. */
const MAX_TRIES = 2
/** Waiting clips picked up per round. */
const BATCH = 20

export interface CompressionDeps {
  encode(input: string, output: string): Promise<Encoded>
  enabled(): boolean
}

export type Outcome = 'smaller' | 'original' | 'skipped' | 'failed'

/** The key of the video a clip plays: its smaller copy once served, else the upload. */
export async function servedVideoKey(id: string) {
  const row = await db.from('invade_clip').where('id', id).select('encode').first()
  return clipKey(id, COMPACT.includes(row?.encode) ? 'compact' : 'video')
}

class ClipCompression {
  deps: CompressionDeps = {
    encode: encodeFile,
    enabled: () => env.get('CLIPS_ENCODE') === true,
  }

  private queue: string[] = []
  private running: Promise<void> | null = null

  /** Queues a clip that just went online; it is encoded after the ones before it. */
  enqueue(id: string) {
    if (!this.deps.enabled()) return
    if (!this.queue.includes(id)) this.queue.push(id)
    this.running ??= this.drain().finally(() => (this.running = null))
  }

  /** Resolves once the queue is empty (tests). */
  async idle() {
    while (this.running) await this.running
  }

  private async drain() {
    for (let id = this.queue.shift(); id; id = this.queue.shift()) {
      await this.compress(id).catch((error) =>
        logger.warn({ err: error, clip: id }, 'clip compression round failed')
      )
    }
  }

  /** Encodes one clip, if it is still waiting and no other server took it. */
  async compress(id: string): Promise<Outcome> {
    const claimed = await db.rawQuery(
      `UPDATE invade_clip
          SET encode = 'working', encode_tries = encode_tries + 1, encode_started_at = now()
        WHERE id = ? AND status = 'ready' AND encode IS NULL
        RETURNING encode_tries`,
      [id]
    )
    const tries = Number(claimed.rows[0]?.encode_tries ?? 0)
    if (!tries) return 'skipped'

    const store = clipStore()
    const dir = await mkdtemp(join(tmpdir(), 'invade-clip-'))
    const input = join(dir, 'upload.mp4')
    const output = join(dir, 'compact.mp4')
    try {
      if (!(await store.download(clipKey(id, 'video'), input))) {
        await this.settle(id, 'original')
        return 'original'
      }
      const done = await this.deps.encode(input, output)
      const refused = verdict(done.before, done.after)
      const saved = 1 - done.after.bytes / done.before.bytes
      const facts = {
        clip: id,
        before: done.before.bytes,
        after: done.after.bytes,
        saved: Math.round(saved * 1000) / 10,
        seconds: Math.round(done.seconds),
      }
      if (refused) {
        await this.settle(id, 'original')
        logger.info({ ...facts, kept: refused }, 'clip upload kept as it is')
        return 'original'
      }
      await store.upload(clipKey(id, 'compact'), output, CLIP_FILES.compact.type)
      const swapped = await db.from('invade_clip').where({ id, encode: 'working' }).update({
        encode: 'swapped',
        encoded_at: new Date(),
        upload_bytes: done.before.bytes,
        bytes: done.after.bytes,
      })
      // Deleted or replaced while it was being encoded: its copy goes too.
      if (!Number(swapped)) await store.delete(clipKey(id, 'compact')).catch(() => {})
      else logger.info(facts, 'clip made smaller')
      return 'smaller'
    } catch (error) {
      // Tried again by the next round, then kept as it is.
      await this.settle(id, tries >= MAX_TRIES ? 'original' : null)
      logger.warn({ err: error, clip: id, tries }, 'clip compression failed')
      return 'failed'
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  }

  private async settle(id: string, encode: 'original' | null) {
    await db
      .from('invade_clip')
      .where({ id, encode: 'working' })
      .update({ encode, encoded_at: encode ? new Date() : null })
  }

  /**
   * One round: uploads replaced long enough ago go (a page may still hold a read address of
   * theirs for `READ_SECONDS`), encodes cut short are let go, and waiting clips are queued.
   */
  async sweep() {
    const replaced = await db
      .from('invade_clip')
      .where('encode', 'swapped')
      .where('encoded_at', '<', new Date(Date.now() - READ_SECONDS * 1000))
      .limit(50)
      .select('id')
    for (const { id } of replaced) {
      await clipStore().delete(clipKey(id, 'video'))
      await db.from('invade_clip').where({ id, encode: 'swapped' }).update({ encode: 'smaller' })
    }
    await db.rawQuery(
      `UPDATE invade_clip
          SET encode = CASE WHEN encode_tries >= ? THEN 'original' ELSE NULL END
        WHERE encode = 'working' AND encode_started_at < ?`,
      [MAX_TRIES, new Date(Date.now() - STUCK_MS)]
    )
    if (!this.deps.enabled()) return { replaced: replaced.length, queued: 0 }
    const waiting = await db
      .from('invade_clip')
      .where('status', 'ready')
      .whereNull('encode')
      .orderBy('ready_at', 'asc')
      .limit(BATCH)
      .select('id')
    for (const { id } of waiting) this.enqueue(id)
    return { replaced: replaced.length, queued: waiting.length }
  }
}

/** Every five minutes, on a server where `CLIPS_ENCODE` is on (production). */
export function startClipCompression() {
  const run = () =>
    clipCompression
      .sweep()
      .then((done) => {
        if (done.replaced || done.queued) logger.info(done, 'clip compression round')
      })
      .catch((error) => logger.warn({ err: error }, 'clip compression sweep failed'))
  setTimeout(run, 60_000).unref()
  setInterval(run, 5 * 60_000).unref()
}

const clipCompression = new ClipCompression()
export default clipCompression
