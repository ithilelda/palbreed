<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, ChevronDown, Search } from '@lucide/vue'
import PalAvatar from './PalAvatar.vue'
import {
  elementLabel,
  elementStyle,
  palName,
  paldeckLabel,
  sortPals,
} from '@/lib/pal-display'
import type { Pal } from '@/lib/types'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    modelValue: string | null
    pals: Pal[]
    placeholder?: string
    exclude?: string[]
    searchPlaceholder?: string
  }>(),
  {
    placeholder: 'Choose a Pal',
    exclude: () => [],
    searchPlaceholder: 'Search Pals...',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string | null]
}>()

const open = ref(false)
const query = ref('')
const root = ref<HTMLElement | null>(null)
const searchInput = ref<HTMLInputElement | null>(null)

const sortedPals = computed(() => sortPals(props.pals))
const selected = computed(() => props.pals.find((pal) => pal.id === props.modelValue) ?? null)
const excluded = computed(() => new Set(props.exclude))

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  return sortedPals.value.filter((pal) => {
    if (excluded.value.has(pal.id)) return false
    if (!q) return true
    const name = palName(pal).toLowerCase()
    const englishName = (pal.name === 'en_text' ? pal.id : pal.name).toLowerCase()
    const id = pal.id.toLowerCase()
    const number = pal.paldeck ? String(pal.paldeck.number) : ''
    return (
      name.includes(q) ||
      englishName.includes(q) ||
      id.includes(q) ||
      (number && (number === q || `#${number}`.includes(q)))
    )
  })
})

const visible = computed(() => filtered.value.slice(0, 80))

function toggle(): void {
  open.value = !open.value
  if (open.value) {
    query.value = ''
    nextTick(() => searchInput.value?.focus())
  }
}

function close(): void {
  open.value = false
}

function select(pal: Pal): void {
  emit('update:modelValue', pal.id)
  close()
}

function onPointerDown(event: PointerEvent): void {
  if (root.value && !root.value.contains(event.target as Node)) close()
}

onMounted(() => document.addEventListener('pointerdown', onPointerDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onPointerDown))
</script>

<template>
  <div ref="root" class="relative" @keydown.esc="close">
    <button
      type="button"
      aria-haspopup="listbox"
      :aria-expanded="open"
      class="flex min-h-14 w-full items-center gap-3.5 rounded-2xl border border-border bg-background/80 px-4 py-3 text-left shadow-sm transition-all outline-none hover:border-primary/40 hover:bg-background focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30"
      @click="toggle"
    >
      <template v-if="selected">
        <PalAvatar :pal="selected" size="md" />
        <span class="min-w-0 flex-1">
          <span class="block truncate text-base font-bold text-foreground">{{ palName(selected) }}</span>
          <span class="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
            <span>{{ paldeckLabel(selected) }}</span>
            <span class="text-border">·</span>
            <span class="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span
                v-for="element in selected.elements"
                :key="element"
                class="inline-flex items-center gap-1"
              >
                <span :class="['size-2 rounded-full', elementStyle(element).dot]"></span>
                {{ elementLabel(element) }}
              </span>
            </span>
          </span>
        </span>
      </template>
      <template v-else>
        <span class="flex size-12 shrink-0 items-center justify-center rounded-2xl border border-dashed border-border bg-muted/60 text-muted-foreground">
          <Search class="size-5" />
        </span>
        <span class="min-w-0 flex-1 text-base font-medium text-muted-foreground">{{ placeholder }}</span>
      </template>
      <ChevronDown
        :class="[
          'size-5 shrink-0 text-muted-foreground transition-transform duration-200',
          open ? 'rotate-180' : '',
        ]"
      />
    </button>

    <Transition
      enter-active-class="transition duration-150 ease-out"
      enter-from-class="translate-y-1 opacity-0"
      enter-to-class="translate-y-0 opacity-100"
      leave-active-class="transition duration-100 ease-in"
      leave-from-class="translate-y-0 opacity-100"
      leave-to-class="translate-y-1 opacity-0"
    >
      <div
        v-if="open"
        class="absolute inset-x-0 top-full z-40 mt-2 overflow-hidden rounded-2xl border border-border bg-popover shadow-xl shadow-foreground/10"
      >
        <div class="border-b border-border/70 p-2">
          <div class="relative">
            <Search class="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground" />
            <input
              ref="searchInput"
              v-model="query"
              type="search"
              :placeholder="searchPlaceholder"
              autocomplete="off"
              class="h-11 w-full rounded-xl border border-transparent bg-muted/70 pr-3 pl-10 text-base text-foreground outline-none placeholder:text-muted-foreground focus:border-ring/50 focus:bg-background focus:ring-2 focus:ring-ring/20"
            />
          </div>
        </div>

        <div class="max-h-[min(24rem,58vh)] overflow-y-auto overscroll-contain p-1.5">
          <button
            v-for="pal in visible"
            :key="pal.id"
            type="button"
            role="option"
            :aria-selected="pal.id === modelValue"
            class="flex w-full items-center gap-3.5 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
            @click="select(pal)"
          >
            <PalAvatar :pal="pal" size="sm" />
            <span class="min-w-0 flex-1">
              <span class="block truncate text-base font-semibold text-foreground">{{ palName(pal) }}</span>
              <span class="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
                <span>{{ paldeckLabel(pal) }}</span>
                <span class="text-border">·</span>
                <span class="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span
                    v-for="element in pal.elements"
                    :key="element"
                    class="inline-flex items-center gap-1"
                  >
                    <span :class="['size-2 rounded-full', elementStyle(element).dot]"></span>
                    {{ elementLabel(element) }}
                  </span>
                </span>
              </span>
            </span>
            <Check v-if="pal.id === modelValue" class="size-5 shrink-0 text-primary" />
          </button>

          <p v-if="visible.length === 0" class="px-3 py-6 text-center text-sm text-muted-foreground">
            {{ t('palPicker.noMatch', { query }) }}
          </p>
          <p
            v-else-if="filtered.length > visible.length"
            class="px-3 pt-2 pb-1 text-center text-xs text-muted-foreground"
          >
            {{ t('palPicker.showing', { visible: visible.length, total: filtered.length }, filtered.length) }}
          </p>
        </div>
      </div>
    </Transition>
  </div>
</template>
