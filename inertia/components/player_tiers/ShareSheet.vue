<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import Icon from '../ui/Icon.vue'
import { tierApi } from '../../lib/player_tier_api.js'
import {
  TIER_VISIBILITY_WORDS,
  canPin,
  type PlayerTierList,
  type TierVisibility,
} from '../../lib/player_tiers.js'
import '../../css/clips.css'

/**
 * Who can see a tier list and its link (`share`), or who will see it once it is on the profile
 * (`pin`, asked only when nobody could find it there yet).
 */
const props = defineProps<{ list: PlayerTierList; mode: 'share' | 'pin' }>()
const emit = defineEmits<{ close: []; change: [list: PlayerTierList] }>()

const dialog = ref<HTMLDialogElement | null>(null)
const busy = ref(false)
const problem = ref('')
const copied = ref(false)

const choices = computed(() =>
  (Object.keys(TIER_VISIBILITY_WORDS) as TierVisibility[]).filter(
    (v) => props.mode === 'share' || canPin(v)
  )
)
const chosen = ref<TierVisibility>(props.mode === 'pin' ? 'everyone' : props.list.visibility)
const open = computed(() => chosen.value === 'everyone' || chosen.value === 'link')
const NOTES: Partial<Record<TierVisibility, string>> = {
  link: 'It does not show on your profile.',
  friends: 'People you follow who follow you back.',
}

async function run(work: () => Promise<PlayerTierList>) {
  if (busy.value) return false
  busy.value = true
  problem.value = ''
  try {
    emit('change', await work())
    return true
  } catch (error) {
    problem.value = (error as Error).message
    return false
  } finally {
    busy.value = false
  }
}
async function choose(visibility: TierVisibility) {
  if (props.mode === 'pin') return
  if (!(await run(() => tierApi.show(props.list.id, visibility)))) {
    chosen.value = props.list.visibility
  }
}
async function pin() {
  if (await run(() => tierApi.pin(props.list.id, chosen.value))) dialog.value?.close()
}
async function copy() {
  try {
    await navigator.clipboard.writeText(props.list.url)
    copied.value = true
    setTimeout(() => (copied.value = false), 1600)
  } catch {
    problem.value = 'The link could not be copied. It is in the address bar.'
  }
}
onMounted(() => dialog.value?.showModal())
</script>

<template>
  <dialog
    ref="dialog"
    class="clp-sheet"
    aria-labelledby="ptl-share-title"
    @close="emit('close')"
    @click.self="dialog?.close()"
  >
    <div class="clp-sheet-in">
      <div class="clp-sheet-h">
        <h2 id="ptl-share-title">
          {{ mode === 'pin' ? 'Pin to your profile' : 'Share this list' }}
        </h2>
        <button type="button" class="btn sm ico" aria-label="Close" @click="dialog?.close()">
          <Icon name="x" />
        </button>
      </div>
      <fieldset class="ptl-who">
        <legend class="clp-sheet-t">
          {{ mode === 'pin' ? 'Who sees it there?' : 'Who can see it?' }}
        </legend>
        <label v-for="v in choices" :key="v">
          <input
            v-model="chosen"
            type="radio"
            name="ptl-visibility"
            :value="v"
            :disabled="busy"
            @change="choose(v)"
          />
          <span
            >{{ TIER_VISIBILITY_WORDS[v]
            }}<small v-if="NOTES[v] && (mode === 'share' || v === 'friends')">{{
              NOTES[v]
            }}</small></span
          >
        </label>
      </fieldset>
      <img
        v-if="mode === 'share' && open && list.visibility === chosen"
        class="ptl-preview"
        :src="`/og/player-tiers/${list.id}.jpg?v=${list.revision}`"
        width="1200"
        height="630"
        alt="The picture people see with the link"
      />
      <p v-if="problem" class="clp-err" role="alert">{{ problem }}</p>
      <div class="clp-sheet-f">
        <button v-if="mode === 'pin'" type="button" class="btn pri" :disabled="busy" @click="pin">
          Pin it
        </button>
        <button
          v-else
          type="button"
          class="btn pri"
          :disabled="busy || chosen === 'private'"
          @click="copy"
        >
          <Icon :name="copied ? 'check' : 'link'" />{{ copied ? 'Link copied' : 'Copy the link' }}
        </button>
      </div>
    </div>
  </dialog>
</template>
