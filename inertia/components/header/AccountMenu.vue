<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { Link, usePage } from '@inertiajs/vue3'
import Icon from '../ui/Icon.vue'
import RankEmblem from '../ui/RankEmblem.vue'
import { profileIcon } from '../../lib/assets.js'
import { SERVER, tierColor, tierName } from '../../lib/board.js'
import { signInHref } from '../../lib/account.js'
import type { Viewer } from '../../lib/account_types.js'

/**
 * The end of the header for accounts: "Sign in" for a visitor; for a signed-in person their
 * picture, which opens their menu. First their profile as others see it (backdrop, picture, name,
 * main League account and its rank), which leads to it, with Edit beside; then what they come back
 * to (feed, Favorites, who they follow, tier lists); then the settings, the app and Sign out.
 */
const page = usePage()
const viewer = computed(() => (page.props as { viewer?: Viewer | null }).viewer ?? null)
const main = computed(() => viewer.value?.main ?? null)
/** Their picture, or their main account's icon (shown to them even when their profile hides it). */
const avatar = computed(
  () => viewer.value?.avatarUrl ?? (main.value ? profileIcon(main.value.profileIconId) : null)
)
const path = computed(() => page.url)

const open = ref(false)
const root = ref<HTMLElement>()
const button = ref<HTMLButtonElement>()

const APEX = new Set(['MASTER', 'GRANDMASTER', 'CHALLENGER'])
const rank = computed(() => {
  const m = main.value
  if (!m?.tier) return null
  return `${tierName(m.tier)}${APEX.has(m.tier) || !m.division ? '' : ` ${m.division}`}`
})
const server = computed(() =>
  main.value ? (SERVER[main.value.platform] ?? main.value.platform) : ''
)
const lp = computed(() => (main.value?.tier ? main.value.lp : null))
/** How far through their division, in percent. Master and above have none to climb through. */
const progress = computed(() =>
  lp.value === null || APEX.has(main.value!.tier!) ? null : Math.min(100, Math.max(0, lp.value))
)

const rows = computed(() => {
  const v = viewer.value
  if (!v) return []
  const own = `/u/${v.handle}`
  return [
    ...(v.feed ? [{ icon: 'news', label: 'Feed', href: '/feed', count: 0 } as const] : []),
    { icon: 'star', label: 'Favorites', href: '/account', count: v.saved },
    { icon: 'users', label: 'Following', href: `${own}/following`, count: v.following },
    { icon: 'tiers', label: 'Tier lists', href: `${own}/tier-lists`, count: v.tierLists },
  ] as const
})

function toggle() {
  open.value = !open.value
  if (open.value) nextTick(() => root.value?.querySelector<HTMLElement>('.am-card')?.focus())
}

function close(focus = false) {
  open.value = false
  if (focus) button.value?.focus()
}

function onPointerDown(event: PointerEvent) {
  if (!root.value?.contains(event.target as Node)) close()
}
function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') close(true)
}
function onFocusOut(event: FocusEvent) {
  const to = event.relatedTarget as Node | null
  if (open.value && to && !root.value?.contains(to)) close()
}

watch(open, (on) => {
  if (on) {
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKey)
  } else {
    document.removeEventListener('pointerdown', onPointerDown, true)
    document.removeEventListener('keydown', onKey)
  }
})
watch(path, () => close())
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onPointerDown, true)
  document.removeEventListener('keydown', onKey)
})
</script>

<template>
  <Link v-if="!viewer" class="btn sm hx-signin" :href="signInHref(path)" data-track="header_sign_in"
    >Sign in</Link
  >
  <div v-else ref="root" class="hx-acct" @focusout="onFocusOut">
    <button
      ref="button"
      type="button"
      class="hx-me"
      :class="{ open }"
      :aria-label="`Account, ${viewer.name}`"
      aria-haspopup="true"
      :aria-expanded="open"
      aria-controls="hx-menu-account"
      @click="toggle"
    >
      <img v-if="avatar" class="av" :src="avatar" alt="" width="34" height="34" />
      <span v-else class="av none"><Icon name="user" :size="18" /></span>
    </button>

    <div v-if="open" id="hx-menu-account" class="hx-menu dm am">
      <div class="am-top">
        <Link
          class="am-card"
          :href="`/u/${viewer.handle}`"
          :aria-label="`${viewer.name}, your profile`"
          @click="close()"
        >
          <span class="am-bd" :class="{ none: !viewer.backdropUrl }"
            ><img v-if="viewer.backdropUrl" :src="viewer.backdropUrl" alt=""
          /></span>
          <img v-if="avatar" class="am-av" :src="avatar" alt="" width="72" height="72" />
          <span v-else class="am-av none"><Icon name="user" :size="30" /></span>
          <b class="am-name ell">{{ viewer.name }}</b>
          <span class="am-handle ell">@{{ viewer.handle }}</span>
          <span v-if="main" class="am-rk">
            <RankEmblem :tier="main.tier" :size="46" />
            <span class="am-rk-t">
              <span class="am-rk-l">
                <span :style="tierColor(main.tier)">{{ rank ?? 'Unranked' }}</span>
                <span class="q">{{ server }}</span>
                <span v-if="lp !== null" class="lp num">{{ lp }} LP</span>
              </span>
              <span v-if="progress !== null" class="am-bar"
                ><i
                  :style="{
                    width: `${progress}%`,
                    background: `var(--tier-${main.tier!.toLowerCase()})`,
                  }"
              /></span>
            </span>
          </span>
        </Link>
        <Link class="btn sm am-edit" :href="`/u/${viewer.handle}/edit`" @click="close()"
          ><Icon name="pencil" :size="14" />Edit profile</Link
        >
      </div>
      <div class="am-l">
        <Link v-for="r in rows" :key="r.label" class="am-r" :href="r.href" @click="close()"
          ><Icon :name="r.icon" :size="20" />{{ r.label
          }}<span v-if="r.count" class="end num">{{ r.count }}</span></Link
        >
      </div>
      <div class="am-foot">
        <Link href="/account/settings" @click="close()"
          ><Icon name="settings" :size="15" />Settings</Link
        >
        <Link href="/account/settings#ac-apps" @click="close()"
          ><Icon name="monitor" :size="15" />{{
            viewer.apps ? 'Desktop app' : 'Connect the app'
          }}</Link
        >
        <form method="post" action="/signout">
          <button type="submit"><Icon name="logout" :size="15" />Sign out</button>
        </form>
      </div>
    </div>
  </div>
</template>
