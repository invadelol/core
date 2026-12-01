<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { Head, Link } from '@inertiajs/vue3'
import SiteLayout from '../../components/SiteLayout.vue'
import Icon from '../../components/ui/Icon.vue'
import Frame from '../../components/ui/Frame.vue'
import EmptyState from '../../components/ui/EmptyState.vue'
import FeedCard from '../../components/feed/FeedCard.vue'
import { browserWrite } from '../../lib/browser_write.js'
import { champIcon, profileIcon } from '../../lib/assets.js'
import { QUEUES, rankWords } from '../../lib/feed.js'
import type {
  FeedFilter,
  FeedItemView,
  FeedPageData,
  FeedPerson,
  FeedRail,
  FeedTab,
} from '../../lib/feed.js'
import '../../css/feed.css'

/**
 * `/feed` (round 3 site feed): the signed-in person's Friends and Recommended, in the site's own
 * layout. One column of items with a few words to post on top; the rail beside it says who is
 * playing now, who climbed since Monday and what the circle plays. The same items, GGs and posts
 * as the desktop app's feed.
 */
const props = defineProps<{
  tab: FeedTab
  filter: FeedFilter
  page: FeedPageData
  rail: FeedRail | null
  me: FeedPerson | null
  names: Record<number, string>
}>()

const TABS: { key: FeedTab; label: string; icon: 'users' | 'spark' }[] = [
  { key: 'friends', label: 'Friends', icon: 'users' },
  { key: 'recommended', label: 'Recommended', icon: 'spark' },
]
const FILTERS: { key: FeedFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'games', label: 'Games' },
  { key: 'clips', label: 'Clips' },
  { key: 'ranks', label: 'Ranks' },
  { key: 'posts', label: 'Posts' },
]
const href = (tab: FeedTab, filter: FeedFilter) => {
  const q = new URLSearchParams()
  if (tab !== 'friends') q.set('tab', tab)
  if (filter !== 'all') q.set('filter', filter)
  const s = q.toString()
  return s ? `/feed?${s}` : '/feed'
}

const items = shallowRef<FeedItemView[]>(props.page.items)
const next = ref<string | null>(props.page.next)
watch(
  () => props.page,
  (p) => {
    items.value = p.items
    next.value = p.next
  }
)
const loading = ref(false)
const loadError = ref('')
async function more() {
  if (!next.value || loading.value) return
  loading.value = true
  loadError.value = ''
  try {
    const q = new URLSearchParams({ tab: props.tab, filter: props.filter, cursor: next.value })
    const response = await fetch(`/api/feed?${q}`, { headers: { Accept: 'application/json' } })
    if (!response.ok) throw new Error('The feed could not be read. Try again.')
    const page = (await response.json()) as FeedPageData
    const seen = new Set(items.value.map((i) => i.id))
    items.value = [...items.value, ...page.items.filter((i) => !seen.has(i.id))]
    next.value = page.next
  } catch (failure) {
    loadError.value = (failure as Error).message
  } finally {
    loading.value = false
  }
}

/* ── A few words ─────────────────────────────────────────────────── */
const text = ref('')
const audience = ref<'friends' | 'everyone'>('friends')
const posting = ref(false)
const postError = ref('')
const clean = computed(() => text.value.trim())
async function post() {
  if (!clean.value || posting.value) return
  posting.value = true
  postError.value = ''
  try {
    const item = await browserWrite<FeedItemView>('POST', '/api/feed/posts', {
      text: clean.value,
      audience: audience.value,
    })
    if (item && props.tab === 'friends') items.value = [item, ...items.value]
    text.value = ''
  } catch (failure) {
    postError.value = (failure as Error).message
  } finally {
    posting.value = false
  }
}

const avatarOf = (p: FeedPerson) => p.avatar ?? profileIcon(p.icon)
const nameOf = (id: number | null | undefined) => (id ? (props.names[id] ?? '') : '')
const minutes = (since: number) => {
  const m = Math.max(0, Math.round((Date.now() - since) / 60_000))
  return `${m} min`
}
</script>

