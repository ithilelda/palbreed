<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  Dna,
  GitBranch,
  MapPin,
  PawPrint,
  Sparkles,
} from '@lucide/vue'
import PalAvatar from './PalAvatar.vue'
import { Button } from '@/components/ui/button'
import { regionDisplayName } from '@/i18n'
import { activeSkillsById, passivesById, palsById } from '@/lib/data'
import { activeSkillName, palName, passiveName } from '@/lib/pal-display'
import type { Pathway } from '@/lib/pathways'
import type { SkillSource } from '@/lib/search'
import type { Pal, PalId } from '@/lib/types'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    pathway: Pathway
    defaultOpen?: boolean
    mode?: 'owned' | 'wild'
    highlight?: string
  }>(),
  { defaultOpen: false, mode: 'owned', highlight: 'Shortest' },
)

const open = ref(props.defaultOpen)

function pal(id: PalId): Pal {
  const found = palsById.get(id)
  if (!found) throw new Error(`Unknown pal id: ${id}`)
  return found
}

function regionName(id: string): string {
  return regionDisplayName(id)
}

function genderLabel(gender: 'Male' | 'Female'): string {
  return t(`gender.${gender}`)
}

function passiveLabel(id: string): string {
  const passive = passivesById.get(id)
  return passive ? passiveName(passive) : id
}

function goalLabel(): string | null {
  const goal = props.pathway.goal
  if (!goal) return null
  if (goal.kind === 'passive') {
    return t('pathway.goalPassive', {
      name: goal.passives.map(passiveLabel).join(', '),
    })
  }
  const skill = activeSkillsById.get(goal.skill)
  return t('pathway.goalActive', {
    name: skill ? activeSkillName(skill) : goal.skill,
  })
}

function sourceLabel(source: SkillSource, levelUpTo?: number): string {
  if (source === 'learnset' && levelUpTo !== undefined) {
    return t('pathway.sourceLearnsetLevel', { level: levelUpTo })
  }
  return t(`pathway.sources.${source}`)
}

const directWildCatch = computed(
  () => props.pathway.recipe.length === 0 && props.pathway.wildCatches.length > 0,
)
</script>

