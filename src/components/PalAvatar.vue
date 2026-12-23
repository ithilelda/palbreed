<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { palName, primaryElementStyle } from '@/lib/pal-display'
import { palIconUrl } from '@/lib/pal-icons'
import type { Pal } from '@/lib/types'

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
      return 'size-8 rounded-lg text-xs'
    case 'sm':
      return 'size-10 rounded-xl text-sm'
    case 'lg':
      return 'size-20 rounded-3xl text-3xl sm:size-24 sm:text-4xl'
    default:
      return 'size-12 rounded-2xl text-lg'
  }
})

const initial = computed(() => palName(props.pal).trim().charAt(0).toUpperCase() || '?')
const tone = computed(() => primaryElementStyle(props.pal))
const iconUrl = computed(() => palIconUrl(props.pal.id))
const failed = ref(false)
watch(iconUrl, () => {
  failed.value = false
})
</script>

<template>
  <span
    aria-hidden="true"
    :title="palName(pal)"
    :class="[
      'relative inline-flex shrink-0 items-center justify-center overflow-hidden bg-gradient-to-br font-extrabold tracking-tight shadow-inner select-none',
      sizeClass,
      tone.avatar,
      ring ? 'ring-1 ring-black/5' : '',
    ]"
  >
    <img
      v-if="iconUrl && !failed"
      :src="iconUrl"
      alt=""
      draggable="false"
      loading="lazy"
      decoding="async"
      class="relative size-full object-contain"
      @error="failed = true"
    />
    <template v-else>
      <span class="absolute inset-x-1 top-0.5 h-1/3 rounded-full bg-white/35 blur-[1px]"></span>
      <span class="relative">{{ initial }}</span>
    </template>
  </span>
</template>
