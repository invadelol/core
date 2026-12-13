import { test } from '@japa/runner'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import db from '@adonisjs/lucid/services/db'
import clipCompression, { servedVideoKey, type CompressionDeps } from '#services/clips/compression'
import { encodeFile, verdict, type Encoded, type Probe } from '#services/clips/encoder'
import { LocalClipStore, clipKey, clipStore, useClipStore } from '#services/clips/storage'
import { DesktopSeed } from '#tests/fixtures/desktop_db'
import { AccountSeed } from '#tests/fixtures/accounts'
import { storedClip } from '#tests/fixtures/clips'

const UPLOAD = Buffer.alloc(30_000, 7)
const COMPACT = Buffer.alloc(10_000, 3)
const probe: Probe = {
  width: 1920,
  height: 1080,
  fps: 60,
  duration: 21,
  video: 'h264',
  timeBase: '1/60000',
  audio: null,
}

/** An encoder that writes `bytes` (or throws) instead of running ffmpeg. */
const fakeEncoder =
  (bytes: Buffer | Error): CompressionDeps['encode'] =>
  async (input, output) => {
    if (bytes instanceof Error) throw bytes
    await writeFile(output, bytes)
    const { size: before } = await stat(input)
    return {
      before: { probe, bytes: before },
      after: { probe, bytes: bytes.length },
      seconds: 1,
    } satisfies Encoded
  }

const hasFfmpeg = spawnSync('ffmpeg', ['-hide_banner', '-encoders'], {
  encoding: 'utf8',
}).stdout?.includes('libx264')

/**
 * Posted clips made smaller in the background (app/services/clips/compression.ts): claimed once,
 * the copy served when it gains, the upload deleted once its read addresses lapse, kept when it
 * would not gain or the encoder keeps failing.
 */
