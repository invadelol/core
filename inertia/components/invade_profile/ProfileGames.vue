<script setup lang="ts">
import { packItems } from '@invadelol/ui/logic'
import { computed, ref, shallowRef } from 'vue'
import Icon from '../ui/Icon.vue'
import Frame from '../ui/Frame.vue'
import EmptyState from '../ui/EmptyState.vue'
import GameDetail from '../profile/GameDetail.vue'
import { champIcon, assetUrl } from '../../lib/assets.js'
import { afterPaint } from '../../lib/after_paint.js'
import { clock, dayOf, gamePath, kdaOf, queueName } from '../../lib/profile_games.js'
import type { ProfileGame, ProfileGames } from '../../lib/invade_profile.js'

/**
 * An Invade profile's games, every League account it shows, newest first. Its head sums up the latest games in words ("Last 20: 12W 8L, 60%, 3.40 KDA"),
 * like the app's game list; All or Ranked only. Each game opens in place under its line when its
 * match is stored, else leads to its page.
 */
const props = withDefaults(
  defineProps<{
    data: ProfileGames
    names: Record<number, string>
    /** How many League accounts the profile shows (the head says "every account" from two). */
    accounts: number
    owner: boolean
    /** Every champion of the main account, from the ones of these games. */
    championsPath?: string | null
    /** Lines shown before "N more games". */
    limit?: number
  }>(),
  { limit: 10, championsPath: null }
)

/** Ranked Solo/Duo and Flex. */
const RANKED = new Set([420, 440])
const ranked = ref(false)
const all = ref(false)
const list = computed(() => props.data.games.filter((g) => !ranked.value || RANKED.has(g.queueId)))
const shownGames = computed(() => (all.value ? list.value : list.value.slice(0, props.limit)))

/** The head's words: the latest games the filter keeps, remakes left out. */
const last = computed(() => {
  const games = list.value.filter((g) => !g.durationSec || g.durationSec >= 300)
  const wins = games.filter((g) => g.win).length
  const k = games.reduce((n, g) => n + g.kills, 0)
  const d = games.reduce((n, g) => n + g.deaths, 0)
  const a = games.reduce((n, g) => n + g.assists, 0)
  return {
    n: games.length,
    wins,
    losses: games.length - wins,
    rate: games.length ? Math.round((wins / games.length) * 100) : 0,
    kda: ((k + a) / Math.max(1, d)).toFixed(2),
  }
})