<template>
  <article
    :class="[
      'overflow-hidden rounded-2xl border bg-card shadow-sm transition-all duration-200',
      open ? 'border-primary/30 shadow-md shadow-primary/5' : 'border-border/80 hover:border-primary/25',
    ]"
  >
    <div class="flex items-start gap-3 p-4 sm:gap-4 sm:p-5">
      <div
        :class="[
          'flex size-10 shrink-0 items-center justify-center rounded-2xl text-sm font-extrabold tracking-tight',
          pathway.rank === 1
            ? 'bg-primary text-primary-foreground shadow-sm shadow-primary/20'
            : 'bg-secondary text-secondary-foreground',
        ]"
      >
        #{{ pathway.rank }}
      </div>

      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 class="text-base font-extrabold tracking-tight text-foreground">
            {{ t('pathway.route', { rank: pathway.rank }) }}
          </h3>
          <span
            v-if="pathway.rank === 1"
            class="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary"
          >
            <Sparkles class="size-3" />
            {{ highlight }}
          </span>
          <span
            v-if="goalLabel()"
            class="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700"
          >
            <Sparkles class="size-3" />
            {{ goalLabel() }}
          </span>
          <span
            v-if="pathway.cost === 0"
            class="inline-flex items-center rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-700"
          >
            {{ t('pathway.alreadyOwned') }}
          </span>
        </div>

        <div class="mt-2 flex flex-wrap items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <span class="inline-flex items-center gap-1.5 rounded-lg bg-muted/70 px-2 py-1">
            <Clock class="size-3.5 text-primary/80" />
            <template v-if="mode === 'wild'">
              {{ t('pathway.earliestTime', { time: pathway.cost }) }}
            </template>
            <template v-else>
              {{ t('pathway.generationsDeep', { count: pathway.cost }, pathway.cost) }}
            </template>
          </span>
          <span
            v-if="mode === 'wild'"
            class="inline-flex items-center gap-1.5 rounded-lg bg-muted/70 px-2 py-1"
          >
            <Dna class="size-3.5 text-primary/80" />
            {{ t('pathway.generationsDeep', { count: pathway.depth }, pathway.depth) }}
          </span>
          <span class="inline-flex items-center gap-1.5 rounded-lg bg-muted/70 px-2 py-1">
            <GitBranch class="size-3.5 text-primary/80" />
            {{ t('pathway.breeds', { count: pathway.steps }, pathway.steps) }}
          </span>
          <span
            v-if="pathway.ownedUsed.length > 0"
            class="inline-flex items-center gap-1.5 rounded-lg bg-muted/70 px-2 py-1"
          >
            <PawPrint class="size-3.5 text-primary/80" />
            {{ t('pathway.owned', { count: pathway.ownedUsed.length }, pathway.ownedUsed.length) }}
          </span>
        </div>

        <div
          v-if="pathway.wildCatches.length > 0"
          class="mt-2.5 space-y-1.5"
        >
          <div
            class="flex items-center gap-1 text-[10px] font-bold tracking-wider text-primary/80 uppercase"
          >
            <MapPin class="size-3" />
            {{ t('pathway.catch') }}
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <span
              v-for="catchItem in pathway.wildCatches"
              :key="catchItem.pal"
              class="inline-flex items-center gap-1 rounded-full border border-border/70 bg-background py-0.5 pr-2 pl-1 text-[11px] font-semibold text-foreground shadow-xs"
              :title="t('pathway.catchTooltip', {
                name: palName(pal(catchItem.pal)),
                min: catchItem.spawn.levelMin,
                max: catchItem.spawn.levelMax,
                region: regionName(catchItem.spawn.region),
                area: catchItem.spawn.area,
              }) + (catchItem.spawn.time === 'night' ? ' · ' + t('pathway.nightOnly') : '')"
            >
              <PalAvatar :pal="pal(catchItem.pal)" size="xs" />
              {{ palName(pal(catchItem.pal)) }}
              <span class="rounded-full bg-primary/10 px-1.5 text-[10px] font-extrabold text-primary">
                {{ t('common.level', { level: catchItem.spawn.levelMin }) }}
              </span>
              <span class="hidden text-[10px] font-medium text-muted-foreground sm:inline">
                {{ regionName(catchItem.spawn.region) }}
              </span>
              <span
                v-for="passiveId in catchItem.passives ?? []"
                :key="passiveId"
                class="rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold text-violet-700"
              >
                {{ passiveLabel(passiveId) }}
              </span>
              <span
                v-if="catchItem.skillSource"
                class="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"
              >
                {{ sourceLabel(catchItem.skillSource, catchItem.levelUpTo) }}
              </span>
            </span>
          </div>
        </div>

        <p v-if="pathway.cost === 0" class="mt-2.5 text-sm leading-relaxed text-muted-foreground">
          {{ t('pathway.ownedBody', { name: palName(pal(pathway.plan.pal)) }) }}
          <template v-for="starter in pathway.ownedStarters" :key="`${starter.pal}-${starter.passives?.join(',') ?? ''}-${starter.skillSource ?? ''}`">
            <span
              v-for="passiveId in starter.passives ?? []"
              :key="passiveId"
              class="ml-1 inline-flex rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold text-violet-700"
            >
              {{ passiveLabel(passiveId) }}
            </span>
            <span
              v-if="starter.skillSource"
              class="ml-1 inline-flex rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"
            >
              {{ sourceLabel(starter.skillSource, starter.levelUpTo) }}
            </span>
          </template>
        </p>
        <p
          v-else-if="directWildCatch"
          class="mt-2.5 flex items-start gap-1.5 text-xs leading-relaxed text-muted-foreground"
        >
          <CheckCircle2 class="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
          {{ t('pathway.directCatch', { name: palName(pal(pathway.plan.pal)) }) }}
        </p>
        <p v-else class="mt-2.5 text-xs leading-relaxed text-muted-foreground">
          {{ t('pathway.uses', { unique: pathway.uniqueSteps, formula: pathway.formulaSteps }) }}
        </p>
      </div>

      <Button
        v-if="pathway.recipe.length > 0"
        variant="outline"
        size="sm"
        class="shrink-0 rounded-xl"
        :aria-expanded="open"
        @click="open = !open"
      >
        <span class="hidden sm:inline">
          {{ t(open ? 'pathway.hide' : 'pathway.view') }} {{ t('pathway.steps') }}
        </span>
        <span class="sm:hidden">{{ open ? t('pathway.hide') : t('pathway.steps') }}</span>
        <ChevronDown
          :class="['size-3.5 transition-transform duration-200', open ? 'rotate-180' : '']"
        />
      </Button>
    </div>

    <Transition
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="-translate-y-1 opacity-0"
      enter-to-class="translate-y-0 opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="translate-y-0 opacity-100"
      leave-to-class="-translate-y-1 opacity-0"
    >
      <div
        v-if="open && pathway.recipe.length > 0"
        class="border-t border-border/70 bg-muted/25 px-4 py-4 sm:px-5"
      >
        <div v-if="pathway.ownedUsed.length > 0" class="flex flex-wrap items-center gap-2">
          <span class="text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
            {{ t('pathway.startWith') }}
          </span>
          <span
            v-for="starter in pathway.ownedStarters"
            :key="`${starter.pal}-${starter.passives?.join(',') ?? ''}-${starter.skillSource ?? ''}`"
            class="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background py-0.5 pr-2.5 pl-1 text-xs font-semibold text-foreground shadow-xs"
          >
            <PalAvatar :pal="pal(starter.pal)" size="xs" />
            {{ palName(pal(starter.pal)) }}
            <span
              v-for="passiveId in starter.passives ?? []"
              :key="passiveId"
              class="rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold text-violet-700"
            >
              {{ passiveLabel(passiveId) }}
            </span>
            <span
              v-if="starter.skillSource"
              class="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"
            >
              {{ sourceLabel(starter.skillSource, starter.levelUpTo) }}
            </span>
          </span>
        </div>

        <div class="mt-3 flex items-center justify-between gap-3">
          <p class="text-xs text-muted-foreground">
            {{ t('pathway.followSteps', { count: pathway.recipe.length }, pathway.recipe.length) }}
          </p>
          <span
            v-if="pathway.recipe.length > 6"
            class="shrink-0 text-[11px] font-medium text-muted-foreground"
          >
            {{ t('pathway.scrollAll') }}
          </span>
        </div>

        <ol class="mt-2.5 max-h-[22rem] space-y-1.5 overflow-y-auto overscroll-contain pr-1 sm:max-h-[28rem]">
          <li
            v-for="(step, index) in pathway.recipe"
            :key="`${index}-${step.child}`"
            class="flex flex-wrap items-center gap-x-2 gap-y-1.5 rounded-xl border border-border/60 bg-background/85 px-2.5 py-2 text-xs shadow-xs sm:px-3"
          >
            <span
              class="flex size-5 shrink-0 items-center justify-center rounded-md bg-muted text-[10px] font-bold text-muted-foreground"
            >
              {{ index + 1 }}
            </span>

            <span class="inline-flex min-w-0 items-center gap-1.5">
              <PalAvatar :pal="pal(step.parents[0])" size="xs" />
              <span class="truncate font-semibold text-foreground">
                {{ palName(pal(step.parents[0])) }}
              </span>
            </span>

            <span class="text-sm font-black text-muted-foreground/70">+</span>

            <span class="inline-flex min-w-0 items-center gap-1.5">
              <PalAvatar :pal="pal(step.parents[1])" size="xs" />
              <span class="truncate font-semibold text-foreground">
                {{ palName(pal(step.parents[1])) }}
              </span>
            </span>

            <ArrowRight class="size-3.5 shrink-0 text-primary/70" />

            <span class="inline-flex min-w-0 items-center gap-1.5 rounded-lg bg-primary/8 px-1.5 py-0.5">
              <PalAvatar :pal="pal(step.child)" size="xs" />
              <span class="truncate font-bold text-foreground">{{ palName(pal(step.child)) }}</span>
            </span>

            <span
              v-for="passiveId in step.passives ?? []"
              :key="passiveId"
              class="rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold text-violet-700"
            >
              {{ passiveLabel(passiveId) }}
            </span>
            <span
              v-if="step.skillSource"
              class="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"
            >
              {{ sourceLabel(step.skillSource, step.levelUpTo) }}
            </span>

            <span
              v-if="step.genders"
              class="ml-auto inline-flex items-center gap-1 rounded-full border border-pink-200 bg-pink-50 px-2 py-0.5 text-[10px] font-bold text-pink-700"
              :title="t('pathway.genderTitle', {
                first: genderLabel(step.genders[0]),
                second: genderLabel(step.genders[1]),
              })"
            >
              {{ t('pathway.genderOnly') }}
            </span>
            <span
              v-if="step.kind === 'unique'"
              :class="[
                'rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700',
                step.genders ? '' : 'ml-auto',
              ]"
            >
              {{ t('pathway.specialRecipe') }}
            </span>
          </li>
        </ol>
      </div>
    </Transition>
  </article>
</template>
