import type { GroupDay } from '#services/community/group_day'
import type { GroupRecap } from '#services/community/group_recap'
import type { MatchSummary } from '@invadelol/ui/logic'
import { accountOrigin } from '#services/accounts/session_service'

/**
 * Discord webhooks (a group's channel, docs/desktop-sync.md §15.7): the address an owner gives,
 * checked and written one way; the message of a ranked game; and the call that posts it.
 */

/**
 * `https://discord.com/api/webhooks/<id>/<token>` (also `discordapp.com`, the `ptb.` and
 * `canary.` clients, an `/api/v10/` path): the address Discord gives a channel's webhook.
 */
const WEBHOOK =
  /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api(?:\/v\d{1,2})?\/webhooks\/(\d{15,22})\/([\w-]{40,100})\/?$/

/** A Discord webhook address, written one way, or null when it is not one. */
export function webhookOf(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const match = WEBHOOK.exec(value.trim())
  return match ? `https://discord.com/api/webhooks/${match[1]}/${match[2]}` : null
}

/** What Discord answered a post. */
export type Delivery =
  | { ok: true }
  /** The webhook is gone (deleted, or its token changed): nothing more goes to it. */
  | { ok: false; gone: true }
  /** Try again later: Discord asks to wait (`retryAfter` ms), or could not be reached. */
  | { ok: false; gone: false; retryAfter: number }

/** Posts a message to a webhook. Tests stand it in. */
export async function deliver(url: string, body: unknown): Promise<Delivery> {
  try {
    const response = await fetch(`${url}?wait=false`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    })
    if (response.ok) return { ok: true }
    if (response.status === 404 || response.status === 401 || response.status === 403) {
      return { ok: false, gone: true }
    }
    const after = Number(response.headers.get('retry-after'))
    return {
      ok: false,
      gone: false,
      retryAfter: Number.isFinite(after) && after > 0 ? Math.ceil(after * 1000) : 60_000,
    }
  } catch {
    return { ok: false, gone: false, retryAfter: 60_000 }
  }
}

// --- the message (pure) ----------------------------------------------------------------------

export type PostLocale = 'en' | 'fr'

/** The language a post is written in: French for a French app, else English. */
export const postLocale = (value: unknown): PostLocale =>
  typeof value === 'string' && value.toLowerCase().startsWith('fr') ? 'fr' : 'en'

