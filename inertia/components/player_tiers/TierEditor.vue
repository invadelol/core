<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, triggerRef } from 'vue'
import { Link, router } from '@inertiajs/vue3'
import Icon from '../ui/Icon.vue'
import Select from '../ui/Select.vue'
import ShareSheet from './ShareSheet.vue'
import TierMenu, { type TierMenuItem } from './TierMenu.vue'
import TierPicker from './TierPicker.vue'
import { ROLES, champIconUrl, type Lane } from '../../lib/champions.js'
import { tierApi, tierTransport } from '../../lib/player_tier_api.js'
import {
  PLAYER_TIER_LIMITS as LIMITS,
  TIER_VISIBILITY_WORDS,
  canPin,
  type PickerChampion,
  type PlayerTierList,
  type TierAuthor,
} from '../../lib/player_tiers.js'
import {
  addRow,
  boardOf,
  cleanName,
  contentOf,
  isEmpty,
  locate,
  moveRow,
  newBoard,
  place,
  removeRow,
  renameRow,
  startOf,
  startWith,
  step,
  takeOut,
  type Board,
  type BoardRow,
} from '../../lib/tier_board.js'
import { neighbour, tierDrag, type DragState } from '../../lib/tier_drag.js'
import { TierSaver } from '../../lib/tier_saver.js'

/**
 * The editor of a player's own tier list: the board, the picker, and the list saving itself while
 * it is edited. A new list reaches the account with its first champion. Everything a drag does is
 * also a tap and a menu, and a key.
 */
const props = defineProps<{
  list: PlayerTierList | null
  author: TierAuthor
  champions: PickerChampion[]
  played: number[]
  userId: string
}>()
const emit = defineEmits<{ preview: [list: PlayerTierList] }>()

const names = computed(() => new Map(props.champions.map((c) => [c.id, c.name])))
const nameOf = (id: number) => names.value.get(id) || `Champion ${id}`

/* ── The board, its steps back, and its saves ──────────────────── */
const board = shallowRef<Board>(props.list ? boardOf(props.list) : newBoard())
const past = shallowRef<Board[]>([])
const active = ref(board.value.rows[0].key)
const used = computed(() => new Set(board.value.rows.flatMap((r) => r.champions)))
const empty = computed(() => isEmpty(board.value))

const saver = shallowRef(
  new TierSaver({
    userId: props.userId,
    list: props.list,
    transport: tierTransport,
    store: typeof localStorage === 'undefined' ? null : localStorage,
    newKey: () => crypto.randomUUID(),
    changed: () => triggerRef(saver),
  })
)
const saved = computed(() => saver.value.list)
const word = computed(() => {
  const s = saver.value
  if (s.state === 'saving') return 'Saving'
  if (s.state === 'waiting') return 'Not saved yet, trying again'
  if (s.state === 'refused' || s.state === 'conflict') return 'Not saved'
  return s.list ? 'Saved' : ''
})

function send() {
  // A new list with nothing in it is not worth keeping.
  if (saver.value.list || saver.value.pending || !empty.value) {
    const wasNew = !saver.value.list
    saver.value.change(contentOf(board.value))
    // The first champion: the list gets its address without waiting for more.
    if (wasNew) void saver.value.flush().then(settleAddress)
  }
}
function settleAddress() {
  const list = saver.value.list
  if (!list || props.list) return
  router.replace({
    url: new URL(list.url).pathname,
    props: (page) => ({ ...page, list }),
    preserveState: true,
    preserveScroll: true,
  })
}
function apply(next: Board, say = '') {
  if (next === board.value) return false
  past.value = [...past.value.slice(-49), board.value]
  board.value = next
  if (!next.rows.some((r) => r.key === active.value)) active.value = next.rows[0].key
  if (say) announce(say)
  send()
  return true
}
function undo() {
  const before = past.value.at(-1)
  if (!before) return
  past.value = past.value.slice(0, -1)
  board.value = before
  if (!before.rows.some((r) => r.key === active.value)) active.value = before.rows[0].key
  announce('Undone')
  send()
}
/** Shows another version of the list (the account's), nothing to undo. */
function show(list: PlayerTierList) {
  board.value = boardOf(list)
  past.value = []
  active.value = board.value.rows[0].key
}

