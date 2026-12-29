<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Head, usePage } from '@inertiajs/vue3'
import SiteLayout from '../components/SiteLayout.vue'
import DownloadApp from '../components/DownloadApp.vue'
import AppScreens, { type AppScreen } from '../components/app-page/AppScreens.vue'
import WordDrum from '../components/app-page/WordDrum.vue'
import ScoreDial from '../components/app-page/ScoreDial.vue'
import GameOverlays, { type GameOverlay } from '../components/app-page/GameOverlays.vue'
import Icon from '../components/ui/Icon.vue'
import MoreLink from '../components/ui/MoreLink.vue'
import { patchName } from '../lib/patch.js'
import { APP_FAQ } from '../lib/app_faq.js'
import { BETA_URL } from '../lib/links.js'
import { useLandingMotion } from '../lib/landing_motion.js'
import type { IconName } from '../lib/icons.js'
import '../css/app-facet.css'

/**
 * /app, the desktop app's page. Every section is staged its own way so the page never repeats a
 * pattern: the hero with its poros and the app turning through its screens; a word drum of what the
 * app does; the draft assistant on a violet band with champions drifting by, its figures and a
 * sentence that lights up as it is read; champion select as one big "Lock in"; the overlays on a
 * game, one tab each to click; the score as a dial to play with; a reel of clips;
 * Wrapped cards fanning out; a bento of the rest; what is new; the questions folded; the download.
 * The download follows the page: a bar comes up from the bottom once the hero's buttons are gone, and
 * two sections end on it. Captures are in public/app-page/v2 (fictional players only); motion is lib/landing_motion.ts.
 */
const props = defineProps<{
  version: string | null
  latest: { version: string; day: string | null; lines: string[] } | null
  discord: { members: number; online: number } | null
  /** Invade Wrapped 2026 is offered on Home until the end of January. */
  wrapped: boolean
}>()

const page = usePage()
const patch = computed(() => {
  const v = (page.props as { patch?: string | null }).patch
  return v ? patchName(v) : null
})
const released = computed(() => {
  const v = props.version ?? props.latest?.version
  if (!v) return 'Free, for Windows and macOS'
  const day = props.latest?.version === v ? props.latest.day : null
  return `Free, version ${v}${day ? `, released ${day}` : ''}`
})
const n = (x: number) => x.toLocaleString('en-US')

const root = ref<HTMLElement | null>(null)
useLandingMotion(root)

/** A capture of the main window, 1280 × 800 at 1× and 2×. */
const shot = (key: string, alt: string) => ({
  src: `/app-page/v2/${key}-1280.webp`,
  srcset: `/app-page/v2/${key}-1280.webp 1280w, /app-page/v2/${key}-2560.webp 2560w`,
  alt,
})
const screen = (key: string, label: string, alt: string): AppScreen => ({
  key,
  label,
  ...shot(key, alt),
})
/** An overlay, cut out on its own (transparent), at 1× and 2×. */
const overlay = (key: string) => ({
  src: `/app-page/v2/ov-${key}.webp`,
  srcset: `/app-page/v2/ov-${key}.webp 1x, /app-page/v2/ov-${key}@2x.webp 2x`,
})
/** The game behind the overlays: a still of Summoner's Rift from the site's own pictures. */
const STILL = {
  src: '/app-page/game-960.webp',
  srcset: '/app-page/game-960.webp 960w, /app-page/game-1920.webp 1920w',
}
const champ = (id: number) => `/cdn/champion/${id}.png`
const art = (id: number) => `/cdn/centered/${id}?w=480`

const HERO: AppScreen[] = [
  screen('home', 'Home', 'Home: your rank and LP, your last games scored out of 100, your form'),
  screen(
    'live-draft',
    'Champ select',
    'Champion select: both teams, the clock, and the champions advised for your seat with your chance to win on each'
  ),
  screen('live-game', 'In game', 'The Live game page during a game: both teams face to face'),
  screen('match-scoreboard', 'After the game', "A game's scoreboard with every player's rank and score"),
  screen('recordings', 'Clips', 'Recordings: your games and the clips of their best moments'),
]
const MATCH: AppScreen[] = [
  screen('match-scoreboard', 'Scoreboard', "The scoreboard: every player's rank, items and score"),
  screen('match-breakdown', 'Breakdown', 'Breakdown: laning, fights, farming, vision, survival'),
  screen('match-build', 'Build', 'The Build tab: every buy with its minute, runes, spells, skills'),
  screen('match-timeline', 'Timeline', 'Timeline: kills, objectives and buys, minute by minute'),
  screen('match-gold', 'Gold', 'The gold lead of the game, minute by minute'),
]

