import { spawn } from 'node:child_process'
import { stat } from 'node:fs/promises'

/**
 * How a posted clip's video is made smaller (`compression.ts` runs it). The app uploads what its
 * recorder wrote: H.264 from the player's hardware encoder at a fixed bitrate, whatever is on
 * screen. This encodes it again with x264 at a constant quality instead (CRF), the way clip and
 * video sites do it: a quiet lane costs few bits, a teamfight what it needs.
 *
 * The settings come from measuring League clips against VMAF (Netflix's quality score, 0–100,
 * scored against the uploaded file): CRF 28 with the `slow` preset and x264's dark-scene
 * adaptive quantization keeps the average near 88 and the worst 1% of frames at 80 or above
 * (dark jungle fights are the first to suffer), for about a third of the size of a clip recorded
 * at the app's defaults. A clip already recorded lean gains less, and keeps its upload under 10%.
 * One H.264 MP4 still plays everywhere (Safari plays AV1 only on recent chips, X takes H.264
 * only), so nothing else is made.
 */

/** x264's constant quality: lower is better and larger; +6 about halves the size. */
export const CRF = 28
/** Slower presets save a few percent more for two to three times the time on a shared server. */
export const PRESET = 'slow'
/** Adaptive quantization biased to dark scenes: without it, dark fights fell below 80 first. */
const X264_PARAMS = 'aq-mode=3'
/** Above this a clip is scaled down (keeping its shape): what a browser shows a clip at. */
export const MAX_HEIGHT = 1080
/** Above this a clip's frame rate is lowered. */
export const MAX_FPS = 60
/** The encode's share of the server: four threads, at the lowest priority. */
export const THREADS = 4
/** Audio kept as it is up to this (kb/s); above it, or not AAC, it is encoded to AAC 128 kb/s. */
const MAX_COPIED_AUDIO = 192_000
/** The smaller file is kept only when it saves at least this share of the upload. */
export const MIN_SAVING = 0.1
/** An encode that runs longer than this is stopped (a 60-second clip takes a few minutes). */
const TIMEOUT_MS = 20 * 60_000

/** What `ffprobe` says of a video, as far as the encode needs it. */
export interface Probe {
  width: number
  height: number
  /** Frames per second (the average, else the stream's base rate). */
  fps: number
  /** Seconds. */
  duration: number
  /** The first video stream's codec (`h264`). */
  video: string
  /** The video stream's clock (`1/60000` from the app), null when ffprobe gives none. */
  timeBase: string | null
  /** The first audio track (the mix: the app puts each source's own track after it), if any. */
  audio: { codec: string; bitRate: number | null } | null
}

/**
 * The clock the encoder gets when the upload names none: 1/90000 s (MPEG's), fine enough that no
 * two frames of a recording share a tick.
 */
const FALLBACK_TIME_BASE = '1/90000'

/** A clock as ffprobe writes it (`1/60000`), or null. */
const timeBaseOf = (raw: unknown) => {
  const m = /^(\d{1,9})\/(\d{1,9})$/.exec(String(raw ?? ''))
  return m && Number(m[1]) > 0 && Number(m[2]) > 0 ? `${Number(m[1])}/${Number(m[2])}` : null
}

const rate = (r: unknown) => {
  const [n, d] = String(r ?? '')
    .split('/')
    .map(Number)
  return d > 0 && n > 0 ? n / d : 0
}

/** `ffprobe -of json` output read into a `Probe`; null when it has no video. */
export function parseProbe(json: unknown): Probe | null {
  const data = json as {
    streams?: Record<string, unknown>[]
    format?: { duration?: string }
  }
  const streams = data?.streams ?? []
  const v = streams.find((s) => s.codec_type === 'video')
  const a = streams.find((s) => s.codec_type === 'audio')
  const width = Number(v?.width)
  const height = Number(v?.height)
  if (!v || !(width > 0) || !(height > 0)) return null
  const bitRate = Number(a?.bit_rate)
  return {
    width,
    height,
    fps: rate(v.avg_frame_rate) || rate(v.r_frame_rate),
    duration: Number(data.format?.duration) || 0,
    video: String(v.codec_name ?? ''),
    timeBase: timeBaseOf(v.time_base),
    audio: a ? { codec: String(a.codec_name ?? ''), bitRate: bitRate > 0 ? bitRate : null } : null,
  }
}

/**
 * The `ffmpeg` arguments that encode `input` (probed as `p`) into `output`: at most 1080 lines
 * and 60 frames a second, every frame kept at its own time otherwise (recordings are variable
 * frame rate: the upload's own clock is kept), the first audio track only, no metadata, the index
 * at the front so a browser starts playing before the file is in.
 */
