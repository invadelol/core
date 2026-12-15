import logger from '@adonisjs/core/services/logger'
import riotAssets from '#services/riot/assets'
import type { SkinFacts, SkinRarity } from '../../../inertia/lib/skin_types.js'

/**
 * The game's skins, from Community Dragon's catalogue (`v1/skins.json`) of the live patch: names,
 * Riot's rarity, skin lines, chromas and descriptions. The file is fetched once per patch and
 * cached by the asset service (Redis); this module keeps the parsed index in memory and rebuilds
 * it when the patch changes. Base skins (a champion's own art) and the tiers of a skin that grows
 * in game are not skins one rates, owns or lists here.
 */

const FILE = 'v1/skins.json'
/** How often the live patch is asked again, i.e. how soon a new patch's skins appear. */
const REFRESH_MS = 10 * 60_000
/** Patches compared to tell the new skins: the live one and the two before it. */
const NEW_PATCHES = 3
/** A champion's skins have ids `champion * 1000 + n`; anything at or above is a tier variant. */
const MAX_SKIN_ID = 1_000_000
/**
 * League Classic's skins: the client lists them at `60_000_000` plus the id of their League twin
 * (`60001001` is Goth Annie in Classic). The Classic-only ones (`60001301` "Classic Annie") have no
 * twin; Community Dragon's catalogue lists those alone.
 */
export const CLASSIC = 60_000_000
export const isClassic = (id: number) => id >= CLASSIC && id < CLASSIC + MAX_SKIN_ID

const RARITIES: Record<string, SkinRarity> = {
  kNoRarity: 'standard',
  kRare: 'rare',
  kEpic: 'epic',
  kLegendary: 'legendary',
  kMythic: 'mythic',
  kUltimate: 'ultimate',
  kTranscendent: 'transcendent',
  kExalted: 'exalted',
}
const HEX = /^#[0-9a-f]{6}$/i

/** A skin as the catalogue holds it, before champion and line names are joined in. */
interface RawSkin {
  id: number
  name: string
  rarity: SkinRarity
  legacy: boolean
  lines: number[]
  chromas: { name: string; colors: string[] }[]
  description: string | null
  /**
   * A tiered skin's later stages (K/DA ALL OUT Seraphine Rising Star, Superstar): the client and
   * Community Dragon list them inside the first stage only, never as skins of their own.
   */
  forms?: { id: number; name: string }[]
}

/** The fields of `v1/skins.json` the pages need, so only those are cached. */
export function parseSkins(raw: unknown): RawSkin[] | null {
  if (!raw || typeof raw !== 'object') return null
  const out: RawSkin[] = []
  for (const entry of Object.values(raw as Record<string, any>)) {
    const id = Number(entry?.id)
    if (!Number.isInteger(id) || id <= 0 || id >= MAX_SKIN_ID || entry.isBase) continue
    if (entry.skinClassification !== 'kChampion' || typeof entry.name !== 'string') continue
    const chromas = (Array.isArray(entry.chromas) ? entry.chromas : []).flatMap((c: any) =>
      typeof c?.name === 'string' && c.name
        ? [
            {
              name: c.name,
              colors: (Array.isArray(c.colors) ? c.colors : []).filter(
                (x: unknown): x is string => typeof x === 'string' && HEX.test(x)
              ),
            },
          ]
        : []
    )
    const forms = (Array.isArray(entry.questSkinInfo?.tiers) ? entry.questSkinInfo.tiers : [])
      .map((t: any) => ({
        id: Number(t?.id),
        name: typeof t?.name === 'string' ? t.name.trim() : '',
      }))
      .filter(
        (t: { id: number; name: string }) =>
          t.id !== id && Number.isInteger(t.id) && t.id > 0 && t.id < MAX_SKIN_ID && t.name
      )
    out.push({
      ...(forms.length ? { forms } : {}),
      id,
      name: entry.name.trim(),
      rarity: RARITIES[entry.rarity] ?? 'standard',
      legacy: entry.isLegacy === true,
      lines: (Array.isArray(entry.skinLines) ? entry.skinLines : [])
        .map((l: any) => Number(l?.id))
        .filter((n: number) => Number.isInteger(n) && n > 0),
      chromas,
      description:
        typeof entry.description === 'string' && entry.description.trim()
          ? entry.description.trim()
          : null,
    })
  }
  return out.length ? out.sort((a, b) => a.id - b.id) : null
}

const parseIds = (raw: unknown) => parseSkins(raw)?.map((skin) => skin.id) ?? null

