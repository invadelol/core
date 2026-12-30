import vine from '@vinejs/vine'
import { errors as vineErrors } from '@vinejs/vine'
import { AccountError } from '#services/accounts/errors'
import {
  ACCENTS,
  DEFAULT_SHOWCASES,
  FREE_ACCENT,
  LINK_HANDLE,
  LINK_KINDS,
  MATCH_ID,
  PLUS_SHOWCASES,
  PROFILE_LIMITS,
  SHOWCASES,
  type Accent,
  type AvatarSource,
  type LinkKind,
  type ProfileSettings,
  type Showcase,
  type ShowcaseKey,
} from '../../../inertia/lib/invade_profile.js'
import { SKIN_LIMITS } from '../../../inertia/lib/skin_types.js'

/** An `invade_profile` row as stored. */
export interface ProfileRow {
  bio: string
  links: unknown
  backdrop_skin: number | null
  avatar: string
  accent: string
  frame: boolean
  showcases: unknown
  favorite_skins: number[]
}

const isAccent = (value: unknown): value is Accent => ACCENTS.includes(value as Accent)
const isShowcase = (value: unknown): value is ShowcaseKey =>
  SHOWCASES.includes(value as ShowcaseKey)
/** One line of the owner's words: line breaks and runs of spaces become one space. */
const cleanLine = (text: string) => text.replace(/\s+/g, ' ').trim()
const isLinkKind = (value: unknown): value is LinkKind => LINK_KINDS.includes(value as LinkKind)

/** What an entry carries beyond its place: the owner's champion and words, or their game. */
function pickOf(key: ShowcaseKey, entry: Record<string, unknown>): Partial<Showcase> {
  if (key === 'champion') {
    const champion = Number(entry.champion)
    const note = typeof entry.note === 'string' ? cleanLine(entry.note) : ''
    return {
      ...(Number.isInteger(champion) && champion > 0 ? { champion } : {}),
      ...(note ? { note: note.slice(0, PROFILE_LIMITS.note) } : {}),
    }
  }
  if (key === 'match' && typeof entry.match === 'string' && MATCH_ID.test(entry.match)) {
    return { match: entry.match }
  }
  return {}
}

/**
 * Every showcase once, in the owner's order: keys the site no longer knows are dropped, and
 * showcases added since the owner last saved come after theirs, off. The games are the exception:
 * they led every profile before they could be moved, so a list saved without them has them first.
 */
export function orderedShowcases(stored: unknown): Showcase[] {
  const out: Showcase[] = []
  for (const entry of Array.isArray(stored) ? stored : []) {
    if (isShowcase(entry?.key) && !out.some((s) => s.key === entry.key)) {
      out.push({ key: entry.key, on: entry.on === true, ...pickOf(entry.key, entry) })
    }
  }
  if (!out.length) return DEFAULT_SHOWCASES.map((s) => ({ ...s }))
  if (!out.some((s) => s.key === 'games')) out.unshift({ key: 'games', on: true })
  for (const key of SHOWCASES) if (!out.some((s) => s.key === key)) out.push({ key, on: false })
  return out
}

/** The owner's choices as stored, or the defaults for a person who never customised. */
export function settingsFromRow(row: ProfileRow | null): ProfileSettings {
  const links = (Array.isArray(row?.links) ? row.links : []).flatMap(
    (link: { kind?: unknown; handle?: unknown }) => {
      const { kind, handle } = link ?? {}
      return isLinkKind(kind) && typeof handle === 'string' && LINK_HANDLE[kind].test(handle)
        ? [{ kind, handle }]
        : []
    }
  )
  return {
    bio: row?.bio ?? '',
    links,
    backdrop: row?.backdrop_skin ?? null,
    avatar: row?.avatar === 'icon' ? 'icon' : 'backdrop',
    accent: isAccent(row?.accent) ? row.accent : FREE_ACCENT,
    frame: row?.frame === true,
    showcases: orderedShowcases(row?.showcases),
    favorites: (row?.favorite_skins ?? []).slice(0, SKIN_LIMITS.favorites),
  }
}

/**
 * What the page shows: an account without Invade+ (a lapsed one included) keeps its choices
 * stored, but shows the free ones (violet, no frame, the Invade+ showcases off).
 */
export function effectiveSettings(settings: ProfileSettings, premium: boolean): ProfileSettings {
  if (premium) return settings
  return {
    ...settings,
    accent: FREE_ACCENT,
    frame: false,
    showcases: settings.showcases.map((s) => (PLUS_SHOWCASES.has(s.key) ? { ...s, on: false } : s)),
  }
}

