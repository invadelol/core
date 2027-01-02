<script setup lang="ts">
import { championName, profileIcon } from '../../lib/assets.js'
import { ago } from '../../lib/board.js'
import type { CommunityEvent, CommunityPlayer } from '../../lib/community.js'

/** What happened since last evening: ranks reached, runs of wins, one player passing another. */
const props = defineProps<{
  events: CommunityEvent[]
  players: CommunityPlayer[]
  now: number
}>()
const face = (p: CommunityPlayer) =>
  p.champion ? `/cdn/champion/${p.champion}.png` : profileIcon(p.icon)
function told(e: CommunityEvent) {
  if (e.kind === 'passed') return `passes ${props.players[e.other].name}`
  if (e.kind === 'streak') return `${e.win ? 'wins' : 'loses'} ${e.count} in a row`
  return `${e.kind === 'promoted' ? 'reaches' : 'drops to'} ${e.rank}`
}
</script>

<template>
  <section v-if="events.length" class="cm-log">
    <h2 class="cm-h">Since last evening</h2>
    <ul>
      <li v-for="(e, i) in events" :key="i">
        <img
          :src="face(players[e.player])"
          :alt="players[e.player].champion ? championName(players[e.player].champion!) : ''"
          width="28"
          height="28"
          loading="lazy"
        />
        <span
          ><b>{{ players[e.player].name }}</b> {{ told(e) }}</span
        >
        <time class="num">{{ ago(e.at, now) }}</time>
      </li>
    </ul>
  </section>
</template>
