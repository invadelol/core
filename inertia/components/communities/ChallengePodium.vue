<script setup lang="ts">
import { computed } from 'vue'
import { Link } from '@inertiajs/vue3'
import ChampArt from './ChampArt.vue'
import { profilePath } from '../../lib/format.js'
import {
  daysWord,
  rankWord,
  signedLp,
  thousands,
  type Challenge,
  type ChallengePlayer,
} from '../../lib/community.js'

/** The end of a challenge: its winner, the podium, the others in a row, then the two teams. */
const props = defineProps<{ challenge: Challenge }>()

/** The others in one row: past that, the standings below name them. */
const ROW = 9
const c = computed(() => props.challenge)
const steps = computed(() =>
  [2, 1, 0].flatMap((i) => (c.value.players[i] ? [{ place: i + 1, p: c.value.players[i] }] : []))
)
const rest = computed(() => {
  const list = c.value.players.slice(3)
  return list.length <= ROW ? list : []
})
const winner = computed(() => c.value.players[0] ?? null)
const climbed = computed(() => {
  const p = winner.value
  if (!p?.from || !p.to) return null
  const from = rankWord(p.from)
  const to = rankWord(p.to)
  return from === to ? `${signedLp(p.gain ?? 0)} LP in ${to}` : `From ${from} to ${to}`
})
const gain = (p: ChallengePlayer) => (p.gain === null ? 'No rank' : `${signedLp(p.gain)} LP`)
const teams = computed(() => {
  const t = c.value.teams
  if (!t) return null
  const [first, second] = t.b.gain > t.a.gain ? [t.b, t.a] : [t.a, t.b]
  return { first, second, by: first.gain - second.gain }
})
</script>

<template>
  <section v-if="winner" class="cm-po">
    <div class="who">
      <h2 :class="{ long: winner.name.length > 11 }">
        {{ winner.name }}<br /><span>takes it</span>
      </h2>
      <p>
        <b v-if="climbed">{{ climbed }}</b
        >in {{ daysWord(c.length) }}
      </p>
      <p v-if="!c.finished" class="meta">The last games are still being counted.</p>
    </div>
    <div class="st" :class="`n${steps.length}`">
      <Link
        v-for="s in steps"
        :key="s.place"
        :class="`p${s.place}`"
        :href="profilePath(s.p.name, s.p.tag)"
      >
        <ChampArt shape="wide" :champion="s.p.champion" :icon="s.p.icon" eager />
        <span class="n num">{{ s.place }}</span>
        <span class="w">
          <b class="ell">{{ s.p.name }}</b>
          <span class="num">{{ gain(s.p) }}</span>
          <span v-if="s.p.to">{{ rankWord(s.p.to) }}</span>
        </span>
      </Link>
    </div>
  </section>
  <ul v-if="rest.length" class="cm-rest" :style="{ '--n': rest.length }">
    <li v-for="(p, i) in rest" :key="`${p.name}#${p.tag}`" :class="p.team ? `t-${p.team}` : ''">
      <Link :class="{ me: p.you }" :href="profilePath(p.name, p.tag)">
        <ChampArt :champion="p.champion" :icon="p.icon" />
        <b class="ell">{{ i + 4 }}. {{ p.name }}</b>
        <span class="num">{{ gain(p) }}</span>
      </Link>
    </li>
  </ul>
  <section v-if="teams" class="cm-fi">
    <div class="w">
      <b>{{ teams.first.name }}</b
      ><strong class="num">{{ signedLp(teams.first.gain) }}</strong>
    </div>
    <p>{{ teams.by ? `by ${thousands(teams.by)} LP` : 'A draw' }}</p>
    <div class="r">
      <b>{{ teams.second.name }}</b
      ><strong class="num">{{ signedLp(teams.second.gain) }}</strong>
    </div>
  </section>
</template>
