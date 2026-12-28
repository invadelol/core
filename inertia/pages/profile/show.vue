<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { Head, Link, router } from '@inertiajs/vue3'
import SiteLayout from '../../components/SiteLayout.vue'
import Icon from '../../components/ui/Icon.vue'
import Tabs from '../../components/ui/Tabs.vue'
import EmptyState from '../../components/ui/EmptyState.vue'
import ProGames from '../../components/esports/pro/ProGames.vue'
import ProChampions from '../../components/esports/pro/ProChampions.vue'
import ProfileHead from '../../components/invade_profile/ProfileHead.vue'
import ClipCards from '../../components/invade_profile/ClipCards.vue'
import SignatureChampions from '../../components/invade_profile/SignatureChampions.vue'
import BuildList from '../../components/invade_profile/BuildList.vue'
import ShowcaseBlock from '../../components/invade_profile/ShowcaseBlock.vue'
import FriendsTab from '../../components/invade_profile/FriendsTab.vue'
import SkinsTab from '../../components/invade_profile/SkinsTab.vue'
import CustomizePanel from '../../components/invade_profile/CustomizePanel.vue'
import FavoritesPicker from '../../components/invade_profile/FavoritesPicker.vue'
import CareerList from '../../components/invade_profile/CareerList.vue'
import { useViewer } from '../../lib/account.js'
import { browserWrite } from '../../lib/browser_write.js'
import { profilePath } from '../../lib/format.js'
import {
  copySettings,
  filled,
  moveShowcase,
  overviewLayout,
  previewHead,
  previewOverview,
  switchShowcase,
} from '../../lib/profile_view.js'
import type { ClipCard, FriendCard, ProfileBuild } from '../../lib/profile_types.js'
import type { ProfileSkinsData, SkinCard } from '../../lib/skin_types.js'
import type {
  CustomizeData,
  OverviewData,
  ProfileHead as ProfileHeadData,
  ProfileSettings,
  ProfileTab,
  ShowcaseKey,
} from '../../lib/invade_profile.js'
import type {
  ChampionNames,
  ProBuild,
  ProGame,
  StoredGame,
} from '../../components/esports/pro/types.js'
import '../../css/skins.css'
import '../../css/esports.css'
import '../../css/pro_page.css'
import '../../css/invade-profile.css'

/**
 * `/u/<handle>`: an Invade profile. The head (who they are, their League accounts) on every tab;
 * the Overview's showcases in the owner's order, the first one leading; Clips, Skins, Builds, Friends; a verified pro's
 * solo queue, champions and career. The owner edits it in place: the page is the preview, and
 * nothing is saved before Save.
 */
const props = defineProps<{
  head: ProfileHeadData
  tab: ProfileTab
  tabs: ProfileTab[]
  overview: OverviewData | null
  clips: { pinned: ClipCard | null; clips: ClipCard[] } | null
  skins: ProfileSkinsData | null
  builds: ProfileBuild[] | null
  friends: { friends: FriendCard[]; playingNow: FriendCard[] } | null
  pro: {
    slug: string
    games: ProGame[]
    stored: StoredGame[]
    builds: ProBuild[]
    record: { games: number; wins: number; kills: number; deaths: number; assists: number }
    teams: {
      team: { id: string; slug: string; name: string }
      league: { slug: string; code: string } | null
      current: boolean
      joinedAt: string | null
      leftAt: string | null
    }[]
    names: ChampionNames
  } | null
  customize: CustomizeData | null
  names: Record<number, string>
}>()

const { viewer } = useViewer()

/* ── Edit profile ──────────────────────────────────────────────── */
const editing = ref(false)
const draft = ref<ProfileSettings | null>(null)
const saving = ref(false)
const error = ref('')
const panel = ref<InstanceType<typeof CustomizePanel> | null>(null)
/** The favourite four picked while editing: their cards, for the preview. */
const draftFavorites = ref<SkinCard[] | null>(null)

const dirty = computed(
  () =>
    editing.value &&
    draft.value !== null &&
    props.customize !== null &&
    JSON.stringify(draft.value) !== JSON.stringify(copySettings(props.customize.settings))
)

