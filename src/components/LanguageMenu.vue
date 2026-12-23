<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, ChevronDown, Globe } from '@lucide/vue'
import { SUPPORTED_LOCALES, setLocale, type LocaleCode } from '@/i18n'

const { t, locale } = useI18n()

const open = ref(false)
const root = ref<HTMLElement | null>(null)

const current = computed(
  () => SUPPORTED_LOCALES.find((option) => option.code === locale.value) ?? SUPPORTED_LOCALES[0]!,
)

async function choose(code: LocaleCode): Promise<void> {
  open.value = false
  if (code !== locale.value) await setLocale(code)
}

function onPointerDown(event: PointerEvent): void {
  if (root.value && !root.value.contains(event.target as Node)) open.value = false
}

onMounted(() => document.addEventListener('pointerdown', onPointerDown))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onPointerDown))
</script>

<template>
  <div ref="root" class="relative" @keydown.esc="open = false">
    <button
      type="button"
      class="inline-flex items-center gap-1 rounded-full border border-border/70 bg-card/70 px-1.5 py-1.5 text-xs font-bold whitespace-nowrap text-muted-foreground shadow-xs transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:gap-1.5 sm:px-3 sm:text-sm"
      :aria-label="t('app.language')"
      aria-haspopup="listbox"
      :aria-expanded="open"
      @click="open = !open"
    >
      <Globe class="size-3.5 sm:size-4" />
      {{ current?.short }}
      <ChevronDown
        :class="['size-3 transition-transform duration-200', open ? 'rotate-180' : '']"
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
        role="listbox"
        :aria-label="t('app.language')"
        class="absolute top-full right-0 z-50 mt-2 w-48 overflow-hidden rounded-2xl border border-border bg-popover p-1.5 shadow-xl shadow-foreground/10"
      >
        <button
          v-for="option in SUPPORTED_LOCALES"
          :key="option.code"
          type="button"
          role="option"
          :aria-selected="option.code === locale"
          class="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
          :class="option.code === locale ? 'font-bold text-primary' : 'font-medium text-foreground'"
          @click="choose(option.code)"
        >
          {{ option.label }}
          <Check v-if="option.code === locale" class="size-4 shrink-0" />
        </button>
      </div>
    </Transition>
  </div>
</template>
