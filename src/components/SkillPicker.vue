<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, ChevronDown, Search, Sparkles } from '@lucide/vue'

export interface SkillOption {
  id: string
  label: string
  subtitle?: string
  searchText?: string
}

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    modelValue: string | null
    options: SkillOption[]
    placeholder?: string
    searchPlaceholder?: string
    disabled?: boolean
  }>(),
  {
    placeholder: 'Choose a skill',
    searchPlaceholder: 'Search skills...',
    disabled: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string | null]
}>()

const open = ref(false)
const query = ref('')
const root = ref<HTMLElement | null>(null)
const searchInput = ref<HTMLInputElement | null>(null)

const selected = computed(() => props.options.find((item) => item.id === props.modelValue) ?? null)

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return props.options
  return props.options.filter((item) => {
    const hay = `${item.label} ${item.subtitle ?? ''} ${item.searchText ?? ''} ${item.id}`.toLowerCase()
    return hay.includes(q)
  })
})

function toggle(): void {
  if (props.disabled) return
  open.value = !open.value
  if (open.value) {
    query.value = ''
    nextTick(() => searchInput.value?.focus())
  }
}

function close(): void {
  open.value = false
}

function select(item: SkillOption): void {
  emit('update:modelValue', item.id)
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
      :disabled="disabled"
      class="flex min-h-14 w-full items-center gap-3.5 rounded-2xl border border-border bg-background/80 px-4 py-3 text-left shadow-sm transition-all outline-none hover:border-primary/40 hover:bg-background focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-55"
      @click="toggle"
    >
      <template v-if="selected">
        <span
          class="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"
        >
          <Sparkles class="size-5" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-base font-bold text-foreground">{{ selected.label }}</span>
          <span v-if="selected.subtitle" class="mt-0.5 block truncate text-sm text-muted-foreground">
            {{ selected.subtitle }}
          </span>
        </span>
      </template>
      <template v-else>
        <span
          class="flex size-12 shrink-0 items-center justify-center rounded-2xl border border-dashed border-border bg-muted/60 text-muted-foreground"
        >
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
            <Search
              class="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-muted-foreground"
            />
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
            v-for="item in filtered"
            :key="item.id"
            type="button"
            role="option"
            :aria-selected="item.id === modelValue"
            class="flex w-full items-center gap-3.5 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
            @click="select(item)"
          >
            <span
              class="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"
            >
              <Sparkles class="size-4" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate text-base font-semibold text-foreground">{{ item.label }}</span>
              <span v-if="item.subtitle" class="mt-0.5 block truncate text-sm text-muted-foreground">
                {{ item.subtitle }}
              </span>
            </span>
            <Check v-if="item.id === modelValue" class="size-5 shrink-0 text-primary" />
          </button>

          <p v-if="filtered.length === 0" class="px-3 py-6 text-center text-sm text-muted-foreground">
            {{ t('skillPicker.noMatch', { query }) }}
          </p>
        </div>
      </div>
    </Transition>
  </div>
</template>
