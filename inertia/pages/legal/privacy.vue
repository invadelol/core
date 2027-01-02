<script setup lang="ts">
import { Head, Link } from '@inertiajs/vue3'
import LegalLayout from '../../components/LegalLayout.vue'
import { DISCORD_URL, SYNC_CONTRACT_URL } from '../../lib/links.js'
import type { LegalPublisher } from '../../lib/legal.js'

/** `/privacy`: what invade.lol and the desktop app process, why, who gets it, and for how long. */
defineProps<{ publisher: LegalPublisher }>()
</script>

<template>
  <Head title="Privacy policy" />

  <LegalLayout title="Privacy policy" :updated="publisher.updated">
    <p>
      invade.lol and the Invade desktop app are run by
      <template v-if="publisher.name">{{ publisher.name }}</template>
      <template v-else>the publisher named in the <Link href="/legal">legal notice</Link></template
      ><template v-if="publisher.registration"> ({{ publisher.registration }})</template
      ><template v-if="publisher.address">, {{ publisher.address }}</template
      ><template v-if="publisher.email">
        (<a :href="`mailto:${publisher.email}`">{{ publisher.email }}</a
        >)</template
      >. We are the data controller under the GDPR.
    </p>

    <h2>What we process</h2>
    <p>
      <strong>League of Legends data from Riot Games.</strong> When someone looks up a player on
      invade.lol, we fetch public data from Riot Games’ API: Riot ID, PUUID, region, level, profile
      icon, ranks, champion mastery, match history and match timelines. We store it to show profiles
      and match pages.
    </p>
    <p><strong>What the desktop app sends, if you use it.</strong></p>
    <p>
      It sends the games you play, and nothing the League client shows about other players: that
      stays on your computer. Versions before 0.3.7 also sent the recent games of the other players
      of your games, and the rank, level and mastery of the players the client showed you;
      invade.lol stopped taking those on 2 November 2026. What they sent before then stays on the
      profiles it updated, unless you ask us to remove it (below). The app sends:
    </p>
    <ul>
      <li>
        Each game you finish, as it ends (since version 0.3.9): the League client’s data for the
        game and its timeline, reduced to the Riot IDs, PUUIDs and icons of the ten players, numeric
        statistics, and kills, objectives, buildings, items, skills and wards. It adds each player’s
        position as the app estimates it, and your LP change when it is certain.
      </li>
      <li>
        The Riot accounts signed in on your computer, once each, so their games reach their
        profiles.
      </li>
      <li>
        Your device, a few seconds after the app first starts (before version 0.3.9, with its first
        game or crash report): a random device token and its signing secret, the app version and
        operating system, and a keyed hash of your IP address used against abuse. We never store the
        address itself.
      </li>
      <li>
        Once a day while the app runs (since version 0.3.9): the app version and operating system,
        under the device’s random id, and nothing else. We keep one line per device and day (the
        date, the version, the system) to count how many computers run the app each day and which
        versions they use. Switch it off in Settings, Data; the app then registers only with its
        first game or crash report.
      </li>
      <li>
        The Riot IDs it looks up on invade.lol (one you type, a player you keep in the app, the
        Update button), to find their profile.
      </li>
      <li>
        The champion, role, rank bracket and patch of the statistics it asks for, which name no
        player.
      </li>
    </ul>
    <p>
      <strong>An Invade account, if you create one.</strong> You sign in with Discord or Google. We
      receive and keep your id there, the names they give (from Google, your first and full name;
      from Discord, your display name and username), your email address if they have verified it,
      your picture’s address and your language, never your password. Only the first or display name
      is used on your profile, and you can change it. The rest is never public: your email shows
      only to you, in your account’s settings, and we use it only to reach you about your account.
      We keep your handle, the people, League accounts and pros you follow (who follows you is
      public), the clips and matches you save, your builds, your privacy choices, the League
      accounts the desktop app saw you sign in to (each shown on your profile only if you allow it),
      and the apps you connected. Signing in sets one cookie, a random session token (we store only
      its hash), for 60 days after your last visit. Deleting your account deletes all of it.
    </p>
    <p>
      <strong>Clips you post.</strong> When you press Post in the app: the video, its picture, its
      title, who may see it, and the game it is from. A clip is shown with the Riot ID of the
      account that played it, to everyone or to whoever has its link, as you choose.
    </p>
    <p>
      <strong>Your profile and skins.</strong> What you put on your Invade profile (bio, links,
      backdrop, the showcases you choose) and what you say about skins (ratings, reviews, likes,
      your wishlist and lists) are public on invade.lol. With the app connected, it sends the skins
      your own League accounts own and when you bought them, as the League client lists them: they
      make your collection and your diary. Your League accounts appear on your profile only if you
      show them.
    </p>
    <p>
      <strong>Anonymous usage statistics.</strong> The app sends one event when it starts and one
      when it updates to Aptabase, on servers in the EU. These events carry no identifier that links
      them to you. Switch them off in Settings, Data.
    </p>
    <p>
      <strong>Anonymous crash reports.</strong> When the app crashes, it sends us the app version,
      your operating system and its version, which part crashed, and the first line of the error
      with its place in the code, with user names, Riot IDs and identifiers removed. They are kept
      90 days and never linked to your device or accounts. Switch them off in Settings, Data.
    </p>
    <p>
      <strong>Website visits.</strong> We count page views, downloads and clicks on outside links
      with OpenPanel, which we run on our own server. It sets no cookies and doesn’t keep your IP
      address. The app’s device registrations and uploaded games are counted there too, under the
      device’s random id. Our servers keep technical logs (IP address, browser, page) for 14 days
      for security. invade.lol sets no cookies, except the session cookie when you sign in.
    </p>
    <p>
      <strong>What never leaves your computer.</strong> The app’s database (your accounts, games,
      favorites and settings) and your recordings and clips, except the clips you post and, signed
      in, your favorite players.
    </p>

    <h2>Why, and on what legal basis</h2>
    <ul>
      <li>
        Showing League profiles and match statistics, and keeping them current through the app: our
        legitimate interest in running a statistics service for League of Legends players, with data
        Riot Games makes available for such services (GDPR article 6(1)(f)).
      </li>
      <li>
        Syncing your own games when you use the app, your Invade account and the clips you post: the
        service you asked for (article 6(1)(b)).
      </li>
      <li>
        Security, signed requests and rate limits: our legitimate interest in protecting the
        service.
      </li>
      <li>
        Anonymous usage statistics and the daily ping: our legitimate interest in knowing how many
        people use the app and which versions are still in use. You can switch off either.
      </li>
    </ul>

    <h2>Who receives it</h2>
    <ul>
      <li>Anyone visiting invade.lol sees public profiles and match pages.</li>
      <li>
        Our service providers: {{ publisher.hostCompany ?? 'our hosting provider' }} for the
        servers, Cloudflare (R2 storage), Aptabase (usage statistics, EU), GitHub (app downloads and
        updates), and Discord or Google when you sign in with them.
      </li>
      <li>We do not sell data and we show no ads.</li>
    </ul>

    <h2>How long we keep it</h2>
    <ul>
      <li>
        Profiles and matches: while the profile is shown on invade.lol, or until you ask us to
        remove it.
      </li>
      <li>
        Device records, with the days each device was seen: until the device has been inactive for
        12 months.
      </li>
      <li>
        Your Invade account, its favorites and your clips: until you delete them, or the account
        (Account, Delete account), which deletes its clips too.
      </li>
      <li>
        Your profile, your skins collection, ratings, reviews, likes, wishlist and lists: until you
        change or delete them, or delete the account.
      </li>
      <li>Server logs: 14 days.</li>
    </ul>

    <h2>Your rights</h2>
    <p>
      You can ask to access, correct or erase your data, to restrict its use, to object to it,
      including to your profile being shown, and to receive it in a portable format. Write to
      <a v-if="publisher.email" :href="`mailto:${publisher.email}`">{{ publisher.email }}</a>
      <template v-else
        >us on our <a :href="DISCORD_URL" target="_blank" rel="noreferrer">Discord</a></template
      >
      with your Riot ID. We answer within one month. You can also complain to the CNIL (<a
        href="https://www.cnil.fr"
        target="_blank"
        rel="noreferrer"
        >cnil.fr</a
      >).
    </p>

    <h2>If you don’t use Invade</h2>
    <p>
      Your profile can appear on invade.lol because someone looked you up or played a game with an
      Invade user. To have it removed, write to
      <a v-if="publisher.email" :href="`mailto:${publisher.email}`">{{ publisher.email }}</a>
      <template v-else
        >us on our <a :href="DISCORD_URL" target="_blank" rel="noreferrer">Discord</a></template
      >
      with your Riot ID. We will ask you to prove the account is yours (for example by setting a
      short code we give you as your League client status) before removing it.
    </p>

    <h2>What the app sends, field by field</h2>
    <p>
      The exact contract between the app and invade.lol is public:
      <a :href="SYNC_CONTRACT_URL" target="_blank" rel="noreferrer">docs/desktop-sync.md</a> in the
      site’s source on GitHub.
    </p>

    <h2>Changes</h2>
    <p>
      We change the date at the top when this policy changes, and announce important changes on our
      <a :href="DISCORD_URL" target="_blank" rel="noreferrer">Discord</a>.
    </p>

    <p class="fine">
      Invade isn’t endorsed by Riot Games and doesn’t reflect the views or opinions of Riot Games or
      anyone officially involved in producing or managing Riot Games properties. Riot Games and all
      associated properties are trademarks or registered trademarks of Riot Games, Inc.
    </p>
  </LegalLayout>
</template>