function startEditing() {
  if (!props.customize || editing.value) return
  // The preview is the Overview's: from another tab, it opens there.
  if (props.tab !== 'overview') return router.visit(`/u/${props.head.handle}?edit=1`)
  draft.value = copySettings(props.customize.settings)
  draftFavorites.value = null
  error.value = ''
  editing.value = true
}
function stop() {
  editing.value = false
  draft.value = null
  draftFavorites.value = null
  error.value = ''
}
async function save(settings: ProfileSettings) {
  saving.value = true
  error.value = ''
  try {
    await browserWrite('PUT', '/api/profile', settings)
    // The draft stays on screen until the saved page is here: no flash of the old one.
    await new Promise<void>((done) => router.reload({ onFinish: () => done() }))
    stop()
  } catch (failure) {
    error.value = (failure as Error).message
  } finally {
    saving.value = false
  }
}

/* Unsaved changes hold the page: the panel's bar says so, and only Save or Cancel leaves. */
let release: (() => void) | undefined
const beforeUnload = (event: BeforeUnloadEvent) => {
  if (dirty.value) event.preventDefault()
}
onMounted(() => {
  // `?edit=1` (the app's Edit profile through `/edit`, or this button on another tab) opens the editor.
  const url = new URL(location.href)
  if (url.searchParams.has('edit')) {
    url.searchParams.delete('edit')
    router.replace({
      url: url.pathname + url.search,
      preserveState: true,
      preserveScroll: true,
    })
    startEditing()
  }
  release = router.on('before', (event) => {
    if (!dirty.value || saving.value || event.detail.visit.method !== 'get') return
    if (event.detail.visit.prefetch) return
    event.preventDefault()
    panel.value?.nudge()
  })
  window.addEventListener('beforeunload', beforeUnload)
})
onBeforeUnmount(() => {
  release?.()
  window.removeEventListener('beforeunload', beforeUnload)
})

const head = computed(() =>
  editing.value && draft.value && props.customize
    ? previewHead(props.head, draft.value, props.customize)
    : props.head
)

/* ── Tabs ──────────────────────────────────────────────────────── */
const LABELS: Record<ProfileTab, string> = {
  overview: 'Overview',
  clips: 'Clips',
  skins: 'Skins',
  builds: 'Builds',
  friends: 'Friends',
  solo: 'Solo queue',
  champions: 'Champions',
  career: 'Career',
}
const tabItems = computed(() => [
  ...props.tabs.map((key) => {
    const counts: Partial<Record<ProfileTab, number>> = {
      ...props.head.counts,
      solo: props.pro?.games.length,
      champions: props.pro?.builds.length,
      career: props.pro?.teams.length,
    }
    return {
      key,
      label: LABELS[key],
      href: `/u/${props.head.handle}${key === 'overview' ? '' : `/${key}`}`,
      count: key === 'overview' ? null : (counts[key] ?? null),
    }
  }),
  // A page of its own: the owner makes and finds their lists there.
  ...(props.head.owner || props.head.counts.tierLists
    ? [
        {
          key: 'tier-lists',
          label: 'Tier lists',
          href: `/u/${props.head.handle}/tier-lists`,
          count: props.head.counts.tierLists,
        },
      ]
    : []),
])

/* ── Overview ──────────────────────────────────────────────────── */
const overview = computed<OverviewData | null>(() => {
  if (!props.overview || !editing.value || !draft.value || !props.customize) return props.overview
  const shown = previewOverview(props.overview, draft.value, props.customize, props.names)
  if (!draftFavorites.value) return shown
  return { ...shown, favorites: draftFavorites.value.map((s) => ({ ...s, rating: null })) }
})
const shown = computed<ShowcaseKey[]>(() => {
  const o = overview.value
  return o ? o.showcases.filter((key) => filled(key, o, o.showcases)) : []
})
const layout = computed(() => overviewLayout(shown.value))
const columns = computed(() => [layout.value.wide, layout.value.narrow].filter((c) => c.length))

