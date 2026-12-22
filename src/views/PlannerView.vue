<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ArrowRight,
  Check,
  ChevronDown,
  Dna,
  Info,
  LoaderCircle,
  MapPin,
  PawPrint,
  Sparkles,
  X,
} from '@lucide/vue'
import PalAvatar from '@/components/PalAvatar.vue'
import PalPicker from '@/components/PalPicker.vue'
import PathwayCard from '@/components/PathwayCard.vue'
import RegionPicker from '@/components/RegionPicker.vue'
import { Button } from '@/components/ui/button'
import { regionDisplayName } from '@/i18n'
import {
  findPathways,
  mergePathwayResults,
  sortPathways,
  type PathwaySearchResult,
  type PathwaySort,
} from '@/lib/pathways'
import { pals, palsById, regions } from '@/lib/data'
import { elementLabel, elementStyle, palName, paldeckLabel, selectablePals } from '@/lib/pal-display'
import type { Pal, PalId, Region } from '@/lib/types'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    mode?: 'owned' | 'wild'
  }>(),
  { mode: 'owned' },
)

const isWild = computed(() => props.mode === 'wild')
const pickerPals = computed(() => selectablePals(pals))
const regionOptions = computed<Region[]>(() =>
  [...regions].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
)
const maxLevelCap = computed(() =>
  Math.max(1, ...regionOptions.value.map((region) => region.levelMax ?? 1)),
)

const targetId = ref<string | null>(null)
const ownedIds = ref<string[]>([])
const selectedRegions = ref<string[]>([])
const levelCap = ref(maxLevelCap.value)
const result = ref<PathwaySearchResult | null>(null)
const searching = ref(false)
const error = ref<string | null>(null)
const visibleCount = ref(4)
const requireAllOwned = ref(false)
const maxRequiredOwned = 5
const sortMode = ref<PathwaySort>('earliest')
const resultsAnchor = ref<HTMLElement | null>(null)

let runId = 0

const targetPal = computed(() => (targetId.value ? palById(targetId.value) : null))
const targetOwned = computed(
  () => targetId.value !== null && ownedIds.value.includes(targetId.value),
)
const canRequireAll = computed(() => ownedIds.value.length <= maxRequiredOwned)
const selectedRegionObjs = computed(() => {
  const picked = new Set(selectedRegions.value)
  return regionOptions.value.filter((region) => picked.has(region.id))
})
const reachableRegions = computed(() =>
  selectedRegionObjs.value.filter((region) => (region.levelMin ?? 1) <= levelCap.value),
)
const unreachableRegions = computed(() =>
  selectedRegionObjs.value.filter((region) => (region.levelMin ?? 1) > levelCap.value),
)
const maxSelectedRegionLevel = computed(() =>
  Math.max(
    0,
    ...selectedRegionObjs.value.map((region) => region.levelMax ?? region.levelMin ?? levelCap.value),
  ),
)
const canSearch = computed(() => {
  if (targetId.value === null || searching.value) return false
  if (!isWild.value) return ownedIds.value.length > 0
  return ownedIds.value.length > 0 || reachableRegions.value.length > 0
})
const wildSummary = computed(() => {
  const selected = selectedRegionObjs.value
  if (selected.length === 0) return t('planner.wildSummaryNone')

  const reachable = reachableRegions.value.length
  const unreachable = unreachableRegions.value.length
  const parts: string[] = []
  if (reachable > 0) {
    parts.push(t('planner.wildSummaryReachable', { count: reachable, cap: levelCap.value }, reachable))
  } else {
    parts.push(t('planner.wildSummaryAllUnreachable', { cap: levelCap.value }))
  }
  if (unreachable > 0 && reachable > 0) {
    parts.push(t('planner.wildSummarySkipped', { count: unreachable, cap: levelCap.value }, unreachable))
  }
  const ceiling = maxSelectedRegionLevel.value
  if (reachable > 0 && ceiling < levelCap.value) {
    parts.push(t('planner.wildSummaryCeiling', { ceiling }))
  }
  return parts.join(' ')
})
const buttonHint = computed(() => {
  if (!isWild.value) return t('planner.hintOwned')
  if (selectedRegionObjs.value.length === 0) {
    return t('planner.wildHintNone')
  }
  if (reachableRegions.value.length === 0) {
    return t('planner.wildHintNoReachable', { cap: levelCap.value })
  }
  const reachable = reachableRegions.value.length
  if (reachable === selectedRegionObjs.value.length) {
    return t('planner.wildHintAll', { cap: levelCap.value })
  }
  return t('planner.wildHintSome', { cap: levelCap.value, count: reachable }, reachable)
})
const exampleWildLabel = computed(() =>
  t('planner.exampleWild', {
    pal: palName(palById('WindChimes')),
    region: regionDisplayName('grasslands'),
    level: 20,
  }),
)
const exampleOwnedLabel = computed(() =>
  t('planner.exampleOwned', {
    a: palName(palById('SheepBall')),
    b: palName(palById('PinkCat')),
    c: palName(palById('Anubis')),
  }),
)
const exampleWildNote = computed(() =>
  t('planner.exampleWildNote', {
    a: palName(palById('SheepBall')),
    b: palName(palById('PinkCat')),
  }),
)