const WORDS = {
  en: {
    won: (who: string) => `${who} won`,
    lost: (who: string) => `${who} lost`,
    remake: (who: string) => `Remake for ${who}`,
    and: ' and ',
    in: (queue: string) => ` in ${queue}`,
    queue: { 420: 'Solo/Duo', 440: 'Flex' } as Record<number, string>,
    lane: {
      TOP: 'Top',
      JUNGLE: 'Jungle',
      MIDDLE: 'Mid',
      MID: 'Mid',
      BOTTOM: 'Bot',
      UTILITY: 'Support',
    } as Record<string, string>,
    kda: 'KDA',
    cs: 'CS/min',
    damage: 'damage',
    vision: 'vision',
    lp: 'LP',
    together: 'Together',
    test: 'Invade is connected: the ranked games of this group will show up here.',
    testTitle: 'Group',
    shared: (who: string) => `${who} shared a clip`,
    posted: (who: string) => `${who} posted`,
    sharedGame: (who: string) => `${who} shared a game`,
    watch: 'Watch the clip',
    recapTitle: (group: string) => `${group}'s week`,
    recapGames: (n: number) => (n === 1 ? '1 ranked game played' : `${n} ranked games played`),
    recapNone: 'No ranked game this week. Everyone is resting?',
    recapBest: 'Best player',
    recapClimber: 'Biggest climb',
    recapStreak: 'Worst losing streak',
    recapActive: 'Most games',
    recapChampion: 'Most played champion',
    recapDuo: 'Best duo',
    wins: (w: number, g: number) => `${w} wins out of ${g} games`,
    losses: (n: number) => `${n} losses in a row`,
    games: (n: number) => (n === 1 ? '1 game' : `${n} games`),
    dayStar: (who: string) => `Player of the day: ${who}`,
    dayTitle: (group: string) => `${group}'s day`,
    dayGames: (n: number) => (n === 1 ? '1 ranked game today' : `${n} ranked games today`),
    dayNone: 'No ranked game today.',
    dayGame: 'Game of the day',
    dayStreak: 'Worst streak',
    dayCheer: 'Hang in there.',
    dayRanking: 'The day',
    record: (w: number, g: number) => `${w} won out of ${g}`,
    gameWon: 'won',
    gameLost: 'lost',
    hello: (group: string, n: number) =>
      `Hi ${group}. I follow the ${n === 1 ? 'one member' : `${n} members`}, and post here.`,
    gg: 'GG',
    seeGame: 'See the game',
    seeGroup: 'See the community',
    seeChallenge: 'See the challenge',
  },
  fr: {
    won: (who: string) => `${who} ${who.includes(' et ') ? 'ont gagné' : 'a gagné'}`,
    lost: (who: string) => `${who} ${who.includes(' et ') ? 'ont perdu' : 'a perdu'}`,
    remake: (who: string) => `Remake pour ${who}`,
    and: ' et ',
    in: (queue: string) => ` en ${queue}`,
    queue: { 420: 'Solo/Duo', 440: 'Flex' } as Record<number, string>,
    lane: {
      TOP: 'Haut',
      JUNGLE: 'Jungle',
      MIDDLE: 'Milieu',
      MID: 'Milieu',
      BOTTOM: 'Bas',
      UTILITY: 'Support',
    } as Record<string, string>,
    kda: 'KDA',
    cs: 'CS/min',
    damage: 'dégâts',
    vision: 'vision',
    lp: 'LP',
    together: 'Ensemble',
    test: 'Invade est connecté : les parties classées de ce groupe arriveront ici.',
    testTitle: 'Groupe',
    shared: (who: string) => `${who} a partagé un clip`,
    posted: (who: string) => `${who} a publié`,
    sharedGame: (who: string) => `${who} a partagé une partie`,
    watch: 'Voir le clip',
    recapTitle: (group: string) => `La semaine de ${group}`,
    recapGames: (n: number) =>
      n === 1 ? '1 partie classée jouée' : `${n} parties classées jouées`,
    recapNone: 'Aucune partie classée cette semaine. Tout le monde se repose ?',
    recapBest: 'Meilleur joueur',
    recapClimber: 'Plus grosse montée',
    recapStreak: 'Pire série de défaites',
    recapActive: 'Le plus actif',
    recapChampion: 'Champion le plus joué',
    recapDuo: 'Meilleur duo',
    wins: (w: number, g: number) => `${w} victoires sur ${g} parties`,
    losses: (n: number) => `${n} défaites d'affilée`,
    games: (n: number) => (n === 1 ? '1 partie' : `${n} parties`),
    dayStar: (who: string) => `Le joueur du jour, c'est ${who}`,
    dayTitle: (group: string) => `La journée de ${group}`,
    dayGames: (n: number) =>
      n === 1 ? "1 partie classée aujourd'hui" : `${n} parties classées aujourd'hui`,
    dayNone: "Aucune partie classée aujourd'hui.",
    dayGame: 'Partie du jour',
    dayStreak: 'Pire série',
    dayCheer: 'Courage.',
    dayRanking: 'La journée',
    record: (w: number, g: number) => `${w} gagnée${w > 1 ? 's' : ''} sur ${g}`,
    gameWon: 'gagnée',
    gameLost: 'perdue',
    hello: (group: string, n: number) =>
      `Salut ${group}. Je poste ici les parties ${n === 1 ? 'du seul membre' : `des ${n} membres`}.`,
    gg: 'GG',
    seeGame: 'Voir la partie',
    seeGroup: 'Voir la communauté',
    seeChallenge: 'Voir le challenge',
  },
}

