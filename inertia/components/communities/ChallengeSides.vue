<script setup lang="ts">
import { computed } from 'vue'
import ChampArt from './ChampArt.vue'
import {
  rankWord,
  signedLp,
  thousands,
  type Challenge,
  type ChallengePlayer,
} from '../../lib/community.js'

/**
 * The challenge at a glance: the days left in the middle, its players as tall pictures on both
 * sides with the LP each won, the two scores under them. Two teams (blue and red edges), or
 * everyone for themselves, best first from left to right.
 */
const props = defineProps<{ challenge: Challenge }>()

/** Pictures on each side at most: under that they are too thin to read. */
const SIDE = 6
const c = computed(() => props.challenge)
const live = computed(() => c.value.status === 'live')
const bands = computed<ChallengePlayer[][]>(() => {
  const list = c.value.players
  if (c.value.teams) {
    // Each team's best at the page's edge: the two leaders frame the picture.
    const a = list.filter((p) => p.team === 'a').slice(0, SIDE)
    const b = list.filter((p) => p.team === 'b').slice(0, SIDE)
    return [a, b.reverse()]
  }
  const shown = list.slice(0, SIDE * 2)
  const half = Math.ceil(shown.length / 2)
  return [shown.slice(0, half), shown.slice(half)]
})
const more = computed(
  () => c.value.players.length - bands.value.reduce((n, band) => n + band.length, 0)
)

interface Side {
  name: string
  gain: number | null
  today: number | null
}
const sides = computed<Side[]>(() => {
  const t = c.value.teams
  return t ? [t.a, t.b] : c.value.players.slice(0, 2)
})
const gap = computed(() => {
  const [a, b] = sides.value
  return a && b && a.gain !== null && b.gain !== null ? Math.abs(a.gain - b.gain) : null
})
/** The same gap last evening, when it was another. */
const before = computed(() => {
  const [a, b] = sides.value
  if (!a || !b || a.gain === null || b.gain === null || a.today === null || b.today === null)
    return null
  const then = Math.abs(a.gain - a.today - (b.gain - b.today))
  return then === gap.value ? null : then
})
const today = (n: number | null) => (n === null ? '' : `${signedLp(n)} today`)
const figure = (p: ChallengePlayer) => {
  if (!live.value) return p.to ? rankWord(p.to) : 'Unranked'
  return p.gain === null ? '-' : signedLp(p.gain)
}
</script>

<template>
  <section class="cm-dr" :class="{ solo: !c.teams, soon: !live }">
    <div class="mid">
      <span class="d num">{{ c.days }}</span>
      <b>{{ c.days === 1 ? 'day' : 'days' }}{{ live ? '' : ' to go' }}</b>
      <span class="e">{{ live ? `Ends ${c.endsText}` : `Starts ${c.startsText}` }}</span>
    </div>
    <div v-for="(band, i) in bands" :key="i" class="bd" :class="{ r: i === 1 }">
      <div v-for="p in band" :key="`${p.name}#${p.tag}`" class="co" :class="{ me: p.you }">
        <ChampArt shape="tall" :champion="p.champion" :icon="p.icon" eager />
        <span class="l">
          <strong class="num">{{ figure(p) }}</strong>
          <b>{{ p.name }}</b>
        </span>
      </div>
    </div>
    <div v-if="sides.length === 2" class="sc">
      <div v-for="(s, i) in sides" :key="i" :class="{ r: i === 1 }">
        <strong v-if="live" class="num">{{ s.gain === null ? '-' : signedLp(s.gain) }}</strong>
        <b
          >{{ s.name }}<em v-if="live && today(s.today)">{{ today(s.today) }}</em></b
        >
      </div>
      <div class="c">
        <template v-if="live && gap !== null">
          <b>{{ gap ? `${thousands(gap)} LP apart` : 'Level' }}</b>
          <span v-if="before !== null">{{ thousands(before) }} last evening</span>
        </template>
        <b v-else-if="!live">{{ c.players.length }} players</b>
      </div>
    </div>
    <p v-if="more > 0" class="meta cm-more">
      {{ more === 1 ? 'One more player' : `${more} more players` }} in the standings below
    </p>
  </section>
</template>
