<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { palName, primaryElementStyle } from '@/lib/pal-display'
import type { Pal } from '@/lib/types'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    pal: Pal
    size?: 'xs' | 'sm' | 'md' | 'lg'
    ring?: boolean
  }>(),
  { size: 'md', ring: true },
)

const sizeClass = computed(() => {
  switch (props.size) {
    case 'xs':
      return 'size-5 rounded-md text-[10px]'
    case 'sm':
      return 'size-7 rounded-lg text-xs'
    case 'lg':
      return 'size-14 rounded-2xl text-xl sm:size-16 sm:text-2xl'
    default:
      return 'size-9 rounded-xl text-sm'
  }
})

const initial = computed(() => palName(props.pal).trim().charAt(0).toUpperCase() || '?')
const tone = computed(() => primaryElementStyle(props.pal))
</script>

<template>
  <span
    aria-hidden="true"
    :title="t('pathway.iconPlaceholder', { name: palName(pal) })"
    :class="[
      'relative inline-flex shrink-0 items-center justify-center bg-gradient-to-br font-extrabold tracking-tight shadow-inner select-none',
      sizeClass,
      tone.avatar,
      ring ? 'ring-1 ring-black/5' : '',
    ]"
  >
    <span class="absolute inset-x-1 top-0.5 h-1/3 rounded-full bg-white/35 blur-[1px]"></span>
    <span class="relative">{{ initial }}</span>
  </span>
</template>
