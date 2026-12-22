export type PalId = string
export type PassiveId = string
export type SkillId = string
export type Gender = 'Male' | 'Female'
export type SpawnType = 'Common' | 'FieldBoss' | 'ImprisonmentBoss' | 'RandomDungeonBoss'

export interface AppData {
  schema: number
  meta: {
    counts: Record<string, number>
    notes: Record<string, string>
  }
  pals: Pal[]
  passives: Passive[]
  activeSkills: ActiveSkill[]
  uniqueCombos: UniqueCombo[]
  formulaPool: PalId[]
  regions: Region[]
}

export interface Region {
  id: string
  name: string
  description: string
  order: number
  codes: string[]
  levelMin: number | null
  levelMax: number | null
  areaCount: number
  palCount: number
  placementCount: number
}

export interface Spawn {
  region: string
  area: string
  type: SpawnType
  levelMin: number
  levelMax: number
  time: 'any' | 'night'
  weather: string | null
  weight: number
  chance: number
  points: number
  placed: boolean
  groupMin: number
  groupMax: number
}

export interface Pal {
  id: PalId
  name: string
  tribe: string
  paldeck: { number: number; suffix: string | null } | null
  elements: string[]
  genus: string | null
  size: string | null
  rarity: number
  combiRank: number
  combiDuplicatePriority: number
  ignoreCombi: boolean
  formulaChild: boolean
  maleProbability: number
  stats: {
    hp: number
    meleeAttack: number
    shotAttack: number
    defense: number
    support: number
    craftSpeed: number
    stamina: number
    foodAmount: number
    captureRate: number
    expRatio: number
    price: number
  }
  workSuitability: Record<string, number>
  innatePassives: PassiveId[]
  learnset: { level: number; skill: SkillId }[]
  eggMoves: SkillId[]
  icon: string | null
  spawns: Spawn[]
}

export interface Passive {
  id: PassiveId
  name: string
  description: string | null
  rank: number
  lotteryWeight: number
  rollable: boolean
  rare: boolean
  mutation: boolean
  worldTree: boolean
  targetElement: string | null
  effects: { type: string; value: number; target: string | null }[]
}

export interface ActiveSkill {
  id: SkillId
  name: string
  description: string | null
  element: string | null
  category: string | null
  power: number
  displayPower: number
  coolTime: number
  inheritable: boolean
  effects: { type: string; value: number; valueEx: number }[]
}

export interface UniqueCombo {
  rowId: number
  parents: [PalId, PalId]
  genders: [Gender, Gender] | null
  child: PalId
}

export interface BreedOutcome {
  child: PalId
  kind: 'unique' | 'formula'
  rowId?: number
}
