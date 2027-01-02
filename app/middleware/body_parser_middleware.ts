import { createHash } from 'node:crypto'
import type { IncomingMessage } from 'node:http'
import type { HttpContext } from '@adonisjs/core/http'
import type { NextFn } from '@adonisjs/core/types/http'
import app from '@adonisjs/core/services/app'
import BodyParserMiddleware from '@adonisjs/core/bodyparser_middleware'
import type { BodyParserConfig } from '@adonisjs/core/types/bodyparser'
import { EMPTY_BODY_SHA256 } from '#services/desktop/signing'
import { DesktopException } from '#exceptions/desktop_exception'

declare module '@adonisjs/core/http' {
  interface HttpContext {
    /**
     * Hex SHA-256 of the request body's bytes as they arrived, for the
     * desktop routes' signatures (docs/desktop-sync.md §1.1).
     */
    desktopBodyDigest?: Promise<string>
    /** The whole body of a desktop route that takes a file (`RAW_LIMITS`), as it arrived. */
    desktopRawBody?: Buffer
  }
}

/** Largest game upload the desktop app may send (docs/desktop-sync.md §2.5). */
export const DESKTOP_MAX_PAYLOAD_BYTES = 2_000_000
/** Largest batch of player snapshots (docs/desktop-sync.md §6.1). */
export const DESKTOP_MAX_PLAYERS_BYTES = 256 * 1024

/**
 * The desktop routes' JSON limits (every other route keeps the default 1 MB
 * and its plain parser). They also take compressed bodies (v1.3).
 */
const JSON_LIMITS = new Map([
  ['/api/desktop/matches', DESKTOP_MAX_PAYLOAD_BYTES],
  ['/api/desktop/matches/known', 1024 * 1024],
  ['/api/desktop/players', DESKTOP_MAX_PLAYERS_BYTES],
  ['/api/desktop/crashes', 64 * 1024],
  // A League account's whole skin collection (§13).
  ['/api/desktop/collection', 512 * 1024],
  // The daily ping is a version and a system (§2.7).
  ['/api/desktop/devices/me/seen', 1024],
  // The community's writes (§15): a post or a comment, and a League friends list.
  ['/api/desktop/community/items', 16 * 1024],
  ['/api/desktop/community/comments', 16 * 1024],
  ['/api/desktop/community/league-friends', 128 * 1024],
  // A bug report with its screenshot and clip, base64 (§9.2).
  ['/api/desktop/reports', 16 * 1024 * 1024],
  // Draft advice (docs/draft-advice.md): a champ select session is a few KB, a player two fields.
  ['/api/desktop/draft/advice', 256 * 1024],
  ['/api/desktop/draft/learn', 4 * 1024],
  ['/api/desktop/draft/player', 4 * 1024],
  ['/api/desktop/draft/player/refresh', 4 * 1024],
])

/**
 * Desktop routes whose body is a file, not JSON (a clip's video and picture, §11): read whole,
 * up to their limit, hashed for the signature, and handed to the route as bytes.
 */
const RAW_LIMITS = new Map([
  // A clip's file on a local upload address (app/services/clips/storage.ts): a video at most.
  ['/api/clips/upload', (Number(process.env.CLIPS_MAX_MB) || 40) * 1024 * 1024],
])

/**
 * Reads a whole body; null when it is larger than `limit` bytes. An oversized body is still read
 * to its end (and dropped), so the client gets the 413 rather than a closed connection.
 */
function readRaw(request: IncomingMessage, limit: number): Promise<Buffer | null> {
  if (Number(request.headers['content-length']) > limit) return Promise.resolve(null)
  return new Promise((resolve) => {
    let chunks: Buffer[] = []
    let size = 0
    request.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > limit) chunks = []
      else chunks.push(chunk)
    })
    request.once('end', () => resolve(size > limit ? null : Buffer.concat(chunks)))
    request.once('error', () => resolve(null))
  })
}

