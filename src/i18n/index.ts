import { ref } from 'vue'
import { createI18n } from 'vue-i18n'

export type LocaleCode =
  | 'en'
  | 'zh-Hans'
  | 'zh-Hant'
  | 'de'
  | 'fr'
  | 'es'
  | 'es-MX'
  | 'pt-BR'
  | 'it'

export interface LocaleOption {
  code: LocaleCode
  label: string
  short: string
}

export const SUPPORTED_LOCALES: LocaleOption[] = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'zh-Hans', label: '简体中文', short: '简中' },
  { code: 'zh-Hant', label: '繁體中文', short: '繁中' },
  { code: 'de', label: 'Deutsch', short: 'DE' },
  { code: 'fr', label: 'Français', short: 'FR' },
  { code: 'es', label: 'Español', short: 'ES' },
  { code: 'es-MX', label: 'Español (México)', short: 'MX' },
  { code: 'pt-BR', label: 'Português (Brasil)', short: 'PT' },
  { code: 'it', label: 'Italiano', short: 'IT' },
]

export interface OfficialNames {
  pals: Record<string, string>
  activeSkills: Record<string, string>
  passives: Record<string, string>
}

const STORAGE_KEY = 'palbreed-locale'

const messageLoaders = import.meta.glob<{ default: Record<string, unknown> }>(
  './locales/*.json',
)
const nameLoaders = import.meta.glob<{ default: OfficialNames }>(
  '../data/i18n/*.json',
)

const i18n = createI18n({
  legacy: false,
  locale: 'en',
  fallbackLocale: 'en',
  messages: {},
  missingWarn: false,
  fallbackWarn: false,
})

export const officialNames = ref<OfficialNames>({
  pals: {},
  activeSkills: {},
  passives: {},
})

const loadedMessages = new Set<string>()

function isLocaleCode(value: string): value is LocaleCode {
  return SUPPORTED_LOCALES.some((locale) => locale.code === value)
}

function detectLocale(): LocaleCode {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (stored && isLocaleCode(stored)) return stored

  for (const tag of navigator.languages) {
    const lower = tag.toLowerCase()
    if (lower.startsWith('zh')) {
      if (
        lower.includes('hant') ||
        lower.startsWith('zh-tw') ||
        lower.startsWith('zh-hk') ||
        lower.startsWith('zh-mo')
      ) {
        return 'zh-Hant'
      }
      return 'zh-Hans'
    }
    if (lower.startsWith('es-mx')) return 'es-MX'
    if (lower.startsWith('es')) return 'es'
    if (lower.startsWith('pt')) return 'pt-BR'
    const base = lower.split('-')[0]
    if (base === 'en' || base === 'de' || base === 'fr' || base === 'it') return base
  }
  return 'en'
}

async function ensureMessages(locale: LocaleCode): Promise<void> {
  if (loadedMessages.has(locale)) return
  const loader = messageLoaders[`./locales/${locale}.json`]
  if (!loader) throw new Error(`Missing locale messages: ${locale}`)
  const module = await loader()
  i18n.global.setLocaleMessage(locale, module.default)
  loadedMessages.add(locale)
}

async function loadOfficialNames(locale: LocaleCode): Promise<OfficialNames> {
  const loader = nameLoaders[`../data/i18n/${locale}.json`]
  if (!loader) throw new Error(`Missing official names: ${locale}`)
  const module = await loader()
  return module.default
}

export async function setLocale(locale: LocaleCode): Promise<void> {
  await ensureMessages('en')
  await ensureMessages(locale)
  const names = await loadOfficialNames(locale)
  officialNames.value = names
  i18n.global.locale.value = locale
  document.documentElement.lang = locale
  localStorage.setItem(STORAGE_KEY, locale)
}

export async function initI18n(): Promise<void> {
  await setLocale(detectLocale())
}

export function palDisplayName(palId: string, fallback: string): string {
  return officialNames.value.pals[palId] ?? fallback
}

export function skillDisplayName(skillId: string, fallback: string): string {
  return officialNames.value.activeSkills[skillId] ?? fallback
}

export function activeSkillDisplayName(skillId: string, fallback: string): string {
  return skillDisplayName(skillId, fallback)
}

export function passiveDisplayName(passiveId: string, fallback: string): string {
  return officialNames.value.passives[passiveId] ?? fallback
}

export function regionDisplayName(regionId: string): string {
  return i18n.global.t(`regions.${regionId}`)
}

export default i18n
