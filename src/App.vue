<script setup lang="ts">
import { RouterLink, RouterView, useRoute } from 'vue-router'
import { Dna, Egg, MapPin, Sparkles } from '@lucide/vue'

const route = useRoute()
</script>

<template>
  <div class="flex min-h-screen flex-col">
    <header class="sticky top-0 z-50 border-b border-border/70 bg-background/80 backdrop-blur-md">
      <div class="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <RouterLink
          to="/"
          class="group inline-flex items-center gap-2.5 rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <span
            class="flex size-9 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm shadow-primary/25 transition-transform duration-200 group-hover:-rotate-6"
          >
            <Egg class="size-5" />
          </span>
          <span class="leading-none">
            <span class="block text-base font-black tracking-tight text-foreground">PalBreed</span>
            <span
              class="mt-0.5 block text-[10px] font-bold tracking-[0.16em] text-muted-foreground uppercase"
            >
              Breeding planner
            </span>
          </span>
        </RouterLink>

        <nav
          class="flex items-center gap-1 rounded-full border border-border/70 bg-card/70 p-1 shadow-xs"
          aria-label="Planner sections"
        >
          <RouterLink
            to="/"
            :class="[
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-bold transition-colors sm:px-3',
              route.name === 'from-owned'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            ]"
          >
            <Sparkles class="size-3.5" />
            Q1
            <span class="hidden sm:inline">· From my Pals</span>
          </RouterLink>
          <RouterLink
            to="/with-wild"
            :class="[
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-bold transition-colors sm:px-3',
              route.name === 'with-wild'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            ]"
          >
            <MapPin class="size-3.5" />
            Q2
            <span class="hidden md:inline">· Missing Pals</span>
          </RouterLink>
          <span
            class="hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-muted-foreground/55 lg:inline-flex"
            title="Coming later"
          >
            Q3 · Skills
          </span>
        </nav>
      </div>
    </header>

    <main class="flex-1">
      <RouterView :key="String(route.name)" />
    </main>

    <footer class="border-t border-border/60 bg-card/40">
      <div
        class="mx-auto flex max-w-6xl flex-col items-start justify-between gap-2 px-4 py-5 text-xs text-muted-foreground sm:flex-row sm:items-center sm:px-6 lg:px-8"
      >
        <p class="inline-flex items-center gap-1.5">
          <Dna class="size-3.5 text-primary/70" />
          PalBreed · breeding planner preview
        </p>
        <p>Pal icons are placeholders · Data extracted from Palworld 1.0</p>
      </div>
    </footer>
  </div>
</template>
