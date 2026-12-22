<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowRight, ChevronDown, Info, LoaderCircle, MapPin, Sparkles } from '@lucide/vue'
import PalAvatar from '@/components/PalAvatar.vue'
import PalPicker from '@/components/PalPicker.vue'
import PathwayCard from '@/components/PathwayCard.vue'
import RegionPicker from '@/components/RegionPicker.vue'
import SkillPicker, { type SkillOption } from '@/components/SkillPicker.vue'
import { Button } from '@/components/ui/button'
import {
  findActiveSkillPathways,
  findPassivePathways,
  mergePathwayResults,
  sortPathways,
  type PathwaySearchResult,
  type PathwaySort,
} from '@/lib/pathways'
import { activeSkills, activeSkillsById, pals, palsById, passives, passivesById, regions } from '@/lib/data'
import {
  activeSkillName,
  elementLabel,
  elementStyle,
  palName,
  paldeckLabel,
  passiveName,
  selectablePals,
} from '@/lib/pal-display'
import type { Pal, PalId, Region } from '@/lib/types'

type GoalKind = 'passive' | 'active'

const { t } = useI18n()

const goalKind = ref<GoalKind>('active')
const targetId = ref<string | null>(null)
const passiveId = ref<string | null>(null)
const activeSkillId = ref<string | null>(null)
const selectedRegions = ref<string[]>([])
const includeEggMoves = ref(false)
const levelCap = ref(Math.max(1, ...regions.map((region) => region.levelMax ?? 1)))
const result = ref<PathwaySearchResult | null>(null)
const searching = ref(false)
const error = ref<string | null>(null)
const visibleCount = ref(4)
const sortMode = ref<PathwaySort>('earliest')
const resultsAnchor = ref<HTMLElement | null>(null)

let runId = 0

const pickerPals = computed(() => selectablePals(pals))
const regionOptions = computed<Region[]>(() =>
  [...regions].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
)
const maxLevelCap = computed(() =>
  Math.max(1, ...regionOptions.value.map((region) => region.levelMax ?? 1)),
)

const specificPassives = computed(() =>
  passives.filter(
    (passive) =>
      !passive.rollable &&
      pals.some((pal) => pal.innatePassives.includes(passive.id)),
  ),
)
const inheritableSkills = computed(() => activeSkills.filter((skill) => skill.inheritable))

const passiveOptions = computed<SkillOption[]>(() =>
  specificPassives.value
    .map((passive) => ({
      id: passive.id,
      label: passiveName(passive),
      searchText: `${passive.name} ${passive.id}`,
    }))
    .sort((a, b) => a.label.localeCompare(b.label)),
)
const activeSkillOptions = computed<SkillOption[]>(() =>
  inheritableSkills.value
    .map((skill) => ({
      id: skill.id,
      label: activeSkillName(skill),
      subtitle: skill.element ? elementLabel(skill.element) : undefined,
      searchText: `${skill.name} ${skill.id}`,
    }))
    .sort((a, b) => a.label.localeCompare(b.label)),
)

const targetPal = computed(() => (targetId.value ? palById(targetId.value) : null))
const selectedRegionObjs = computed(() => {
  const picked = new Set(selectedRegions.value)
  return regionOptions.value.filter((region) => picked.has(region.id))
})
const reachableRegions = computed(() =>
  selectedRegionObjs.value.filter((region) => (region.levelMin ?? 1) <= levelCap.value),
)
const goalSkillId = computed(() =>
  goalKind.value === 'passive' ? passiveId.value : activeSkillId.value,
)

const canSearch = computed(
  () =>
    !searching.value &&
    targetId.value !== null &&
    goalSkillId.value !== null &&
    selectedRegions.value.length > 0 &&
    reachableRegions.value.length > 0,
)

const buttonHint = computed(() => {
  if (!targetId.value) return t('skills.needTarget')
  if (!goalSkillId.value) return t('skills.needGoalSkill')
  if (selectedRegions.value.length === 0) return t('skills.wildRegionsHint')
  if (reachableRegions.value.length === 0) {
    return t('planner.wildHintNoReachable', { cap: levelCap.value })
  }
  return t('skills.findHint', { cap: levelCap.value })
})

const resultTarget = computed(() =>
  result.value ? (palsById.get(result.value.target) ?? null) : null,
)
const sortedPathways = computed(() =>
  result.value ? sortPathways(result.value.pathways, sortMode.value) : [],
)
const displayedPathways = computed(() => sortedPathways.value.slice(0, visibleCount.value))
const hasMoreToShow = computed(() => sortedPathways.value.length > displayedPathways.value.length)

