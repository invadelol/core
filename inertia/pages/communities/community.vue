<script setup lang="ts">
import { computed } from 'vue'
import { Head, router } from '@inertiajs/vue3'
import { ordinal } from '../../lib/format.js'
import SiteLayout from '../../components/SiteLayout.vue'
import EmptyState from '../../components/ui/EmptyState.vue'
import CommunityBar from '../../components/communities/CommunityBar.vue'
import BoardTable from '../../components/communities/BoardTable.vue'
import ChallengeStripView from '../../components/communities/ChallengeStrip.vue'
import PlayedTogether from '../../components/communities/PlayedTogether.vue'
import LatestGames from '../../components/communities/LatestGames.vue'
import EventLog from '../../components/communities/EventLog.vue'
import DuoList from '../../components/communities/DuoList.vue'
import TitlesPhoto from '../../components/communities/TitlesPhoto.vue'
import StatsTable from '../../components/communities/StatsTable.vue'
import GetApp from '../../components/communities/GetApp.vue'
import { titleText } from '../../lib/community_view.js'
import {
  BOARD_PERIODS,
  thousands,
  type BoardPeriod,
  type BoardRow,
  type ChallengeStrip,
  type CommunityEvent,
  type CommunityGame,
  type CommunityHead,
  type CommunityPlayer,
  type CommunityStats,
} from '../../lib/community.js'
import '../../css/communities.css'

/**
 * /community/:id: a group of friends made in the app, on the web. Their Solo/Duo ranking over a
 * period, the SoloQ challenge going on, the games they played together and alone, their duos,
 * titles and averages. Open to anyone when public, to its members when private.
 */
const props = defineProps<{
  community: CommunityHead
  players: CommunityPlayer[]
  board: { period: BoardPeriod; rows: BoardRow[]; read: boolean; events: CommunityEvent[] }
  games: CommunityGame[] | null
  stats: CommunityStats | null
  challenge: ChallengeStrip | null
  now: number
}>()

const title = computed(() => titleText(props.community.name))

/** The visitor's own place, when they are in it; else what the table is. */
const heading = computed(() => {
  const at = props.players.findIndex((p) => p.you)
  const row = props.board.rows[at]
  if (at < 0 || !row?.place) return 'Solo/Duo ranking'
  if (row.place > 1 && row.gap !== null) {
    const above = props.players[at - 1].name
    return row.gap
      ? `You’re ${ordinal(row.place)}, ${thousands(row.gap)} LP behind ${above}`
      : `You’re level with ${above}`
  }
  const below = props.board.rows[at + 1]
  return below?.gap
    ? `You’re 1st, ${thousands(below.gap)} LP ahead of ${props.players[at + 1].name}`
    : 'You’re 1st'
})

function show(period: BoardPeriod) {
  if (period === props.board.period) return
  router.get(
    `/community/${props.community.id}`,
    { period },
    { preserveScroll: true, preserveState: true, replace: true }
  )
}
const over = computed(() => (props.stats?.period === 'season' ? 'This season' : 'The last 7 days'))
const beside = computed(() => props.board.events.length > 0 || !!props.stats?.duos.length)
</script>

<template>
  <Head :title="title" />
  <SiteLayout>
    <div class="wrap cm">
      <CommunityBar :community="community" active="ranking" />

      <template v-if="players.length">
        <section class="cm-rank">
          <div class="cm-hd">
            <h2>{{ heading }}</h2>
            <div class="cm-words" role="group" aria-label="Period">
              <button
                v-for="p in BOARD_PERIODS"
                :key="p.key"
                type="button"
                :class="{ on: p.key === board.period }"
                :aria-pressed="p.key === board.period"
                @click="show(p.key)"
              >
                {{ p.label }}
              </button>
            </div>
          </div>
          <BoardTable :players="players" :rows="board.rows" />
          <p v-if="!board.read" class="meta cm-note">
            The games could not be read just now: only the ranks are up to date.
          </p>
        </section>

        <ChallengeStripView v-if="challenge" :id="community.id" :challenge="challenge" />

        <PlayedTogether v-if="games" :games="games" :players="players" :now="now" />

        <div class="cm-two" :class="{ one: !beside }">
          <LatestGames :games="games" :players="players" :now="now" />
          <div v-if="beside" class="cm-side">
            <EventLog :events="board.events" :players="players" :now="now" />
            <DuoList v-if="stats" :duos="stats.duos" :players="players" />
          </div>
        </div>

        <section v-if="stats && stats.rows.length" class="cm-nums">
          <h2 class="cm-big">{{ over }}</h2>
          <TitlesPhoto v-if="stats.titles.length" :titles="stats.titles" :players="players" />
          <StatsTable :rows="stats.rows" :players="players" />
        </section>
      </template>
      <EmptyState
        v-else
        class="cm-none"
        icon="users"
        title="Nobody in it yet"
        :line="
          community.mine
            ? 'Add your friends by Riot ID in the Invade app: the ranking starts with the first one.'
            : 'The ranking shows here once players are added.'
        "
      />

      <GetApp />
    </div>
  </SiteLayout>
</template>
