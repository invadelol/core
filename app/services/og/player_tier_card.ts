import riotAssets from '#services/riot/assets'
import {
  C,
  FOOT,
  H,
  PAD,
  W,
  drawable,
  fit,
  foot,
  maybe,
  portrait,
  render,
  stage,
  text,
  title,
} from '#services/og/kit'
import type { PlayerTierList, TierAuthor } from '../../../inertia/lib/player_tiers.js'

/** The portraits of the first, second and third row drawn: what comes first is biggest. */
const SIZES = [116, 76, 60]
const GAP = 12
const LABEL = 214

/**
 * A player tier list's link preview: whose it is, its name, and its first three rows with
 * champions, over the art of the champion they put first. Read at Discord's 400 px, the first
 * row says it all.
 */
export async function playerTierCard(
  list: PlayerTierList,
  author: TierAuthor,
  names: Record<number, string>
) {
  const rows = list.rows.filter((row) => row.champions.length).slice(0, SIZES.length)
  const first = rows[0]?.champions[0]
  const room = W - PAD * 2 - LABEL
  const drawn = rows.map((row, i) => {
    const size = SIZES[i]
    const fits = Math.floor((room + GAP) / (size + GAP))
    // One place kept for "+4" when they do not all fit.
    const shown = row.champions.length <= fits ? row.champions : row.champions.slice(0, fits - 1)
    return { ...row, size, shown, rest: row.champions.length - shown.length }
  })
  const [art, pictures] = await Promise.all([
    first
      ? riotAssets.get('centered', String(first)).then((a) => maybe(a.body, 1280))
      : Promise.resolve(null),
    Promise.all(
      drawn.map((row) =>
        Promise.all(
          row.shown.map((id) =>
            riotAssets.get('champion', String(id)).then((a) => maybe(a.body, row.size * 2))
          )
        )
      )
    ),
  ])

  const scene = stage({
    art,
    box: { x: 300, y: 0, w: W - 300, h: 400 },
    focus: { fx: 0.5, fy: 0.3 },
    fadeLeft: 0.7,
    fadeFoot: 0.75,
    dim: 0.8,
  })
  let body = scene.svg
  // A name in letters the faces lack would lose them: the handle always draws.
  const who = drawable('kicker', author.name) ? author.name : `@${author.handle}`
  const what = drawable('display', list.name) ? list.name : 'Champion tier list'
  const by = fit('kicker', `${who}’s tier list`, 640, 34, 26)
  body += text('kicker', by.text, C.text2, by.size, PAD, PAD + 26)
  body += title([[what, C.text1]], PAD, PAD + 54, 700, { max: 84, min: 48, lines: 2 }).svg

  const height = drawn.reduce((n, row) => n + row.size, 0) + Math.max(0, drawn.length - 1) * 18
  let y = Math.min(FOOT - 44 - height, H)
  drawn.forEach((row, i) => {
    const label = drawable('display', row.name) ? row.name : `Row ${i + 1}`
    const words = fit('display', label, LABEL - 22, i === 0 ? 40 : 32, 20)
    const middle = y + row.size / 2 + words.size * 0.35
    body += text('display', words.text, i === 0 ? C.text1 : C.text2, words.size, PAD, middle)
    let x = PAD + LABEL
    row.shown.forEach((_, k) => {
      body += portrait(pictures[i][k], x, y, row.size, row.size * 0.14)
      x += row.size + GAP
    })
    if (row.rest > 0) {
      body += text('display', `+${row.rest}`, C.text3, row.size * 0.42, x + 4, middle)
    }
    y += row.size + 18
  })
  // One champion alone in the first row is worth its name.
  const only = rows[0]?.champions.length === 1 ? names[rows[0].champions[0]] : ''
  if (only && drawable('display', only)) {
    const top = FOOT - 44 - height
    const x = PAD + LABEL + SIZES[0] + 26
    body += text('display', only, C.text1, 46, x, top + SIZES[0] / 2 + 16)
  }
  if (!drawn.length) {
    body += text('kicker', 'Nothing in it yet', C.text3, 32, PAD, FOOT - 70)
  }
  body += foot()
  return render(scene.defs, body)
}