function setShowcases(
  change: (list: ProfileSettings['showcases']) => ProfileSettings['showcases']
) {
  if (draft.value) draft.value = { ...draft.value, showcases: change(draft.value.showcases) }
}
const putFirst = (key: ShowcaseKey) => {
  setShowcases((list) => moveShowcase(list, key, 0))
  void show(key)
}
const takeOff = (key: ShowcaseKey) => setShowcases((list) => switchShowcase(list, key, false))
/** Brings what was just changed into view: a showcase, or the head of the page. */
async function show(key: ShowcaseKey | 'head') {
  await nextTick()
  const block = document.getElementById(key === 'head' ? 'pf-head' : `pf-s-${key}`)
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  block?.scrollIntoView({ block: 'start', behavior: still ? 'auto' : 'smooth' })
}
const mainPlate = computed(() => props.head.plates.find((p) => p.main) ?? null)
const mainPath = computed(() =>
  mainPlate.value ? profilePath(mainPlate.value.gameName, mainPlate.value.tagLine) : null
)

/* ── Favourite four ────────────────────────────────────────────── */
const picking = ref(false)
async function saveFavorites(ids: number[], skins: SkinCard[]) {
  if (!props.customize) return
  if (editing.value && draft.value) {
    draft.value = { ...draft.value, favorites: ids }
    draftFavorites.value = skins
    picking.value = false
    void show('favorites')
    return
  }
  await save({ ...props.customize.settings, favorites: ids })
  if (!error.value) picking.value = false
}
const currentFavorites = computed<SkinCard[]>(
  () => draftFavorites.value ?? props.skins?.favorites ?? props.overview?.favorites ?? []
)
</script>

