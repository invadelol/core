<script setup lang="ts">
import { computed } from 'vue'
import { Link } from '@inertiajs/vue3'
import { queueName } from '@invadelol/ui/logic'
import ChampArt from './ChampArt.vue'
import { ago } from '../../lib/board.js'
import { gameHref, resultOf } from '../../lib/community_view.js'
import { togetherOf, type CommunityGame, type CommunityPlayer } from '../../lib/community.js'

/**
 * The latest games several of them played together: the fullest one large, each player as the
 * champion they picked with their score, then two others. Nothing when they only play alone.
 */
const props = defineProps<{ games: CommunityGame[]; players: CommunityPlayer[]; now: number }>()
/** Players drawn beside the large one at most: past that the pictures get too thin. */
const BESIDE = 5
const list = computed(() => {
  const [lead, ...others] = togetherOf(props.games)
  if (!lead) return []
  let room = BESIDE
  return [lead, ...others.filter((g) => (room -= g.players.length) >= 0)]
})
const mins = (s: number) => Math.round(s / 60)
</script>

<template>
  <section v-if="list.length" class="cm-tg-s">
    <h2 class="cm-h">Played together</h2>
    <div class="cm-tg">
      <Link
        v-for="(g, i) in list"
        :key="g.matchId"
        class="cm-tgg"
        :class="{ lead: i === 0, alone: i > 0 && list.length === 2 }"
        :style="{ '--n': g.players.length }"
        :href="gameHref(g, players)"
      >
        <span class="cols">
          <span v-for="p in g.players" :key="p.player" class="co" :class="{ l: !p.win }">
            <ChampArt shape="tall" :champion="p.champion" :icon="players[p.player].icon" />
            <b :class="{ me: players[p.player].you }">{{ players[p.player].name }}</b>
            <span class="num">{{ p.kills }}/{{ p.deaths }}/{{ p.assists }}</span>
          </span>
        </span>
        <span class="re">
          <b :class="resultOf(g).tone">{{ resultOf(g).word }}</b>
          <strong v-if="i === 0" class="num">{{ mins(g.duration) }}<small>min</small></strong>
          <span class="meta"
            >{{ queueName(g.queueId) }}<template v-if="i">, {{ mins(g.duration) }} min</template
            ><br />{{ ago(g.at, now) }}</span
          >
        </span>
      </Link>
    </div>
  </section>
</template>