<template>
  <Head title="Feed" />
  <SiteLayout>
    <div class="wrap fd">
      <header class="fd-head">
        <h1 class="h1">Feed</h1>
        <span v-if="me" class="meta">as {{ me.name }}</span>
      </header>
      <div class="fd-bar">
        <nav class="tabs" aria-label="Feed">
          <Link
            v-for="t in TABS"
            :key="t.key"
            :href="href(t.key, filter)"
            :class="{ on: t.key === tab }"
            :aria-current="t.key === tab ? 'page' : undefined"
            preserve-scroll
            ><Icon :name="t.icon" :size="14" />{{ t.label }}</Link
          >
        </nav>
        <nav class="fd-filters" aria-label="Show">
          <Link
            v-for="f in FILTERS"
            :key="f.key"
            :href="href(tab, f.key)"
            :class="{ on: f.key === filter }"
            :aria-current="f.key === filter ? 'page' : undefined"
            preserve-scroll
            >{{ f.label }}</Link
          >
        </nav>
      </div>

      <div class="fd-cols">
        <main class="fd-main">
          <form class="fd-compose" @submit.prevent="post">
            <img v-if="me" class="fd-me" :src="avatarOf(me)" alt="" />
            <input
              v-model="text"
              maxlength="500"
              :disabled="posting"
              placeholder="Share a few words with your friends"
              aria-label="A few words"
            />
            <select v-model="audience" :disabled="posting" aria-label="Who sees it">
              <option value="friends">Friends</option>
              <option value="everyone">Everyone</option>
            </select>
            <button type="submit" class="btn pri" :disabled="!clean || posting">
              {{ posting ? 'Posting' : 'Post' }}
            </button>
          </form>
          <p v-if="postError" class="fd-err" role="alert">{{ postError }}</p>

          <FeedCard
            v-for="it in items"
            :key="it.id"
            :item="it"
            :names="names"
            :me-id="me?.id ?? null"
          />
          <EmptyState
            v-if="!items.length"
            icon="users"
            :title="
              tab === 'friends' ? 'Nothing from your friends yet' : 'Nothing to recommend yet'
            "
            :line="
              tab === 'friends'
                ? 'Follow people from their profile: their games, clips and new ranks show up here.'
                : 'Public posts, clips and games of people you do not follow show up here.'
            "
          />
          <button v-if="next" type="button" class="more fd-more" :disabled="loading" @click="more">
            {{ loading ? 'Loading' : 'Show more' }}<Icon name="chev" />
          </button>
          <p v-if="loadError" class="fd-err" role="alert">{{ loadError }}</p>
        </main>

        <aside v-if="rail" class="fd-rail">
          <section v-if="rail.playing.length" class="fd-sec">
            <h2 class="fd-h">Playing now</h2>
            <div v-for="p in rail.playing" :key="p.person.id" class="fd-row">
              <img class="fd-ic" :src="avatarOf(p.person)" alt="" />
              <span class="col">
                <b>{{ p.person.name }}</b>
                <span class="meta"
                  >{{ nameOf(p.champion)
                  }}<template v-if="p.queueId">, {{ QUEUES[p.queueId] ?? 'a game' }}</template></span
                >
              </span>
              <span class="meta num">{{ minutes(p.since) }}</span>
            </div>
          </section>
          <section v-if="rail.week.length" class="fd-sec">
            <h2 class="fd-h">Climbing this week<span class="meta">LP since Monday</span></h2>
            <div v-for="w in rail.week" :key="w.person.id" class="fd-row">
              <img class="fd-ic" :src="avatarOf(w.person)" alt="" />
              <span class="col">
                <b>{{ w.person.you ? 'You' : w.person.name }}</b>
                <span class="meta">{{ rankWords(w.rank) }}</span>
              </span>
              <b class="num" :class="w.lp > 0 ? 'up' : 'down'"
                >{{ w.lp > 0 ? '+' : '' }}{{ w.lp }} LP</b
              >
            </div>
          </section>
          <section v-if="rail.champions.length" class="fd-sec">
            <h2 class="fd-h">Your circle plays<span class="meta">This week</span></h2>
            <div v-for="c in rail.champions" :key="c.champion" class="fd-row">
              <Frame :src="champIcon(c.champion)" size="s" :alt="nameOf(c.champion)" />
              <span class="col">
                <b>{{ nameOf(c.champion) }}</b>
                <span class="meta ell">{{ c.who.map((p) => p.name).join(', ') }}</span>
              </span>
              <span class="meta num">{{ c.games }} games</span>
            </div>
          </section>
          <section v-if="rail.suggested.length" class="fd-sec">
            <h2 class="fd-h">People to follow</h2>
            <component
              :is="p.handle ? Link : 'div'"
              v-for="p in rail.suggested"
              :key="p.id"
              :href="p.handle ? `/u/${p.handle}` : undefined"
              class="fd-row"
            >
              <img class="fd-ic" :src="avatarOf(p)" alt="" />
              <span class="col">
                <b>{{ p.name }}</b>
                <span class="meta">{{ rankWords(p.rank) }}</span>
              </span>
            </component>
          </section>
        </aside>
      </div>
    </div>
  </SiteLayout>
</template>