const resultTarget = computed(() =>
  result.value ? (palsById.get(result.value.target) ?? null) : null,
)
const sortedPathways = computed(() =>
  result.value ? sortPathways(result.value.pathways, sortMode.value) : [],
)
const displayedPathways = computed(() =>
  sortedPathways.value.slice(0, visibleCount.value),
)
const hasMoreToShow = computed(
  () => sortedPathways.value.length > displayedPathways.value.length,
)

function palById(id: PalId): Pal {
  const pal = palsById.get(id)
  if (!pal) throw new Error(`Unknown pal id: ${id}`)
  return pal
}

function addOwned(id: string | null): void {
  if (!id || ownedIds.value.includes(id)) return
  ownedIds.value = [...ownedIds.value, id]
}

function removeOwned(id: PalId): void {
  ownedIds.value = ownedIds.value.filter((item) => item !== id)
}

function clearOwned(): void {
  ownedIds.value = []
}

function clearRegions(): void {
  selectedRegions.value = []
}

function showMore(): void {
  visibleCount.value += 4
}

function setSortMode(next: PathwaySort): void {
  if (sortMode.value === next) return
  sortMode.value = next
  visibleCount.value = 4
}

watch(
  [targetId, ownedIds, selectedRegions, levelCap, requireAllOwned],
  () => {
    runId++
    result.value = null
    error.value = null
    searching.value = false
  },
  { deep: true },
)

watch(
  () => ownedIds.value.length,
  (count) => {
    if (count > maxRequiredOwned) requireAllOwned.value = false
  },
)