/** League Classic's own skins of `v1/skins.json` (the ones with no League twin): id, name, rarity. */
export function parseClassic(
  raw: unknown
): { id: number; name: string; rarity: SkinRarity }[] | null {
  if (!raw || typeof raw !== 'object') return null
  const out: { id: number; name: string; rarity: SkinRarity }[] = []
  for (const entry of Object.values(raw as Record<string, any>)) {
    const id = Number(entry?.id)
    if (!Number.isInteger(id) || !isClassic(id) || entry.isBase) continue
    if (entry.skinClassification !== 'kChampion' || typeof entry.name !== 'string') continue
    out.push({ id, name: entry.name.trim(), rarity: RARITIES[entry.rarity] ?? 'standard' })
  }
  return out.sort((a, b) => a.id - b.id)
}

/** Lower case, accents and punctuation gone: how search compares names ("kda" finds K/DA). */
export const searchKey = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')

/** One patch's index: every skin by id, by champion and by line, and which ones are new. */
export class Catalogue {
  readonly byChampion = new Map<number, SkinFacts[]>()
  readonly byLine = new Map<number, SkinFacts[]>()
  readonly #keys = new Map<number, string>()

  constructor(
    readonly patch: string,
    readonly skins: ReadonlyMap<number, SkinFacts>,
    readonly lines: ReadonlyMap<number, string>,
    /** League Classic's own skins, by their id (`CLASSIC + …`). */
    readonly classicOnly: ReadonlyMap<number, SkinFacts> = new Map()
  ) {
    for (const skin of skins.values()) {
      const champion = this.byChampion.get(skin.championId) ?? []
      champion.push(skin)
      this.byChampion.set(skin.championId, champion)
      for (const line of skin.lines) {
        const members = this.byLine.get(line.id) ?? []
        members.push(skin)
        this.byLine.set(line.id, members)
      }
      this.#keys.set(
        skin.id,
        searchKey([skin.name, skin.championName, ...skin.lines.map((line) => line.name)].join(' '))
      )
    }
  }

  get(id: number) {
    return this.skins.get(id) ?? null
  }

  /**
   * What a profile may use as its backdrop from the skins of `ids`: each skin the catalogue
   * knows, then its later stages (a tiered skin's), and its champion's own art (the base skin,
   * which the client never lists as owned). `of` is the skin each one comes from.
   */
  backdrops(ids: Iterable<number>): { skin: SkinFacts; of: number }[] {
    const out: { skin: SkinFacts; of: number }[] = []
    const bases = new Map<number, number>()
    for (const skin of this.pick(ids)) {
      out.push({ skin, of: skin.id })
      for (const form of skin.forms ?? []) {
        out.push({
          skin: {
            ...skin,
            id: form.id,
            num: form.id % 1000,
            name: form.name,
            forms: undefined,
            chromas: [],
          },
          of: skin.id,
        })
      }
      if (!bases.has(skin.championId)) bases.set(skin.championId, skin.id)
    }
    for (const [championId, of] of bases) {
      const base = this.base(championId)
      if (base) out.push({ skin: base, of })
    }
    return out
  }

  /** A champion's base skin (`championId * 1000`), named after the champion; null if unknown. */
  base(championId: number): SkinFacts | null {
    const any = this.byChampion.get(championId)?.[0]
    if (!any) return null
    return {
      ...any,
      id: championId * 1000,
      num: 0,
      name: any.championName,
      rarity: 'standard',
      legacy: false,
      lines: [],
      chromas: [],
      description: null,
      newIn: null,
      forms: undefined,
    }
  }

  /**
   * A League Classic skin (`CLASSIC + id`): its League twin's facts under its own id (the twin's
   * art), else the Classic-only skin's. Null for any other id or one the catalogue does not know.
   */
  classic(id: number): SkinFacts | null {
    if (!isClassic(id)) return null
    const twin = this.skins.get(id - CLASSIC)
    return twin ? { ...twin, id, newIn: null } : (this.classicOnly.get(id) ?? null)
  }

  /** The League Classic skins of `ids` the catalogue knows, in the order given. */
  pickClassic(ids: Iterable<number>) {
    const out: SkinFacts[] = []
    for (const id of ids) {
      const skin = this.classic(id)
      if (skin) out.push(skin)
    }
    return out
  }

  /** The skins of `ids` the catalogue knows, in the order given. */
  pick(ids: Iterable<number>) {
    const out: SkinFacts[] = []
    for (const id of ids) {
      const skin = this.skins.get(id)
      if (skin) out.push(skin)
    }
    return out
  }

  /** The newest skins: those that arrived in the last patches, newest patch first. */
  newest() {
    return [...this.skins.values()]
      .filter((skin) => skin.newIn)
      .sort((a, b) => b.newIn!.localeCompare(a.newIn!, 'en', { numeric: true }) || b.id - a.id)
  }

  /** Skins whose name, champion or line holds every word of `query`, best match first. */
  search(query: string, limit: number) {
    const words = query.split(/\s+/).map(searchKey).filter(Boolean)
    if (!words.length) return []
    const whole = searchKey(query)
    const found: { skin: SkinFacts; score: number }[] = []
    for (const skin of this.skins.values()) {
      const key = this.#keys.get(skin.id)!
      if (!words.every((word) => key.includes(word))) continue
      const name = searchKey(skin.name)
      found.push({ skin, score: name === whole ? 0 : name.startsWith(whole) ? 1 : 2 })
    }
    return found
      .sort((a, b) => a.score - b.score || a.skin.name.localeCompare(b.skin.name))
      .slice(0, limit)
      .map((f) => f.skin)
  }
}