const nameOf = (id: number | null) => (id ? (props.names[id] ?? '') : '')
const when = (ms: number) => {
  const d = new Date(ms)
  return `${dayOf(ms)}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}
const remake = (g: ProfileGame) => g.durationSec > 0 && g.durationSec < 300
/** The champions of the latest games, beside what they add up to. */
const played = computed(() => (ranked.value ? [] : props.data.champions.slice(0, 4)))

const stored = computed(() => new Map(props.data.stored.map((g) => [g.match.matchId, g])))
const open = shallowRef<string | null>(null)
const shown = shallowRef<string | null>(null)
function openGame(event: MouseEvent, g: ProfileGame) {
  if (!stored.value.has(g.matchId)) return
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  event.preventDefault()
  const next = open.value === g.matchId ? null : g.matchId
  open.value = next
  if (!next) return void (shown.value = null)
  afterPaint(() => open.value === next && (shown.value = next))
}
</script>

<template>
  <div class="card pp-games pf-games">
    <div class="card-h">
      <Icon name="chart" />
      <h2 class="h3">Games</h2>
      <span class="meta">{{ accounts > 1 ? 'every account' : 'newest first' }}</span>
      <span class="seg" style="margin-left: auto">
        <button type="button" :class="{ on: !ranked }" @click="ranked = false">All</button>
        <button type="button" :class="{ on: ranked }" @click="ranked = true">Ranked</button>
      </span>
    </div>
    <div v-if="last.n" class="pf-lasts">
      <p class="pf-last">
        <b>Last {{ last.n }}</b
        >: <span class="w">{{ last.wins }}W</span> <span class="l">{{ last.losses }}L</span>,
        <b class="num">{{ last.rate }}%</b>, <b class="num">{{ last.kda }}</b> KDA
      </p>
      <component
        :is="championsPath ? 'a' : 'div'"
        v-if="played.length"
        class="pf-played"
        :href="championsPath ?? undefined"
        aria-label="Champions of these games"
      >
        <span v-for="c in played" :key="c.championId">
          <Frame
            :src="champIcon(c.championId)"
            size="xs"
            :width="22"
            :height="22"
            :alt="nameOf(c.championId)"
          />
          <span class="num">{{ c.wins }}W {{ c.games - c.wins }}L</span>
        </span>
      </component>
    </div>
    <div
      v-for="g in shownGames"
      :key="g.matchId"
      class="sq-g"
      :class="{ open: open === g.matchId }"
    >
      <component
        :is="gamePath(g) ? 'a' : 'div'"
        class="sq pp-sq it pf-sq"
        :class="remake(g) ? 'r' : g.win ? 'w' : 'l'"
        :href="gamePath(g) ?? undefined"
        :aria-expanded="stored.has(g.matchId) ? open === g.matchId : undefined"
        @click="openGame($event, g)"
      >
        <Frame :src="champIcon(g.champion)" size="s" :alt="nameOf(g.champion)" />
        <span class="col">
          <span class="res">{{ remake(g) ? 'Remake' : g.win ? 'Win' : 'Loss' }}</span>
          <span class="meta">{{ queueName(g.queueId) }}</span>
        </span>
        <span class="col">
          <span class="kda"
            >{{ g.kills }}<span class="sl">/</span><span class="d">{{ g.deaths }}</span
            ><span class="sl">/</span>{{ g.assists }}</span
          >
          <span class="meta">{{ kdaOf(g) }} KDA</span>
        </span>
        <span class="col" style="min-width: 0">
          <span class="h5 num"
            >{{ g.durationSec ? (g.cs / (g.durationSec / 60)).toFixed(1) : '-' }}
            <span class="meta">CS/min</span></span
          >
          <span class="meta num">{{ clock(g.durationSec) }}, {{ when(g.startMs) }}</span>
        </span>
        <span class="sq-it">
          <template v-for="(it, k) in packItems(g.items.slice(0, 6))" :key="k"
            ><img v-if="it" :src="assetUrl('item', it)" alt="" loading="lazy" /><i v-else></i
          ></template>
        </span>
        <span class="pf-vs meta">
          <span v-if="g.opponent" class="pf-opp" :title="`Lane opponent: ${nameOf(g.opponent)}`"
            >vs
            <Frame
              :src="champIcon(g.opponent)"
              size="xs"
              :width="20"
              :height="20"
              :alt="nameOf(g.opponent)"
          /></span>
          <!-- The account it was played on: a line of its own, never after "vs" (it read as the opponent). -->
          <span v-if="accounts > 1" class="pf-acct" :title="`Played on ${g.account}`"
            >on {{ g.account.split('#')[0] }}</span
          >
        </span>
      </component>
      <GameDetail
        v-if="shown === g.matchId && stored.get(g.matchId)"
        :match="stored.get(g.matchId)!.match"
        :puuid="stored.get(g.matchId)!.puuid"
        :game-name="stored.get(g.matchId)!.gameName"
        :tag-line="stored.get(g.matchId)!.tagLine"
      />
    </div>
    <EmptyState
      v-if="!shownGames.length"
      compact
      icon="chart"
      :title="ranked ? 'No ranked game lately' : 'No game stored lately'"
      :line="
        owner
          ? 'Play with the Invade app open, or update your League profile: your games show up here.'
          : 'Their games show up here once they play.'
      "
    />
    <button
      v-if="!all && list.length > shownGames.length"
      type="button"
      class="more pp-more"
      @click="all = true"
    >
      {{ list.length - shownGames.length }} more games<Icon name="chev" />
    </button>
  </div>
</template>
