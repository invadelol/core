import {
  botMessage,
  fitLines,
  playerUrl,
  withPage,
  type PostLocale,
} from '#services/community/discord_webhooks'
import type { ChallengeRank, ChallengeView } from '#services/community/group_challenge'

/**
 * A group's SoloQ challenge in its Discord channel (docs/desktop-sync.md §15.12): the message the
 * bot keeps up to date while it lasts (a webhook gets it once, at the start), with a button to be
 * told when it ends; the podium at the end, and the message those who asked get then. Pure.
 */

const VIOLET = 0x8b5cf6
const GOLD = 0xe9c46a

/** A "Notify me" button's id: `grp:ch:<challenge>`. */
export const WATCH_PREFIX = 'grp:ch:'
const WATCH_ID = /^grp:ch:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/

export const watchId = (challengeId: string) => `${WATCH_PREFIX}${challengeId}`

/** The challenge of a "Notify me" button's id, or null when it is not one. */
export function watchOf(customId: unknown) {
  const match = typeof customId === 'string' ? WATCH_ID.exec(customId) : null
  return match ? match[1] : null
}

const TIERS: Record<PostLocale, Record<string, string>> = {
  en: {
    IRON: 'Iron',
    BRONZE: 'Bronze',
    SILVER: 'Silver',
    GOLD: 'Gold',
    PLATINUM: 'Platinum',
    EMERALD: 'Emerald',
    DIAMOND: 'Diamond',
    MASTER: 'Master',
    GRANDMASTER: 'Grandmaster',
    CHALLENGER: 'Challenger',
  },
  fr: {
    IRON: 'Fer',
    BRONZE: 'Bronze',
    SILVER: 'Argent',
    GOLD: 'Or',
    PLATINUM: 'Platine',
    EMERALD: 'Émeraude',
    DIAMOND: 'Diamant',
    MASTER: 'Maître',
    GRANDMASTER: 'Grand Maître',
    CHALLENGER: 'Challenger',
  },
}

const WORDS = {
  en: {
    title: (a: string, b: string) => `SoloQ Challenge, ${a} vs ${b}`,
    titleSolo: (group: string) => `SoloQ Challenge, ${group}`,
    starts: (at: string) => `Starts ${at}.`,
    ends: (at: string) => `Ends ${at}.`,
    ended: (at: string) => `Ended ${at}.`,
    games: (max: number | null) => (max === null ? 'No game limit' : `${max} games at most`),
    ranking: 'The race',
    left: (list: string) => `${list} left.`,
    leftOne: (n: number, who: string) => `${n === 1 ? '1 game' : `${n} games`} for ${who}`,
    leftMore: (n: number, who: string) => `${n} for ${who}`,
    and: ' and ',
    noRank: 'no rank yet',
    off: 'Called off.',
    notify: 'Notify me',
    podium: (who: string) => `${who} wins the SoloQ Challenge`,
    podiumNone: 'The SoloQ Challenge is over',
    climb: (from: string, to: string) => `From ${from} to ${to}`,
    teamWon: (team: string, by: number) => `${team} won by ${by} LP.`,
    tie: 'The teams are tied.',
    watchOn: 'You will get a message when the challenge ends.',
    watchOff: 'You will not get a message when it ends.',
    watchOver: 'This challenge is over.',
    over: (group: string) => `The SoloQ Challenge of ${group} is over.`,
  },
  fr: {
    title: (a: string, b: string) => `SoloQ Challenge, ${a} contre ${b}`,
    titleSolo: (group: string) => `SoloQ Challenge, ${group}`,
    starts: (at: string) => `Début ${at}.`,
    ends: (at: string) => `Fin ${at}.`,
    ended: (at: string) => `Terminé ${at}.`,
    games: (max: number | null) => (max === null ? 'Sans limite de parties' : `${max} parties max`),
    ranking: 'La course',
    left: (list: string) => `Il reste ${list}.`,
    leftOne: (n: number, who: string) => `${n === 1 ? '1 partie' : `${n} parties`} à ${who}`,
    leftMore: (n: number, who: string) => `${n} à ${who}`,
    and: ' et ',
    noRank: 'pas encore classé',
    off: 'Annulé.',
    notify: 'Me prévenir',
    podium: (who: string) => `${who} gagne le SoloQ Challenge`,
    podiumNone: 'Le SoloQ Challenge est fini',
    climb: (from: string, to: string) => `De ${from} à ${to}`,
    teamWon: (team: string, by: number) => `Victoire de ${team}, avec ${by} LP d'avance.`,
    tie: 'Égalité entre les deux équipes.',
    watchOn: 'Tu auras un message à la fin du challenge.',
    watchOff: "Tu n'auras pas de message à la fin.",
    watchOver: 'Ce challenge est fini.',
    over: (group: string) => `Le SoloQ Challenge de ${group} est fini.`,
  },
}

