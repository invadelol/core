<script setup lang="ts">
import { computed, ref } from 'vue'
import { Link } from '@inertiajs/vue3'
import Icon from '../ui/Icon.vue'
import Frame from '../ui/Frame.vue'
import { champIcon, profileIcon } from '../../lib/assets.js'
import { browserWrite } from '../../lib/browser_write.js'
import { profilePath } from '../../lib/format.js'
import type { FeedPerson, FeedItemView, FeedGameLine } from '../../lib/feed.js'
import { QUEUES, ago, rankWords } from '../../lib/feed.js'

/**
 * One item of the feed, in the site's own look: who and what on one line, then the item's body
 * (the words, a clip played in place, a game, a sitting, a new rank, a pro's game, a champion's
 * move on the tier list), then GG and the comments' count. The same items as the desktop app's.
 */
const props = defineProps<{
  item: FeedItemView
  names: Record<number, string>
  /** The viewer's own items take no GG from them. */
  meId: string | null
}>()

const gg = ref(props.item.reactions.gg)
const mine = ref(props.item.reactions.mine)
const busy = ref(false)
const error = ref('')

const own = computed(() => props.item.author.id === props.meId)
const author = computed(() => props.item.author)
const nameOf = (id: number | null | undefined) => (id ? (props.names[id] ?? '') : '')

async function toggleGg() {
  if (own.value || busy.value) return
  busy.value = true
  error.value = ''
  const on = !mine.value
  try {
    const answer = await browserWrite<{ gg: number; mine: boolean }>('POST', '/api/feed/gg', {
      item: props.item.id,
      on,
    })
    gg.value = answer?.gg ?? gg.value + (on ? 1 : -1)
    mine.value = on
  } catch (failure) {
    error.value = (failure as Error).message
  } finally {
    busy.value = false
  }
}

const personHref = (p: FeedPerson) => (p.handle ? `/u/${p.handle}` : null)
const avatarOf = (p: FeedPerson) => p.avatar ?? profileIcon(p.icon)

/** What happened, in words after the name. */
const verb = computed(() => {
  const it = props.item
  switch (it.kind) {
    case 'post':
      return it.clip ? 'posted a clip' : it.game ? 'posted a game' : ''
    case 'sitting':
      return `played ${it.games?.length ?? 0} games`
    case 'rank':
      return `reached ${rankWords(it.rank)}`
    case 'pro':
      return 'played'
    case 'patch':
      return 'on the tier list'
    default:
      return ''
  }
})

const clip = computed(() => (props.item.kind === 'post' ? props.item.clip : null))
const clipHref = computed(() => (clip.value ? `/clip/${clip.value.id}` : null))
const games = computed<FeedGameLine[]>(() => {
  const it = props.item
  if (it.kind === 'post' && it.game) return [{ ...it.game.game, lp: it.game.lp }]
  if (it.kind === 'sitting') return (it.games ?? []).slice(0, 3)
  if (it.kind === 'rank' && it.game) return [{ ...it.game.game, lp: it.game.lp }]
  return []
})
const gameHref = (g: FeedGameLine) => {
  const p = props.item.author
  return g.matchId && p.name && p.tag ? `${profilePath(p.name, p.tag)}/match/${g.matchId}` : null
}
const kda = (g: FeedGameLine) => ((g.kills + g.assists) / Math.max(1, g.deaths)).toFixed(2)
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
const move = computed(() => (props.item.kind === 'patch' ? props.item.move : null))
</script>

