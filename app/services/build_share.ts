import riotAssets from '#services/riot/assets'
import { buildCardVersion } from '#services/build_card'
import {
  LANE_LABELS,
  SITE,
  allItems,
  buildPath,
  legalRunes,
  legalSpells,
  withQuery,
  type BuildLink,
} from '#services/build_link'

/** A shared build link (`build_link`) checked against the live game data, and its preview. */

export interface SharedBuild extends BuildLink {
  championId: number
  championName: string
  /** Item id to its name, for every item of the build. */
  itemNames: Record<string, string>
  /** Spell id to its name, for the build's two spells (empty without them). */
  spellNames: Record<string, string>
  /** The rows of the page's two trees (keystones first), as the page draws them; null without runes. */
  runeTrees: Record<number, number[][]> | null
}

/**
 * The build's spells and rune page, each kept only when the live game data knows it (a patch may
 * have taken a spell or a rune away since): never a reason to refuse the build.
 */
async function spellsAndRunes(link: BuildLink) {
  const [spells, trees] = await Promise.all([
    link.spells ? riotAssets.names('spell').catch(() => null) : null,
    link.runes ? riotAssets.runeTrees().catch(() => null) : null,
  ])
  const keptSpells = spells && legalSpells(link.spells, spells) ? link.spells : null
  const keptRunes = trees && legalRunes(link.runes, trees) ? link.runes : null
  return {
    spells: keptSpells,
    spellNames: Object.fromEntries(
      (keptSpells ?? []).map((id) => [String(id), spells![String(id)]])
    ) as Record<string, string>,
    runes: keptRunes,
    runeTrees: keptRunes
      ? {
          [keptRunes[0]]: trees!.styles[keptRunes[0]].rows,
          [keptRunes[5]]: trees!.styles[keptRunes[5]].rows,
        }
      : null,
  }
}

/** The build a link names, checked against the live game data; `null` for anything unknown. */
export async function resolveBuild(link: BuildLink | null): Promise<SharedBuild | null> {
  if (!link) return null
  const [keys, champions, items] = await Promise.all([
    riotAssets.championKeys(),
    riotAssets.names('champion'),
    riotAssets.names('item'),
  ])
  const championId = keys[link.champion]
  if (!championId) return null
  const all = allItems(link.items)
  const itemNames: Record<string, string> = {}
  for (const id of all) {
    const name = items[String(id)]
    if (!name) return null
    itemNames[String(id)] = name
  }
  return {
    ...link,
    ...(await spellsAndRunes(link)),
    championId: Number(championId),
    championName:
      champions[championId] ?? link.champion.charAt(0).toUpperCase() + link.champion.slice(1),
    itemNames,
  }
}

/** The build's page address, its picture's and its link preview. */
export function buildSocial(build: SharedBuild) {
  const page = buildPath('/desktop/build', build, '', true)
  const url = `${SITE}${withQuery(page.path, page.query)}`
  const image = buildPath('/og/build', build, '.jpg')
  image.query.set('v', buildCardVersion())
  const lane = LANE_LABELS[build.lane]
  const title = build.name
    ? `${build.name}: ${build.championName} build`
    : `${build.championName} ${lane} build`
  const route = [...build.items.core, ...build.items.later.map((o) => o[0])]
    .map((id) => build.itemNames[String(id)])
    .join(' → ')
  return {
    type: 'website',
    title,
    description: `${build.championName} ${lane}: ${route}. A custom build from Invade for desktop.`,
    url,
    canonical: url,
    image: `${SITE}${withQuery(image.path, image.query)}`,
    imageType: 'image/jpeg',
    alt: `${build.championName} ${lane} build: ${route}`,
  }
}