<template>
  <Head :title="`${head.name} (@${head.handle})`" />
  <SiteLayout>
    <div class="pf" :class="{ editing }" :data-accent="head.accent">
      <div class="pf-stage">
        <div class="wrap pf-wrap">
          <ProfileHead
            :head="head"
            :editing="editing"
            :names="names"
            @edit="startEditing"
            @backdrop="panel?.open('look')"
          />
          <div class="pf-tabs">
            <Tabs :items="tabItems" :active="tab" label="Profile" preserve-scroll />
          </div>

          <!-- Overview: what the owner puts forward. Their first choice across the page, the
               others in their order in two columns. -->
          <template v-if="tab === 'overview' && !head.pro && overview">
            <div v-if="shown.length" class="pf-over">
              <ShowcaseBlock
                v-if="layout.lead"
                :key="layout.lead"
                :showcase="layout.lead"
                size="lead"
                :head="head"
                :overview="overview"
                :names="names"
                :main-path="mainPath"
                :editing="editing"
                first
                @off="takeOff(layout.lead)"
              />
              <div v-if="columns.length" class="pf-grid" :class="{ single: columns.length === 1 }">
                <div v-for="(column, c) in columns" :key="c" class="pf-col">
                  <ShowcaseBlock
                    v-for="key in column"
                    :key="key"
                    :showcase="key"
                    :size="c === 0 ? 'wide' : 'narrow'"
                    :head="head"
                    :overview="overview"
                    :names="names"
                    :main-path="mainPath"
                    :editing="editing"
                    :first="key === shown[0]"
                    :style="{ order: shown.indexOf(key) }"
                    @front="putFirst(key)"
                    @off="takeOff(key)"
                  />
                </div>
              </div>
            </div>
            <EmptyState
              v-else
              :title="
                editing
                  ? 'Nothing on your profile yet'
                  : head.owner
                    ? 'This is your profile'
                    : `${head.name} just got here`
              "
              :line="
                editing
                  ? 'Add something from the panel.'
                  : head.owner
                    ? 'Pick your favourite champion, or play a game with the Invade app open.'
                    : 'Their games and clips show up here.'
              "
              icon="user"
            >
              <button v-if="head.owner && !editing" type="button" class="btn" @click="startEditing">
                <Icon name="pencil" />Edit profile
              </button>
            </EmptyState>
          </template>

          <!-- A verified pro: their solo queue, champions and career, from the pro data. -->
          <template v-if="pro && (tab === 'overview' || tab === 'solo')">
            <div class="pf-grid" :class="{ single: tab === 'solo' }">
              <section class="pf-sec">
                <ProGames
                  :games="pro.games"
                  :stored="pro.stored"
                  :names="pro.names"
                  :slug="pro.slug"
                  :limit="tab === 'overview' ? 8 : undefined"
                  :items="tab === 'solo'"
                  :faces="tab === 'solo' ? 6 : 0"
                />
              </section>
              <div v-if="tab === 'overview'" class="pf-col">
                <section v-if="pro.builds.length" class="pf-sec">
                  <div class="pf-hr">
                    <h2 class="pf-h">Champions, 30 days</h2>
                    <Link class="meta" :href="`/u/${head.handle}/champions`"
                      >All {{ pro.builds.length }}</Link
                    >
                  </div>
                  <SignatureChampions
                    :champions="
                      pro.builds.slice(0, 3).map((b) => ({
                        championId: b.champion,
                        name: pro!.names[b.champion]?.[0] ?? '',
                        games: b.games,
                        wins: b.wins,
                      }))
                    "
                    :puuid-path="null"
                  />
                </section>
                <section v-if="pro.teams.length" class="pf-sec">
                  <h2 class="pf-h">Career</h2>
                  <CareerList :teams="pro.teams" />
                </section>
              </div>
            </div>
          </template>
          <ProChampions
            v-if="pro && tab === 'champions'"
            :builds="pro.builds"
            :names="pro.names"
            :pro="head.name"
            :base="`/u/${head.handle}`"
          />
          <section v-if="pro && tab === 'career'" class="pf-sec" style="max-width: 640px">
            <CareerList :teams="pro.teams" />
          </section>

          <!-- Clips -->
          <template v-if="tab === 'clips' && clips">
            <section v-if="clips.pinned || clips.clips.length" class="pf-col">
              <div v-if="clips.pinned" class="pf-sec" style="max-width: 780px">
                <h2 class="pf-h">Pinned clip</h2>
                <ClipCards :clips="[clips.pinned]" :names="names" pinned />
              </div>
              <div class="pf-sec">
                <div class="pf-hr">
                  <h2 class="pf-h">
                    Clips<span class="n"
                      >One clip per game, picked by {{ head.owner ? 'you' : head.name }}</span
                    >
                  </h2>
                </div>
                <ClipCards :clips="clips.clips" :names="names" detailed />
              </div>
            </section>
            <EmptyState
              v-else
              title="No clips yet"
              :line="
                head.owner
                  ? 'Post a moment from the Invade app after a game: it shows up here.'
                  : `${head.name} has not posted a clip yet.`
              "
              icon="film"
            />
          </template>

          <!-- Skins -->
          <SkinsTab
            v-if="tab === 'skins' && skins"
            :skins="skins"
            :owner="head.owner"
            :signed-in="Boolean(viewer)"
            @change="picking = true"
          />

          <!-- Builds -->
          <template v-if="tab === 'builds' && builds">
            <section v-if="builds.length" class="pf-sec">
              <div class="pf-hr">
                <h2 class="pf-h">
                  {{ head.owner ? 'Your builds' : 'Builds'
                  }}<span class="n num">{{ builds.length }}</span>
                </h2>
              </div>
              <BuildList :builds="builds" :names="names" />
            </section>
            <EmptyState
              v-else
              title="No builds yet"
              :line="
                head.owner
                  ? 'Builds you make and share in the Invade app show up here.'
                  : `${head.name} has not shared a build yet.`
              "
              icon="route"
            />
          </template>

          <!-- Friends -->
          <FriendsTab
            v-if="tab === 'friends' && friends"
            :friends="friends.friends"
            :playing-now="friends.playingNow"
            :names="names"
            :owner="head.owner"
          />
        </div>

        <CustomizePanel
          v-if="editing && draft && customize && overview"
          ref="panel"
          v-model="draft"
          :customize="customize"
          :overview="overview"
          :names="names"
          :premium="head.premium"
          :dirty="dirty"
          :saving="saving"
          :error="error"
          @save="save(draft)"
          @cancel="stop"
          @show="show"
          @skins="picking = true"
        />
      </div>
    </div>
    <FavoritesPicker
      v-if="picking && customize"
      :current="currentFavorites"
      :saving="saving"
      :error="error"
      :action="editing ? 'Done' : 'Save'"
      @save="saveFavorites"
      @close="picking = false"
    />
  </SiteLayout>
</template>
