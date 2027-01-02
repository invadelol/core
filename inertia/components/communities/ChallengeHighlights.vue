<script setup lang="ts">
import { computed } from 'vue'
import ChampArt from './ChampArt.vue'
import { highlightsOf, thousands, type Challenge, type Highlight } from '../../lib/community.js'

/** Two things worth saying while it runs: who is coming back, and who is nearly done. */
const props = defineProps<{ challenge: Challenge }>()

const cards = computed(() =>
  highlightsOf(props.challenge).map((h: Highlight) => {
    const teams = props.challenge.teams
    if (h.kind === 'comeback') {
      const other = teams ? teams[h.team === 'a' ? 'b' : 'a'].name : ''
      return {
        head: 'The comeback',
        figure: h.lp,
        line: `LP won back on ${other} since last evening`,
        more: h.player?.today ? `${thousands(h.player.today)} of them from ${h.player.name}` : '',
        player: h.player,
      }
    }
    if (h.kind === 'today') {
      const n = h.player.played
      return {
        head: 'Today',
        figure: h.lp,
        line: `LP for ${h.player.name} since last evening`,
        more: n ? `${n} ${n === 1 ? 'game' : 'games'} in the challenge` : '',
        player: h.player,
      }
    }
    if (h.kind === 'left')
      return {
        head: 'Only',
        figure: h.left,
        line: `${h.left === 1 ? 'game' : 'games'} left for ${h.player.name}`,
        more: `${h.player.played} of ${h.max} played`,
        player: h.player,
      }
    return {
      head: 'Most games',
      figure: h.player.played,
      line: `${h.player.played === 1 ? 'game' : 'games'} for ${h.player.name}`,
      more: '',
      player: h.player,
    }
  })
)
</script>

<template>
  <section v-if="cards.length" class="cm-hl" :class="{ one: cards.length === 1 }">
    <div v-for="card in cards" :key="card.head" class="ps">
      <ChampArt
        v-if="card.player"
        shape="wide"
        :champion="card.player.champion"
        :icon="card.player.icon"
      />
      <h2>{{ card.head }}</h2>
      <span class="n num">{{ thousands(card.figure) }}</span>
      <p>
        {{ card.line }}<span v-if="card.more">{{ card.more }}</span>
      </p>
    </div>
  </section>
</template>