const spoken = ref('')
const announce = (text: string) => {
  spoken.value = ''
  void nextTick(() => (spoken.value = text))
}
function sayPlace(champion: number, next = board.value) {
  const at = locate(next, champion)
  return at
    ? `${nameOf(champion)}: ${at.row.name}, ${at.index + 1} of ${at.row.champions.length}`
    : `${nameOf(champion)} taken out`
}

/* ── Champions ─────────────────────────────────────────────────── */
const root = ref<HTMLElement | null>(null)
const tile = (champion: number) =>
  root.value?.querySelector<HTMLElement>(`[data-tier-row] [data-champion="${champion}"]`) ?? null
async function focusTile(champion: number) {
  await nextTick()
  const el = tile(champion)
  el?.focus()
  el?.scrollIntoView({ block: 'nearest' })
}

function put(champion: number, row: number, index?: number) {
  const next = place(board.value, champion, row, index)
  return apply(next, sayPlace(champion, next))
}
function out(champion: number) {
  apply(takeOut(board.value, champion), `${nameOf(champion)} taken out`)
}
const DIRECTIONS = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
} as const
const focused = ref<number | null>(null)
/** The one stop of the Tab key on the board: the arrows move from there. */
const stop = computed(() =>
  focused.value !== null && used.value.has(focused.value)
    ? focused.value
    : (board.value.rows.find((r) => r.champions.length)?.champions[0] ?? null)
)
function onTile(event: KeyboardEvent, champion: number) {
  if (event.metaKey || event.ctrlKey || event.altKey) return
  const row = /^[1-9]$/.test(event.key) ? board.value.rows[Number(event.key) - 1] : undefined
  if (row) put(champion, row.key)
  else if (event.key === 'Delete' || event.key === 'Backspace') {
    const all = [...root.value!.querySelectorAll<HTMLElement>('[data-tier-row] [data-champion]')]
    const i = all.findIndex((el) => el.dataset.champion === String(champion))
    const near = all[i + 1] ?? all[i - 1]
    out(champion)
    if (near) void focusTile(Number(near.dataset.champion))
  } else if (event.key in DIRECTIONS && event.shiftKey) {
    const next = step(board.value, champion, DIRECTIONS[event.key as keyof typeof DIRECTIONS])
    apply(next, sayPlace(champion, next))
  } else {
    const all = [...root.value!.querySelectorAll<HTMLElement>('[data-tier-row] [data-champion]')]
    const to = neighbour(all, event.currentTarget as HTMLElement, event.key)
    if (!to) return
    event.preventDefault()
    to.focus()
    return
  }
  event.preventDefault()
  if (used.value.has(champion)) void focusTile(champion)
}

/* ── The menus of a champion and of a row ──────────────────────── */
const menu = shallowRef<{
  anchor: HTMLElement
  title: string
  items: TierMenuItem[]
  champion: number | null
} | null>(null)
function closeMenu(refocus: boolean) {
  const last = menu.value
  menu.value = null
  if (refocus) last?.anchor.focus({ preventScroll: true })
}
function championMenu(champion: number) {
  const at = locate(board.value, champion)
  const anchor = tile(champion)
  if (!at || !anchor) return
  menu.value = {
    anchor,
    title: nameOf(champion),
    champion,
    items: [
      ...board.value.rows.map((r, i) => ({
        key: `row${r.key}`,
        label: r.name,
        keys: i < 9 ? String(i + 1) : undefined,
        current: r.key === at.row.key,
        run: () => {
          put(champion, r.key)
          void focusTile(champion)
        },
      })),
      ...(at.index > 0
        ? [{ key: 'left', label: 'Move earlier', apart: true, keys: '⇧ ←', run: move('left') }]
        : []),
      ...(at.index < at.row.champions.length - 1
        ? [
            {
              key: 'right',
              label: 'Move later',
              apart: at.index === 0,
              keys: '⇧ →',
              run: move('right'),
            },
          ]
        : []),
      { key: 'out', label: 'Take out', apart: true, keys: 'Del', run: () => out(champion) },
    ],
  }
  function move(to: 'left' | 'right') {
    return () => {
      const next = step(board.value, champion, to)
      apply(next, sayPlace(champion, next))
      void focusTile(champion)
    }
  }
}
function rowMenu(event: MouseEvent, row: BoardRow) {
  const i = board.value.rows.indexOf(row)
  const items: TierMenuItem[] = []
  if (i > 0) {
    items.push({ key: 'up', label: 'Move up', run: () => apply(moveRow(board.value, row.key, -1)) })
  }
  if (i < board.value.rows.length - 1) {
    items.push({
      key: 'down',
      label: 'Move down',
      run: () => apply(moveRow(board.value, row.key, 1)),
    })
  }
  if (board.value.rows.length < LIMITS.rows) {
    items.push({ key: 'add', label: 'Add a row below', run: () => addAfter(row.key) })
  }
  if (board.value.rows.length > 1) {
    items.push({
      key: 'delete',
      label: 'Delete the row',
      apart: true,
      danger: true,
      run: () => apply(removeRow(board.value, row.key), `${row.name} deleted`),
    })
  }
  menu.value = {
    anchor: event.currentTarget as HTMLElement,
    title: row.name,
    items,
    champion: null,
  }
}
async function addAfter(key: number | null) {
  const [next, made] = addRow(board.value, key, 'New row')
  if (made === null) return
  apply(next)
  active.value = made
  await nextTick()
  const input = root.value?.querySelector<HTMLInputElement>(`[data-tier-row="${made}"] .ptl-rname`)
  input?.focus()
  input?.select()
}

