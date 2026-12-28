<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * A small menu beside what it is about (a champion, a row): fixed to the window so nothing cuts
 * it, arrows to move in it, Escape or a click outside to leave. `keys` is the shortcut that does
 * the same without the menu.
 */
export interface TierMenuItem {
  key: string
  label: string
  keys?: string
  /** A line above it. */
  apart?: boolean
  danger?: boolean
  current?: boolean
  run: () => void
}
const props = defineProps<{ anchor: HTMLElement; title: string; items: TierMenuItem[] }>()
const emit = defineEmits<{ close: [refocus: boolean] }>()

const root = ref<HTMLElement | null>(null)
const at = ref({ left: '0px', top: '0px', visibility: 'hidden' as 'hidden' | 'visible' })

const buttons = () => [...(root.value?.querySelectorAll<HTMLElement>('button') ?? [])]
function onKey(event: KeyboardEvent) {
  const all = buttons()
  const i = all.indexOf(document.activeElement as HTMLElement)
  const go = (n: number) => all[(n + all.length) % all.length]?.focus()
  if (event.key === 'ArrowDown') go(i + 1)
  else if (event.key === 'ArrowUp') go(i < 0 ? -1 : i - 1)
  else if (event.key === 'Home') go(0)
  else if (event.key === 'End') go(-1)
  else if (event.key === 'Escape' || event.key === 'Tab') emit('close', true)
  else return
  event.preventDefault()
  event.stopPropagation()
}
function outside(event: Event) {
  if (!root.value?.contains(event.target as Node)) emit('close', false)
}
function choose(item: TierMenuItem) {
  emit('close', true)
  item.run()
}

onMounted(async () => {
  await nextTick()
  const box = props.anchor.getBoundingClientRect()
  const menu = root.value!.getBoundingClientRect()
  const below = box.bottom + 6
  const top = below + menu.height > innerHeight - 8 ? Math.max(8, box.top - menu.height - 6) : below
  at.value = {
    left: `${Math.max(8, Math.min(box.left, innerWidth - menu.width - 8))}px`,
    top: `${top}px`,
    visibility: 'visible',
  }
  await nextTick()
  buttons()[0]?.focus({ preventScroll: true })
  document.addEventListener('pointerdown', outside, true)
  window.addEventListener('scroll', outside, true)
})
onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', outside, true)
  window.removeEventListener('scroll', outside, true)
})
</script>

<template>
  <div ref="root" class="ptl-menu" role="menu" :aria-label="title" :style="at" @keydown="onKey">
    <p class="ptl-menu-t ell">{{ title }}</p>
    <template v-for="item in items" :key="item.key">
      <hr v-if="item.apart" />
      <button
        type="button"
        role="menuitem"
        tabindex="-1"
        :class="{ danger: item.danger, on: item.current }"
        @click="choose(item)"
      >
        <span class="ell">{{ item.label }}</span
        ><kbd v-if="item.keys">{{ item.keys }}</kbd>
      </button>
    </template>
  </div>
</template>
