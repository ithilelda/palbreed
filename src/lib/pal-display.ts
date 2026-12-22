import i18n, { activeSkillDisplayName, palDisplayName, passiveDisplayName } from '../i18n'
import type { ActiveSkill, Pal, Passive } from './types'

export interface ElementStyle {
  avatar: string
  badge: string
  dot: string
  label: string
}

export const ELEMENT_STYLES: Record<string, ElementStyle> = {
  Normal: {
    avatar: 'from-stone-200 via-stone-100 to-stone-300 text-stone-700',
    badge: 'border-stone-200 bg-stone-100/80 text-stone-700',
    dot: 'bg-stone-400',
    label: 'Neutral',
  },
  Leaf: {
    avatar: 'from-emerald-200 via-lime-100 to-teal-300 text-emerald-800',
    badge: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    dot: 'bg-emerald-500',
    label: 'Grass',
  },
  Water: {
    avatar: 'from-sky-200 via-cyan-100 to-blue-300 text-sky-800',
    badge: 'border-sky-200 bg-sky-50 text-sky-700',
    dot: 'bg-sky-500',
    label: 'Water',
  },
  Fire: {
    avatar: 'from-orange-200 via-amber-100 to-rose-300 text-orange-800',
    badge: 'border-orange-200 bg-orange-50 text-orange-700',
    dot: 'bg-orange-500',
    label: 'Fire',
  },
  Electricity: {
    avatar: 'from-yellow-200 via-amber-100 to-yellow-300 text-yellow-800',
    badge: 'border-yellow-200 bg-yellow-50 text-yellow-700',
    dot: 'bg-yellow-400',
    label: 'Electric',
  },
  Dark: {
    avatar: 'from-violet-300 via-purple-200 to-indigo-300 text-violet-900',
    badge: 'border-violet-200 bg-violet-50 text-violet-700',
    dot: 'bg-violet-500',
    label: 'Dark',
  },
  Earth: {
    avatar: 'from-amber-200 via-orange-100 to-stone-300 text-amber-900',
    badge: 'border-amber-200 bg-amber-50 text-amber-800',
    dot: 'bg-amber-600',
    label: 'Ground',
  },
  Ice: {
    avatar: 'from-cyan-200 via-sky-100 to-blue-200 text-cyan-800',
    badge: 'border-cyan-200 bg-cyan-50 text-cyan-700',
    dot: 'bg-cyan-400',
    label: 'Ice',
  },
  Dragon: {
    avatar: 'from-indigo-300 via-blue-200 to-violet-300 text-indigo-900',
    badge: 'border-indigo-200 bg-indigo-50 text-indigo-700',
    dot: 'bg-indigo-500',
    label: 'Dragon',
  },
}

const FALLBACK_STYLE: ElementStyle = {
  avatar: 'from-slate-200 via-slate-100 to-slate-300 text-slate-700',
  badge: 'border-slate-200 bg-slate-100 text-slate-700',
  dot: 'bg-slate-400',
  label: 'Unknown',
}

export function palName(pal: Pal): string {
  return palDisplayName(pal.id, pal.name === 'en_text' ? pal.id : pal.name)
}

export function passiveName(passive: Passive): string {
  return passiveDisplayName(passive.id, passive.name)
}

export function activeSkillName(skill: ActiveSkill): string {
  return activeSkillDisplayName(skill.id, skill.name)
}

export function paldeckLabel(pal: Pal): string {
  if (!pal.paldeck) return i18n.global.t('paldeck.extra')
  const suffix = pal.paldeck.suffix ?? ''
  return `#${String(pal.paldeck.number).padStart(3, '0')}${suffix}`
}

export function elementLabel(element: string | undefined): string {
  if (!element || !ELEMENT_STYLES[element]) return element ?? ''
  return i18n.global.t(`elements.${element}`)
}

export function elementStyle(element: string | undefined): ElementStyle {
  return (element && ELEMENT_STYLES[element]) || FALLBACK_STYLE
}

export function primaryElementStyle(pal: Pal): ElementStyle {
  return elementStyle(pal.elements[0])
}

export function sortPals(list: Pal[]): Pal[] {
  return [...list].sort((a, b) => {
    const numA = a.paldeck?.number ?? Number.MAX_SAFE_INTEGER
    const numB = b.paldeck?.number ?? Number.MAX_SAFE_INTEGER
    if (numA !== numB) return numA - numB
    const suffixA = a.paldeck?.suffix ?? ''
    const suffixB = b.paldeck?.suffix ?? ''
    if (suffixA !== suffixB) return suffixA.localeCompare(suffixB)
    return palName(a).localeCompare(palName(b))
  })
}

/** Pals that have a real display name and can be shown in pickers. */
export function selectablePals(list: Pal[]): Pal[] {
  return sortPals(list.filter((pal) => pal.name !== 'en_text'))
}