function palById(id: PalId): Pal {
  const pal = palsById.get(id)
  if (!pal) throw new Error(`Unknown pal id: ${id}`)
  return pal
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

function setGoalKind(next: GoalKind): void {
  if (goalKind.value === next) return
  goalKind.value = next
}

watch(
  [targetId, goalKind, passiveId, activeSkillId, selectedRegions, levelCap, includeEggMoves],
  () => {
    runId++
    result.value = null
    error.value = null
    searching.value = false
  },
  { deep: true },
)

async function handleFind(): Promise<void> {
  const target = targetId.value
  if (!target || !canSearch.value) return
  const currentGoal = goalKind.value
  const passiveGoal = passiveId.value
  const activeGoal = activeSkillId.value
  const pickedRegions = [...selectedRegions.value]
  const cap = levelCap.value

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
      includeBosses: true,
      allowWild: true,
      regions: pickedRegions,
      levelCap: cap,
      useEggMoves: includeEggMoves.value,
    }

    const runGoal = (objective: 'cost' | 'depth'): PathwaySearchResult => {
      const options = { ...baseOptions, objective }
      if (currentGoal === 'passive') {
        return findPassivePathways(target, [passiveGoal!], [], options)
      }
      return findActiveSkillPathways(target, activeGoal!, [], options)
    }

    const found = mergePathwayResults(target, [runGoal('cost'), runGoal('depth')])
    if (currentRun !== runId) return
    result.value = found
    await nextTick()
    if (window.matchMedia('(max-width: 1023px)').matches) {
      resultsAnchor.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  } catch (caught) {
    if (currentRun !== runId) return
    error.value = caught instanceof Error ? caught.message : t('planner.errorFallback')
  } finally {
    if (currentRun === runId) searching.value = false
  }
}

async function runExample(): Promise<void> {
  sortMode.value = 'earliest'
  targetId.value = 'SheepBall'
  goalKind.value = 'active'
  activeSkillId.value = 'WindCutter'
  passiveId.value = null
  includeEggMoves.value = false
  selectedRegions.value = ['grasslands']
  levelCap.value = 20
  await nextTick()
  await handleFind()
}

