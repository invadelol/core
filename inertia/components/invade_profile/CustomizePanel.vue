<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import Icon from '../ui/Icon.vue'
import Segmented from '../ui/Segmented.vue'
import ShowcaseList from './ShowcaseList.vue'
import { posterUrl } from '../../lib/skins.js'
import { fold } from '../../lib/profile_view.js'
import {
  ACCENTS,
  ACCENT_NAMES,
  FREE_ACCENT,
  LINK_KINDS,
  LINK_NAMES,
  PROFILE_LIMITS,
  type Accent,
  type AvatarSource,
  type CustomizeData,
  type LinkKind,
  type OverviewData,
  type ProfileSettings,
  type ShowcaseKey,
} from '../../lib/invade_profile.js'

/**
 * Edit profile, beside the live page (under it on a phone): what the profile puts forward and in
 * which order, its look (backdrop, avatar, accent), and what it says (bio, links). Every change
 * shows on the page at once; nothing is saved until Save, and the bar at the foot says whether
 * something waits. Choices beyond the free ones are marked Invade+ and open only with it.
 */
const props = defineProps<{
  customize: CustomizeData
  overview: OverviewData
  names: Record<number, string>
  premium: boolean
  dirty: boolean
  saving: boolean
  error: string
}>()
const draft = defineModel<ProfileSettings>({ required: true })
const emit = defineEmits<{
  save: []
  cancel: []
  /** Something of the page changed: bring it into view. */
  show: [what: ShowcaseKey | 'head']
  skins: []
}>()

const TABS = [
  { key: 'front', label: 'Put forward' },
  { key: 'look', label: 'Look' },
  { key: 'about', label: 'About' },
] as const
type Tab = (typeof TABS)[number]['key']
const tab = ref<Tab>('front')
const tabButtons = ref<HTMLButtonElement[]>([])
function pick(next: Tab) {
  tab.value = next
  if (next !== 'front') emit('show', 'head')
}
/** Arrow keys go from tab to tab, as in any tab list. */
function tabKey(event: KeyboardEvent, index: number) {
  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
  if (!step) return
  event.preventDefault()
  const to = (index + step + TABS.length) % TABS.length
  pick(TABS[to].key)
  tabButtons.value[to]?.focus()
}

const SWATCHES: Record<Accent, string> = {
  violet: 'var(--v500)',
  rose: '#ff7ab0',
  gold: '#e9c46a',
  teal: '#2fd3c0',
  ice: '#8fb7ff',
  white: '#f1eff8',
}
const avatarOptions = [
  { value: 'backdrop' as AvatarSource, label: 'From the backdrop' },
  { value: 'icon' as AvatarSource, label: 'League icon' },
]

function set<K extends keyof ProfileSettings>(key: K, value: ProfileSettings[K]) {
  draft.value = { ...draft.value, [key]: value }
}
const avatar = computed({
  get: () => draft.value.avatar,
  set: (value: AvatarSource) => set('avatar', value),
})
const showcases = computed({
  get: () => draft.value.showcases,
  set: (value) => set('showcases', value),
})

/* Links: one field per network, empty to leave it out. */
const handleOf = (kind: LinkKind) => draft.value.links.find((l) => l.kind === kind)?.handle ?? ''
function setLink(kind: LinkKind, handle: string) {
  const others = draft.value.links.filter((l) => l.kind !== kind)
  set('links', handle.trim() ? [...others, { kind, handle: handle.trim() }] : others)
}

/*
 * Backdrop search: skin, champion or skin line, accents, case and punctuation ignored ("kda" finds
 * K/DA, "nunu" finds Nunu & Willump). The picked one stays first, as the server orders them.
 */
const keys = computed(
  () =>
    new Map(
      props.customize.backdrops.map((b) => [
        b.id,
        fold([b.name, b.championName, ...b.lines].join(' ')),
      ])
    )
)
const query = ref('')
const shown = computed(() => {
  const words = query.value.split(/\s+/).map(fold).filter(Boolean)
  if (!words.length) return props.customize.backdrops
  return props.customize.backdrops.filter((b) =>
    words.every((w) => keys.value.get(b.id)!.includes(w))
  )
})
const searching = computed(() => query.value.trim() !== '')

/** The bar answers a try to leave with changes waiting. */
const nudged = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
const saveButton = ref<HTMLButtonElement | null>(null)
const root = ref<HTMLElement | null>(null)
onMounted(() => root.value?.focus({ preventScroll: true }))
onBeforeUnmount(() => clearTimeout(timer))
defineExpose({
  async open(next: Tab) {
    tab.value = next
    await nextTick()
    root.value?.querySelector<HTMLElement>('.pf-edit-b input, .pf-edit-b button')?.focus()
  },
  nudge() {
    nudged.value = true
    saveButton.value?.focus()
    clearTimeout(timer)
    timer = setTimeout(() => (nudged.value = false), 4000)
  },
})
</script>