/* ── Names: kept on leaving the box, an emptied one goes back ──── */
function rename(event: Event, row: BoardRow) {
  const input = event.target as HTMLInputElement
  apply(renameRow(board.value, row.key, input.value))
  input.value = board.value.rows.find((r) => r.key === row.key)?.name ?? row.name
}
function renameList(event: Event) {
  const input = event.target as HTMLInputElement
  const name = cleanName(input.value, LIMITS.name)
  if (name && name !== board.value.name) apply({ ...board.value, name })
  input.value = board.value.name
}
const leave = (event: Event) => (event.target as HTMLElement).blur()

const LANES = [
  { value: '', label: 'Every role' },
  ...ROLES.map((r) => ({ value: r.lane as string, label: r.label })),
]
const filter = ref<Lane | null>(board.value.role)
function setRole(value: string | number) {
  const role = (value || null) as Lane | null
  filter.value = role
  if (role !== board.value.role) apply({ ...board.value, role })
}

/* ── Dragging ──────────────────────────────────────────────────── */
const drag = shallowRef<DragState | null>(null)
const dragging = tierDrag({
  change: (state) => {
    drag.value = state
    if (state) menu.value = null
  },
  drop: (champion, spot) => (spot === 'out' ? out(champion) : put(champion, spot.row, spot.index)),
})
/**
 * The line where the champion would land in a row: before one of its portraits, or after its
 * last. The portrait held stays where it was, dimmed, so nothing jumps under the pointer.
 */
function landing(row: BoardRow): { before?: number; after?: number } | null {
  const d = drag.value
  if (!d?.spot || d.spot === 'out' || d.spot.row !== row.key) return null
  const others = row.champions.filter((id) => id !== d.champion)
  const before = others[d.spot.index]
  return before === undefined ? { after: others.at(-1) } : { before }
}

/* ── Sharing, pinning, deleting ────────────────────────────────── */
const sheet = ref<'share' | 'pin' | null>(null)
const problem = ref('')
const more = ref(false)
const asking = ref(false)
async function onAccount() {
  problem.value = ''
  more.value = false
  await saver.value.flush()
  settleAddress()
  if (!saver.value.list) problem.value = 'The list is not saved yet. Try again in a moment.'
  return saver.value.list
}
async function share() {
  if (await onAccount()) sheet.value = 'share'
}
async function pin() {
  const list = await onAccount()
  if (!list) return
  if (!list.pinned && !canPin(list.visibility)) {
    sheet.value = 'pin'
    return
  }
  try {
    saver.value.settle(await (list.pinned ? tierApi.unpin(list.id) : tierApi.pin(list.id)))
    announce(list.pinned ? 'Off your profile' : 'Pinned to your profile')
  } catch (error) {
    problem.value = (error as Error).message
  }
}
async function remove() {
  const list = saver.value.list
  if (!list) return
  try {
    await tierApi.remove(list.id)
    saver.value.end(true)
    router.visit(`/u/${props.author.handle}/tier-lists`)
  } catch (error) {
    problem.value = (error as Error).message
  }
}
async function preview() {
  const list = await onAccount()
  if (list) emit('preview', { ...list, ...contentOf(board.value) })
}