/** Discord's colours for a game's result. */
export const COLORS = { win: 0x3ba55d, loss: 0xed4245, remake: 0x99aab5 }

export interface PostPlayer {
  puuid: string
  name: string
  tag: string
  game: MatchSummary
  /** LP the game moved, when the player's app told core. */
  lp: number | null
}

export interface PostGame {
  matchId: string
  queueId: number
  players: PostPlayer[]
}

const number = (locale: PostLocale, value: number, digits = 0) =>
  value.toLocaleString(locale === 'fr' ? 'fr-FR' : 'en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })

const thousands = (locale: PostLocale, value: number) =>
  value >= 1000 ? `${number(locale, value / 1000, 1)}k` : number(locale, value)

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`

/** A list of names: `A`, `A and B`, `A, B and C`. */
function names(list: string[], and: string) {
  if (list.length < 2) return list.join('')
  return `${list.slice(0, -1).join(', ')}${and}${list[list.length - 1]}`
}

/** A player's page on the site, and their game on it. */
export const playerUrl = (name: string, tag: string) =>
  `${accountOrigin()}/${encodeURIComponent(`${name}-${tag}`)}`

/**
 * The message of one ranked game of a group: one embed, its colour the result, one line per
 * member who played it (champion, lane, K/D/A, CS a minute, damage, vision, LP when known).
 * Members on both sides of one game are told apart by their own result.
 */
export function gameMessage(
  game: PostGame,
  champions: Record<string, string>,
  locale: PostLocale,
  groupName: string
) {
  const w = WORDS[locale]
  const first = game.players[0]
  const queue = w.queue[game.queueId] ?? ''
  const winners = game.players.filter((p) => p.game.win && !p.game.remake)
  const remake = game.players.every((p) => p.game.remake)
  const who = names(
    (remake ? game.players : winners.length ? winners : game.players).map((p) => p.name),
    w.and
  )
  const title = (remake ? w.remake(who) : winners.length ? w.won(who) : w.lost(who)) + w.in(queue)
  const color = remake ? COLORS.remake : winners.length ? COLORS.win : COLORS.loss

  const fields = game.players.map((p) => {
    const g = p.game
    const champion = champions[String(g.championId)] ?? `#${g.championId}`
    const lane = g.lane ? (w.lane[g.lane] ?? '') : ''
    const kda = (g.kills + g.assists) / Math.max(1, g.deaths)
    const parts = [
      `**${g.kills}/${g.deaths}/${g.assists}**`,
      `${w.kda} ${number(locale, kda, 2)}`,
      `${number(locale, g.csMin, 1)} ${w.cs}`,
      `${thousands(locale, g.damage)} ${w.damage}`,
      `${w.vision} ${number(locale, g.vision)}`,
    ]
    if (p.lp !== null) parts.push(`**${p.lp > 0 ? '+' : ''}${p.lp} ${w.lp}**`)
    const result = remake ? '' : g.win ? ' ✅' : ' ❌'
    return {
      name: `${p.name}#${p.tag} · ${champion}${lane ? ` ${lane}` : ''}${game.players.length > 1 ? result : ''}`,
      value: parts.join(' · '),
      inline: false,
    }
  })

  const end = first.game.creation + first.game.duration * 1000
  return {
    username: 'Invade',
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: title.slice(0, 256),
        url: `${playerUrl(first.name, first.tag)}/match/${encodeURIComponent(game.matchId)}`,
        color,
        thumbnail: { url: `${accountOrigin()}/cdn/champion/${first.game.championId}.png` },
        fields: fields.slice(0, 25),
        footer: {
          text: [
            groupName,
            queue,
            clock(first.game.duration),
            game.players.length > 1 ? w.together : '',
          ]
            .filter(Boolean)
            .join(' · ')
            .slice(0, 2048),
        },
        timestamp: new Date(end).toISOString(),
      },
    ],
  }
}

