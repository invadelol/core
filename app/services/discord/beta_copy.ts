/**
 * What the Invade bot says in the beta program: the application form, the answers people see,
 * the direct messages and the review post the team reads. Plain English, no hype.
 */

export const NIGHTLY_DOWNLOAD =
  'https://github.com/invadelol/releases/releases/download/nightly/Invade-Nightly-Setup.exe'
export const PREPRODUCTION = 'https://nightly.invade.lol'

export interface ChannelIds {
  announcements: string | null
  bugs: string | null
  feedback: string | null
  chat: string | null
  join: string | null
}

const channel = (id: string | null | undefined, name: string) => (id ? `<#${id}>` : `#${name}`)

export const HOURS = [
  { value: 'under5', label: 'Under 5 hours' },
  { value: '5to10', label: '5 to 10 hours' },
  { value: '10to20', label: '10 to 20 hours' },
  { value: 'over20', label: 'Over 20 hours' },
] as const

export const COMPUTERS = [
  { value: 'windows', label: 'Windows', description: 'Invade Nightly runs on Windows.' },
  { value: 'macos', label: 'macOS', description: "Nightly isn't on Mac yet. The beta website is." },
] as const

export const say = {
  notOpen: "Beta applications aren't open right now. Keep an eye on the announcements.",
  onlyInServer: 'This only works in the Invade server.',
  unknown: "This button isn't used anymore.",
  error: 'Something went wrong on our side. Please try again in a few minutes.',
  incomplete: 'Some answers were missing. Please press Apply and try again.',
  teamOnly: 'Only the team can review applications.',
  teamCommand: 'Only the team can use this command.',
  inProgress: 'Someone on the team is already handling this application.',
  pending: 'Your application is in. The team will answer by DM.',
  waitlisted: "You're on the waitlist. The team will DM you when a spot opens.",
  alreadyTester: (ids: Partial<ChannelIds>) =>
    `You're already a Beta Tester. Start with the pinned welcome in ${channel(ids.announcements, 'beta-announcements')}.`,
  declinedRecently: (until: number) =>
    `Your last application wasn't accepted. You can apply again <t:${until}:R>, on <t:${until}:D>.`,
  thanks: ({ waitlist, mac }: { waitlist: boolean; mac: boolean }) =>
    [
      waitlist
        ? "Thanks for applying! The current wave is full, so you're on the waitlist. The team will DM you when a spot opens."
        : "Thanks for applying! The team will review it and you'll get a DM with the answer, so keep your DMs open for this server.",
      mac
        ? `One thing to know: Invade Nightly is Windows only for now. On a Mac you could only try the beta website, ${PREPRODUCTION}, until Nightly comes to macOS.`
        : '',
    ]
      .filter(Boolean)
      .join('\n'),
}

/** The direct message an accepted tester gets. */
export function welcomeDm(ids: Partial<ChannelIds>, mac: boolean) {
  const announcements = channel(ids.announcements, 'beta-announcements')
  const install = mac
    ? `**1. On a Mac?** Invade Nightly is Windows only for now, so start with the beta website below. We'll post in ${announcements} when Nightly comes to macOS. On a Windows PC, get it here: <${NIGHTLY_DOWNLOAD}>`
    : `**1. Install Invade Nightly:** <${NIGHTLY_DOWNLOAD}>. Nightly is the green beta app. It installs next to Invade and doesn't replace it. If Windows warns you, choose **More info → Run anyway**.`
  return [
    '**Welcome to the Invade beta!**',
    "Thanks for applying. Here's how to start.",
    '',
    install,
    "**2. Keep Invade for your games.** Overlays, recording and Discord presence are off in Nightly by default, so the two apps don't overlap. Use Nightly next to Invade to try what's new.",
    '**3. Updates are automatic.** Nightly updates itself, like Invade. Your version is in **Settings → Updates**.',
    `**4. The beta website.** <${PREPRODUCTION}> is our preproduction site, where the beta features live: the feed, profiles, clips and accounts. The data is real, but features may break.`,
    `**5. Tell us what you find.** Bugs go in ${channel(ids.bugs, 'beta-bugs')}, feedback and ideas in ${channel(ids.feedback, 'beta-feedback')}. News is in ${announcements}, and you can talk with the other testers in ${channel(ids.chat, 'beta-chat')}.`,
    '',
    'What we ask: use Nightly every week and post what you notice, with your version, the steps and a screenshot or clip when you can. Testers who stay quiet for a long time may be moved out to make room for the waitlist.',
  ].join('\n')
}

/** Posted in the announcements channel when an accepted tester doesn't take DMs. */
export const welcomeFallback = (userId: string) =>
  `<@${userId}> welcome to the beta! Your DMs are closed, so start with the pinned welcome message in this channel.`

export function declineDm(ids: Partial<ChannelIds>, until: number, reason: string) {
  return [
    "Hi, thanks for applying to the Invade beta. We can't offer you a spot this time.",
    reason ? `**From the team:** ${reason}` : '',
    `You can apply again from <t:${until}:D> in ${channel(ids.join, 'join-the-beta')}. Until then, what we test in the beta comes to Invade once it's ready, and you can still report bugs and share ideas in the server.`,
  ]
    .filter(Boolean)
    .join('\n')
}

export function removedDm(ids: Partial<ChannelIds>) {
  return [
    'Hi, we removed your Beta Tester role in the Invade server to make room for new testers. Thank you for the time you gave the beta.',
    "Invade itself isn't affected. You can uninstall Invade Nightly from Settings → Apps in Windows.",
    `If you have more time later, you're welcome to apply again in ${channel(ids.join, 'join-the-beta')}.`,
  ].join('\n')
}
