<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import {
  ArrowRight,
  Check,
  ChevronDown,
  Dna,
  Info,
  LoaderCircle,
  PawPrint,
  Sparkles,
  X,
} from '@lucide/vue'
import PalAvatar from '@/components/PalAvatar.vue'
import PalPicker from '@/components/PalPicker.vue'
import PathwayCard from '@/components/PathwayCard.vue'
import { Button } from '@/components/ui/button'
import { findPathways, type PathwaySearchResult } from '@/lib/pathways'
import { pals, palsById } from '@/lib/data'
import { elementStyle, palName, paldeckLabel, selectablePals } from '@/lib/pal-display'
import type { Pal, PalId } from '@/lib/types'

const pickerPals = computed(() => selectablePals(pals))

const targetId = ref<string | null>(null)
const ownedIds = ref<string[]>([])
const result = ref<PathwaySearchResult | null>(null)
const searching = ref(false)
const error = ref<string | null>(null)
const visibleCount = ref(4)
const resultsAnchor = ref<HTMLElement | null>(null)

let runId = 0

const targetPal = computed(() => (targetId.value ? palById(targetId.value) : null))
const targetOwned = computed(
  () => targetId.value !== null && ownedIds.value.includes(targetId.value),
)
const canSearch = computed(
  () => targetId.value !== null && ownedIds.value.length > 0 && !searching.value,
)
const resultTarget = computed(() =>
  result.value ? (palsById.get(result.value.target) ?? null) : null,
)
const displayedPathways = computed(
  () => result.value?.pathways.slice(0, visibleCount.value) ?? [],
)
const hasMoreToShow = computed(
  () => (result.value?.pathways.length ?? 0) > displayedPathways.value.length,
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

function showMore(): void {
  visibleCount.value += 4
}

watch(
  [targetId, ownedIds],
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
  const owned = [...ownedIds.value]
  if (!target || owned.length === 0) return

  const currentRun = ++runId
  searching.value = true
  error.value = null
  result.value = null
  visibleCount.value = 4

  await new Promise((resolve) => setTimeout(resolve, 40))

  try {
    const found = findPathways(target, owned, { limit: 6, maxAttempts: 100 })
    if (currentRun !== runId) return
    result.value = found
    await nextTick()
    if (window.matchMedia('(max-width: 1023px)').matches) {
      resultsAnchor.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  } catch (caught) {
    if (currentRun !== runId) return
    error.value = caught instanceof Error ? caught.message : 'Something went wrong while searching.'
  } finally {
    if (currentRun === runId) searching.value = false
  }
}

async function runExample(): Promise<void> {
  targetId.value = 'Anubis'
  ownedIds.value = ['SheepBall', 'PinkCat']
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
          Breeding planner · Q1
        </div>
        <h1
          class="mt-4 text-3xl leading-[1.04] font-black tracking-[-0.03em] text-foreground sm:text-5xl lg:text-6xl"
        >
          Hatch your next
          <span class="relative inline-block text-primary">
            favorite Pal.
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
        </h1>
        <p class="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
          Pick the Pal you want and the Pals you already have. We'll map the owned-only breeding
          routes and rank them from shortest to longest.
        </p>
      </section>

      <div class="grid items-start gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:gap-7">
        <section
          class="min-w-0 rounded-3xl border border-border/80 bg-card/90 p-4 shadow-sm backdrop-blur-sm sm:p-5 lg:sticky lg:top-24"
        >
          <div class="flex items-start justify-between gap-3">
            <div>
              <p class="text-[11px] font-bold tracking-[0.18em] text-primary/80 uppercase">
                Your ingredients
              </p>
              <h2 class="mt-1 text-lg font-extrabold tracking-tight text-foreground">
                Build a breeding plan
              </h2>
            </div>
            <span
              class="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-muted-foreground"
            >
              <Check class="size-3 text-primary" />
              Owned only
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
                  Target Pal
                </label>
                <span v-if="targetPal" class="text-[11px] font-medium text-muted-foreground">
                  {{ paldeckLabel(targetPal) }}
                </span>
              </div>
              <PalPicker
                v-model="targetId"
                :pals="pickerPals"
                placeholder="Pick the Pal you want"
                search-placeholder="Search target Pals..."
              />
            </div>

            <div>
              <div class="mb-1.5 flex items-center justify-between gap-2">
                <label class="flex items-center gap-2 text-sm font-bold text-foreground">
                  <span
                    class="flex size-5 items-center justify-center rounded-full bg-primary text-[10px] font-extrabold text-primary-foreground"
                  >
                    2
                  </span>
                  Your Pals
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
                  Clear all
                </button>
              </div>
              <p class="mb-2.5 text-xs leading-relaxed text-muted-foreground">
                Add every Pal you already have. They cost nothing to use.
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
                    :aria-label="`Remove ${palName(palById(id))}`"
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
                placeholder="Add a Pal you own"
                search-placeholder="Search your Pals..."
                @update:model-value="addOwned"
              />
            </div>

            <div
              v-if="targetPal"
              class="flex items-center gap-3 rounded-2xl border border-border/70 bg-muted/30 p-3"
            >
              <PalAvatar :pal="targetPal" size="md" />
              <div class="min-w-0 flex-1">
                <p class="text-[10px] font-bold tracking-wider text-muted-foreground uppercase">
                  Target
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
                  {{ element }}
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
              {{ searching ? 'Mapping routes...' : 'Find breeding pathways' }}
              <ArrowRight v-if="!searching" class="ml-auto size-4" />
            </Button>

            <p class="text-center text-[11px] leading-relaxed text-muted-foreground">
              Uses only the Pals above — no wild catches or other Pals.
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
                  Mapping your breeding routes
                </h2>
                <p class="mt-0.5 text-sm text-muted-foreground">
                  Searching owned-only combinations and ranking the results...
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
              That search hit a snag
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
                  Breeding routes
                </p>
                <h2 class="mt-1 text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
                  Ways to get
                  <span class="text-primary">{{ palName(resultTarget) }}</span>
                </h2>
              </div>
              <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                <span class="rounded-full bg-secondary px-2.5 py-1 text-secondary-foreground">
                  {{ result.pathways.length }}
                  {{ result.pathways.length === 1 ? 'route' : 'routes' }} found
                </span>
                <span class="rounded-full bg-muted px-2.5 py-1 text-muted-foreground">
                  Shortest first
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
                No owned-only route yet
              </h3>
              <p class="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
                These Pals can't breed their way to {{ palName(resultTarget) }} on their own. Try
                adding another Pal you own, or pick a closer target.
              </p>
            </div>

            <template v-else>
              <div
                v-if="targetOwned"
                class="flex items-start gap-2.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-900"
              >
                <Check class="mt-0.5 size-4 shrink-0 text-emerald-600" />
                <p class="leading-relaxed">
                  <span class="font-bold">{{ palName(resultTarget) }}</span> is already in your
                  collection — no breeding required.
                </p>
              </div>

              <div class="space-y-3">
                <PathwayCard
                  v-for="pathway in displayedPathways"
                  :key="`${result.target}-${pathway.rank}`"
                  :pathway="pathway"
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
                  Show more routes ({{ result.pathways.length - displayedPathways.length }} left)
                </Button>
                <p
                  v-if="result.truncated"
                  class="flex max-w-md items-start justify-center gap-1.5 text-xs leading-relaxed text-muted-foreground"
                >
                  <Info class="mt-0.5 size-3.5 shrink-0" />
                  <span>
                    Showing the {{ result.pathways.length }} shortest routes found. There may be more
                    — add or remove Pals to narrow the search.
                  </span>
                </p>
                <p
                  v-else-if="result.pathways.length > 1"
                  class="text-xs text-muted-foreground"
                >
                  Ranked by generations deep, then total breeds.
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
                <Dna class="size-6" />
              </span>
              <h2 class="mt-4 text-xl font-extrabold tracking-tight text-foreground sm:text-2xl">
                Your breeding map starts here
              </h2>
              <p class="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
                Pick a target Pal and add the Pals you already own. We'll show every route we can
                find, shortest first, with a step-by-step recipe to follow.
              </p>

              <div class="mt-6 grid gap-2 sm:grid-cols-3">
                <div class="rounded-2xl border border-border/70 bg-background/70 p-3">
                  <span class="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <PawPrint class="size-3.5" />
                  </span>
                  <p class="mt-2 text-xs font-bold text-foreground">1. Pick your target</p>
                  <p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Choose the Pal you want to hatch.
                  </p>
                </div>
                <div class="rounded-2xl border border-border/70 bg-background/70 p-3">
                  <span class="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Check class="size-3.5" />
                  </span>
                  <p class="mt-2 text-xs font-bold text-foreground">2. Add your Pals</p>
                  <p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    List what's already in your Palbox.
                  </p>
                </div>
                <div class="rounded-2xl border border-border/70 bg-background/70 p-3">
                  <span class="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Sparkles class="size-3.5" />
                  </span>
                  <p class="mt-2 text-xs font-bold text-foreground">3. Follow the route</p>
                  <p class="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    Compare ranked plans and breed step by step.
                  </p>
                </div>
              </div>

              <div class="mt-6 flex flex-wrap items-center gap-3">
                <Button variant="outline" size="sm" class="rounded-xl" @click="runExample">
                  <Sparkles class="size-3.5" />
                  Try Lamball + Cattiva → Anubis
                </Button>
                <span class="text-xs text-muted-foreground">
                  or choose your own Pals in the planner
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>
