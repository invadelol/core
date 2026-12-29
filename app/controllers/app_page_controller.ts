import type { HttpContext } from '@adonisjs/core/http'
import { desktopReleases } from '#services/desktop_release'
import { changelog } from '#services/changelog'
import { discordServer } from '#services/discord_server'
import { runsText } from '../../inertia/lib/changelog.js'
import { RENDERER } from '#services/og/version'
import { ENTITY, ORIGIN, breadcrumbs } from '#services/page_meta'
import { APP_FAQ } from '../../inertia/lib/app_faq.js'

/** The page is useful without the version, so a slow GitHub never holds it up. */
const VERSION_WAIT_MS = 600

const DESCRIPTION =
  'Invade is a free League of Legends companion for Windows and macOS: objective timers and your pace in game, runes set in champ select, a score for every game, and automatic clips.'

/** What the app does, as the page shows it, for the structured data's feature list. */
const FEATURES = [
  'Runes, summoner spells and an item set sent to the League client in champion select',
  'Draft advice (beta, Invade Nightly): the champions of your role ranked by your own chance to win in the current draft',
  'The build path and the next skill on screen in game',
  'Objective timers and the holders of Baron and Elder in game',
  'A scouting card for every player of the game: last 40 games, win rate on their champion, usual build',
  'A score from 0 to 100 for every game, against the Emerald pace of the role and the lobby',
  'Match details: scoreboard with ranks, breakdown, build order, timeline and gold',
  'Recordings of your games and clips of their key moments',
  'Invade Wrapped: your year of League as cards to share',
]

/** The captures of the app on the page (public/app-page/v2). */
const SCREENSHOTS = [
  '/app-page/v2/home-1280.webp',
  '/app-page/v2/live-draft-1280.webp',
  '/app-page/v2/live-game-1280.webp',
  '/app-page/v2/match-scoreboard-1280.webp',
  '/app-page/v2/recordings-1280.webp',
]

/** Invade Wrapped 2026 waits on Home until the end of January: the page shows it until then. */
const WRAPPED_UNTIL = Date.UTC(2027, 1, 1)

export default class AppPageController {
  /** `/app`: what the desktop app does, and where to get it. */
  async show({ inertia }: HttpContext) {
    const wait = <T>(load: Promise<T>) =>
      Promise.race([
        load.catch(() => null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), VERSION_WAIT_MS)),
      ])
    const [release, log, discord] = await Promise.all([
      wait(desktopReleases.latest()),
      changelog().catch(() => null),
      wait(discordServer.counts()),
    ])
    const version = release?.version ?? null
    // The newest release the changelog dates: what "What is new" lists and when it shipped.
    const notes =
      log?.releases.find((r) => r.version === version && r.date) ??
      log?.releases.find((r) => r.date) ??
      null
    const latest = notes && {
      version: notes.version,
      day: notes.day,
      lines: [notes.hero, ...notes.features]
        .filter((f): f is NonNullable<typeof f> => Boolean(f))
        .map((f) => f.title ?? runsText(f.runs))
        .filter(Boolean)
        .slice(0, 4),
    }
    return inertia.render('app', {
      version,
      latest,
      discord,
      wrapped: Date.now() < WRAPPED_UNTIL,
      description: DESCRIPTION,
      social: {
        type: 'website',
        title: 'Invade for desktop | invade.lol',
        description: DESCRIPTION,
        url: 'https://invade.lol/app',
        canonical: 'https://invade.lol/app',
        image: `https://invade.lol/og/app.jpg?v=${RENDERER}.${version ?? 'none'}`,
        imageType: 'image/jpeg',
        alt: 'The Invade desktop app’s Home in its window, with a poro leaning on it, beside the words “Invade for desktop, free on Windows and macOS”',
      },
      jsonld: [
        {
          '@context': 'https://schema.org',
          '@type': 'SoftwareApplication',
          '@id': ENTITY.app,
          'name': 'Invade',
          'alternateName': 'Invade for desktop',
          'url': `${ORIGIN}/app`,
          'description': DESCRIPTION,
          'applicationCategory': 'GameApplication',
          'operatingSystem': 'Windows 10, Windows 11, macOS',
          'isAccessibleForFree': true,
          'offers': { '@type': 'Offer', 'price': '0', 'priceCurrency': 'EUR' },
          'downloadUrl': [`${ORIGIN}/download/windows`, `${ORIGIN}/download/mac-arm`],
          'releaseNotes': `${ORIGIN}/app/changelog`,
          'image': `${ORIGIN}/og/app.jpg`,
          'screenshot': SCREENSHOTS.map((path) => `${ORIGIN}${path}`),
          'featureList': FEATURES,
          'publisher': { '@id': ENTITY.organization, 'name': 'Invade', 'url': `${ORIGIN}/` },
          ...(version ? { softwareVersion: version } : {}),
          ...(notes?.date ? { dateModified: notes.date } : {}),
        },
        {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          'mainEntity': APP_FAQ.map((f) => ({
            '@type': 'Question',
            'name': f.q,
            'acceptedAnswer': { '@type': 'Answer', 'text': f.a },
          })),
        },
        breadcrumbs([{ name: 'Desktop app', path: '/app' }]),
      ],
    })
  }
}