/** The limit a 413 on this URL refers to, when the route has one of its own. */
export function payloadLimitOf(url: string): number | null {
  return JSON_LIMITS.get(url.split('?')[0]) ?? null
}

const config = app.config.get<BodyParserConfig>('bodyparser')
const standard = new BodyParserMiddleware(config, app.experimentalFlags)
const parsers = new Map(
  [...JSON_LIMITS].map(([pattern, limit]) => [
    pattern,
    new BodyParserMiddleware(
      // `Content-Encoding: gzip | deflate` (v1.3): the JSON parser defaults the
      // expected length to 0 and only sets it from Content-Length for an
      // uncompressed body, so every compressed body would fail "request size
      // did not match content length". Without that default the inflated
      // size is bounded by `limit` alone, which also stops a zip bomb.
      { ...config, json: { ...config.json, limit, length: undefined } as typeof config.json },
      app.experimentalFlags
    ),
  ])
)

/** Past this, an oversized upload is not worth reading just to answer it politely. */
const MAX_DRAIN_BYTES = 16 * 1024 * 1024

/**
 * Reads and discards the rest of a rejected body. Node closes a connection
 * whose request body was left unread, so without this the client sees a
 * broken pipe instead of the 413 that tells it to retry without the timeline.
 */
function drain(request: IncomingMessage) {
  if (request.complete || Number(request.headers['content-length']) > MAX_DRAIN_BYTES) {
    return Promise.resolve()
  }
  return new Promise<void>((resolve) => {
    const done = () => resolve()
    request.once('end', done).once('error', done).once('close', done)
    setTimeout(done, 10_000).unref()
    request.resume()
  })
}

/**
 * Hashes the body bytes while the framework's parser reads them: the parser
 * keeps only the decoded text, and a signature covers the bytes. Listening
 * before the parser starts means both see every chunk, and nothing is
 * buffered twice. A body that never completes hashes to nothing a signature
 * can match.
 */
function digestBody(request: IncomingMessage, hasBody: boolean): Promise<string> {
  if (!hasBody) return Promise.resolve(EMPTY_BODY_SHA256)
  const hash = createHash('sha256')
  return new Promise((resolve) => {
    const onData = (chunk: Buffer | string) => hash.update(chunk)
    const finish = (value: string) => {
      request.off('data', onData)
      resolve(value)
    }
    request.on('data', onData)
    request.once('end', () => finish(hash.digest('hex')))
    request.once('error', () => finish('incomplete'))
    request.once('close', () => {
      if (!request.complete) finish('incomplete')
    })
  })
}

/**
 * The framework's body parser, with two additions for the desktop routes:
 * per-route JSON limits (a finished game with its timeline can approach
 * 2 MB, a batch of players is capped at 256 KB, every other route keeps
 * refusing anything over 1 MB before reading it), and the hash of the raw
 * body their signatures need.
 */
export default class BodyParser {
  async handle(ctx: HttpContext, next: NextFn) {
    const pattern = ctx.route?.pattern ?? ''
    const raw = RAW_LIMITS.get(pattern)
    if (raw) {
      const body = await readRaw(ctx.request.request, raw)
      if (!body) {
        await drain(ctx.request.request)
        throw new DesktopException(
          `The file is larger than ${Math.round(raw / 1024 / 1024) || 1} MB`,
          413,
          'E_PAYLOAD_TOO_LARGE'
        )
      }
      ctx.desktopRawBody = body
      ctx.desktopBodyDigest = Promise.resolve(createHash('sha256').update(body).digest('hex'))
      return next()
    }
    if (pattern.startsWith('/api/desktop/')) {
      ctx.desktopBodyDigest = digestBody(ctx.request.request, ctx.request.hasBody())
    }

    const parser = parsers.get(pattern)
    if (!parser) return standard.handle(ctx, next)
    try {
      return await parser.handle(ctx, next)
    } catch (error) {
      if ((error as { code?: string }).code === 'E_REQUEST_ENTITY_TOO_LARGE') {
        await drain(ctx.request.request)
      }
      throw error
    }
  }
}