/** The word drum under the hero: what the app does, each phrase a jump to its section. */
const DRUM = computed(() => [
  { label: 'picks with you', href: '#draft' },
  { label: 'builds for you', href: '#build' },
  { label: 'times your Barons', href: '#game' },
  { label: 'scouts the lobby', href: '#game' },
  { label: 'scores every game', href: '#score' },
  { label: 'clips your plays', href: '#clips' },
  ...(props.wrapped ? [{ label: 'wraps your year', href: '#wrapped' }] : []),
])

/** Champions drifting across the draft band, in two rows going opposite ways. */
const ROWS = [
  [103, 222, 64, 157, 99, 412, 910, 145, 234, 81, 517, 245, 8, 84, 238, 80],
  [516, 950, 4, 1, 3, 266, 86, 51, 121, 887, 777, 147, 89, 236, 117, 902],
]
/** The figures the draft model was measured on, as its authors give them. */
const DRAFT_FIGURES = [
  { fig: '12M+', text: 'ranked games learned' },
  { fig: '55%', text: 'means 55%, checked on 1.2M games' },
  { fig: '+3', unit: 'pts', text: 'when its first pick was played' },
]
/** What the model weighs, read as one sentence that lights up word by word as it scrolls by. */
const WEIGHS =
  'It reads your last 150 games, your form, the champions that play like yours, your lane opponent, the bans, both teams, counters, synergies and who scales.'
const WEIGHS_KEY = new Set(['150', 'games,', 'lane', 'opponent,', 'who', 'scales.'])
const WEIGHS_WORDS = WEIGHS.split(' ').map((w) => ({ w, key: WEIGHS_KEY.has(w) }))

/** The overlays laid on the game, one tab each. Scouting covers the game, so it shows alone. */
const ov = (key: string, icon: IconName, title: string, text: string, full = false): GameOverlay => ({
  key,
  icon,
  title,
  text,
  full,
  ...overlay(key),
})
const OVERLAYS: GameOverlay[] = [
  ov('objectives', 'riotBaron', 'Objectives', 'Every timer, and who holds Baron'),
  ov('buildpath', 'coin', 'Build path', 'Your next item'),
  ov('perf', 'trend', 'Performance', 'Your CS and gold vs your rank'),
  ov('nextskill', 'up', 'Next skill', 'What to level'),
  ov('scout', 'eye', 'Alt X', 'All ten players, last 40 games', true),
]

/** Example games for the score dial. */
const SCORES = [
  { score: 23, label: 'Rough one', line: 'Happens. Queue up again.' },
  { score: 41, label: 'Average', line: 'Right where an Emerald game sits.' },
  { score: 68, label: 'Carried', line: 'Your team owes you one.' },
  { score: 89, label: 'Frame it', line: 'Gold from 80. Screenshot it.' },
]

/** The reel of clips: the kind of moments the app cuts on its own. */
const MOMENTS: { title: string; champ: number; len: string; badge?: string }[] = [
  { title: 'Pentakill', champ: 222, len: '0:41' },
  { title: 'Baron', champ: 64, len: '0:33', badge: 'baron-nashor' },
  { title: 'Triple kill', champ: 103, len: '0:24' },
  { title: 'Elder dragon', champ: 81, len: '0:28', badge: 'elder-dragon' },
  { title: 'Death', champ: 157, len: '0:19' },
  { title: 'Saved highlight', champ: 412, len: '0:30' },
  { title: 'Voidgrubs', champ: 121, len: '0:22', badge: 'voidgrub' },
  { title: 'Quadra kill', champ: 145, len: '0:36' },
  { title: 'Double kill', champ: 238, len: '0:17' },
  { title: 'Infernal drake', champ: 89, len: '0:26', badge: 'infernal-drake' },
]

/** Three cards of Invade Wrapped 2026, for a fictional player. */
const WRAPPED_CARDS = [
  { key: 'wc-1', alt: 'Wrapped card: 512 games played in 2026, the busiest day, hours in game' },
  { key: 'wc-2', alt: 'Wrapped card: the champion that carried your year, with its win rate' },
  { key: 'wc-3', alt: 'Wrapped summary poster: top champions, best games, playstyle, peak rank' },
]