class SkinCatalogueService {
  #current: { at: number; value: Catalogue } | null = null
  #building: Promise<Catalogue | null> | null = null

  /** The live patch's catalogue; the last one built while game data is unreachable. */
  async get(): Promise<Catalogue> {
    if (this.#current && Date.now() - this.#current.at < REFRESH_MS) return this.#current.value
    this.#building ??= this.build().finally(() => (this.#building = null))
    const built = await this.#building
    if (built) this.#current = { at: Date.now(), value: built }
    else if (this.#current) this.#current = { ...this.#current, at: Date.now() - REFRESH_MS / 2 }
    return this.#current?.value ?? new Catalogue('', new Map(), new Map())
  }

  /**
   * Serves `catalogue` until the next patch check (null: forget it and build on the next read).
   * What a test uses to run without Community Dragon.
   */
  use(catalogue: Catalogue | null) {
    this.#current = catalogue ? { at: Date.now(), value: catalogue } : null
  }

  private async build(): Promise<Catalogue | null> {
    try {
      const live = await riotAssets.gameFile('skins:v2', FILE, parseSkins)
      if (!live) return null
      if (this.#current?.value.patch === live.patch) return this.#current.value
      const [champions, lines, classic, introduced] = await Promise.all([
        riotAssets.names('champion'),
        riotAssets.skinLines(),
        riotAssets.gameFile('classic-skins:v1', FILE, parseClassic).catch(() => null),
        this.introduced(
          live.patch,
          live.value.map((s) => s.id)
        ),
      ])
      const skins = new Map<number, SkinFacts>()
      for (const skin of live.value) {
        const championId = Math.floor(skin.id / 1000)
        skins.set(skin.id, {
          ...skin,
          championId,
          num: skin.id % 1000,
          championName: champions[String(championId)] ?? skin.name,
          lines: skin.lines.flatMap((id) => (lines[id] ? [{ id, name: lines[id] }] : [])),
          newIn: introduced.get(skin.id) ?? null,
        })
      }
      const names = new Map(Object.entries(lines).map(([id, name]) => [Number(id), name]))
      // A Classic-only skin draws its champion's own art: the art proxy has none of its own.
      const classicOnly = new Map<number, SkinFacts>()
      for (const skin of classic?.value ?? []) {
        if (skins.has(skin.id - CLASSIC)) continue
        const championId = Math.floor((skin.id - CLASSIC) / 1000)
        classicOnly.set(skin.id, {
          ...skin,
          championId,
          num: 0,
          championName: champions[String(championId)] ?? skin.name,
          legacy: false,
          lines: [],
          chromas: [],
          description: null,
          newIn: null,
        })
      }
      return new Catalogue(live.patch, skins, names, classicOnly)
    } catch (error) {
      logger.warn({ err: error }, 'skin catalogue unavailable')
      return null
    }
  }

  /** The patch each skin of the last patches arrived in, comparing each patch with the one before. */
  private async introduced(patch: string, ids: number[]) {
    const out = new Map<number, string>()
    const older = await Promise.all(
      Array.from({ length: NEW_PATCHES }, (_, i) =>
        riotAssets.gameFile('skin-ids:v1', FILE, parseIds, i + 1).catch(() => null)
      )
    )
    let newer = { patch, ids: new Set(ids) }
    for (const release of older) {
      // A patch Community Dragon does not hold yet stands in with another one: stop comparing.
      if (!release || release.patch === newer.patch) break
      const before = new Set(release.value)
      for (const id of newer.ids) if (!before.has(id) && !out.has(id)) out.set(id, newer.patch)
      newer = { patch: release.patch, ids: before }
    }
    return out
  }
}

export default new SkinCatalogueService()
