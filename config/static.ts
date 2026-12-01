import { defineConfig } from '@adonisjs/static'
import { ASSET_REVALIDATE_SECONDS } from '#constants/assets'

/**
 * Configuration options to tweak the static files middleware.
 * The complete set of options are documented on the
 * official documentation website.
 *
 * https://docs.adonisjs.com/guides/static-assets
 *
 * The built front-end and the self-hosted fonts never reach this middleware:
 * `static_assets_middleware` answers those from memory, already compressed and
 * marked immutable. What is left here are loose files in `public/`, which get
 * a month of browser caching rather than `serve-static`'s default of zero; that
 * default costs a conditional request per file per page view.
 *
 * Text files are the exception: robots.txt and the like are read by crawlers, and the CDN keeps
 * whatever the origin allows, so a month would keep an old robots.txt in front of them for weeks.
 */
const TEXT_MAX_AGE = 60 * 60

const staticServerConfig = defineConfig({
  enabled: true,
  etag: true,
  lastModified: true,
  dotFiles: 'ignore',
  maxAge: ASSET_REVALIDATE_SECONDS * 1000,
  headers: (path: string) =>
    path.endsWith('.txt') ? { 'Cache-Control': `public, max-age=${TEXT_MAX_AGE}` } : {},
})

export default staticServerConfig