async function handleFind(): Promise<void> {
  const target = targetId.value
  const owned = [...ownedIds.value]
  if (!target || !canSearch.value) return

  const wild = isWild.value
  const pickedRegions = [...selectedRegions.value]
  const cap = levelCap.value
  const requiredOwned = wild && requireAllOwned.value ? owned : undefined

  const currentRun = ++runId
  searching.value = true
  error.value = null
  result.value = null
  visibleCount.value = 4

  await new Promise((resolve) => setTimeout(resolve, 40))

  try {
    const baseOptions = {
      limit: 8,
      maxAttempts: 100,
      ...(requiredOwned ? { requiredOwned } : {}),
      ...(wild ? { allowWild: true, regions: pickedRegions, levelCap: cap, includeBosses: true } : {}),
    }
    let found: PathwaySearchResult
    if (wild) {
      const byTime = findPathways(target, owned, { ...baseOptions, objective: 'cost' })
      const byDepth = findPathways(target, owned, { ...baseOptions, objective: 'depth' })
      found = mergePathwayResults(target, [byTime, byDepth])
    } else {
      found = findPathways(target, owned, baseOptions)
    }
    if (currentRun !== runId) return
    result.value = found
    await nextTick()
    if (window.matchMedia('(max-width: 1023px)').matches) {
      resultsAnchor.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  } catch (caught) {
    if (currentRun !== runId) return
    error.value =
      caught instanceof Error ? caught.message : t('planner.errorFallback')
  } finally {
    if (currentRun === runId) searching.value = false
  }
}

async function runExample(): Promise<void> {
  sortMode.value = 'earliest'
  requireAllOwned.value = false
  if (isWild.value) {
    targetId.value = 'WindChimes'
    ownedIds.value = ['SheepBall', 'PinkCat']
    selectedRegions.value = ['grasslands']
    levelCap.value = 20
  } else {
    targetId.value = 'Anubis'
    ownedIds.value = ['SheepBall', 'PinkCat']
  }
  await nextTick()
  await handleFind()
}
</script>

<template>
  <div class="relative overflow-hidden">
    <div
      class="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[32rem] bg-[radial-gradient(60%_80%_at_70%_0%,oklch(0.86_0.08_155/0.38),transparent_65%),radial-gradient(45%_65%_at_10%_10%,oklch(0.9_0.09_80/0.45),transparent_70%)]"
    ></div>

    <div class="mx-auto max-w-6xl px-4 pt-8 pb-16 sm:px-6 sm:pt-10 lg:px-8 lg:pt-14">
      <section class="mb-8 max-w-3xl sm:mb-10">
        <div
          class="inline-flex items-center gap-2 rounded-full border border-primary/15 bg-primary/8 px-3 py-1 text-[11px] font-bold tracking-[0.16em] text-primary uppercase"
        >
          <span class="size-1.5 rounded-full bg-primary"></span>
          {{ t('planner.badge', { mode: isWild ? 'Q2' : 'Q1' }) }}
        </div>
        <h1
          class="mt-4 text-3xl leading-[1.04] font-black tracking-[-0.03em] text-foreground sm:text-5xl lg:text-6xl"
        >
          <i18n-t v-if="isWild" keypath="planner.wildTitle">
            <template #accent>
              <span class="relative inline-block text-primary">
                {{ t('planner.wildAccent') }}
                <svg
                  class="absolute -bottom-1 left-0 h-2.5 w-full text-accent-foreground/25 sm:-bottom-1.5"
                  viewBox="0 0 240 12"
                  fill="none"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path
                    d="M3 8.5C52 2.5 150 2.5 237 7.5"
                    stroke="currentColor"
                    stroke-width="5"
                    stroke-linecap="round"
                  />
                </svg>
              </span>
            </template>
          </i18n-t>
          <i18n-t v-else keypath="planner.ownedTitle">
            <template #accent>
              <span class="relative inline-block text-primary">
                {{ t('planner.ownedAccent') }}
                <svg
                  class="absolute -bottom-1 left-0 h-2.5 w-full text-accent-foreground/25 sm:-bottom-1.5"
                  viewBox="0 0 240 12"
                  fill="none"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path
                    d="M3 8.5C52 2.5 150 2.5 237 7.5"
                    stroke="currentColor"
                    stroke-width="5"
                    stroke-linecap="round"
                  />
                </svg>
              </span>
            </template>
          </i18n-t>
        </h1>
        <p
          v-if="isWild"
          class="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base"
        >
          {{ t('planner.wildIntro') }}
        </p>
        <p v-else class="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
          {{ t('planner.ownedPageIntro') }}
        </p>
      </section>

      <div class="grid items-start gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:gap-7">
        <section
          :class="[
            'min-w-0 rounded-3xl border border-border/80 bg-card/90 p-4 shadow-sm backdrop-blur-sm sm:p-5',
            isWild ? '' : 'lg:sticky lg:top-24',
          ]"
        >
          <div class="flex items-start justify-between gap-3">
            <div>
              <p class="text-[11px] font-bold tracking-[0.18em] text-primary/80 uppercase">
                {{ isWild ? t('planner.wildEyebrow') : t('planner.ownedEyebrow') }}
              </p>
              <h2 class="mt-1 text-lg font-extrabold tracking-tight text-foreground">
                {{ t('planner.buildPlan') }}
              </h2>
            </div>
            <span
              class="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-muted-foreground"
            >
              <component :is="isWild ? MapPin : Check" class="size-3 text-primary" />
              {{ isWild ? t('planner.wildOn') : t('planner.ownedOnly') }}
            </span>
          </div>

          <div class="mt-5 space-y-5">
            <div>
              <div class="mb-2 flex items-center justify-between gap-2">
                <label class="flex items-center gap-2 text-sm font-bold text-foreground">
                  <span
                    class="flex size-5 items-center justify-center rounded-full bg-primary text-[10px] font-extrabold text-primary-foreground"
                  >
                    1
                  </span>
                  {{ t('planner.stepTarget') }}
                </label>
                <span v-if="targetPal" class="text-[11px] font-medium text-muted-foreground">
                  {{ paldeckLabel(targetPal) }}
                </span>
              </div>
              <PalPicker
                v-model="targetId"
                :pals="pickerPals"
                :placeholder="t('planner.targetPlaceholder')"
                :search-placeholder="t('planner.searchTarget')"
              />
            </div>

            <div v-if="isWild">
              <div class="mb-1.5 flex items-center justify-between gap-2">
                <label class="flex items-center gap-2 text-sm font-bold text-foreground">
                  <span
                    class="flex size-5 items-center justify-center rounded-full bg-primary text-[10px] font-extrabold text-primary-foreground"
                  >
                    2
                  </span>
                  {{ t('planner.stepWild') }}
                  <span
                    v-if="selectedRegions.length > 0"
                    class="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-extrabold text-primary"
                  >
                    {{ selectedRegions.length }}
                  </span>
                </label>
                <button
                  v-if="selectedRegions.length > 0"
                  type="button"
                  class="text-[11px] font-semibold text-muted-foreground transition-colors hover:text-destructive"
                  @click="clearRegions"
                >
                  {{ t('common.clearAll') }}
                </button>
              </div>
              <p class="mb-2.5 text-xs leading-relaxed text-muted-foreground">
                {{ t('planner.wildIntroPanel') }}
              </p>

              <RegionPicker
                v-model="selectedRegions"
                :regions="regionOptions"
                :level-cap="levelCap"
              />

              <div class="mt-3 rounded-2xl border border-border/70 bg-muted/30 p-3">
                <div class="flex items-center justify-between gap-2">
                  <label for="level-cap" class="text-xs font-bold text-foreground">
                    {{ t('planner.levelCap') }}
                  </label>
                  <span
                    class="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-extrabold text-primary"
                  >
                    {{ t('common.level', { level: levelCap }) }}
                  </span>
                </div>
                <input
                  id="level-cap"
                  v-model.number="levelCap"
                  type="range"
                  min="1"
                  :max="maxLevelCap"
                  step="1"
                  class="level-range mt-3 w-full"
                  :style="{
                    '--fill': `${((levelCap - 1) / Math.max(1, maxLevelCap - 1)) * 100}%`,
                  }"
                />
                <div class="mt-1 flex justify-between text-[10px] font-medium text-muted-foreground">
                  <span>{{ t('common.level', { level: 1 }) }}</span>
                  <span>{{ t('common.level', { level: maxLevelCap }) }}</span>
                </div>
                <p class="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                  {{ t('planner.levelHint') }}
                </p>
              </div>

              <div
                class="mt-2.5 flex items-start gap-2 rounded-2xl border border-primary/15 bg-primary/6 px-3 py-2.5 text-[11px] leading-relaxed text-muted-foreground"
              >
                <MapPin class="mt-0.5 size-3.5 shrink-0 text-primary/80" />
                <p>
                  <span class="font-bold text-foreground">{{ t('planner.wildAccessLabel') }}</span>
                  {{ wildSummary }}
                </p>
              </div>
            </div>

            <div>
              <div class="mb-1.5 flex items-center justify-between gap-2">
                <label class="flex items-center gap-2 text-sm font-bold text-foreground">
                  <span
                    class="flex size-5 items-center justify-center rounded-full bg-primary text-[10px] font-extrabold text-primary-foreground"
                  >
                    {{ isWild ? '3' : '2' }}
                  </span>
                  {{ t('planner.stepOwned') }}
                  <span
                    v-if="isWild"
                    class="text-[11px] font-medium text-muted-foreground"
                  >
                    {{ t('planner.optional') }}
                  </span>
                  <span
                    v-if="ownedIds.length > 0"
                    class="rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-extrabold text-primary"
                  >
                    {{ ownedIds.length }}
                  </span>
                </label>
                <button
                  v-if="ownedIds.length > 0"
                  type="button"
                  class="text-[11px] font-semibold text-muted-foreground transition-colors hover:text-destructive"
                  @click="clearOwned"
                >
                  {{ t('common.clearAll') }}
                </button>
              </div>
              <p class="mb-2.5 text-xs leading-relaxed text-muted-foreground">
                {{ isWild ? t('planner.ownedPanelIntroWild') : t('planner.ownedPanelIntro') }}
              </p>

              <div v-if="ownedIds.length > 0" class="mb-2.5 flex flex-wrap gap-1.5">
                <span
                  v-for="id in ownedIds"
                  :key="id"
                  class="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-background py-1 pr-1 pl-1.5 text-xs font-semibold text-foreground shadow-xs"
                >
                  <PalAvatar :pal="palById(id)" size="xs" />
                  {{ palName(palById(id)) }}
                  <button
                    type="button"
                    class="flex size-4 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                    :aria-label="t('planner.removePal', { name: palName(palById(id)) })"
                    @click="removeOwned(id)"
                  >
                    <X class="size-3" />
                  </button>
                </span>
              </div>

              <PalPicker
                :model-value="null"
                :pals="pickerPals"
                :exclude="ownedIds"
                :placeholder="t('planner.ownedPlaceholder')"
                :search-placeholder="t('planner.searchOwned')"
                @update:model-value="addOwned"
              />

              <label
                v-if="isWild"
                :class="[
                  'mt-3 flex items-start gap-2.5 rounded-2xl border px-3 py-2.5',
                  requireAllOwned
                    ? 'border-primary/30 bg-primary/6'
                    : 'border-border/70 bg-muted/25',
                  canRequireAll ? 'cursor-pointer' : 'cursor-not-allowed opacity-70',
                ]"
              >
                <input
                  v-model="requireAllOwned"
                  type="checkbox"
                  :disabled="!canRequireAll"
                  class="mt-0.5 size-4 shrink-0 accent-[var(--primary)]"
                />
                <span class="min-w-0">
                  <span class="block text-xs font-bold text-foreground">
                    {{ t('planner.requireAll') }}
                  </span>
                  <span class="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
                    {{ canRequireAll ? t('planner.requireAllHint') : t('planner.requireAllMax', { max: maxRequiredOwned }) }}
                  </span>
                </span>
              </label>
            </div>

            <div
              v-if="targetPal"
              class="flex items-center gap-3 rounded-2xl border border-border/70 bg-muted/30 p-3"
            >
              <PalAvatar :pal="targetPal" size="md" />
              <div class="min-w-0 flex-1">
                <p class="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                  {{ t('planner.target') }}
                </p>
                <p class="truncate text-sm font-extrabold text-foreground">
                  {{ palName(targetPal) }}
                </p>
              </div>
              <div class="flex flex-wrap justify-end gap-1">
                <span
                  v-for="element in targetPal.elements"
                  :key="element"
                  :class="[
                    'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold',
                    elementStyle(element).badge,
                  ]"
                >
                  {{ elementLabel(element) }}
                </span>
              </div>
            </div>

            <Button
              size="lg"
              class="h-12 w-full rounded-2xl text-sm font-bold shadow-sm shadow-primary/10"
              :disabled="!canSearch"
              @click="handleFind"
            >
              <LoaderCircle v-if="searching" class="size-4 animate-spin" />
              <Sparkles v-else class="size-4" />
              {{
                searching
                  ? t('planner.buttonLoading')
                  : isWild
                    ? t('planner.buttonWild')
                    : t('planner.buttonOwned')
              }}
              <ArrowRight v-if="!searching" class="ml-auto size-4" />
            </Button>

            <p class="text-center text-[11px] leading-relaxed text-muted-foreground">
              {{ buttonHint }}
            </p>
          </div>
        </section>

        <section class="min-w-0">
          <div
            v-if="searching"
            class="rounded-3xl border border-border/80 bg-card/80 p-6 shadow-sm sm:p-8"
          >
            <div class="flex items-center gap-3">
              <span
                class="flex size-11 items-center justify-center rounded-2xl bg-primary/10 text-primary"
              >
                <LoaderCircle class="size-5 animate-spin" />
              </span>
              <div>
                <h2 class="text-lg font-extrabold tracking-tight text-foreground">
                  {{ t('planner.loadingTitle') }}
                </h2>
                <p class="mt-0.5 text-sm text-muted-foreground">
                  {{
                    isWild
                      ? t('planner.loadingWild', { cap: levelCap })
                      : t('planner.loadingOwned')
                  }}
                </p>
              </div>
            </div>
            <div class="mt-6 space-y-3" aria-hidden="true">
              <div class="h-24 animate-pulse rounded-2xl bg-muted/70"></div>
              <div class="h-20 animate-pulse rounded-2xl bg-muted/50"></div>
              <div class="h-20 animate-pulse rounded-2xl bg-muted/40"></div>
            </div>
          </div>

          <div
            v-else-if="error"
            class="rounded-3xl border border-destructive/30 bg-destructive/5 p-6 sm:p-8"
          >
            <h2 class="text-lg font-extrabold tracking-tight text-foreground">
              {{ t('planner.errorTitle') }}
            </h2>
            <p class="mt-2 text-sm text-muted-foreground">{{ error }}</p>
          </div>

          <div
            v-else-if="result && resultTarget"
            ref="resultsAnchor"
            class="scroll-mt-24 space-y-3.5"
          >
            <div class="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p class="text-[11px] font-bold tracking-[0.18em] text-primary/80 uppercase">
                  {{ isWild ? t('planner.resultsEyebrowWild') : t('planner.resultsEyebrowOwned') }}
                </p>
                <i18n-t
                  keypath="planner.waysToGet"
                  tag="h2"
                  class="mt-1 text-xl font-extrabold tracking-tight text-foreground sm:text-2xl"
                >
                  <template #name>
                    <span class="text-primary">{{ palName(resultTarget) }}</span>
                  </template>
                </i18n-t>
              </div>
              <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                <span class="rounded-full bg-secondary px-2.5 py-1 text-secondary-foreground">
                  {{ t('planner.routesFound', { count: result.pathways.length }, result.pathways.length) }}
                </span>
                <div
                  v-if="isWild"
                  class="inline-flex items-center rounded-full border border-border/70 bg-muted/50 p-0.5 text-[11px] font-semibold"
                  role="group"
                  :aria-label="t('planner.sortAria')"
                >
                  <button
                    type="button"
                    class="rounded-full px-2.5 py-1 transition-colors"
                    :class="
                      sortMode === 'earliest'
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    "
                    :aria-pressed="sortMode === 'earliest'"
                    @click="setSortMode('earliest')"
                  >
                    {{ t('planner.earliestFirst') }}
                  </button>
                  <button
                    type="button"
                    class="rounded-full px-2.5 py-1 transition-colors"
                    :class="
                      sortMode === 'shortest'
                        ? 'bg-primary text-primary-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    "
                    :aria-pressed="sortMode === 'shortest'"
                    @click="setSortMode('shortest')"
                  >
                    {{ t('planner.shortestFirst') }}
                  </button>
                </div>
                <span v-else class="rounded-full bg-muted px-2.5 py-1 text-muted-foreground">
                  {{ t('planner.shortestOnly') }}
                </span>
              </div>
            </div>

            <div
              v-if="!result.found"
              class="rounded-3xl border border-border/80 bg-card p-6 text-center shadow-sm sm:p-8"
            >
              <span
                class="mx-auto flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground"
              >
                <Dna class="size-6" />
              </span>
              <h3 class="mt-4 text-lg font-extrabold tracking-tight text-foreground">
                {{ t('planner.noRouteTitle') }}
              </h3>
              <p
                v-if="isWild"
                class="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground"
              >
                {{ t('planner.noRouteWild', { cap: levelCap, name: palName(resultTarget) }) }}
              </p>
              <p v-else class="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
                {{ t('planner.noRouteOwned', { name: palName(resultTarget) }) }}
              </p>
            </div>

            <template v-else>
              <div
                v-if="targetOwned"
                class="flex items-start gap-2.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-900"
              >
                <Check class="mt-0.5 size-4 shrink-0 text-emerald-600" />
                <p class="leading-relaxed">
                  <i18n-t keypath="planner.alreadyOwned">
                    <template #name>
                      <span class="font-bold">{{ palName(resultTarget) }}</span>
                    </template>
                  </i18n-t>
                </p>
              </div>

              <div class="space-y-3">
                <PathwayCard
                  v-for="pathway in displayedPathways"
                  :key="`${result.target}-${pathway.rank}`"
                  :pathway="pathway"
                  :mode="mode"
                  :highlight="
                    isWild
                      ? sortMode === 'earliest'
                        ? t('planner.rankEarliest')
                        : t('planner.rankShortest')
                      : t('planner.rankShortest')
                  "
                  :default-open="pathway.rank === 1 && pathway.recipe.length > 0"
                />
              </div>

              <div class="flex flex-col items-center gap-2 pt-1 text-center">
                <Button
                  v-if="hasMoreToShow"
                  variant="outline"
                  class="rounded-xl"
                  @click="showMore"
                >
                  <ChevronDown class="size-3.5" />
                  {{
                    t('planner.showMore', {
                      count: result.pathways.length - displayedPathways.length,
                    })
                  }}
                </Button>
                <p
                  v-if="result.truncated"
                  class="flex max-w-md items-start justify-center gap-1.5 text-xs leading-relaxed text-muted-foreground"
                >
                  <Info class="mt-0.5 size-3.5 shrink-0" />
                  <span>
                    {{ t('planner.truncated', { count: result.pathways.length }, result.pathways.length) }}
                  </span>
                </p>
                <p
                  v-else-if="result.pathways.length > 1"
                  class="text-xs text-muted-foreground"
                >
                  {{
                    isWild
                      ? sortMode === 'earliest'
                        ? t('planner.rankedEarliest')
                        : t('planner.rankedShortest')
                      : t('planner.rankedOwned')
                  }}
                </p>
                <p v-if="isWild" class="max-w-md text-xs leading-relaxed text-muted-foreground">
                  {{ t('planner.wildFootnote') }}
                </p>
              </div>
            </template>
          </div>

          <div
            v-else
            class="relative overflow-hidden rounded-3xl border border-dashed border-border/90 bg-card/60 p-6 sm:p-8 lg:p-10"
          >
            <div
              class="pointer-events-none absolute -top-10 -right-10 size-44 rounded-full bg-primary/8 blur-2xl"
            ></div>
            <div class="relative">
              <span
                class="inline-flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary"
              >
                <component :is="isWild ? MapPin : Dna" class="size-6" />
              </span>
              <h2 class="mt-4 text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
                {{ isWild ? t('planner.emptyWildTitle') : t('planner.emptyOwnedTitle') }}
              </h2>
              <p class="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
                {{ isWild ? t('planner.emptyWildBody') : t('planner.emptyOwnedBody') }}
              </p>

              <div v-if="isWild" class="mt-6 grid gap-2 sm:grid-cols-3">
                <div class="rounded-2xl border border-border/70 bg-background/70 p-3">
                  <span
                    class="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary"
                  >
                    <PawPrint class="size-3.5" />
                  </span>
                  <p class="mt-2 text-xs font-bold text-foreground">
                    {{ t('planner.emptyStepTargetTitle') }}
                  </p>
                  <p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {{ t('planner.emptyStepTargetWildBody') }}
                  </p>
                </div>
                <div class="rounded-2xl border border-border/70 bg-background/70 p-3">
                  <span
                    class="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary"
                  >
                    <MapPin class="size-3.5" />
                  </span>
                  <p class="mt-2 text-xs font-bold text-foreground">
                    {{ t('planner.emptyStepWildTitle') }}
                  </p>
                  <p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {{ t('planner.emptyStepWildBody') }}
                  </p>
                </div>
                <div class="rounded-2xl border border-border/70 bg-background/70 p-3">
                  <span
                    class="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary"
                  >
                    <Check class="size-3.5" />
                  </span>
                  <p class="mt-2 text-xs font-bold text-foreground">
                    {{ t('planner.emptyStepOwnedWildTitle') }}
                  </p>
                  <p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {{ t('planner.emptyStepOwnedWildBody') }}
                  </p>
                </div>
              </div>

              <div v-else class="mt-6 grid gap-2 sm:grid-cols-3">
                <div class="rounded-2xl border border-border/70 bg-background/70 p-3">
                  <span
                    class="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary"
                  >
                    <PawPrint class="size-3.5" />
                  </span>
                  <p class="mt-2 text-xs font-bold text-foreground">
                    {{ t('planner.emptyStepTargetTitle') }}
                  </p>
                  <p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {{ t('planner.emptyStepTargetOwnedBody') }}
                  </p>
                </div>
                <div class="rounded-2xl border border-border/70 bg-background/70 p-3">
                  <span
                    class="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary"
                  >
                    <Check class="size-3.5" />
                  </span>
                  <p class="mt-2 text-xs font-bold text-foreground">
                    {{ t('planner.emptyStepOwnedTitle') }}
                  </p>
                  <p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {{ t('planner.emptyStepOwnedBody') }}
                  </p>
                </div>
                <div class="rounded-2xl border border-border/70 bg-background/70 p-3">
                  <span
                    class="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary"
                  >
                    <Sparkles class="size-3.5" />
                  </span>
                  <p class="mt-2 text-xs font-bold text-foreground">
                    {{ t('planner.emptyStepRouteTitle') }}
                  </p>
                  <p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {{ t('planner.emptyStepRouteBody') }}
                  </p>
                </div>
              </div>

              <div class="mt-6 flex flex-wrap items-center gap-3">
                <Button variant="outline" size="sm" class="rounded-xl" @click="runExample">
                  <Sparkles class="size-3.5" />
                  {{
                    isWild
                      ? exampleWildLabel
                      : exampleOwnedLabel
                  }}
                </Button>
                <span class="text-xs text-muted-foreground">
                  {{
                    isWild
                      ? exampleWildNote
                      : t('planner.exampleOwnedNote')
                  }}
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.level-range {
  height: 0.5rem;
  cursor: pointer;
  appearance: none;
  border-radius: 9999px;
  background: linear-gradient(
    to right,
    var(--primary) 0%,
    var(--primary) var(--fill),
    var(--muted) var(--fill),
    var(--muted) 100%
  );
  outline: none;
}

.level-range::-webkit-slider-thumb {
  width: 1.15rem;
  height: 1.15rem;
  cursor: pointer;
  appearance: none;
  border: 3px solid var(--background);
  border-radius: 9999px;
  background: var(--primary);
  box-shadow:
    0 0 0 1px var(--border),
    0 2px 4px oklch(0 0 0 / 0.15);
}

.level-range::-moz-range-thumb {
  width: 1.15rem;
  height: 1.15rem;
  cursor: pointer;
  border: 3px solid var(--background);
  border-radius: 9999px;
  background: var(--primary);
  box-shadow:
    0 0 0 1px var(--border),
    0 2px 4px oklch(0 0 0 / 0.15);
}

.level-range:focus-visible {
  box-shadow: 0 0 0 3px oklch(from var(--ring) l c h / 0.3);
}
</style>