/** The message that says a webhook works (the owner's test). */
export function testMessage(groupName: string, locale: PostLocale) {
  const w = WORDS[locale]
  return {
    username: 'Invade',
    allowed_mentions: { parse: [] },
    embeds: [
      { title: `${w.testTitle} ${groupName}`.slice(0, 256), description: w.test, color: 0x8b5cf6 },
    ],
  }
}

/** As many of these lines as fit in `max` characters, whole: a link cut in two shows as raw text. */
export function fitLines(lines: string[], max = 4000) {
  const out: string[] = []
  let length = 0
  for (const line of lines) {
    length += line.length + (out.length ? 1 : 0)
    if (length > max) break
    out.push(line)
  }
  return out.join('\n')
}

/** What a group's feed post shows in its Discord channel. */
export interface SharedPost {
  author: string
  text: string
  clip: { title: string; url: string; poster: string } | null
  game: { championId: number; win: boolean; kills: number; deaths: number; assists: number } | null
}

/**
 * The message of a post in a group's feed: who, their words, the clip (its poster, its page) or
 * the game. Discord keeps the words as written, mentions off.
 */
export function postMessage(post: SharedPost, locale: PostLocale, groupName: string) {
  const w = WORDS[locale]
  const title = post.clip
    ? w.shared(post.author)
    : post.game
      ? w.sharedGame(post.author)
      : w.posted(post.author)
  const lines = [post.text]
  if (post.clip?.title) lines.push(`**${post.clip.title}**`)
  if (post.clip) lines.push(`[${w.watch}](${post.clip.url})`)
  if (post.game) {
    const g = post.game
    lines.push(`**${g.kills}/${g.deaths}/${g.assists}** ${g.win ? '✅' : '❌'}`)
  }
  return {
    username: 'Invade',
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: title.slice(0, 256),
        ...(post.clip ? { url: post.clip.url } : {}),
        description: lines.filter(Boolean).join('\n').slice(0, 4000),
        color: post.game ? (post.game.win ? COLORS.win : COLORS.loss) : 0x8b5cf6,
        ...(post.clip ? { image: { url: post.clip.poster } } : {}),
        ...(post.game
          ? { thumbnail: { url: `${accountOrigin()}/cdn/champion/${post.game.championId}.png` } }
          : {}),
        footer: { text: groupName.slice(0, 2048) },
        timestamp: new Date().toISOString(),
      },
    ],
  }
}

/**
 * The message of a group's week (docs/desktop-sync.md §15.10): one embed, a field for each thing
 * the week has (best player, climb, losing streak, most games, champion, duo), the champion's
 * picture. A week without games says so.
 */