/** A Solo/Duo rank as words: `Gold II`, `Master 120 LP`. */
export function rankText(rank: ChallengeRank | null, locale: PostLocale) {
  if (!rank) return WORDS[locale].noRank
  const tier = TIERS[locale][rank.tier.toUpperCase()] ?? rank.tier
  return rank.division && !['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(rank.tier.toUpperCase())
    ? `${tier} ${rank.division}`
    : `${tier} ${rank.lp} LP`
}

const signed = (value: number) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value)} LP`

/** Discord shows `<t:…>` in each reader's own time and language. */
const when = (at: number, style: 'R' | 'f' = 'R') => `<t:${Math.floor(at / 1000)}:${style}>`

/** The two players with the fewest games left (some left), as words, or null. */
function leftLine(c: ChallengeView, locale: PostLocale) {
  if (c.maxGames === null) return null
  const w = WORDS[locale]
  const max = c.maxGames
  const short = c.players
    .filter((p) => p.played < max)
    .sort((a, b) => b.played - a.played || a.name.localeCompare(b.name))
    .slice(0, 2)
  if (!short.length) return null
  const parts = short.map((p, i) =>
    i === 0 ? w.leftOne(max - p.played, p.name) : w.leftMore(max - p.played, p.name)
  )
  return w.left(parts.join(w.and))
}

function titleOf(c: ChallengeView, locale: PostLocale, groupName: string) {
  const w = WORDS[locale]
  return (c.teams ? w.title(c.teams.a.name, c.teams.b.name) : w.titleSolo(groupName)).slice(0, 256)
}

/** The message of a challenge: when it ends (or starts, or ended), the scores and the race. */
export function challengeMessage(c: ChallengeView, locale: PostLocale, groupName: string) {
  const w = WORDS[locale]
  const lines = [
    c.status === 'upcoming'
      ? w.starts(when(c.startsAt))
      : (c.status === 'done' ? w.ended : w.ends)(when(c.endsAt)),
    w.games(c.maxGames),
  ]
  if (c.teams) {
    lines.push(
      '',
      `**${c.teams.a.name}** ${signed(c.teams.a.gain)} · **${c.teams.b.name}** ${signed(c.teams.b.gain)}`
    )
  }
  const left = c.status === 'done' ? null : leftLine(c, locale)
  if (left) lines.push('', left)
  const teamOf = (team: string | null) =>
    c.teams && team ? ` · ${team === 'a' ? c.teams.a.name : c.teams.b.name}` : ''
  const race = c.players
    .slice(0, 15)
    .map(
      (p, i) =>
        `${i + 1}. [${p.name}](${playerUrl(p.name, p.tag)}) ${p.gain === null ? w.noRank : `**${signed(p.gain)}**`} · ${rankText(p.to, locale)}${teamOf(p.team)}`
    )
  return {
    username: 'Invade',
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: titleOf(c, locale, groupName),
        // In the description: a field holds 1024 characters, about seven players with their links.
        description: fitLines([
          ...lines,
          ...(race.length ? ['', `**🏁 ${w.ranking}**`, ...race] : []),
        ]),
        color: VIOLET,
        footer: { text: groupName.slice(0, 2048) },
      },
    ],
  }
}

/** The bot's message of a challenge: the same, with a button to be told when it ends. */
export function botChallengeMessage(c: ChallengeView, locale: PostLocale, groupName: string) {
  const message: Record<string, unknown> = challengeMessage(c, locale, groupName)
  delete message.username
  return {
    ...message,
    components: [
      {
        type: 1,
        components: [
          {
            type: 2,
            style: 2,
            emoji: { name: '🔔' },
            label: WORDS[locale].notify,
            custom_id: watchId(c.id),
          },
        ],
      },
    ],
  }
}

/** The bot's message of a challenge its owner called off: no standings, no button any more. */
export function offMessage(c: ChallengeView, locale: PostLocale, groupName: string) {
  return {
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: titleOf(c, locale, groupName),
        description: WORDS[locale].off,
        color: VIOLET,
        footer: { text: groupName.slice(0, 2048) },
      },
    ],
    components: [],
  }
}

/** What the group's channel gets for this challenge (the podium once it is over). */
export function challengePreview(
  c: ChallengeView,
  locale: PostLocale,
  group: { id: string; name: string; visibility: unknown },
  bot: boolean
) {
  const look = { challenge: true, bot }
  if (c.status === 'done') {
    const podium = podiumMessage(c, locale, group.name)
    return withPage(bot ? botMessage(podium) : podium, group, locale, look)
  }
  const message = (bot ? botChallengeMessage : challengeMessage)(c, locale, group.name)
  return withPage(message, group, locale, look)
}

/** The podium, once it is over: the first three, the rest, and the teams' result. */
export function podiumMessage(c: ChallengeView, locale: PostLocale, groupName: string) {
  const w = WORDS[locale]
  const ranked = c.players.filter((p) => p.gain !== null)
  const first = ranked[0]
  const medals = ['🥇', '🥈', '🥉']
  const lines: string[] = []
  if (first?.from && first.to) {
    lines.push(w.climb(rankText(first.from, locale), rankText(first.to, locale)), '')
  }
  lines.push(
    ...c.players
      .slice(0, 15)
      .map(
        (p, i) =>
          `${medals[i] ?? `${i + 1}.`} [${p.name}](${playerUrl(p.name, p.tag)}) ${p.gain === null ? w.noRank : `**${signed(p.gain)}**`} · ${rankText(p.to, locale)}`
      )
  )
  if (c.teams) {
    const { a, b } = c.teams
    const gap = Math.abs(a.gain - b.gain)
    lines.push('', gap === 0 ? w.tie : w.teamWon(a.gain > b.gain ? a.name : b.name, gap))
  }
  return {
    username: 'Invade',
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: (first ? w.podium(first.name) : w.podiumNone).slice(0, 256),
        ...(first ? { url: playerUrl(first.name, first.tag) } : {}),
        description: fitLines(lines),
        color: GOLD,
        footer: { text: titleOf(c, locale, groupName).slice(0, 2048) },
        timestamp: new Date(c.endsAt).toISOString(),
      },
    ],
  }
}

/** What someone who asked to be told gets in a direct message at the end. */
export function overMessage(c: ChallengeView, locale: PostLocale, groupName: string) {
  const podium: Record<string, unknown> = podiumMessage(c, locale, groupName)
  delete podium.username
  return { ...podium, content: WORDS[locale].over(groupName).slice(0, 2000) }
}

/** The answer only the presser sees, once their "Notify me" changed (or the challenge is over). */
export function watchReply(state: 'on' | 'off' | 'over', locale: PostLocale) {
  const w = WORDS[locale]
  const content = state === 'on' ? w.watchOn : state === 'off' ? w.watchOff : w.watchOver
  return { type: 4, data: { content, flags: 64, allowed_mentions: { parse: [] } } }
}