<template>
  <aside ref="root" class="pf-edit" tabindex="-1" aria-labelledby="pf-edit-title">
    <div class="pf-edit-h">
      <h2 id="pf-edit-title">Edit profile</h2>
      <div class="tabs" role="tablist" aria-label="Edit profile">
        <button
          v-for="(t, i) in TABS"
          :id="`pf-et-${t.key}`"
          :key="t.key"
          ref="tabButtons"
          type="button"
          role="tab"
          :class="{ on: tab === t.key }"
          :aria-selected="tab === t.key"
          aria-controls="pf-edit-b"
          :tabindex="tab === t.key ? 0 : -1"
          @click="pick(t.key)"
          @keydown="tabKey($event, i)"
        >
          {{ t.label }}
        </button>
      </div>
    </div>

    <div id="pf-edit-b" class="pf-edit-b" role="tabpanel" :aria-labelledby="`pf-et-${tab}`">
      <ShowcaseList
        v-if="tab === 'front'"
        v-model="showcases"
        :customize="customize"
        :overview="overview"
        :names="names"
        :premium="premium"
        @show="emit('show', $event)"
        @skins="emit('skins')"
      />

      <template v-else-if="tab === 'look'">
        <section class="pf-es" aria-labelledby="pf-bd-label">
          <div class="pf-el">
            <b id="pf-bd-label">Backdrop</b>
            <span v-if="customize.backdrops.length" class="meta num" aria-live="polite">{{
              searching
                ? `${shown.length} of your ${customize.backdrops.length} skins`
                : `From your ${customize.backdrops.length} skins`
            }}</span>
          </div>
          <label v-if="customize.backdrops.length > 12" class="skn-search pf-bd-find">
            <Icon name="search" />
            <span class="skn-vh">Search your skins</span>
            <input
              v-model="query"
              type="search"
              placeholder="Search a skin or a champion"
              maxlength="60"
              autocomplete="off"
              spellcheck="false"
              @keydown.esc.stop="query = ''"
            />
          </label>
          <div v-if="!searching || shown.length" class="pf-bds">
            <button
              v-if="customize.fallbackChampion && !searching"
              type="button"
              class="pf-bdo"
              :aria-pressed="draft.backdrop === null"
              aria-label="Your main champion"
              @click="set('backdrop', null)"
            >
              <img
                :src="posterUrl({ championId: customize.fallbackChampion, num: 0 })"
                alt=""
                loading="lazy"
              />
            </button>
            <button
              v-for="b in shown"
              :key="b.id"
              type="button"
              class="pf-bdo"
              :aria-pressed="draft.backdrop === b.id"
              :aria-label="b.name"
              @click="set('backdrop', b.id)"
            >
              <img :src="posterUrl(b)" alt="" loading="lazy" :title="b.name" />
            </button>
          </div>
          <p v-if="searching && !shown.length" class="pf-note">
            None of your skins matches “{{ query.trim() }}”.
          </p>
          <p v-if="!customize.backdrops.length" class="pf-note">
            The skins you own come from the Invade app, once it read your League client.
          </p>
        </section>

        <section class="pf-es" aria-labelledby="pf-av-label">
          <div class="pf-el"><b id="pf-av-label">Avatar</b></div>
          <Segmented v-model="avatar" class="pf-seg" :options="avatarOptions" label="Avatar" />
          <div class="pf-el">
            <span class="meta">Frame in your accent</span>
            <span class="row" style="gap: 10px; align-items: center">
              <span class="pf-plus">Invade+</span>
              <button
                type="button"
                role="switch"
                class="switch"
                :class="{ on: draft.frame }"
                :aria-checked="draft.frame"
                aria-label="Avatar frame, Invade+"
                :disabled="!premium"
                @click="set('frame', !draft.frame)"
              />
            </span>
          </div>
        </section>

        <fieldset class="pf-es">
          <div class="pf-el">
            <legend>Accent</legend>
            <span class="pf-plus">Invade+</span>
          </div>
          <div class="pf-sws" role="radiogroup" aria-label="Accent">
            <button
              v-for="a in ACCENTS"
              :key="a"
              type="button"
              role="radio"
              class="pf-sw"
              :style="{ '--sw': SWATCHES[a] }"
              :aria-checked="draft.accent === a"
              :aria-label="`${ACCENT_NAMES[a]}${a === FREE_ACCENT ? '' : ', Invade+'}`"
              :disabled="a !== FREE_ACCENT && !premium"
              @click="set('accent', a)"
            />
          </div>
        </fieldset>
      </template>

      <template v-else>
        <label class="pf-in">
          <span class="pf-el"
            ><b>Bio</b
            ><span class="meta num">{{ draft.bio.length }} / {{ PROFILE_LIMITS.bio }}</span></span
          >
          <textarea
            rows="4"
            :maxlength="PROFILE_LIMITS.bio"
            :value="draft.bio"
            @input="set('bio', ($event.target as HTMLTextAreaElement).value)"
          />
        </label>
        <section class="pf-es" aria-labelledby="pf-ln-label">
          <div class="pf-el"><b id="pf-ln-label">Links</b></div>
          <div class="pf-links">
            <label v-for="k in LINK_KINDS" :key="k" class="pf-in">
              <span class="meta">{{ LINK_NAMES[k] }}</span>
              <input
                :value="handleOf(k)"
                maxlength="40"
                autocomplete="off"
                autocapitalize="off"
                spellcheck="false"
                :placeholder="k === 'youtube' ? '@channel' : 'name'"
                @input="setLink(k, ($event.target as HTMLInputElement).value)"
              />
            </label>
          </div>
        </section>
      </template>
    </div>

    <div class="pf-edit-f">
      <span v-if="error" class="pf-err" role="alert">{{ error }}</span>
      <span v-else-if="nudged" class="pf-say" role="alert">Save or cancel your changes first.</span>
      <span v-else class="pf-say quiet">{{ dirty ? 'Not saved yet' : '' }}</span>
      <button type="button" class="btn" @click="emit('cancel')">
        {{ dirty ? 'Cancel' : 'Close' }}
      </button>
      <button
        ref="saveButton"
        type="button"
        class="btn pri"
        :disabled="saving || !dirty"
        @click="emit('save')"
      >
        {{ saving ? 'Saving' : 'Save' }}
      </button>
    </div>
  </aside>
</template>