export function recapMessage(
  recap: GroupRecap,
  people: Map<string, { name: string; tag: string }>,
  champions: Record<string, string>,
  locale: PostLocale,
  groupName: string
) {
  const w = WORDS[locale]
  const who = (puuid: string) => {
    const n = people.get(puuid)
    return n ? `[${n.name}](${playerUrl(n.name, n.tag)})` : '?'
  }
  const pct = (wins: number, games: number) => `${Math.round((100 * wins) / Math.max(1, games))} %`
  const fields: { name: string; value: string; inline: boolean }[] = []
  const add = (name: string, value: string) => fields.push({ name, value, inline: true })
  if (recap.best) {
    const b = recap.best
    add(
      `🏆 ${w.recapBest}`,
      `${who(b.puuid)}\n${pct(b.wins, b.games)} · ${w.wins(b.wins, b.games)}`
    )
  }
  if (recap.climber) {
    add(`📈 ${w.recapClimber}`, `${who(recap.climber.puuid)}\n**+${recap.climber.lp} ${w.lp}**`)
  }
  if (recap.streak) {
    add(`🥶 ${w.recapStreak}`, `${who(recap.streak.puuid)}\n${w.losses(recap.streak.losses)}`)
  }
  if (recap.active) {
    add(`🔥 ${w.recapActive}`, `${who(recap.active.puuid)}\n${w.games(recap.active.games)}`)
  }
  if (recap.champion) {
    const c = recap.champion
    const name = champions[String(c.championId)] ?? `#${c.championId}`
    add(`⭐ ${w.recapChampion}`, `**${name}**\n${w.games(c.games)} · ${pct(c.wins, c.games)}`)
  }
  if (recap.duo) {
    const d = recap.duo
    add(
      `🤝 ${w.recapDuo}`,
      `${who(d.players[0])} + ${who(d.players[1])}\n${pct(d.wins, d.games)} · ${w.games(d.games)}`
    )
  }
  return {
    username: 'Invade',
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: w.recapTitle(groupName).slice(0, 256),
        description: recap.games ? w.recapGames(recap.games) : w.recapNone,
        color: 0x8b5cf6,
        ...(recap.champion
          ? {
              thumbnail: {
                url: `${accountOrigin()}/cdn/champion/${recap.champion.championId}.png`,
              },
            }
          : {}),
        fields: fields.slice(0, 25),
        footer: { text: groupName.slice(0, 2048) },
        timestamp: new Date(recap.until).toISOString(),
      },
    ],
  }
}

/**
 * The message of a group's day (docs/desktop-sync.md §15.10): the player of the day in the title,
 * the game of the day, the worst losing streak, then each member who played with the day's LP.
 * A day without games says so.
 */
export function dayMessage(
  day: GroupDay,
  people: Map<string, { name: string; tag: string }>,
  locale: PostLocale,
  groupName: string
) {
  const w = WORDS[locale]
  const nameOf = (puuid: string) => people.get(puuid)?.name ?? '?'
  const who = (puuid: string) => {
    const n = people.get(puuid)
    return n ? `[${n.name}](${playerUrl(n.name, n.tag)})` : '?'
  }
  const lp = (value: number) =>
    `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value)} ${w.lp}`
  const star = day.star ? people.get(day.star.puuid) : undefined

  const lines: string[] = [day.games ? w.dayGames(day.games) : w.dayNone]
  if (day.star) {
    const s = day.star
    lines.push(
      [s.lp !== null && s.lp > 0 ? `**${lp(s.lp)}**` : '', w.record(s.wins, s.games)]
        .filter(Boolean)
        .join(' · ')
    )
  }
  const fields: { name: string; value: string; inline: boolean }[] = []
  if (day.game) {
    const g = day.game
    fields.push({
      name: `🎮 ${w.dayGame}`,
      value: `${names(g.players.map(who), w.and)}\n${g.minutes} min · ${w.queue[g.queueId] ?? ''} · ${g.win ? w.gameWon : w.gameLost}`,
      inline: false,
    })
  }
  if (day.streak) {
    fields.push({
      name: `🥶 ${w.dayStreak}`,
      value: `${who(day.streak.puuid)}, ${w.losses(day.streak.losses)}. ${w.dayCheer}`,
      inline: false,
    })
  }
  if (day.ranking.length) {
    fields.push({
      name: `📊 ${w.dayRanking}`,
      value: fitLines(
        day.ranking
          .slice(0, 15)
          .map(
            (r, i) =>
              `${i + 1}. ${nameOf(r.puuid)} ${r.lp === null ? '' : `**${lp(r.lp)}** · `}${w.record(r.wins, r.games)}`
          ),
        1024
      ),
      inline: false,
    })
  }
  return {
    username: 'Invade',
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: (star ? w.dayStar(star.name) : w.dayTitle(groupName)).slice(0, 256),
        ...(star ? { url: playerUrl(star.name, star.tag) } : {}),
        description: lines.join('\n').slice(0, 4000),
        color: 0x8b5cf6,
        fields,
        footer: { text: groupName.slice(0, 2048) },
        timestamp: new Date(day.until).toISOString(),
      },
    ],
  }
}

