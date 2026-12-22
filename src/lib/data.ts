import rawData from '../data/app-data.json'
import type {
  ActiveSkill,
  AppData,
  Pal,
  PalId,
  Passive,
  PassiveId,
  Region,
  SkillId,
  UniqueCombo,
} from './types'

export const appData = rawData as unknown as AppData
export const pals: Pal[] = appData.pals
export const regions: Region[] = appData.regions
export const passives: Passive[] = appData.passives
export const activeSkills: ActiveSkill[] = appData.activeSkills
export const uniqueCombos: UniqueCombo[] = appData.uniqueCombos

export const palsById = new Map<PalId, Pal>(pals.map((p) => [p.id, p]))
export const passivesById = new Map<PassiveId, Passive>(passives.map((p) => [p.id, p]))
export const activeSkillsById = new Map<SkillId, ActiveSkill>(
  activeSkills.map((s) => [s.id, s]),
)
export const regionsById = new Map<string, Region>(regions.map((r) => [r.id, r]))

export const GENDERS = ['Male', 'Female'] as const

export function getPal(id: PalId): Pal {
  const pal = palsById.get(id)
  if (!pal) throw new Error(`Unknown pal id: ${id}`)
  return pal
}

export function getPassive(id: PassiveId): Passive {
  const passive = passivesById.get(id)
  if (!passive) throw new Error(`Unknown passive id: ${id}`)
  return passive
}

export function getActiveSkill(id: SkillId): ActiveSkill {
  const skill = activeSkillsById.get(id)
  if (!skill) throw new Error(`Unknown active skill id: ${id}`)
  return skill
}