/* ── Life of the page ──────────────────────────────────────────── */
function onWindowKey(event: KeyboardEvent) {
  if (event.key !== 'z' || !(event.metaKey || event.ctrlKey) || event.shiftKey) return
  if ((event.target as HTMLElement).closest?.('input, textarea')) return
  event.preventDefault()
  undo()
}
function onVisible() {
  if (document.visibilityState === 'hidden') void saver.value.flush()
  else void refresh()
}
async function refresh() {
  const newer = await saver.value.refresh()
  if (newer) show(newer)
}
const online = () => void saver.value.flush()
function closeMore(event: Event) {
  if (!(event.target as HTMLElement).closest('.clp-menu')) {
    more.value = false
    asking.value = false
  }
}
onMounted(() => {
  const kept = saver.value.restore()
  if (kept) {
    board.value = boardOf(kept)
    active.value = board.value.rows[0].key
    filter.value = kept.role
  } else if (props.list) void refresh()
  dragging.attach(root.value!)
  window.addEventListener('keydown', onWindowKey)
  window.addEventListener('online', online)
  window.addEventListener('pagehide', online)
  document.addEventListener('visibilitychange', onVisible)
  document.addEventListener('pointerdown', closeMore)
})
onBeforeUnmount(() => {
  void saver.value.flush().then(() => saver.value.end())
  if (root.value) dragging.detach(root.value)
  window.removeEventListener('keydown', onWindowKey)
  window.removeEventListener('online', online)
  window.removeEventListener('pagehide', online)
  document.removeEventListener('visibilitychange', onVisible)
  document.removeEventListener('pointerdown', closeMore)
})
function takeTheirs() {
  const theirs = saver.value.takeTheirs()
  if (theirs) show(theirs)
}
</script>