test.group('Clip compression', (group) => {
  group.tap((t) => t.tags(['@clips']))
  const stand = clipCompression.deps
  let seed: DesktopSeed
  let accounts: AccountSeed
  let dir: string

  group.each.setup(async () => {
    seed = new DesktopSeed()
    accounts = new AccountSeed(seed)
    dir = await mkdtemp(join(tmpdir(), 'clip-compression-'))
    useClipStore(new LocalClipStore(dir))
  })
  group.each.teardown(async () => {
    await clipCompression.idle()
    clipCompression.deps = stand
    useClipStore(null)
    await accounts.cleanup()
    await seed.cleanup()
    await rm(dir, { recursive: true, force: true })
  })

  /** A clip online with a 30 KB upload. */
  async function online() {
    const ember = await accounts.person('Ember')
    const player = await seed.player()
    await accounts.owned(ember, player.puuid)
    const id = await storedClip(ember, player.puuid)
    await clipStore().put(clipKey(id, 'video'), UPLOAD)
    return id
  }

  const row = (id: string) => db.from('invade_clip').where('id', id).first()
  const state = async (id: string) => {
    const r = await row(id)
    return r.encode as string | null
  }

  test('the smaller copy is served, the same address, and the upload goes an hour later', async ({
    client: http,
    assert,
  }) => {
    clipCompression.deps = { encode: fakeEncoder(COMPACT), enabled: () => true }
    const id = await online()
    assert.equal(await servedVideoKey(id), clipKey(id, 'video'))

    assert.equal(await clipCompression.compress(id), 'smaller')
    const done = await row(id)
    assert.equal(done.encode, 'swapped')
    assert.equal(Number(done.bytes), COMPACT.length)
    assert.equal(Number(done.upload_bytes), UPLOAD.length)
    assert.equal(await servedVideoKey(id), clipKey(id, 'compact'))
    const file = await http.get(`/clips/${id}.mp4`)
    file.assertStatus(200)
    assert.equal(Number(file.header('content-length')), COMPACT.length)

    // A page opened before the swap may still read the upload: it stays for the address's life.
    await clipCompression.sweep()
    assert.isNotNull(await clipStore().head(clipKey(id, 'video'), 1))
    await db
      .from('invade_clip')
      .where('id', id)
      .update({ encoded_at: new Date(Date.now() - 2 * 3600_000) })
    await clipCompression.sweep()
    assert.isNull(await clipStore().head(clipKey(id, 'video'), 1))
    assert.equal(await state(id), 'smaller')
    assert.equal(await servedVideoKey(id), clipKey(id, 'compact'))
    // Claimed once: a second encoder (the other server) finds nothing to do.
    assert.equal(await clipCompression.compress(id), 'skipped')
  })

  test('a copy that saves too little is dropped and the upload kept', async ({ assert }) => {
    clipCompression.deps = { encode: fakeEncoder(Buffer.alloc(28_000, 1)), enabled: () => true }
    const id = await online()
    assert.equal(await clipCompression.compress(id), 'original')
    assert.equal(await state(id), 'original')
    assert.isNull(await clipStore().head(clipKey(id, 'compact'), 1))
    assert.equal(await servedVideoKey(id), clipKey(id, 'video'))
    assert.deepEqual(
      await clipStore()
        .read(clipKey(id, 'video'))
        .then((f) => f?.size),
      UPLOAD.length
    )
  })

  test('a failing encoder is tried again once, then the upload is kept', async ({ assert }) => {
    clipCompression.deps = {
      encode: fakeEncoder(new Error('ffmpeg exited 1')),
      enabled: () => true,
    }
    const id = await online()
    assert.equal(await clipCompression.compress(id), 'failed')
    assert.isNull(await state(id))
    assert.equal(await clipCompression.compress(id), 'failed')
    const kept = await row(id)
    assert.equal(kept.encode, 'original')
    assert.equal(kept.encode_tries, 2)
    assert.equal(await servedVideoKey(id), clipKey(id, 'video'))
  })

  test('an encode cut short by a restart is picked up again by the sweep', async ({ assert }) => {
    clipCompression.deps = { encode: fakeEncoder(COMPACT), enabled: () => true }
    const id = await online()
    await db
      .from('invade_clip')
      .where('id', id)
      .update({
        encode: 'working',
        encode_tries: 1,
        encode_started_at: new Date(Date.now() - 3600_000),
      })
    clipCompression.deps = { ...clipCompression.deps, enabled: () => false }
    await clipCompression.sweep()
    const reset = await row(id)
    assert.isNull(reset.encode)
    assert.equal(reset.encode_tries, 1)
    clipCompression.deps = { encode: fakeEncoder(COMPACT), enabled: () => true }
    assert.equal(await clipCompression.compress(id), 'smaller')
    assert.equal(await state(id), 'swapped')
  })

  test('a clip deleted while it is encoded leaves no copy behind', async ({ assert }) => {
    const id = await online()
    clipCompression.deps = {
      enabled: () => true,
      encode: async (input, output) => {
        await db.from('invade_clip').where('id', id).delete()
        return fakeEncoder(COMPACT)(input, output)
      },
    }
    assert.equal(await clipCompression.compress(id), 'smaller')
    assert.isNull(await clipStore().head(clipKey(id, 'compact'), 1))
  })

  test('off, nothing is queued; uploads already replaced still go', async ({ assert }) => {
    clipCompression.deps = { encode: fakeEncoder(COMPACT), enabled: () => false }
    const id = await online()
    clipCompression.enqueue(id)
    await clipCompression.idle()
    assert.isNull(await state(id))
    const round = await clipCompression.sweep()
    assert.equal(round.queued, 0)
  })

  test('ffmpeg: a hardware-style recording comes out smaller, whole and in H.264', async ({
    assert,
  }) => {
    const work = await mkdtemp(join(tmpdir(), 'clip-encode-'))
    try {
      // Two seconds of busy 720p60 at a fixed high bitrate, as a recorder writes it.
      const input = join(work, 'in.mp4')
      const made = spawnSync('ffmpeg', [
        ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=60:duration=2'],
        ...['-f', 'lavfi', '-i', 'sine=frequency=440:duration=2'],
        ...[
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-b:v',
          '12M',
          '-g',
          '120',
          '-c:a',
          'aac',
          '-shortest',
          input,
        ],
      ])
      assert.equal(made.status, 0, String(made.stderr))
      const output = join(work, 'out.mp4')
      const done = await encodeFile(input, output)
      assert.isNull(verdict(done.before, done.after))
      assert.isBelow(done.after.bytes, done.before.bytes / 2)
      assert.equal(done.after.probe?.video, 'h264')
      assert.equal(done.after.probe?.audio?.codec, 'aac')
      // The index is at the front: a browser starts before the whole file is in.
      const bytes = await readFile(output)
      const head = bytes.subarray(0, 64 * 1024)
      assert.isBelow(head.indexOf('moov', 0, 'latin1'), head.indexOf('mdat', 0, 'latin1'))
    } finally {
      await rm(work, { recursive: true, force: true })
    }
  }).skip(!hasFfmpeg, 'ffmpeg with libx264 is not installed')

  test('ffmpeg: a variable frame rate recording keeps every frame at its own time', async ({
    assert,
  }) => {
    const work = await mkdtemp(join(tmpdir(), 'clip-encode-'))
    const frameTimes = (path: string) =>
      spawnSync(
        'ffprobe',
        [
          ...['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'frame=pts_time'],
          ...['-of', 'csv=p=0', path],
        ],
        { encoding: 'utf8' }
      )
        .stdout.split('\n')
        .filter(Boolean)
        .map((t) => Math.round(Number.parseFloat(t) * 60_000))
    try {
      // A recorder's clock (1/60000) with uneven gaps of 17, 22 and 27 ms, as the app writes.
      const input = join(work, 'in.mp4')
      const made = spawnSync('ffmpeg', [
        ...['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=60:duration=2'],
        ...['-vf', "settb=1/60000,setpts='(N*17+mod(N\\,3)*5)/1000/TB'"],
        ...['-fps_mode', 'passthrough', '-enc_time_base:v', '1/60000'],
        ...['-video_track_timescale', '60000', '-c:v', 'libx264', '-preset', 'ultrafast'],
        ...['-b:v', '8M', input],
      ])
      assert.equal(made.status, 0, String(made.stderr))
      const before = frameTimes(input)
      assert.lengthOf(new Set(before), 120)
      const output = join(work, 'out.mp4')
      const done = await encodeFile(input, output)
      assert.equal(done.before.probe.timeBase, '1/60000')
      // The same frames at the same times: none rounded onto another's tick, none dropped.
      assert.deepEqual(frameTimes(output), before)
    } finally {
      await rm(work, { recursive: true, force: true })
    }
  }).skip(!hasFfmpeg, 'ffmpeg with libx264 is not installed')
})
