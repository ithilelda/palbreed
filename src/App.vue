<script setup lang="ts">
import { RouterLink, RouterView, useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { Dna, Egg, MapPin, Sparkles, Wand2 } from '@lucide/vue'
import LanguageMenu from '@/components/LanguageMenu.vue'

const route = useRoute()
const { t } = useI18n()
</script>

<template>
  <div class="flex min-h-screen flex-col">
    <header class="sticky top-0 z-50 border-b border-border/70 bg-background/80 backdrop-blur-md">
      <div class="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6 lg:px-8">
        <RouterLink
          to="/"
          class="group inline-flex items-center gap-2.5 rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span
            class="flex size-9 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm shadow-primary/25 transition-transform duration-200 group-hover:-rotate-6 sm:size-10"
          >
            <Egg class="size-5 sm:size-6" />
          </span>
          <span class="hidden leading-none sm:block">
            <span class="block text-lg font-black tracking-tight text-foreground">PalBreed</span>
            <span
              class="mt-0.5 block text-xs font-bold tracking-[0.16em] text-muted-foreground uppercase"
            >
              {{ t('app.tagline') }}
            </span>
          </span>
        </RouterLink>

        <div class="flex items-center gap-2">
          <nav
            class="flex items-center gap-0.5 rounded-full border border-border/70 bg-card/70 p-1 shadow-xs sm:gap-1"
            :aria-label="t('app.navAria')"
          >
            <RouterLink
              to="/"
              :class="[
                'inline-flex items-center gap-1 rounded-full px-1 py-1.5 text-xs font-bold whitespace-nowrap transition-colors sm:gap-1.5 sm:px-3 sm:text-sm',
                route.name === 'from-owned'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              ]"
            >
              <Sparkles class="size-3.5" />
              {{ t('app.navQ1') }}
              <span class="hidden sm:inline">{{ t('app.navQ1Label') }}</span>
            </RouterLink>
            <RouterLink
              to="/with-wild"
              :class="[
                'inline-flex items-center gap-1 rounded-full px-1 py-1.5 text-xs font-bold whitespace-nowrap transition-colors sm:gap-1.5 sm:px-3 sm:text-sm',
                route.name === 'with-wild'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              ]"
            >
              <MapPin class="size-3.5" />
              {{ t('app.navQ2') }}
              <span class="hidden md:inline">{{ t('app.navQ2Label') }}</span>
            </RouterLink>
            <RouterLink
              to="/skills"
              :class="[
                'inline-flex items-center gap-1 rounded-full px-1 py-1.5 text-xs font-bold whitespace-nowrap transition-colors sm:gap-1.5 sm:px-3 sm:text-sm',
                route.name === 'skills'
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              ]"
            >
              <Wand2 class="size-3.5" />
              {{ t('app.navQ3') }}
            </RouterLink>
          </nav>
          <LanguageMenu />
        </div>
      </div>
    </header>

    <main class="flex-1">
      <RouterView :key="String(route.name)" />
    </main>

    <footer class="border-t border-border/60 bg-card/40">
      <div
        class="mx-auto flex max-w-7xl flex-col items-start justify-between gap-2 px-4 py-5 text-sm text-muted-foreground sm:flex-row sm:items-center sm:px-6 lg:px-8"
      >
        <p class="inline-flex items-center gap-1.5">
          <Dna class="size-3.5 text-primary/70" />
          {{ t('app.footer') }}
        </p>
        <p>{{ t('app.footerNote') }}</p>
      </div>
    </footer>
  </div>
</template>