/** The download bar: up once the hero's buttons have left the screen, away again at the last section. */
const bar = ref(false)
let barIo: IntersectionObserver | null = null
onMounted(() => {
  const marks = [...(root.value?.querySelectorAll<HTMLElement>('[data-dl]') ?? [])]
  const seen = new Set<Element>(marks.slice(0, 1))
  barIo = new IntersectionObserver((entries) => {
    for (const e of entries) e.isIntersecting ? seen.add(e.target) : seen.delete(e.target)
    bar.value = seen.size === 0
  })
  for (const m of marks) barIo.observe(m)
})
onBeforeUnmount(() => barIo?.disconnect())

const LANGS = ['Français', '한국어', '日本語', 'Español', 'Deutsch', 'Português', 'Polski', 'Türkçe']
</script>

<template>
  <Head title="Invade for desktop" />
  <SiteLayout>
    <div ref="root" class="ax">
      <!-- Hero: poros on both sides, the name, the download, the app turning through its screens. -->
      <section class="wrap ax-hero">
        <div class="ax-poros" aria-hidden="true">
          <div class="ax-pa l">
            <img class="b" :src="'/home/poro-peace.webp'" alt="" width="174" height="173" />
            <img class="it x" :src="'/cdn/item/3340'" alt="" width="64" height="64" />
            <img class="it y" :src="'/cdn/item/2052'" alt="" width="64" height="64" />
            <span class="sh" />
            <img class="f" :src="'/home/poro-cheeky.webp'" alt="" width="180" height="157" />
          </div>
          <div class="ax-pa r">
            <img class="b" :src="'/home/poro-snoozy.webp'" alt="" width="224" height="200" />
            <img class="it x" :src="'/cdn/item/2003'" alt="" width="64" height="64" />
            <img class="it y" :src="'/cdn/item/1056'" alt="" width="64" height="64" />
            <span class="sh" />
            <img class="f" :src="'/home/poro-snax.webp'" alt="" width="175" height="176" />
          </div>
        </div>
        <h1 class="ax-title">Invade for desktop</h1>
        <p class="ax-sub">Your League sidekick, from the first pick to the last clip.</p>
        <div id="download" class="ap-dl" data-dl><DownloadApp track="app" /></div>
        <p class="meta ap-ver">{{ released }}</p>
        <div class="ax-hero-win">
          <AppScreens :screens="HERO" priority label="Screens of the app" />
        </div>
      </section>

      <!-- What it does, as a word drum. -->
      <section class="wrap ax-drum-sec">
        <WordDrum lead="Invade" :words="DRUM" />
      </section>

      <!-- The draft assistant (Invade Nightly), on a violet band of its own. -->
      <section id="draft" class="ax-band iv-dark" aria-labelledby="draft-h">
        <div class="wrap">
          <p class="ax-kick c" data-mo><Icon name="target" :size="18" />Draft assistant<span>Beta, on Invade Nightly</span></p>
          <h2 id="draft-h" class="ax-giant c">
            <span class="ax-ln" data-mo="mask"><span>Your best pick,</span></span>
            <span class="ax-ln dim" data-mo="mask" style="--d: 1"><span>for this exact draft.</span></span>
          </h2>
          <p class="ax-lead c" data-mo style="--d: 2">Not the patch’s best champion. The one that wins you the most, right now.</p>
          <div class="ax-big ax-zoom" data-scrub="0.15">
            <span class="ax-win" data-mo>
              <img
                v-bind="
                  shot(
                    'live-draft',
                    'Champion select at your turn: the champions advised for your seat with your chance to win on each, and why the first one'
                  )
                "
                sizes="(max-width: 1280px) 100vw, 1216px"
                width="1280"
                height="800"
                loading="lazy"
                decoding="async"
              />
            </span>
          </div>
        </div>

        <div class="ax-marq" aria-hidden="true">
          <div v-for="(row, r) in ROWS" :key="r" :class="['ax-marq-row', { rev: r === 1 }]">
            <div class="ax-marq-run">
              <img v-for="(id, i) in [...row, ...row]" :key="i" :src="champ(id)" alt="" width="72" height="72" loading="lazy" decoding="async" />
            </div>
          </div>
        </div>

        <div class="wrap">
          <div class="ax-figs">
            <div v-for="(f, i) in DRAFT_FIGURES" :key="f.fig" class="ax-fig" data-mo :style="{ '--d': i }">
              <span class="ax-fig-n"
                ><span data-count>{{ f.fig }}</span
                ><span v-if="f.unit" class="u">{{ f.unit }}</span></span
              >
              <span class="ax-fig-t">{{ f.text }}</span>
            </div>
          </div>
          <p class="meta ax-note">Measured on past ranked games. The beta is checking it live.</p>

          <p class="ax-read" data-scrub="0.35" :style="{ '--n': WEIGHS_WORDS.length }" :aria-label="WEIGHS">
            <span v-for="(w, i) in WEIGHS_WORDS" :key="i" :class="{ k: w.key }" :style="{ '--i': i }" aria-hidden="true">{{ w.w + ' ' }}</span>
          </p>

          <div class="ax-lab">
            <div class="ax-lab-t">
              <h3 class="ax-h3" data-mo>Any draft, in the Draft lab</h3>
              <p class="ax-p" data-mo style="--d: 1">Build a draft by hand. Pull the radar toward lane, scaling or counters.</p>
              <a class="btn pri ax-cta" :href="BETA_URL" target="_blank" rel="noreferrer" data-track="app_beta" data-mo style="--d: 2"
                ><Icon name="discord" :size="16" />Join the beta</a
              >
            </div>
            <span class="ax-win" data-mo="zoom">
              <img
                v-bind="
                  shot(
                    'draft-lab-b',
                    'The Draft lab: a draft built by hand, the champions advised for the chosen seat, and the radar of what each choice is made of'
                  )
                "
                sizes="(max-width: 1023px) 100vw, 980px"
                width="1280"
                height="800"
                loading="lazy"
                decoding="async"
              />
            </span>
          </div>
        </div>
      </section>

      <!-- Champion select: one big "Lock in", the overlays on the client. -->
      <section id="build" class="wrap ax-sec ax-lock" aria-labelledby="build-h">
        <h2 id="build-h" class="ax-lock-t" data-mo="mask"><span>Lock <em>in.</em></span></h2>
        <p class="ax-lock-s" data-mo style="--d: 1">
          Your runes, spells and item set are already in the client<template v-if="patch">, from what wins on {{ patch }}</template>.
        </p>
        <div class="ax-cs">
          <span class="ax-win ax-cs-bg">
            <img v-bind="shot('live-draft', '')" alt="" sizes="(max-width: 1280px) 100vw, 1216px" width="1280" height="800" loading="lazy" decoding="async" />
          </span>
          <img class="ax-ov ax-ov-runes" v-bind="overlay('runes')" alt="The Runes and build overlay in champion select" loading="lazy" decoding="async" data-mo="zoom" style="--d: 1" />
          <img class="ax-ov ax-ov-draft" v-bind="overlay('draft')" alt="The draft advice overlay beside the League client" loading="lazy" decoding="async" data-mo="zoom" style="--d: 4" />
        </div>
      </section>

      <!-- In game: the overlays on a game, one tab each, then the download. -->
      <section id="game" class="ax-sec ax-game" aria-labelledby="game-h">
        <div class="wrap ax-head2">
          <h2 id="game-h" class="ax-h2" data-mo="mask"><span>Timers and gold, <em>right on the game</em></span></h2>
          <p class="ax-aside" data-mo style="--d: 1">
            <Icon name="shield" :size="18" /><span>Separate windows, nothing injected. <b>Alt H</b> hides them all.</span>
          </p>
        </div>
        <div class="wrap">
          <GameOverlays :overlays="OVERLAYS" :still="STILL" />
          <div class="ax-get" data-mo>
            <p>Have it running <em>before your next game.</em></p>
            <DownloadApp track="app_game" />
          </div>
        </div>
      </section>

      <!-- After the game: the score to play with, then a game's detail. -->
      <section id="score" class="wrap ax-sec" aria-labelledby="score-h">
        <div class="ax-score">
          <div>
            <p class="ax-kick" data-mo><Icon name="chart" :size="18" />After the game</p>
            <h2 id="score-h" class="ax-h2" data-mo="mask"><span>Every game, scored <em>out of 100</em></span></h2>
            <p class="ax-lead" data-mo style="--d: 1">Laning, fights, vision, your team. MVP and ACE on top.</p>
          </div>
          <ScoreDial :games="SCORES" data-mo="zoom" />
        </div>
        <div class="ax-big ax-zoom" data-scrub="0.2">
          <AppScreens :screens="MATCH" label="Views of a game" :interval="4600" />
        </div>
      </section>

      <!-- Clips: a reel of moments, then the clip page. -->
      <section id="clips" class="ax-sec ax-clips-sec" aria-labelledby="clips-h">
        <div class="wrap ax-head2">
          <h2 id="clips-h" class="ax-h2" data-mo="mask"><span>Your best plays, <em>clipped for you</em></span></h2>
          <p class="ax-aside" data-mo style="--d: 1"><Icon name="film" :size="18" /><span>Every game recorded. The big moments cut on their own, on your PC.</span></p>
        </div>
        <div class="ax-reel" aria-label="Moments the app clips">
          <div class="ax-reel-run">
            <figure v-for="(m, i) in [...MOMENTS, ...MOMENTS]" :key="i" class="ax-mom" :aria-hidden="i >= MOMENTS.length">
              <span class="ax-mom-pic">
                <img :src="art(m.champ)" alt="" width="480" height="270" loading="lazy" decoding="async" />
                <img v-if="m.badge" class="ax-mom-b" :src="`/game-objects/${m.badge}.webp`" alt="" width="40" height="40" />
                <img v-else class="ax-mom-b c" :src="champ(m.champ)" alt="" width="40" height="40" loading="lazy" />
                <span class="ax-mom-len">{{ m.len }}</span>
              </span>
              <figcaption>{{ m.title }}</figcaption>
            </figure>
          </div>
        </div>
        <div class="wrap ax-clip-win">
          <span class="ax-win" data-mo="zoom">
            <img
              v-bind="shot('clip', 'A clip on its own page: the player, the moments of the fight, more from the same game')"
              sizes="(max-width: 1280px) 100vw, 1216px"
              width="1280"
              height="800"
              loading="lazy"
              decoding="async"
            />
          </span>
          <div class="ax-get" data-mo>
            <p>Free on Windows and macOS. <em>No account needed.</em></p>
            <DownloadApp track="app_clips" />
          </div>
        </div>
      </section>

      <!-- Invade Wrapped 2026, while Home offers it: three cards fanning out as they come up. -->
      <section v-if="wrapped" id="wrapped" class="wrap ax-sec ax-wrapped" aria-labelledby="wrapped-h">
        <p class="ax-kick c" data-mo><Icon name="spark" :size="18" />Until the end of January</p>
        <h2 id="wrapped-h" class="ax-h2 c" data-mo="mask"><span>Your <em>2026</em> in League</span></h2>
        <p class="ax-lead c" data-mo style="--d: 1">Your year as cards to share. It waits on Home.</p>
        <div class="ax-fan" data-scrub="0.45">
          <img
            v-for="(c, i) in WRAPPED_CARDS"
            :key="c.key"
            :src="`/app-page/v2/${c.key}.webp`"
            :srcset="`/app-page/v2/${c.key}.webp 1x, /app-page/v2/${c.key}@2x.webp 2x`"
            :alt="c.alt"
            :style="{ '--k': i - 1, '--a': Math.abs(i - 1) }"
            width="374"
            height="659"
            loading="lazy"
            decoding="async"
          />
        </div>
      </section>

      <!-- The rest of the app, as a bento. -->
      <section class="wrap ax-sec" aria-labelledby="more">
        <h2 id="more" class="ax-h2" data-mo="mask"><span>And <em>plenty more</em></span></h2>
        <div class="ax-bento">
          <article class="ax-t big" data-mo>
            <h3>Collection</h3>
            <p>Every skin you own, and the ones you want.</p>
            <span class="ax-t-shot"><img v-bind="shot('collection', 'Collection: your skins, newest first')" sizes="640px" width="1280" height="800" loading="lazy" decoding="async" /></span>
          </article>
          <article class="ax-t wide" data-mo style="--d: 1">
            <h3>Profile</h3>
            <p>Rank, ladder spot, LP and duos.</p>
            <span class="ax-t-shot"><img v-bind="shot('profile', 'Profile: rank, LP history, performance and match history')" sizes="640px" width="1280" height="800" loading="lazy" decoding="async" /></span>
          </article>
          <article class="ax-t" data-mo style="--d: 2">
            <h3>Tier lists</h3>
            <p>Every patch, every rank.</p>
            <span class="ax-t-shot"><img v-bind="shot('champions', 'Champions: the tier list of the patch')" sizes="320px" width="1280" height="800" loading="lazy" decoding="async" /></span>
          </article>
          <article class="ax-t" data-mo style="--d: 3">
            <h3>Matchups</h3>
            <p>Your lane at 15 minutes.</p>
            <span class="ax-t-shot"><img v-bind="shot('matchups', 'Matchups: one champion against every lane opponent')" sizes="320px" width="1280" height="800" loading="lazy" decoding="async" /></span>
          </article>
          <article class="ax-t wide ax-t-aram" data-mo>
            <h3>ARAM and Mayhem</h3>
            <p>Builds that follow your augments.</p>
            <img class="ax-t-ov" v-bind="overlay('augments')" alt="The augments overlay: the most picked silver augments" width="296" height="295" loading="lazy" decoding="async" />
          </article>
          <article class="ax-t ax-t-txt" data-mo style="--d: 1">
            <Icon name="discord" :size="34" />
            <h3>Discord presence</h3>
            <p>Your rank and champ, right on your profile.</p>
          </article>
          <article class="ax-t ax-t-txt" data-mo style="--d: 2">
            <Icon name="sliders" :size="34" />
            <h3>Your own builds</h3>
            <p>Runes, spells and items, shared by link.</p>
          </article>
          <article class="ax-t ax-t-txt ax-t-lang" data-mo>
            <Icon name="globe" :size="34" />
            <h3>12 languages</h3>
            <p class="ax-langs" aria-label="Français, Korean, Japanese, Español and more">
              <span v-for="l in LANGS" :key="l">{{ l }}</span>
            </p>
          </article>
          <article class="ax-t ax-t-txt" data-mo style="--d: 1">
            <Icon name="chat" :size="34" />
            <h3>Talk to your stats</h3>
            <p>Ask Claude and other AI apps about your games.</p>
          </article>
          <article class="ax-t wide" data-mo style="--d: 2">
            <h3>Light or dark</h3>
            <p>One click on the sun. Grows with 1440p and 4K.</p>
            <span class="ax-t-shot"><img v-bind="shot('home-light', 'Home in the light theme')" sizes="640px" width="1280" height="800" loading="lazy" decoding="async" /></span>
          </article>
        </div>
      </section>

      <div class="wrap">
        <section class="feat3 ap-last">
          <div>
            <template v-if="latest">
              <h2 class="h1">New in {{ latest.version }}</h2>
              <ul class="ap-new">
                <li v-for="(l, i) in latest.lines" :key="i">
                  <Icon name="check" :size="18" /><span
                    ><b>{{ l }}</b></span
                  >
                </li>
              </ul>
            </template>
            <h2 v-else class="h1">Every release</h2>
            <MoreLink href="/app/changelog" label="Every release" class="ap-more" />
          </div>
          <div class="card ap-sys">
            <span class="h3">System</span>
            <div class="col ap-rows">
              <div class="row"><span class="meta">Windows</span><span class="h5">10 and 11, 64-bit</span></div>
              <div class="row"><span class="meta">macOS</span><span class="h5">Apple silicon and Intel</span></div>
              <div class="row"><span class="meta">Price</span><span class="h5">Free</span></div>
              <div v-if="discord" class="row">
                <span class="meta">Discord</span
                ><span class="h5 num">{{ n(discord.members) }} players, {{ n(discord.online) }} online</span>
              </div>
            </div>
          </div>
        </section>

        <section class="ap-faq" aria-labelledby="questions">
          <h2 id="questions" class="h1">Questions</h2>
          <div class="ap-qs">
            <details v-for="item in APP_FAQ" :key="item.q" class="ap-q">
              <summary>
                <h3>{{ item.q }}</h3>
                <Icon name="plus" :size="18" />
              </summary>
              <p>{{ item.a }}</p>
            </details>
          </div>
        </section>

        <section class="ax-end" aria-labelledby="get" data-dl>
          <div class="ax-end-poro" aria-hidden="true">
            <img class="it x" :src="'/cdn/item/3363'" alt="" width="64" height="64" />
            <img class="f" :src="'/home/poro-snoozy.webp'" alt="" width="224" height="200" />
            <img class="it y" :src="'/cdn/item/2055'" alt="" width="64" height="64" />
            <span class="sh" />
          </div>
          <h2 id="get" class="ax-giant c" data-mo="mask"><span>See you <em>on the Rift</em></span></h2>
          <p class="ax-p" data-mo style="--d: 1">Free on Windows and macOS.</p>
          <div class="ap-dl" data-mo style="--d: 2"><DownloadApp track="app_end" /></div>
        </section>
      </div>

      <!-- The download, following the page between the hero and the last section. -->
      <aside :class="['ax-bar', { on: bar }]" :inert="!bar" aria-label="Download Invade">
        <span class="ax-bar-t"><b>Invade for desktop</b><span>Free</span></span>
        <DownloadApp size="sm" track="app_bar" />
      </aside>
    </div>
  </SiteLayout>
</template>