export function encodeArgs(p: Probe, input: string, output: string): string[] {
  const filters: string[] = []
  if (p.height > MAX_HEIGHT) filters.push(`scale=-2:${MAX_HEIGHT}:flags=lanczos`)
  const capFps = p.fps > MAX_FPS + 0.5
  if (capFps) filters.push(`fps=${MAX_FPS}`)
  // Peaks stay within what a phone on a fair line plays without stalling.
  const maxrate = Math.min(p.fps, MAX_FPS) > 31 ? 10 : 6
  const aac = p.audio?.codec === 'aac' && (p.audio.bitRate ?? 0) <= MAX_COPIED_AUDIO
  return [
    ...['-hide_banner', '-nostdin', '-v', 'error', '-y', '-i', input],
    ...['-map', '0:v:0', '-map', '0:a:0?'],
    ...(filters.length ? ['-vf', filters.join(',')] : []),
    // Every frame at its own recorded time: the encoder's clock is the upload's (1/60000 from the
    // app), not ffmpeg's default (one tick per 1/60 s in ffmpeg 5, the filter's clock later),
    // which snapped a recording's 14 / 21 ms frame gaps to 0 or 33 ms and dropped the frames
    // that landed on a taken tick (judder). The clock is named as a ratio: `-1` ("the input's")
    // is refused from ffmpeg 7 on.
    ...(capFps
      ? []
      : ['-fps_mode', 'passthrough', '-enc_time_base:v', p.timeBase ?? FALLBACK_TIME_BASE]),
    ...['-c:v', 'libx264', '-preset', PRESET, '-crf', String(CRF), '-x264-params', X264_PARAMS],
    ...['-maxrate', `${maxrate}M`, '-bufsize', `${maxrate * 2}M`],
    ...['-profile:v', 'high', '-pix_fmt', 'yuv420p', '-threads', String(THREADS)],
    ...(aac ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-ar', '48000']),
    ...['-map_metadata', '-1', '-map_chapters', '-1', '-movflags', '+faststart', '-f', 'mp4'],
    output,
  ]
}

/** Why an encoded file is not served, or null when it is. */
export function verdict(
  before: { probe: Probe; bytes: number },
  after: { probe: Probe | null; bytes: number }
): 'broken' | 'no_gain' | null {
  const p = after.probe
  if (!p || p.video !== 'h264' || after.bytes <= 0) return 'broken'
  // The same moment: a frame or two of difference at most, whatever the frame rate.
  const drift = Math.abs(p.duration - before.probe.duration)
  if (before.probe.duration > 0 && drift > Math.max(0.25, before.probe.duration * 0.02)) {
    return 'broken'
  }
  return after.bytes <= before.bytes * (1 - MIN_SAVING) ? null : 'no_gain'
}

/** Runs a program; rejects with the end of its error output when it fails or takes too long. */
function run(program: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    let err = ''
    child.stdout.on('data', (chunk) => (out += chunk))
    child.stderr.on('data', (chunk) => (err = (err + chunk).slice(-2000)))
    const timer = setTimeout(() => child.kill('SIGKILL'), TIMEOUT_MS)
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      if (code === 0) resolve(out)
      else
        reject(
          new Error(
            `${program} ${signal ? `stopped (${signal})` : `exited ${code}`}: ${err.trim()}`
          )
        )
    })
  })
}

export async function probe(path: string): Promise<Probe | null> {
  const json = await run('ffprobe', [
    ...['-v', 'error', '-of', 'json'],
    ...[
      '-show_entries',
      'stream=codec_type,codec_name,width,height,avg_frame_rate,r_frame_rate,time_base,bit_rate:format=duration',
    ],
    path,
  ])
  return parseProbe(JSON.parse(json))
}

/** What an encode did: the file's size and length before and after. */
export interface Encoded {
  before: { probe: Probe; bytes: number }
  after: { probe: Probe | null; bytes: number }
  seconds: number
}

/**
 * Encodes `input` into `output` at the lowest CPU priority. Throws when `input` is not a video or
 * the encoder fails; the caller judges the result with `verdict`.
 */
export async function encodeFile(input: string, output: string): Promise<Encoded> {
  const source = await probe(input)
  if (!source) throw new Error('not a video')
  const started = Date.now()
  await run('nice', ['-n', '19', 'ffmpeg', ...encodeArgs(source, input, output)])
  const seconds = (Date.now() - started) / 1000
  const [inBytes, outBytes] = await Promise.all([stat(input), stat(output)])
  return {
    before: { probe: source, bytes: inBytes.size },
    after: { probe: await probe(output).catch(() => null), bytes: outBytes.size },
    seconds,
  }
}
