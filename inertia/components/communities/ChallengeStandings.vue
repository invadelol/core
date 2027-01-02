<script setup lang="ts">
import { Link } from '@inertiajs/vue3'
import ChampArt from './ChampArt.vue'
import RankEmblem from '../ui/RankEmblem.vue'
import { championName } from '../../lib/assets.js'
import { tierColor } from '../../lib/board.js'
import { profilePath } from '../../lib/format.js'
import {
  rankWord,
  signedLp,
  thousands,
  type Challenge,
  type ChallengePlayer,
  type CommunityRank,
} from '../../lib/community.js'

/** Everyone's line: where they started and stand, the games that count, the LP won. */
const props = defineProps<{ challenge: Challenge; players: ChallengePlayer[] }>()

const full = (r: CommunityRank) => `${rankWord(r)}, ${thousands(r.lp)} LP`
const soon = () => props.challenge.status === 'upcoming'
const games = (p: ChallengePlayer) =>
  props.challenge.maxGames === null ? `${p.played}` : `${p.played} of ${props.challenge.maxGames}`
</script>

<template>
  <div class="cm-board cm-sd" :class="{ soon: soon(), over: challenge.status === 'done' }">
    <div class="cm-th" aria-hidden="true">
      <span class="c3">Player</span><span>Rank</span
      ><template v-if="!soon()"
        ><span class="from">Started at</span><span class="gm">Games</span
        ><span v-if="challenge.status === 'live'" class="td">Today</span
        ><span class="up">LP won</span></template
      >
    </div>
    <ol>
      <li
        v-for="(p, i) in players"
        :key="`${p.name}#${p.tag}`"
        :class="[{ me: p.you }, p.team ? `t-${p.team}` : '']"
      >
        <Link class="cm-rw" :href="profilePath(p.name, p.tag)">
          <span class="pos num">{{ soon() ? '' : i + 1 }}</span>
          <ChampArt :champion="p.champion" :icon="p.icon" />
          <span class="nm">
            <b class="ell">{{ p.name }}<i v-if="p.you">you</i></b>
            <small class="ell">{{ p.champion ? championName(p.champion) : '' }}</small>
          </span>
          <span class="rank">
            <RankEmblem :tier="p.to?.tier" :size="38" />
            <span v-if="p.to">
              <b :style="tierColor(p.to.tier)">{{ rankWord(p.to) }}</b>
              <small class="num">{{ thousands(p.to.lp) }} LP</small>
            </span>
            <span v-else><b class="q">Unranked</b></span>
          </span>
          <template v-if="!soon()">
            <span class="from num">{{ p.from ? full(p.from) : '' }}</span>
            <span class="gm num">{{ games(p) }}</span>
            <span v-if="challenge.status === 'live'" class="td num">{{
              p.today ? signedLp(p.today) : ''
            }}</span>
            <span class="up num" :class="{ q: !p.gain || p.gain < 0 }">{{
              p.gain === null ? '-' : signedLp(p.gain)
            }}</span>
          </template>
        </Link>
      </li>
    </ol>
  </div>
</template>