<template>
  <article class="fd-item">
    <component :is="personHref(author) ? Link : 'span'" :href="personHref(author) ?? undefined" class="fd-av">
      <img v-if="author.id !== 'invade'" :src="avatarOf(author)" alt="" loading="lazy" />
      <Icon v-else name="spark" :size="18" />
    </component>
    <div class="fd-body">
      <p class="fd-line">
        <component
          :is="personHref(author) ? Link : 'b'"
          :href="personHref(author) ?? undefined"
          class="fd-who"
          >{{ author.name }}</component
        >
        <template v-if="item.kind === 'sitting' && item.with?.length">
          and
          <template v-for="(p, i) in item.with" :key="p.id"
            ><b class="fd-who">{{ p.you ? 'you' : p.name }}</b
            ><template v-if="i < item.with.length - 1">, </template></template
          >
        </template>
        <span v-if="verb" class="fd-verb">{{ verb }}</span>
        <span class="meta fd-at">{{ ago(item.at) }}</span>
        <span v-if="item.audience === 'friends'" class="meta fd-aud" title="Friends only"
          ><Icon name="users" :size="12"
        /></span>
      </p>

      <p v-if="item.kind === 'post' && item.text" class="fd-text">{{ item.text }}</p>
      <p v-if="item.kind === 'line' && item.line" class="fd-text">{{ item.line }}</p>
      <p v-if="item.kind === 'sitting'" class="fd-sub">
        {{ item.won ?? 0 }} won<template v-if="item.lp"
          >, <b :class="item.lp > 0 ? 'up' : 'down'">{{ item.lp > 0 ? '+' : '' }}{{ item.lp }} LP</b></template
        >
      </p>
      <p v-if="item.kind === 'rank' && item.from" class="fd-sub">
        from {{ rankWords(item.from) }}<template v-if="item.peak">, the highest they have held</template>
      </p>

      <!-- A clip, played in place. -->
      <div v-if="clip" class="fd-clip">
        <video
          :poster="clip.poster"
          :src="clip.video"
          preload="none"
          controls
          playsinline
          :aria-label="clip.title"
        ></video>
        <Link v-if="clipHref" :href="clipHref" class="fd-clip-t"
          ><Frame :src="champIcon(clip.champion)" size="xs" :width="18" :height="18" alt="" />
          <span class="ell">{{ clip.title }}</span
          ><span v-if="clip.moment?.label" class="meta">{{ clip.moment.label }}</span></Link
        >
      </div>

      <!-- Games: a post's, a sitting's, a promotion's. -->
      <div v-if="games.length" class="fd-games">
        <component
          :is="gameHref(g) ? 'a' : 'div'"
          v-for="g in games"
          :key="g.gameId"
          :href="gameHref(g) ?? undefined"
          class="fd-game"
          :class="g.remake ? 'r' : g.win ? 'w' : 'l'"
        >
          <Frame :src="champIcon(g.championId)" size="s" :alt="nameOf(g.championId)" />
          <span class="col">
            <span class="res">{{ g.remake ? 'Remake' : g.win ? 'Win' : 'Loss' }}</span>
            <span class="meta"
              >{{ QUEUES[g.queueId] ?? 'Game'
              }}<template v-if="g.lp !== null && g.lp !== undefined"
                >, {{ g.lp > 0 ? '+' : '' }}{{ g.lp }} LP</template
              ></span
            >
          </span>
          <span class="col">
            <span class="kda"
              >{{ g.kills }}<span class="sl">/</span><span class="d">{{ g.deaths }}</span
              ><span class="sl">/</span>{{ g.assists }}</span
            >
            <span class="meta">{{ kda(g) }} KDA</span>
          </span>
          <span class="col">
            <span class="num">{{ g.csMin ? g.csMin.toFixed(1) : '-' }} <span class="meta">CS/min</span></span>
            <span class="meta num">{{ clock(g.duration) }}</span>
          </span>
        </component>
      </div>

      <!-- A champion's move on the tier list. -->
      <div v-if="move" class="fd-move">
        <Frame :src="champIcon(move.champion)" size="s" :alt="nameOf(move.champion)" />
        <span>
          <b>{{ nameOf(move.champion) }}</b> climbed from #{{ move.from }} to #{{ move.to }} in
          {{ move.role }}<template v-if="move.patch">, patch {{ move.patch }}</template>
        </span>
      </div>

      <footer class="fd-foot">
        <button
          type="button"
          class="fd-gg"
          :class="{ on: mine }"
          :disabled="own || busy"
          :aria-pressed="mine"
          :title="own ? 'Your own' : mine ? 'Take your GG back' : 'GG'"
          @click="toggleGg"
        >
          GG <span class="num">{{ gg }}</span>
        </button>
        <component
          :is="clipHref ? Link : 'span'"
          :href="clipHref ?? undefined"
          class="fd-com"
          :title="clipHref ? 'Comments on the clip page' : 'Comments'"
          ><Icon name="chat" :size="14" /><span class="num">{{
            item.reactions.comments
          }}</span></component
        >
        <span v-if="error" class="fd-err" role="alert">{{ error }}</span>
      </footer>
    </div>
  </article>
</template>
