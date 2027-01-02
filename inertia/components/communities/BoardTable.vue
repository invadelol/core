<script setup lang="ts">
import { computed, ref } from 'vue'
import { Link } from '@inertiajs/vue3'
import RankEmblem from '../ui/RankEmblem.vue'
import ChampArt from './ChampArt.vue'
import { championName } from '../../lib/assets.js'
import { tierColor } from '../../lib/board.js'
import { profilePath } from '../../lib/format.js'
import { roleLabel } from '../../lib/ladders.js'
import {
  kdaOf,
  rankWord,
  signedLp,
  thousands,
  type BoardRow,
  type CommunityPlayer,
} from '../../lib/community.js'

/**
 * The ranking: every player by Solo/Duo rank, with the LP to the one above, the LP won over the
 * period, their record, KDA and last ten games. A row opens the player's profile.
 */
const props = defineProps<{ players: CommunityPlayer[]; rows: BoardRow[] }>()

/** A long community shows its first ones; the rest are one press away. */
const FIRST = 25
const all = ref(false)
const shown = computed(() =>
  props.players
    .map((player, i) => ({ player, row: props.rows[i], i }))
    .slice(0, all.value || props.players.length <= FIRST + 5 ? undefined : FIRST)
)
const playing = (p: CommunityPlayer) =>
  [roleLabel(p.role), p.champion ? championName(p.champion) : ''].filter(Boolean).join(', ')
const rate = (r: BoardRow) => `${Math.round((r.wins / r.games) * 100)}%`
</script>

<template>
  <div class="cm-board">
    <div class="cm-th" aria-hidden="true">
      <span class="c3">Player</span><span>Rank</span><span class="gp">Gap</span><span>LP</span
      ><span>Record</span><span>KDA</span><span>Last 10</span>
    </div>
    <ol>
      <li
        v-for="{ player, row, i } in shown"
        :key="`${player.name}#${player.tag}`"
        :class="{ me: player.you, first: i === 0 && row.place === 1 }"
      >
        <Link class="cm-rw" :href="profilePath(player.name, player.tag)">
          <span class="pos num">{{ row.place ?? '-' }}</span>
          <ChampArt :champion="player.champion" :icon="player.icon" :eager="i < 6" />
          <span class="nm">
            <b class="ell">{{ player.name }}<i v-if="player.you">you</i></b>
            <small class="ell">{{ playing(player) }}</small>
          </span>
          <span class="rank">
            <RankEmblem :tier="player.rank?.tier" :size="i === 0 && row.place === 1 ? 52 : 38" />
            <span v-if="player.rank">
              <b :style="tierColor(player.rank.tier)">{{ rankWord(player.rank) }}</b>
              <small class="num">{{ thousands(player.rank.lp) }} LP</small>
            </span>
            <span v-else><b class="q">Unranked</b></span>
          </span>
          <span class="gp num">{{ row.gap === null ? '' : `${thousands(row.gap)} LP` }}</span>
          <span class="up num" :class="{ q: !row.gain || row.gain < 0 }">{{
            row.gain || row.games ? signedLp(row.gain ?? 0) : ''
          }}</span>
          <span class="bw num">
            <template v-if="row.games"
              ><b>{{ rate(row) }}</b
              ><small>{{ row.wins }} W, {{ row.games - row.wins }} L</small></template
            >
            <small v-else>No game</small>
          </span>
          <span class="kd num">{{ row.games ? kdaOf(row).toFixed(1) : '' }}</span>
          <span
            class="fo"
            role="img"
            :aria-label="
              row.last.length
                ? `${row.last.filter(Boolean).length} won of the last ${row.last.length}`
                : 'No game stored'
            "
            ><i v-for="(won, k) in [...row.last].reverse()" :key="k" :class="won ? 'w' : 'l'"
          /></span>
        </Link>
      </li>
    </ol>
    <button
      v-if="shown.length < players.length"
      type="button"
      class="btn cm-all"
      @click="all = true"
    >
      Show all {{ players.length }}
    </button>
  </div>
</template>