// --- through Invade's bot (pure) --------------------------------------------------------------

/** A GG button's id: `grp:gg:<group>:<match>` (Discord gives it back when it is pressed). */
export const GG_PREFIX = 'grp:gg:'
const GG_ID =
  /^grp:gg:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):([A-Z0-9]{2,8}_\d{1,16})$/

export const ggId = (groupId: string, matchId: string) => `${GG_PREFIX}${groupId}:${matchId}`

/** The group and game of a GG button's id, or null when it is not one. */
export function ggOf(customId: unknown) {
  const match = typeof customId === 'string' ? GG_ID.exec(customId) : null
  return match ? { groupId: match[1], matchId: match[2] } : null
}

export const ggLabel = (count: number) => (count > 0 ? `GG ${count}` : 'GG')

/**
 * A message as the bot sends it: a webhook's own name and picture dropped (the bot has its own),
 * and the buttons under it, when it has any.
 */
export function botMessage(message: object, components: object[] = []) {
  const rest: Record<string, unknown> = { ...message }
  delete rest.username
  delete rest.avatar_url
  return components.length ? { ...rest, components } : rest
}

/**
 * The bot's message of a ranked game: the webhook's, with the first member's share card as its
 * picture, and under it a GG button and a link to the game.
 */
export function botGameMessage(
  groupId: string,
  game: PostGame,
  champions: Record<string, string>,
  locale: PostLocale,
  groupName: string
) {
  const message = gameMessage(game, champions, locale, groupName)
  const first = game.players[0]
  const [embed] = message.embeds
  const card = `${accountOrigin()}/og/match/${encodeURIComponent(game.matchId)}/${encodeURIComponent(`${first.name}-${first.tag}`)}.jpg`
  return botMessage({ ...message, embeds: [{ ...embed, image: { url: card } }] }, [
    {
      type: 1,
      components: [
        { type: 2, style: 3, label: ggLabel(0), custom_id: ggId(groupId, game.matchId) },
        { type: 2, style: 5, label: WORDS[locale].seeGame, url: embed.url },
      ],
    },
  ])
}

/**
 * A group's message with the way to its page on the site (`challenge`: its challenge's): its
 * title's link when it has none and, as the bot posts it (a webhook has no buttons), a button. A
 * private group's page opens to its members only: its messages link nowhere.
 */
export function withPage<T extends object>(
  message: T,
  group: { id: string; visibility: unknown },
  locale: PostLocale,
  { challenge = false, bot = false } = {}
): T {
  if (group.visibility !== 'public') return message
  const url = `${accountOrigin()}/community/${group.id}${challenge ? '/challenge' : ''}`
  const { embeds = [], components = [] } = message as {
    embeds?: object[]
    components?: { type: number; components: object[] }[]
  }
  const label = WORDS[locale][challenge ? 'seeChallenge' : 'seeGroup']
  const buttons = [...(components[0]?.components ?? []), { type: 2, style: 5, label, url }]
  return {
    ...message,
    embeds: embeds.map((embed, i) => (i === 0 ? { url, ...embed } : embed)),
    ...(bot ? { components: [{ type: 1, components: buttons }, ...components.slice(1)] } : {}),
  }
}

/** The bot's first message in a channel it was given. */
export function helloMessage(groupName: string, members: number, locale: PostLocale) {
  return {
    allowed_mentions: { parse: [] },
    content: WORDS[locale].hello(groupName, members).slice(0, 2000),
  }
}

/** A message's buttons with one GG button's count changed (the others kept as they are). */
export function withGgCount(components: unknown, customId: string, count: number) {
  if (!Array.isArray(components)) return []
  return components.map((row: any) => ({
    ...row,
    components: Array.isArray(row?.components)
      ? row.components.map((c: any) =>
          c?.custom_id === customId ? { ...c, label: ggLabel(count) } : c
        )
      : [],
  }))
}