/**
 * The JSON body parser turns empty strings into null (config/bodyparser.ts): an empty bio or link
 * handle arrives as null and means "none".
 */
const settingsSchema = vine.compile(
  vine.object({
    bio: vine
      .string()
      .maxLength(PROFILE_LIMITS.bio * 2)
      .nullable(),
    links: vine
      .array(
        vine.object({
          kind: vine.enum(LINK_KINDS),
          handle: vine.string().trim().maxLength(40).nullable(),
        })
      )
      .maxLength(LINK_KINDS.length),
    backdrop: vine.number().withoutDecimals().positive().nullable(),
    avatar: vine.enum(['backdrop', 'icon'] as const),
    accent: vine.enum(ACCENTS),
    frame: vine.boolean(),
    showcases: vine
      .array(
        vine.object({
          // A page newer than this server may name a showcase it does not have: dropped, not refused.
          key: vine.string().maxLength(32),
          on: vine.boolean(),
          champion: vine.number().withoutDecimals().positive().nullable().optional(),
          note: vine
            .string()
            .maxLength(PROFILE_LIMITS.note * 2)
            .nullable()
            .optional(),
          match: vine.string().regex(MATCH_ID).nullable().optional(),
        })
      )
      .maxLength(40),
    favorites: vine
      .array(vine.number().withoutDecimals().positive())
      .maxLength(SKIN_LIMITS.favorites),
  })
)

/** What a choice may be checked against: the account's grants and the skins it may use. */
export interface SettingsContext {
  premium: boolean
  owned: ReadonlySet<number>
  known: (skinId: number) => boolean
}

/**
 * The owner's new choices, checked: the shape, each network's handle rule, a backdrop among the
 * skins they own, favourites that exist, and Invade+ for anything beyond the free choices.
 * Refusals are `AccountError`s, in words for the page.
 */
export async function parseSettings(
  input: unknown,
  context: SettingsContext
): Promise<ProfileSettings> {
  let data: Awaited<ReturnType<typeof settingsSchema.validate>>
  try {
    data = await settingsSchema.validate(input)
  } catch (error) {
    if (error instanceof vineErrors.E_VALIDATION_ERROR) {
      throw AccountError.invalid('These profile settings could not be read.')
    }
    throw error
  }

  const bio = cleanLine(data.bio ?? '')
  if (bio.length > PROFILE_LIMITS.bio) {
    throw AccountError.invalid(`Keep your bio to ${PROFILE_LIMITS.bio} characters.`)
  }

  const links: ProfileSettings['links'] = []
  for (const link of data.links) {
    const handle = (link.handle ?? '').replace(/^@/, '')
    if (!handle) continue
    if (!LINK_HANDLE[link.kind].test(handle)) {
      throw AccountError.invalid(`That is not a ${link.kind === 'x' ? 'X' : link.kind} name.`)
    }
    if (links.some((l) => l.kind === link.kind)) {
      throw AccountError.invalid('One link per network.')
    }
    links.push({ kind: link.kind, handle })
  }

  if (data.backdrop !== null && !context.owned.has(data.backdrop)) {
    throw AccountError.invalid('Pick a backdrop from the skins you own.')
  }

  const favorites = [...new Set(data.favorites)]
  if (favorites.length !== data.favorites.length || !favorites.every(context.known)) {
    throw AccountError.invalid('Pick four different skins.')
  }

  const keys = data.showcases.map((s) => s.key)
  if (new Set(keys).size !== keys.length) throw AccountError.invalid('Each showcase once.')
  if (data.showcases.some((s) => cleanLine(s.note ?? '').length > PROFILE_LIMITS.note)) {
    throw AccountError.invalid(`Keep the line to ${PROFILE_LIMITS.note} characters.`)
  }
  const showcases = orderedShowcases(data.showcases)

  if (!context.premium) {
    const plus =
      data.accent !== FREE_ACCENT ||
      data.frame ||
      showcases.some((s) => s.on && PLUS_SHOWCASES.has(s.key))
    if (plus) throw AccountError.invalid('Accents, frames and these showcases come with Invade+.')
  }

  return {
    bio,
    links,
    backdrop: data.backdrop,
    avatar: data.avatar as AvatarSource,
    accent: data.accent,
    frame: data.frame,
    showcases,
    favorites,
  }
}
