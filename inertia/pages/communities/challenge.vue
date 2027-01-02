<script setup lang="ts">
import { computed, ref } from 'vue'
import { Head, Link } from '@inertiajs/vue3'
import SiteLayout from '../../components/SiteLayout.vue'
import EmptyState from '../../components/ui/EmptyState.vue'
import CommunityBar from '../../components/communities/CommunityBar.vue'
import ChallengeSides from '../../components/communities/ChallengeSides.vue'
import ChallengePodium from '../../components/communities/ChallengePodium.vue'
import ChallengeHighlights from '../../components/communities/ChallengeHighlights.vue'
import ChallengeStandings from '../../components/communities/ChallengeStandings.vue'
import RaceChart from '../../components/communities/RaceChart.vue'
import GetApp from '../../components/communities/GetApp.vue'
import { titleText } from '../../lib/community_view.js'
import type { Challenge, CommunityHead, Team } from '../../lib/community.js'
import '../../css/communities.css'

/**
 * /community/:id/challenge: the community's latest SoloQ challenge. Before it starts, who plays
 * and when; while it runs, the days left, the two sides, the race and what moved since last
 * evening; once over, the podium. It counts Solo/Duo LP, and nothing else.
 */
const props = defineProps<{
  community: CommunityHead
  challenge: Challenge | null
  read: boolean
  now: number
}>()

const title = computed(() => titleText(`${props.community.name}, SoloQ challenge`))
const side = ref<Team | null>(null)
const shown = computed(() =>
  (props.challenge?.players ?? []).filter((p) => !side.value || p.team === side.value)
)
/** One ranked player with a line is enough for a race to be worth drawing. */
const race = computed(
  () =>
    props.challenge !== null &&
    props.challenge.status !== 'upcoming' &&
    props.challenge.players.some((p) => p.gain !== null && p.played > 0)
)
const words = computed(() => {
  const t = props.challenge?.teams
  if (!t) return []
  return [
    { key: null, label: 'Everyone' },
    { key: 'a' as const, label: t.a.name },
    { key: 'b' as const, label: t.b.name },
  ]
})
const rule = computed(() => {
  const max = props.challenge?.maxGames
  return max ? `Each player’s first ${max} Solo/Duo games count.` : 'Every Solo/Duo game counts.'
})
</script>

<template>
  <Head :title="title" />
  <SiteLayout>
    <div class="wrap cm">
      <CommunityBar :community="community" active="challenge" />

      <template v-if="challenge">
        <ChallengePodium v-if="challenge.status === 'done'" :challenge="challenge" />
        <ChallengeSides v-else :challenge="challenge" />

        <ChallengeHighlights v-if="challenge.status === 'live'" :challenge="challenge" />

        <section class="cm-ra">
          <div class="cm-hd">
            <div>
              <h2>{{ race ? 'The race' : 'Who plays' }}</h2>
              <p class="meta">{{ rule }}</p>
            </div>
            <div v-if="words.length" class="cm-words" role="group" aria-label="Team">
              <button
                v-for="w in words"
                :key="w.label"
                type="button"
                :class="{ on: w.key === side }"
                :aria-pressed="w.key === side"
                @click="side = w.key"
              >
                {{ w.label }}
              </button>
            </div>
          </div>
          <RaceChart v-if="race" :challenge="challenge" :players="shown" :now="now" />
          <ChallengeStandings :challenge="challenge" :players="shown" />
        </section>
      </template>
      <EmptyState
        v-else
        class="cm-none"
        icon="trophy"
        :title="read ? 'No SoloQ challenge yet' : 'The challenge could not be read'"
        :line="
          !read
            ? 'Try again in a moment.'
            : community.mine
              ? 'Start one from the Invade app, in the community’s Challenge tab: a few days, alone or in two teams, the most LP wins.'
              : 'When one starts, the race shows here.'
        "
      >
        <Link v-if="read" class="btn" :href="`/community/${community.id}`">See the ranking</Link>
      </EmptyState>

      <GetApp />
    </div>
  </SiteLayout>
</template>
