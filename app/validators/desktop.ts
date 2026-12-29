import vine from '@vinejs/vine'

/**
 * Request shapes of the desktop routes (docs/desktop-sync.md §2). Shape
 * only: whether an upload describes a plausible game is decided by
 * `match_validation.ts` (E_INVALID_MATCH), and LP reports by `lp.ts`.
 */

const strictNumber = () => vine.number({ strict: true })
const strictBoolean = () => vine.boolean({ strict: true })
const rawPuuid = () =>
  vine
    .string()
    .trim()
    .regex(/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/)

/** The app's version (`0.3.9`, `0.3.5-beta.1`) and system, as a registration and the daily ping send them. */
const appAndOs = () =>
  vine.object({
    app: vine
      .string()
      .trim()
      .maxLength(32)
      .regex(/^[0-9A-Za-z.+-]+$/),
    os: vine.enum(['macos', 'windows']),
  })

export const registerDeviceValidator = vine.compile(appAndOs())

/**
 * The daily ping (§2.7): the version and system, and `mark` when the app has the "Show that I use
 * Invade" setting (true: on, false: off; absent in a version from before it).
 */
export const seenValidator = vine.compile(
  vine.object({
    ...appAndOs().getProperties(),
    mark: strictBoolean().optional(),
  })
)

export const linkValidator = vine.compile(
  vine.object({
    gameName: vine.string().trim().minLength(1).maxLength(32),
    tagLine: vine.string().trim().minLength(1).maxLength(8),
    platform: vine.string().trim().toUpperCase().maxLength(8),
    rawPuuid: rawPuuid().nullable().optional(),
    source: vine.enum(['lcu', 'riot_id']),
  })
)

export const unlinkValidator = vine.compile(
  vine.object({
    puuid: vine
      .string()
      .trim()
      .regex(/^[a-zA-Z0-9_-]{78}$/),
  })
)

export const resolveValidator = vine.compile(
  vine.object({
    gameName: vine.string().trim().minLength(1).maxLength(32),
    tagLine: vine.string().trim().minLength(1).maxLength(8),
    platform: vine.string().trim().toUpperCase().maxLength(8).optional(),
  })
)

const team = vine.object({
  teamId: strictNumber(),
  win: vine.string(),
  bans: vine
    .array(vine.object({ championId: strictNumber(), pickTurn: strictNumber() }))
    .maxLength(10)
    .optional(),
  baronKills: strictNumber().optional(),
  dragonKills: strictNumber().optional(),
  hordeKills: strictNumber().optional(),
  riftHeraldKills: strictNumber().optional(),
  towerKills: strictNumber().optional(),
  inhibitorKills: strictNumber().optional(),
  firstBlood: strictBoolean().optional(),
  firstTower: strictBoolean().optional(),
  firstBaron: strictBoolean().optional(),
  firstDargon: strictBoolean().optional(),
  firstInhibitor: strictBoolean().optional(),
  firstRiftHerald: strictBoolean().optional(),
})

const participant = vine.object({
  participantId: strictNumber(),
  teamId: strictNumber(),
  championId: strictNumber(),
  spell1Id: strictNumber().nullable().optional(),
  spell2Id: strictNumber().nullable().optional(),
  position: vine.string().maxLength(16).nullable().optional(),
  // Numbers and booleans only; checked value by value by the structural rules.
  stats: vine.record(vine.any()),
  timeline: vine
    .object({
      lane: vine.string().maxLength(16).nullable().optional(),
      role: vine.string().maxLength(16).nullable().optional(),
    })
    .nullable()
    .optional(),
})

const identity = vine.object({
  participantId: strictNumber(),
  player: vine.object({
    puuid: vine.string(),
    gameName: vine.string().maxLength(32),
    tagLine: vine.string().maxLength(8),
    profileIcon: strictNumber().nullable().optional(),
  }),
})

/** Two hours of one-minute frames, with room to spare. */
const MAX_FRAMES = 200

export const uploadValidator = vine.compile(
  vine.object({
    schema: vine.literal(1),
    matchId: vine.string().maxLength(32),
    uploader: rawPuuid(),
    capturedAt: strictNumber(),
    app: vine.string().trim().maxLength(32),
    game: vine.object({
      gameId: strictNumber(),
      platformId: vine.string().maxLength(8),
      gameCreation: strictNumber(),
      gameDuration: strictNumber(),
      queueId: strictNumber(),
      mapId: strictNumber(),
      gameMode: vine.string().maxLength(32),
      gameType: vine.string().maxLength(32),
      gameVersion: vine.string().maxLength(32),
      participantIdentities: vine.array(identity).maxLength(16),
      participants: vine.array(participant).maxLength(16),
      teams: vine.array(team).maxLength(16),
    }),
    timeline: vine
      .object({
        // The client's timeline has none: its frames are a minute apart (conversion.ts).
        frameInterval: strictNumber().optional(),
        frames: vine
          .array(
            vine.object({
              timestamp: strictNumber(),
              participantFrames: vine.record(vine.any()),
              events: vine.array(vine.any()),
            })
          )
          .maxLength(MAX_FRAMES),
      })
      .nullable()
      .optional(),
    lp: vine.any().optional(),
  })
)

