import {
  C,
  FOOT,
  PAD,
  W,
  cover,
  drawable,
  figure,
  fit,
  foot,
  maybe,
  measure,
  portrait,
  render,
  stage,
  text,
  title,
} from '#services/og/kit'

/**
 * The link previews of a public community's two pages, drawn for a Discord channel: its name and
 * crest, then its first players with their rank, or its challenge's two sides with their LP won.
 */

type Bytes = Uint8Array | Buffer | null | undefined

export interface CommunityCard {
  name: string
  crest: Bytes
  players: number
  /** The first of the ranking, three at most. */
  first: { name: string; rank: string; art: Bytes }[]
}

/** A name in letters the faces lack would lose them: `other` is said instead. */
const said = (face: 'display' | 'kicker', value: string, other: string) =>
  drawable(face, value) ? value : other

/** The name, its crest beside it, and `line` under them, in `wide` pixels from the left margin. */
async function top(name: string, crest: Bytes, line: string, wide = 560) {
  const icon = await maybe(crest, 192)
  const x = icon ? PAD + 108 : PAD
  let svg = icon ? portrait(icon, PAD, PAD, 84, 14) : ''
  const room = wide - (icon ? 108 : 0)
  const words = said('display', name, 'A League community')
  const t = title([[words, C.text1]], x, PAD - 4, room, { max: 72, min: 36, lines: 3 })
  svg += t.svg
  const sub = fit('kicker', line, wide, 30, 22)
  svg += text('kicker', sub.text, C.text2, sub.size, PAD, Math.max(PAD + 84, t.baseline) + 52)
  return svg
}

const MEDALS = [C.gold, '#b9c4d2', '#c9875c']

/** `/og/community/<id>.jpg`: the name on the left, the first three as tall pictures on the right. */
export async function communityCard(card: CommunityCard) {
  const scene = stage()
  let body = scene.svg
  const line = !card.players
    ? 'A League of Legends community'
    : card.players === 1
      ? '1 player'
      : `${card.players} players, ranked by Solo/Duo`
  const list = card.first.slice(0, 3)
  const arts = await Promise.all(list.map((p) => maybe(p.art, 720)))
  const w = 176
  const gap = 8
  const left = W - PAD - (list.length * w + Math.max(0, list.length - 1) * gap)
  body += await top(card.name, card.crest, line, list.length ? left - PAD - 32 : W - 2 * PAD)
  list.forEach((p, i) => {
    const x = left + i * (w + gap)
    const y = PAD + i * 52
    const h = FOOT - 92 - y
    body += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#24212f"/>`
    const art = arts[i]
    if (art) body += cover(art, x, y, w, h, { fx: 0.5, fy: 0.3 })
    body += `<linearGradient id="col${i}" x1="0" x2="0" y1="0" y2="1"><stop offset="0.5" stop-color="#08070d" stop-opacity="0"/><stop offset="1" stop-color="#08070d" stop-opacity="0.85"/></linearGradient><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#col${i})"/>`
    body += `<rect x="${x}" y="${y + h - 6}" width="${w}" height="6" fill="${MEDALS[i]}"/>`
    body += text('figure', String(i + 1), MEDALS[i], 74, x + 14, y + h - 26)
    const name = fit('kicker', said('kicker', p.name, `No. ${i + 1}`), w, 25, 18)
    body += text('kicker', name.text, C.text1, name.size, x, y + h + 34)
    const rank = fit('label', p.rank, w, 21, 16)
    body += text('label', rank.text, C.text2, rank.size, x, y + h + 62)
  })
  body += foot()
  return render(scene.defs, body)
}

export interface ChallengeCard {
  name: string
  crest: Bytes
  /** "3" and "days left", "2" and "days to go"; null once it is over. */
  days: { value: string; word: string } | null
  /** The two teams, or the first two players; no gain before it starts. */
  sides: { name: string; gain: string | null; art: Bytes[] }[]
  /** Under the name: what it is. */
  line: string
}

/** `/og/community/<id>/challenge.jpg`: the days left, and the two sides with their LP won. */
export async function challengeCard(card: ChallengeCard) {
  const scene = stage()
  let body = scene.svg
  body += await top(card.name, card.crest, card.line)
  if (card.days) {
    const fig = figure(card.days.value, '', W - PAD, PAD + 148, 190, {
      anchor: 'end',
      fill: C.brand,
    })
    body += fig.svg
    body += text('display', card.days.word, C.text1, 38, W - PAD, PAD + 202, { anchor: 'end' })
  }
  const y = 296
  const h = 168
  const half = (W - 16) / 2
  const colors = [C.win, C.loss]
  for (const [i, side] of card.sides.slice(0, 2).entries()) {
    const drawn = await Promise.all(side.art.slice(0, 6).map((a) => maybe(a, 560)))
    const arts = drawn.filter((a) => a !== null)
    const x0 = i ? half + 16 : 0
    const w = arts.length ? half / arts.length : half
    body += `<rect x="${x0}" y="${y}" width="${half}" height="${h}" fill="#24212f"/>`
    arts.forEach((a, k) => (body += cover(a, x0 + k * w, y, w - 2, h, { fx: 0.5, fy: 0.32 })))
    body += `<rect x="${x0}" y="${y + h - 6}" width="${half}" height="6" fill="${colors[i]}"/>`
    const at = i ? W - PAD : PAD
    const anchor = i ? ('end' as const) : ('start' as const)
    const name = fit('kicker', said('kicker', side.name, `Side ${i + 1}`), 250, 30, 20)
    body += text('kicker', name.text, C.text2, name.size, at, y + h + 52, { anchor })
    if (side.gain === null) continue
    const fig = figure(
      side.gain,
      'LP',
      i
        ? at - measure('kicker', name.text, name.size) - 18
        : at + measure('kicker', name.text, name.size) + 18,
      y + h + 54,
      52,
      { anchor }
    )
    body += fig.svg
  }
  body += foot()
  return render(scene.defs, body)
}
