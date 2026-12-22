<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Check, ChevronDown, MapPin, X } from '@lucide/vue'
import type { Region } from '@/lib/types'

const props = defineProps<{
  modelValue: string[]
  regions: Region[]
  levelCap: number
}>()

const emit = defineEmits<{
  'update:modelValue': [value: string[]]
}>()

const open = ref(false)
const root = ref<HTMLElement | null>(null)

const selectedSet = computed(() => new Set(props.modelValue))
const selectedRegions = computed(() => props.regions.filter((region) => selectedSet.value.has(region.id)))

function regionRange(region: Region): string {
  const lo = region.levelMin ?? 1
  const hi = region.levelMax ?? lo
  return lo === hi ? `Lv ${lo}` : `Lv ${lo}–${hi}`
}

function effectiveRange(region: Region): { lo: number; hi: number } | null {
  const lo = region.levelMin ?? 1
  const hi = Math.min(region.levelMax ?? props.levelCap, props.levelCap)
  if (hi < lo) return null
  return { lo, hi }
}

function toggle(id: string): void {
  const next = selectedSet.value.has(id)
    ? props.modelValue.filter((item) => item !== id)
    : [...props.modelValue, id]
  emit('update:modelValue', next)
}

function remove(id: string): void {
  emit(
    'update:modelValue',
    props.modelValue.filter((item) => item !== id),
  )
}

function selectAll(): void {
  emit(
    'update:modelValue',
    props.regions.map((region) => region.id),
  )
}

function clear(): void {
  emit('update:modelValue', [])
}

function toggleOpen(): void {
  open.value = !open.value
}

function close(): void {
  open.value = false
}

function onPointerDown(event: PointerEvent): void {
  if (root.value && !root.value.contains(event.target as Node)) close()
}

onMounted(() => document.addEventListener('pointerdown', onPointerDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onPointerDown))
</script>

<template>
  <div @keydown.esc="close">
    <div ref="root" class="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        :aria-expanded="open"
        class="flex min-h-12 w-full items-center gap-3 rounded-2xl border border-border bg-background/80 px-3.5 py-2.5 text-left shadow-sm transition-all outline-none hover:border-primary/40 hover:bg-background focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30"
        @click="toggleOpen"
      >
        <span
          class="flex size-9 shrink-0 items-center justify-center rounded-xl border border-dashed border-border bg-muted/60 text-muted-foreground"
        >
          <MapPin class="size-4" />
        </span>
        <span class="min-w-0 flex-1">
          <span
            :class="[
              'block truncate text-sm',
              selectedRegions.length > 0 ? 'font-bold text-foreground' : 'font-medium text-muted-foreground',
            ]"
          >
            {{
              selectedRegions.length > 0
                ? `${selectedRegions.length} ${selectedRegions.length === 1 ? 'region' : 'regions'} selected`
                : 'Pick regions you can access'
            }}
          </span>
          <span class="mt-0.5 block text-xs text-muted-foreground">
            {{
              selectedRegions.length > 0
                ? 'Click to add or remove regions'
                : 'Wild catches only happen inside these regions'
            }}
          </span>
        </span>
        <ChevronDown
          :class="[
            'size-4 shrink-0 text-muted-foreground transition-transform duration-200',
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
          <div class="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
            <span class="text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
              Accessible regions
            </span>
            <div class="flex items-center gap-1">
              <button
                type="button"
                class="rounded-lg px-2 py-1 text-[11px] font-bold text-primary transition-colors hover:bg-primary/8"
                @click="selectAll"
              >
                All
              </button>
              <button
                type="button"
                class="rounded-lg px-2 py-1 text-[11px] font-bold text-muted-foreground transition-colors hover:bg-muted"
                @click="clear"
              >
                Clear
              </button>
            </div>
          </div>

          <div class="max-h-[min(22rem,50vh)] overflow-y-auto overscroll-contain p-1.5">
            <button
              v-for="region in regions"
              :key="region.id"
              type="button"
              role="option"
              :aria-selected="selectedSet.has(region.id)"
              class="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
              @click="toggle(region.id)"
            >
              <span
                :class="[
                  'flex size-4.5 shrink-0 items-center justify-center rounded-md border transition-colors',
                  selectedSet.has(region.id)
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-background',
                ]"
              >
                <Check v-if="selectedSet.has(region.id)" class="size-3" />
              </span>
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-semibold text-foreground">
                  {{ region.name }}
                </span>
                <span class="mt-0.5 block text-[11px] text-muted-foreground">
                  {{ regionRange(region) }} · {{ region.palCount }}
                  {{ region.palCount === 1 ? 'Pal' : 'Pals' }}
                </span>
              </span>
            </button>
          </div>
        </div>
      </Transition>
    </div>

    <div v-if="selectedRegions.length > 0" class="mt-2.5 flex flex-wrap gap-1.5">
      <span
        v-for="region in selectedRegions"
        :key="region.id"
        class="inline-flex items-center gap-1 rounded-full border border-border/80 bg-background py-0.5 pr-1 pl-2 text-[11px] font-semibold text-foreground shadow-xs"
      >
        <MapPin class="size-3 text-primary/75" />
        {{ region.name }}
        <span
          v-if="effectiveRange(region)"
          class="rounded-full bg-muted px-1.5 text-[10px] font-bold text-muted-foreground"
          :title="`Region base range: ${regionRange(region)}`"
        >
          Lv {{ effectiveRange(region)!.lo }}–{{ effectiveRange(region)!.hi }}
        </span>
        <span
          v-else
          class="rounded-full bg-amber-100 px-1.5 text-[10px] font-bold text-amber-800"
          :title="`All spawns in this region start above your Lv ${levelCap} cap`"
        >
          above cap
        </span>
        <button
          type="button"
          class="flex size-4 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
          :aria-label="`Remove ${region.name}`"
          @click="remove(region.id)"
        >
          <X class="size-3" />
        </button>
      </span>
    </div>
  </div>
</template>
