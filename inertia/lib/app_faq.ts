/**
 * The questions on /app, shown on the page and sent as its FAQPage structured data from the same
 * words, so what search engines and AI answers quote is what the page says. Plain text only.
 * Each answer states what the released app does today: change it with the app.
 */
export interface AppQuestion {
  q: string
  a: string
}

export const APP_FAQ: AppQuestion[] = [
  {
    q: 'What is Invade?',
    a: 'Invade is a free League of Legends companion app for Windows and macOS, from invade.lol. It opens with the League client, sets your runes, summoner spells and item set in champion select, shows your build path, next skill and objective timers in game, scores every game from 0 to 100 and records your games for clips.',
  },
  {
    q: 'What is the draft assistant?',
    a: 'A model that ranks the champions of your role by your own chance to win in the draft you are in: both teams, the bans, your rank, your spot in the draft and your last 150 ranked games. It learned from more than 12 million ranked games. It is in beta in Invade Nightly, the build our testers run beside Invade: to advise you, the app sends the draft and your Riot ID to Invade’s draft server, which reads your ranked games through Riot’s API, and the advice it gives is kept to improve it.',
  },
  {
    q: 'Is Invade free?',
    a: 'Yes. There is no subscription and no account to create: Invade reads your profile from the League client on your computer.',
  },
  {
    q: 'Which computers does it run on?',
    a: 'Windows 10 and 11 (64-bit), and macOS on Apple silicon and Intel Macs. Recording on a Mac needs the Screen Recording permission.',
  },
  {
    q: 'Is it safe to use with Riot Vanguard?',
    a: 'Invade reads the game only through the two interfaces Riot’s own software serves on your computer: the League client’s and the game’s Live Client Data API. It never reads the game’s memory and injects nothing into it. Its overlays are separate, transparent windows drawn on top of the game.',
  },
  {
    q: 'What does Invade send to invade.lol?',
    a: 'Each game you play, as it ends, with your LP change, so your profile on invade.lol is up to date. To show the other players of your game, it asks invade.lol for the games it already stores under their Riot IDs. Your recordings never leave your computer. Once a day it sends its version and your operating system, which you can switch off in Settings, Data. The privacy policy lists all of it.',
  },
  {
    q: 'Where do the statistics come from?',
    a: 'From ranked games read through Riot Games’ official API and stored by invade.lol. Champion statistics show the current patch and Emerald and above unless you pick another patch or rank.',
  },
  {
    q: 'How does the Invade score work?',
    a: 'It rates one player’s game from 0 to 100 against the Emerald pace of their role and against the other players of the game. About 41 is an average Emerald game, 60 and more is very good, 80 and more is exceptional. The app and invade.lol show the same score.',
  },
  {
    q: 'Is Invade made by Riot Games?',
    a: 'No. Invade and invade.lol are independent and are not endorsed by Riot Games.',
  },
]
