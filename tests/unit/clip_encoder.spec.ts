import { test } from '@japa/runner'
import {
  CRF,
  MIN_SAVING,
  encodeArgs,
  parseProbe,
  verdict,
  type Probe,
} from '#services/clips/encoder'

const probe = (over: Partial<Probe> = {}): Probe => ({
  width: 1920,
  height: 1080,
  fps: 60,
  duration: 21,
  video: 'h264',
  timeBase: '1/60000',
  audio: { codec: 'aac', bitRate: 128_000 },
  ...over,
})

/** The value following a flag in an argument list. */
const after = (args: string[], flag: string) => {
  const i = args.indexOf(flag)
  return i >= 0 ? args[i + 1] : undefined
}

/**
 * How a posted clip is encoded again smaller (app/services/clips/encoder.ts): what ffprobe says
 * of it, the ffmpeg arguments, and whether the copy is served.
 */
test.group('Clip encoder', () => {
  test('ffprobe output: size, frame rate, length, codecs, the first audio track', ({ assert }) => {
    const p = parseProbe({
      streams: [
        {
          codec_type: 'video',
          codec_name: 'h264',
          width: 1920,
          height: 1080,
          avg_frame_rate: '56/1',
          r_frame_rate: '60/1',
          time_base: '1/60000',
        },
        { codec_type: 'audio', codec_name: 'aac', bit_rate: '129129' },
        { codec_type: 'audio', codec_name: 'aac', bit_rate: '96000' },
      ],
      format: { duration: '36.464286' },
    })
    assert.deepEqual(p, {
      width: 1920,
      height: 1080,
      fps: 56,
      duration: 36.464286,
      video: 'h264',
      timeBase: '1/60000',
      audio: { codec: 'aac', bitRate: 129129 },
    })
    // A fragmented recording may give no average: the stream's base rate stands in.
    const vfr = parseProbe({
      streams: [
        {
          codec_type: 'video',
          codec_name: 'h264',
          width: 1280,
          height: 720,
          avg_frame_rate: '0/0',
          r_frame_rate: '30000/1001',
        },
      ],
      format: {},
    })
    assert.closeTo(vfr!.fps, 29.97, 0.01)
    assert.equal(vfr!.duration, 0)
    assert.isNull(vfr!.audio)
    assert.isNull(vfr!.timeBase)
    for (const bad of ['0/1', '1/0', '-1', '1/60000; rm', 'x']) {
      const odd = parseProbe({
        streams: [{ codec_type: 'video', width: 2, height: 2, time_base: bad }],
      })
      assert.isNull(odd!.timeBase, bad)
    }
    assert.isNull(parseProbe({ streams: [{ codec_type: 'audio', codec_name: 'aac' }] }))
    assert.isNull(parseProbe(null))
  })

  test('a 1080p60 clip: x264 at constant quality, its own frame times, AAC copied', ({
    assert,
  }) => {
    const args = encodeArgs(probe(), 'in.mp4', 'out.mp4')
    assert.equal(after(args, '-i'), 'in.mp4')
    assert.equal(args.at(-1), 'out.mp4')
    assert.equal(after(args, '-c:v'), 'libx264')
    assert.equal(after(args, '-crf'), String(CRF))
    assert.equal(after(args, '-preset'), 'slow')
    assert.equal(after(args, '-x264-params'), 'aq-mode=3')
    assert.equal(after(args, '-pix_fmt'), 'yuv420p')
    assert.equal(after(args, '-profile:v'), 'high')
    assert.equal(after(args, '-maxrate'), '10M')
    assert.equal(after(args, '-fps_mode'), 'passthrough')
    // The upload's clock, so no frame time is rounded or dropped; a ratio, which every ffmpeg
    // from 5 on reads (`-1` is refused from 7 on).
    assert.equal(after(args, '-enc_time_base:v'), '1/60000')
    const unnamed = encodeArgs(probe({ timeBase: null }), 'in.mp4', 'out.mp4')
    assert.equal(after(unnamed, '-enc_time_base:v'), '1/90000')
    assert.notInclude(args, '-vf')
    assert.equal(after(args, '-c:a'), 'copy')
    // Only the mix: the app's separate tracks (microphone, other apps) stay on the computer.
    assert.deepEqual(
      args.filter((a) => a.startsWith('0:')),
      ['0:v:0', '0:a:0?']
    )
    assert.equal(after(args, '-map_metadata'), '-1')
    assert.equal(after(args, '-movflags'), '+faststart')
  })

  test('larger or faster clips are brought to 1080 lines and 60 frames a second', ({ assert }) => {
    const big = encodeArgs(probe({ width: 2560, height: 1440, fps: 144 }), 'i', 'o')
    assert.equal(after(big, '-vf'), 'scale=-2:1080:flags=lanczos,fps=60')
    assert.notInclude(big, '-fps_mode')
    assert.notInclude(big, '-enc_time_base:v')
    const ultrawide = encodeArgs(probe({ width: 3440, height: 1440, fps: 60.2 }), 'i', 'o')
    assert.equal(after(ultrawide, '-vf'), 'scale=-2:1080:flags=lanczos')
    assert.equal(after(ultrawide, '-fps_mode'), 'passthrough')
    const thirty = encodeArgs(probe({ fps: 30 }), 'i', 'o')
    assert.equal(after(thirty, '-maxrate'), '6M')
    assert.equal(after(thirty, '-bufsize'), '12M')
  })

  test('audio is encoded to AAC 128 kb/s unless it already is AAC at a sane rate', ({ assert }) => {
    for (const audio of [
      { codec: 'opus', bitRate: 96_000 },
      { codec: 'aac', bitRate: 320_000 },
      { codec: 'pcm_s16le', bitRate: null },
    ]) {
      const args = encodeArgs(probe({ audio }), 'i', 'o')
      assert.equal(after(args, '-c:a'), 'aac', audio.codec)
      assert.equal(after(args, '-b:a'), '128k')
    }
    // A fragmented recording often hides its rate: the app's AAC (96 to 192 kb/s) is copied.
    assert.equal(
      after(encodeArgs(probe({ audio: { codec: 'aac', bitRate: null } }), 'i', 'o'), '-c:a'),
      'copy'
    )
  })

  test('the copy is served only when it is whole, H.264 and saves enough', ({ assert }) => {
    const before = { probe: probe(), bytes: 30_000_000 }
    const good = { probe: probe({ duration: 21.03 }), bytes: 10_000_000 }
    assert.isNull(verdict(before, good))
    assert.isNull(verdict(before, { ...good, bytes: Math.floor(30_000_000 * (1 - MIN_SAVING)) }))
    assert.equal(verdict(before, { ...good, bytes: 28_000_000 }), 'no_gain')
    assert.equal(verdict(before, { ...good, probe: probe({ duration: 18 }) }), 'broken')
    assert.equal(verdict(before, { ...good, probe: probe({ video: 'hevc' }) }), 'broken')
    assert.equal(verdict(before, { probe: null, bytes: 10 }), 'broken')
    assert.equal(verdict(before, { ...good, bytes: 0 }), 'broken')
  })
})