const exampleLabel = computed(() =>
  t('skills.exampleFindLabel', {
    target: palName(palById('SheepBall')),
    skill: activeSkillName(activeSkillsById.get('WindCutter')!),
  }),
)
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
          {{ t('skills.badge') }}
        </div>
        <h1
          class="mt-4 text-3xl leading-[1.04] font-black tracking-[-0.03em] text-foreground sm:text-5xl lg:text-6xl"
        >
          {{ t('skills.title') }}
        </h1>
        <p class="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
          {{ t('skills.intro') }}
        </p>
      </section>

      <div class="grid items-start gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:gap-7">
        <section
          class="min-w-0 rounded-3xl border border-border/80 bg-card/90 p-4 shadow-sm backdrop-blur-sm sm:p-5"
        >
          <div class="flex items-start justify-between gap-3">
            <div>
              <p class="text-[11px] font-bold tracking-[0.18em] text-primary/80 uppercase">
                {{ t('skills.findEyebrow') }}
              </p>
              <h2 class="mt-1 text-lg font-extrabold tracking-tight text-foreground">
                {{ t('skills.buildPlan') }}
              </h2>
            </div>
            <span
              class="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-muted-foreground"
            >
              <MapPin class="size-3 text-primary" />
              {{ t('skills.findOn') }}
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
                  {{ t('skills.stepTarget') }}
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

            <div>
              <div class="mb-2 flex items-center gap-2 text-sm font-bold text-foreground">
                <span
                  class="flex size-5 items-center justify-center rounded-full bg-primary text-[10px] font-extrabold text-primary-foreground"
                >
                  2
                </span>
                {{ t('skills.stepGoal') }}
              </div>
              <div class="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  :aria-pressed="goalKind === 'passive'"
                  :class="[
                    'rounded-xl border px-3 py-2.5 text-left transition-colors',
                    goalKind === 'passive'
                      ? 'border-primary/50 bg-primary/8'
                      : 'border-border/70 bg-background/70 hover:border-primary/30',
                  ]"
                  @click="setGoalKind('passive')"
                >
                  <span class="block text-xs font-extrabold text-foreground">
                    {{ t('skills.goalPassive') }}
                  </span>
                  <span class="mt-0.5 block text-[10px] leading-relaxed text-muted-foreground">
                    {{ t('skills.goalPassiveDesc') }}
                  </span>
                </button>
                <button
                  type="button"
                  :aria-pressed="goalKind === 'active'"
                  :class="[
                    'rounded-xl border px-3 py-2.5 text-left transition-colors',
                    goalKind === 'active'
                      ? 'border-primary/50 bg-primary/8'
                      : 'border-border/70 bg-background/70 hover:border-primary/30',
                  ]"
                  @click="setGoalKind('active')"
                >
                  <span class="block text-xs font-extrabold text-foreground">
                    {{ t('skills.goalActive') }}
                  </span>
                  <span class="mt-0.5 block text-[10px] leading-relaxed text-muted-foreground">
                    {{ t('skills.goalActiveDesc') }}
                  </span>
                </button>
              </div>

              <div v-if="goalKind === 'passive'" class="mt-2.5">
                <SkillPicker
                  v-model="passiveId"
                  :options="passiveOptions"
                  :placeholder="t('skills.passivePlaceholder')"
                  :search-placeholder="t('skills.passiveSearch')"
                />
              </div>
              <div v-else class="mt-2.5">
                <SkillPicker
                  v-model="activeSkillId"
                  :options="activeSkillOptions"
                  :placeholder="t('skills.activePlaceholder')"
                  :search-placeholder="t('skills.activeSearch')"
                />
              </div>
            </div>

            <label
              class="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border/70 bg-muted/20 px-3 py-2.5 transition-colors hover:border-primary/35"
            >
              <input
                v-model="includeEggMoves"
                type="checkbox"
                class="mt-0.5 size-4 shrink-0 accent-primary"
              />
              <span class="min-w-0">
                <span class="block text-xs font-extrabold text-foreground">
                  {{ t('skills.includeEggMoves') }}
                </span>
                <span class="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
                  {{ t('skills.includeEggMovesHint') }}
                </span>
              </span>
            </label>

            <div>
              <div class="mb-1.5 flex items-center justify-between gap-2">
                <label class="flex items-center gap-2 text-sm font-bold text-foreground">
                  <span
                    class="flex size-5 items-center justify-center rounded-full bg-primary text-[10px] font-extrabold text-primary-foreground"
                  >
                    3
                  </span>
                  {{ t('skills.stepStartFind') }}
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
                {{ t('skills.findRegionsIntro') }}
              </p>

              <RegionPicker
                v-model="selectedRegions"
                :regions="regionOptions"
                :level-cap="levelCap"
              />

              <div class="mt-3 rounded-2xl border border-border/70 bg-muted/30 p-3">
                <div class="flex items-center justify-between gap-2">
                  <label for="skill-level-cap" class="text-xs font-bold text-foreground">
                    {{ t('planner.levelCap') }}
                  </label>
                  <span
                    class="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-extrabold text-primary"
                  >
                    {{ t('common.level', { level: levelCap }) }}
                  </span>
                </div>
                <input
                  id="skill-level-cap"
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
              {{ searching ? t('planner.buttonLoading') : t('skills.buttonFind') }}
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
                  {{ t('skills.loadingFind') }}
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
                  {{ t('skills.resultsWildEyebrow') }}
                </p>
                <h2 class="mt-1 text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
                  <i18n-t keypath="skills.resultsTitle" tag="span">
                    <template #name>
                      <span class="text-primary">{{ palName(resultTarget) }}</span>
                    </template>
                  </i18n-t>
                </h2>
              </div>
              <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                <span class="rounded-full bg-secondary px-2.5 py-1 text-secondary-foreground">
                  {{ t('planner.routesFound', { count: result.pathways.length }, result.pathways.length) }}
                </span>
                <div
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
              </div>
            </div>

            <div
              v-if="!result.found"
              class="rounded-3xl border border-border/80 bg-card p-6 text-center shadow-sm sm:p-8"
            >
              <span
                class="mx-auto flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground"
              >
                <Sparkles class="size-6" />
              </span>
              <h3 class="mt-4 text-lg font-extrabold tracking-tight text-foreground">
                {{ t('planner.noRouteTitle') }}
              </h3>
              <p class="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
                {{ t('skills.noRouteFind') }}
              </p>
            </div>

            <template v-else>
              <div class="space-y-3">
                <PathwayCard
                  v-for="pathway in displayedPathways"
                  :key="`${result.target}-${pathway.rank}`"
                  :pathway="pathway"
                  mode="wild"
                  :highlight="
                    sortMode === 'earliest'
                      ? t('planner.rankEarliest')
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
                <Sparkles class="size-6" />
              </span>
              <h2 class="mt-4 text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
                {{ t('skills.emptyTitle') }}
              </h2>
              <p class="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
                {{ t('skills.emptyBody') }}
              </p>

              <div class="mt-6 flex flex-wrap items-center gap-3">
                <Button variant="outline" size="sm" class="rounded-xl" @click="runExample">
                  <Sparkles class="size-3.5" />
                  {{ exampleLabel }}
                </Button>
                <span class="text-xs text-muted-foreground">
                  {{ t('skills.exampleNote') }}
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
