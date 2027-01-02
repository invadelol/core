<script setup lang="ts">
import { computed, ref } from 'vue'
import { Link } from '@inertiajs/vue3'
import { queueName } from '@invadelol/ui/logic'
import EmptyState from '../ui/EmptyState.vue'
import { championName, champIcon } from '../../lib/assets.js'
import { ago, clock } from '../../lib/board.js'
import { gameHref, resultOf } from '../../lib/community_view.js'
import { signedLp, type CommunityGame, type CommunityPlayer } from '../../lib/community.js'

/** The latest ranked games of everyone, one line each; a line opens the match. */
const props = defineProps<{
  games: CommunityGame[] | null
  players: CommunityPlayer[]
  now: number
}>()
const FIRST = 8
const all = ref(false)
const shown = computed(() => (props.games ?? []).slice(0, all.value ? undefined : FIRST))
const names = (g: CommunityGame) => {
  const list = g.players.map((p) => props.players[p.player].name)
  return list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0]
}
/** The champion and score of a game played alone; the champions of a shared one. */
const picks = (g: CommunityGame) =>
  g.players.length === 1
    ? `${championName(g.players[0].champion)}, ${g.players[0].kills} / ${g.players[0].deaths} / ${g.players[0].assists}`
    : g.players.map((p) => championName(p.champion)).join(', ')
</script>

<template>
  <section class="cm-gs">
    <h2 class="cm-h">Latest ranked games</h2>
    <ul v-if="shown.length">
      <li v-for="g in shown" :key="g.matchId">
        <Link class="cm-g" :href="gameHref(g, players)">
          <span class="fs" :class="{ many: g.players.length > 2 }">
            <img
              v-for="p in g.players"
              :key="p.player"
              :src="champIcon(p.champion)"
              alt=""
              width="40"
              height="40"
              loading="lazy"
            />
          </span>
          <span class="tx">
            <b class="ell">{{ names(g) }}</b>
            <small class="ell num">{{ picks(g) }}</small>
          </span>
          <span class="qu">
            <b :class="resultOf(g).tone">{{ resultOf(g).word }}</b>
            <small class="num">{{ queueName(g.queueId) }}, {{ clock(g.duration) }}</small>
          </span>
          <span class="lp num">{{
            g.players.length === 1 && g.players[0].lp !== null
              ? `${signedLp(g.players[0].lp)} LP`
              : ''
          }}</span>
          <time class="num">{{ ago(g.at, now) }}</time>
        </Link>
      </li>
    </ul>
    <EmptyState
      v-else
      icon="swords"
      :title="games ? 'No ranked game stored yet' : 'The games could not be read'"
      :line="games ? 'Their next Solo/Duo and Flex games show here.' : 'Try again in a moment.'"
    />
    <button
      v-if="games && shown.length < games.length"
      type="button"
      class="btn cm-all"
      @click="all = true"
    >
      Show more games
    </button>
  </section>
</template>