<template>
  <div ref="root" class="ptl-edit" @pointerdown="dragging.down">
    <header class="ptl-h">
      <div class="ptl-h-t">
        <h1>
          <input
            class="ptl-name"
            :value="board.name"
            :maxlength="LIMITS.name"
            aria-label="Name of the list"
            autocomplete="off"
            @change="renameList"
            @keydown.enter="leave"
          />
        </h1>
        <div class="ptl-by">
          <Select
            :model-value="board.role ?? ''"
            :options="LANES"
            width="11rem"
            @update:model-value="setRole"
          />
          <button v-if="saved" type="button" class="ptl-seen" @click="share">
            <Icon :name="saved.visibility === 'private' ? 'lock' : 'eye'" :size="14" />{{
              TIER_VISIBILITY_WORDS[saved.visibility]
            }}
          </button>
          <span class="ptl-word" :class="{ bad: saver.state === 'refused' }">{{ word }}</span>
        </div>
      </div>
      <div class="ptl-acts">
        <button v-if="past.length" type="button" class="btn ghost" @click="undo">Undo</button>
        <button type="button" class="btn" :disabled="empty" @click="pin">
          {{ saved?.pinned ? 'Unpin' : 'Pin to profile' }}
        </button>
        <button type="button" class="btn pri" :disabled="empty" @click="share">
          <Icon name="share" />Share
        </button>
        <span v-if="saved" class="clp-menu">
          <button
            type="button"
            class="btn ico"
            aria-label="More"
            aria-haspopup="menu"
            :aria-expanded="more"
            @click="more = !more"
          >
            <Icon name="more" />
          </button>
          <span v-if="more" class="dm clp-dm" role="menu">
            <button type="button" class="dm-r" role="menuitem" @click="preview">
              See it as others do
            </button>
            <Link class="dm-r" role="menuitem" :href="`/u/${author.handle}/tier-lists`"
              >All my tier lists</Link
            >
            <button
              v-if="!asking"
              type="button"
              class="dm-r danger"
              role="menuitem"
              @click="asking = true"
            >
              Delete the list
            </button>
            <button v-else type="button" class="dm-r danger" role="menuitem" @click="remove">
              Delete it for good
            </button>
          </span>
        </span>
      </div>
    </header>

    <div v-if="saver.state === 'conflict'" class="ptl-clash" role="alert">
      <p>
        <b>This list was changed somewhere else.</b> Your changes here are not saved over it yet.
      </p>
      <button type="button" class="btn sm" @click="takeTheirs">Use the other version</button>
      <button type="button" class="btn sm pri" @click="saver.keepMine()">Keep this one</button>
    </div>
    <p v-else-if="saver.message" class="ptl-clash" role="alert">{{ saver.message }}</p>
    <p v-if="problem" class="clp-err" role="alert">{{ problem }}</p>

    <div class="ptl-cols">
      <div class="ptl-board">
        <div v-if="empty && startOf(board)" class="ptl-start" role="radiogroup" aria-label="Rows">
          <button
            v-for="s in ['ready', 'letters'] as const"
            :key="s"
            type="button"
            role="radio"
            :aria-checked="startOf(board) === s"
            :class="{ on: startOf(board) === s }"
            @click="apply(startWith(board, s))"
          >
            {{ s === 'ready' ? 'How ready you are' : 'S to D' }}
          </button>
        </div>
        <section
          v-for="(row, i) in board.rows"
          :key="row.key"
          class="ptl-row"
          :data-tier-row="row.key"
          :data-size="Math.min(i, 2)"
          :class="{ on: row.key === active, over: landing(row) }"
          :aria-label="row.name"
          @click.self="active = row.key"
        >
          <input
            class="ptl-rname"
            :value="row.name"
            :maxlength="LIMITS.row"
            :aria-label="`Name of row ${i + 1}`"
            autocomplete="off"
            @focus="active = row.key"
            @change="rename($event, row)"
            @keydown.enter="leave"
          />
          <div class="ptl-tiles" @click.self="active = row.key">
            <button
              v-for="id in row.champions"
              :key="id"
              type="button"
              class="ptl-tile"
              :class="{
                moving: drag?.champion === id,
                before: landing(row)?.before === id,
                after: landing(row)?.after === id,
              }"
              :data-champion="id"
              :title="nameOf(id)"
              :aria-label="`${nameOf(id)}, ${row.name}`"
              aria-haspopup="menu"
              :tabindex="id === stop ? 0 : -1"
              @focus="focused = id"
              @click="championMenu(id)"
              @keydown="onTile($event, id)"
            >
              <img :src="champIconUrl(id)" alt="" draggable="false" />
            </button>
            <span v-if="empty && row.key === active && !drag" class="ptl-hint"
              >Pick the champions you play</span
            >
          </div>
          <button
            type="button"
            class="btn ico sm ghost ptl-rmore"
            :aria-label="`Row ${row.name}: move, add, delete`"
            aria-haspopup="menu"
            @click="rowMenu($event, row)"
          >
            <Icon name="more" />
          </button>
        </section>
        <button
          v-if="board.rows.length < LIMITS.rows"
          type="button"
          class="ptl-add"
          @click="addAfter(null)"
        >
          <Icon name="plus" :size="15" />Add a row
        </button>
      </div>

      <TierPicker
        v-model:row="active"
        v-model:lane="filter"
        :champions="champions"
        :played="played"
        :used="used"
        :rows="board.rows"
        @add="(champion, row) => put(champion, row)"
        @find="(champion) => focusTile(champion).then(() => championMenu(champion))"
      />
    </div>

    <TierMenu
      v-if="menu"
      :key="menu.title"
      :anchor="menu.anchor"
      :title="menu.title"
      :items="menu.items"
      @close="closeMenu"
    />
    <img
      v-if="drag"
      class="ptl-ghost"
      :class="{ out: drag.spot === 'out' }"
      :src="drag.src"
      alt=""
      :style="{
        width: `${drag.size}px`,
        height: `${drag.size}px`,
        transform: `translate(${drag.x - drag.size / 2}px, ${drag.y - drag.size / 2}px)`,
      }"
    />
    <p class="sr-only" role="status" aria-live="polite">{{ spoken }}</p>
    <ShareSheet
      v-if="sheet && saved"
      :list="saved"
      :mode="sheet"
      @change="saver.settle($event)"
      @close="sheet = null"
    />
  </div>
</template>