/**
 * A batch of player snapshots (§6.1). Only the batch is checked here: 1-25
 * players, each an object with a raw PUUID, no PUUID twice. Everything else
 * is checked player by player (`player_rules.ts`), so one bad player is
 * `rejected` on its own instead of failing the batch.
 */
export const playersValidator = vine.compile(
  vine.object({
    schema: vine.literal(1),
    platform: vine.string().trim().toUpperCase().maxLength(8),
    app: vine.string().trim().maxLength(32),
    players: vine
      .array(
        vine
          .object({ rawPuuid: vine.string().trim().toLowerCase().maxLength(64) })
          .allowUnknownProperties()
      )
      .minLength(1)
      .maxLength(25)
      .distinct('rawPuuid'),
  })
)

/** Most match ids one `known` request may ask about (§2.6). */
export const MAX_KNOWN_IDS = 100

/** Which of these games core already holds (§2.6): 1-100 distinct match ids. */
export const knownValidator = vine.compile(
  vine.object({
    matchIds: vine
      .array(
        vine
          .string()
          .maxLength(32)
          .regex(/^[A-Z0-9]+_[0-9]+$/)
      )
      .minLength(1)
      .maxLength(MAX_KNOWN_IDS)
      .distinct(),
  })
)

/** Reports one request may carry (§7). */
export const MAX_CRASH_REPORTS = 10

export const crashesValidator = vine.compile(
  vine.object({
    reports: vine
      .array(
        vine.object({
          kind: vine.enum(['panic', 'exit', 'error', 'rejection']),
          process: vine.enum(['core', 'main', 'overlay']),
          app: vine
            .string()
            .trim()
            .maxLength(32)
            .regex(/^[0-9A-Za-z.+-]+$/),
          os: vine.enum(['macos', 'windows']),
          osVersion: vine
            .string()
            .trim()
            .maxLength(32)
            .regex(/^[0-9.]*$/)
            .optional(),
          message: vine.string().trim().minLength(1).maxLength(300),
          location: vine.string().trim().maxLength(160).optional(),
          at: strictNumber().positive().withoutDecimals(),
        })
      )
      .minLength(1)
      .maxLength(MAX_CRASH_REPORTS),
  })
)

const betaVersion = () =>
  vine
    .string()
    .trim()
    .maxLength(40)
    .regex(/^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$/)

/** `GET /beta/feed/:target` (§8). */
export const betaFeedValidator = vine.compile(
  vine.object({ target: vine.enum(['windows-x86_64', 'darwin-aarch64', 'darwin-x86_64']) })
)

/** `POST /beta/feedback` (§8): verdicts on a build's tests and/or a free note. */
export const betaFeedbackValidator = vine.compile(
  vine.object({
    version: betaVersion(),
    results: vine
      .array(
        vine.object({
          test: vine.string().trim().minLength(1).maxLength(16),
          verdict: vine.enum(['works', 'broken', 'skipped']),
          note: vine.string().trim().maxLength(1000).optional(),
        })
      )
      .maxLength(50)
      .optional(),
    note: vine.string().trim().minLength(1).maxLength(4000).optional(),
    rating: vine.number().withoutDecimals().range([1, 5]).optional(),
    comment: vine.string().trim().maxLength(2000).optional(),
  })
)

/** `GET /reports/similar` (§9.1). */
export const similarReportsValidator = vine.compile(
  vine.object({ q: vine.string().trim().minLength(2).maxLength(120) })
)

/** `POST /reports` (§9.2): files are base64 and checked for size once decoded. */
export const bugReportValidator = vine.compile(
  vine.object({
    title: vine.string().trim().maxLength(120).optional(),
    body: vine.string().trim().minLength(1).maxLength(4000),
    page: vine.string().trim().maxLength(40).optional(),
    area: vine
      .enum([
        'Overlay',
        'Champ select',
        'Recording',
        'Profile & stats',
        'Sync',
        'Install & updates',
        'Website',
        'Other',
      ])
      .optional(),
    inGame: vine.string().trim().maxLength(120).optional(),
    diagnostics: vine.string().maxLength(30000).optional(),
    screenshot: vine.string().maxLength(4_200_000).optional(),
    clip: vine
      .object({
        name: vine.string().trim().minLength(1).maxLength(160),
        data: vine.string().maxLength(14_000_000),
      })
      .optional(),
    discord: vine.boolean().optional(),
    sameAs: vine
      .string()
      .trim()
      .regex(/^[0-9]{5,25}$/)
      .optional(),
  })
)

/**
 * A player of the draft routes (docs/draft-advice.md), in the draft server's own words: a Riot ID
 * (`Name#TAG`) and a platform. Whatever else the body carries (a known rank) goes through.
 */
export const draftPlayerValidator = vine.compile(
  vine
    .object({
      riot_id: vine.string().trim().minLength(3).maxLength(64),
      plateforme: vine.string().trim().minLength(2).maxLength(8).optional(),
    })
    .allowUnknownProperties()
)
