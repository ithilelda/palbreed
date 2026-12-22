import { breedChild, possibleChildGenders } from './breeding'
import { activeSkillsById, passivesById, pals } from './data'
import type {
  BreedOutcome,
  Gender,
  Pal,
  PalId,
  PassiveId,
  SkillId,
  Spawn,
} from './types'

export type CostMode = 'level' | 'count'
export type CostCombine = 'max' | 'sum'
export type SkillSource = 'owned' | 'level1' | 'eggMove' | 'learnset' | 'inherited'

export interface SearchOptions {
  /** Region ids the player can access. Omit for all regions; [] means none. */
  regions?: string[]
  /** Only wild spawns with levelMin <= levelCap can be caught. Omit for no cap. */
  levelCap?: number
  /** Include field bosses / dungeon bosses / imprisonment bosses as catch sources. */
  includeBosses?: boolean
  /** Include wild rows that have no placement in the world. */
  includeUnplaced?: boolean
  /** Allow wild acquisition at all. searchFromOwned forces this false. */
  allowWild?: boolean
  /** Allow the target species itself to be caught from the wild (default true). */
  allowTargetWild?: boolean
  /** Wild catch cost: its earliest spawn level, or just 1 per catch. */
  costMode?: CostMode
  /** Combine parent costs: max = parallel earliest time, sum = total effort. */
  combine?: CostCombine
  /** Extra cost for one breeding step (default 1). */
  stepCost?: number
  /** Treat a target's egg moves as available on any child of that species. */
  useEggMoves?: boolean
  /** Include species innate passives on wild-caught Pals (default true). */
  includeInnatePassives?: boolean
  /** Require the target result to have this gender. */
  targetGender?: Gender
  /** Internal: unordered parent-state pairs that may not be used to breed. */
  bannedEdges?: ReadonlySet<string>
}

export interface OwnedPal {
  id: PalId
  gender?: Gender
  passives?: PassiveId[]
  skills?: SkillId[]
}

export type OwnedInput = PalId | OwnedPal

export interface MissingPal {
  pal: PalId
  gender: Gender
  spawn: Spawn
  cost: number
  levelUpTo?: number
}

export interface PlanNode {
  pal: PalId
  gender: Gender
  source: 'owned' | 'wild' | 'breed'
  cost: number
  spawn?: Spawn
  combo?: BreedOutcome
  parents?: [PlanNode, PlanNode]
  passives?: PassiveId[]
  levelUpTo?: number
  skillSource?: SkillSource
}

export interface BaseSearchResult {
  target: PalId
  found: boolean
  cost: number | null
  plan: PlanNode | null
  missing: MissingPal[]
  missingPals: PalId[]
  breedingSteps: number
}

export interface PassiveSearchResult extends BaseSearchResult {
  wantedPassives: PassiveId[]
}

export interface ActiveSkillSearchResult extends BaseSearchResult {
  skill: SkillId
  inheritable: boolean
}

type NormalizedOwned = OwnedPal

interface BaseSourceOwned {
  type: 'owned'
}
interface BaseSourceWild {
  type: 'wild'
  spawn: Spawn
}
type BaseSource = BaseSourceOwned | BaseSourceWild

interface BreedParent {
  a: number
  b: number
  outcome: BreedOutcome
  levelUpTo?: number
  skillSource?: SkillSource
}

interface HeapEntry {
  key: number
  cost: number
}

class MinHeap {
  private items: HeapEntry[] = []

  get size(): number {
    return this.items.length
  }

  push(entry: HeapEntry): void {
    const items = this.items
    items.push(entry)
    let i = items.length - 1
    while (i > 0) {
      const parent = (i - 1) >> 1
      if (items[parent]!.cost <= entry.cost) break
      items[i] = items[parent]!
      i = parent
    }
    items[i] = entry
  }

  pop(): HeapEntry | undefined {
    const items = this.items
    if (items.length === 0) return undefined
    const top = items[0]!
    const last = items.pop()!
    if (items.length === 0) return top
    let i = 0
    const n = items.length
    while (true) {
      const left = i * 2 + 1
      if (left >= n) break
      const right = left + 1
      let smallest = left
      if (right < n && items[right]!.cost < items[left]!.cost) smallest = right
      if (items[smallest]!.cost >= last.cost) break
      items[i] = items[smallest]!
      i = smallest
    }
    items[i] = last
    return top
  }
}

const palIds = pals.map((p) => p.id)
const palIndexById = new Map<PalId, number>(palIds.map((id, i) => [id, i]))

/** Numeric Dijkstra state key for a (pal, gender) pair. */
export function stateKeyOf(palId: PalId, gender: Gender): number {
  const palIdx = palIndexById.get(palId)
  if (palIdx === undefined) throw new Error(`Unknown pal id: ${palId}`)
  return palIdx * 2 + genderIndex(gender)
}

/** Stable key for an unordered pair of parent states. */
export function breedEdgeKey(stateA: number, stateB: number): string {
  return stateA < stateB ? `${stateA}:${stateB}` : `${stateB}:${stateA}`
}

const learnLevelByPal: Map<SkillId, number>[] = pals.map(
  (p) => new Map(p.learnset.map((entry) => [entry.skill, entry.level])),
)
const eggMovesByPal: Set<SkillId>[] = pals.map((p) => new Set(p.eggMoves))
const palCount = pals.length
const possibleGenderIndices: (0 | 1)[][] = pals.map((p) =>
  possibleChildGenders(p).map(genderIndex),
)

// Precomputed breeding lookup keyed by (palA, genderA, palB). The other parent's
// gender is always the opposite. Built lazily on first search.
let breedOutcomeTable: (BreedOutcome | null)[] | null = null
let breedChildIndexTable: Int16Array | null = null

function ensureBreedTable(): void {
  if (breedOutcomeTable && breedChildIndexTable) return
  const size = palCount * 2 * palCount
  const outcomes = new Array<BreedOutcome | null>(size).fill(null)
  const childIdx = new Int16Array(size).fill(-1)

  for (let aIdx = 0; aIdx < palCount; aIdx++) {
    const aId = palIds[aIdx]!
    for (let gIdx = 0; gIdx < 2; gIdx++) {
      const genderA = genderAt(gIdx)
      const genderB = genderAt(1 - gIdx)
      const base = (aIdx * 2 + gIdx) * palCount
      for (let bIdx = 0; bIdx < palCount; bIdx++) {
        const outcome = breedChild(aId, palIds[bIdx]!, genderA, genderB)
        if (outcome) {
          outcomes[base + bIdx] = outcome
          childIdx[base + bIdx] = palIndexById.get(outcome.child)!
        }
      }
    }
  }

  breedOutcomeTable = outcomes
  breedChildIndexTable = childIdx
}

function genderIndex(gender: Gender): 0 | 1 {
  return gender === 'Male' ? 0 : 1
}

function genderAt(index: number): Gender {
  return index === 0 ? 'Male' : 'Female'
}

function normalizeOwned(owned: OwnedInput[]): NormalizedOwned[] {
  return owned.map((entry) => {
    const item: NormalizedOwned = typeof entry === 'string' ? { id: entry } : entry
    if (!palIndexById.has(item.id)) throw new Error(`Unknown pal id: ${item.id}`)
    return item
  })
}

function validateTarget(target: PalId): number {
  const idx = palIndexById.get(target)
  if (idx === undefined) throw new Error(`Unknown pal id: ${target}`)
  return idx
}

function regionSetOf(options: SearchOptions): Set<string> | null {
  return options.regions === undefined ? null : new Set(options.regions)
}

function spawnIsBetter(a: Spawn, b: Spawn): boolean {
  if (a.levelMin !== b.levelMin) return a.levelMin < b.levelMin
  if (a.chance !== b.chance) return a.chance > b.chance
  if (a.points !== b.points) return a.points > b.points
  return a.area < b.area
}

function computeWildSources(
  options: SearchOptions,
  targetIdx: number,
): Map<number, { spawn: Spawn; cost: number }> {
  const result = new Map<number, { spawn: Spawn; cost: number }>()
  if (options.allowWild === false) return result

  const regions = regionSetOf(options)
  if (regions && regions.size === 0) return result

  const includeBosses = options.includeBosses ?? false
  const includeUnplaced = options.includeUnplaced ?? false
  const levelCap = options.levelCap ?? Infinity
  const costMode = options.costMode ?? 'level'
  const excludeTarget = options.allowTargetWild === false

  for (let palIdx = 0; palIdx < pals.length; palIdx++) {
    if (excludeTarget && palIdx === targetIdx) continue
    const pal = pals[palIdx]!
    let best: Spawn | null = null
    let bestCost = Infinity

    for (const spawn of pal.spawns) {
      if (!includeUnplaced && !spawn.placed) continue
      if (!includeBosses && spawn.type !== 'Common') continue
      if (regions && !regions.has(spawn.region)) continue
      if (spawn.levelMin > levelCap) continue
      const cost = costMode === 'count' ? 1 : spawn.levelMin
      if (cost < bestCost || (cost === bestCost && best !== null && spawnIsBetter(spawn, best))) {
        best = spawn
        bestCost = cost
      }
    }

    if (best) result.set(palIdx, { spawn: best, cost: bestCost })
  }

  return result
}

function combineCost(
  a: number,
  b: number,
  options: SearchOptions,
  stepCost: number,
): number {
  const combine = options.combine ?? 'max'
  return combine === 'sum' ? a + b + stepCost : Math.max(a, b) + stepCost
}

function levelCost(base: number, level: number, options: SearchOptions): number {
  if (level <= 1) return base
  const combine = options.combine ?? 'max'
  return combine === 'sum' ? base + level : Math.max(base, level)
}

function summarizePlan(root: PlanNode): {
  missing: MissingPal[]
  missingPals: PalId[]
  breedingSteps: number
} {
  const seen = new Set<PlanNode>()
  const missing: MissingPal[] = []
  let breedingSteps = 0

  function walk(node: PlanNode): void {
    if (seen.has(node)) return
    seen.add(node)
    if (node.source === 'wild' && node.spawn) {
      missing.push({
        pal: node.pal,
        gender: node.gender,
        spawn: node.spawn,
        cost: node.cost,
        ...(node.levelUpTo !== undefined ? { levelUpTo: node.levelUpTo } : {}),
      })
    } else if (node.source === 'breed') {
      breedingSteps++
      if (node.parents) {
        walk(node.parents[0])
        walk(node.parents[1])
      }
    }
  }

  walk(root)
  missing.sort(
    (a, b) => a.pal.localeCompare(b.pal) || a.gender.localeCompare(b.gender),
  )
  return {
    missing,
    missingPals: [...new Set(missing.map((m) => m.pal))].sort(),
    breedingSteps,
  }
}

function notFoundResult(target: PalId): BaseSearchResult {
  return {
    target,
    found: false,
    cost: null,
    plan: null,
    missing: [],
    missingPals: [],
    breedingSteps: 0,
  }
}

function resultFromPlan(target: PalId, cost: number, plan: PlanNode): BaseSearchResult {
  const summary = summarizePlan(plan)
  return { target, found: true, cost, plan, ...summary }
}

/**
 * Q1/Q2: find the cheapest breeding plan to reach `target`.
 * `allowWild` defaults to true (Q2); use searchFromOwned for Q1 (owned only).
 */
export function searchObtain(
  target: PalId,
  ownedInput: OwnedInput[],
  options: SearchOptions = {},
): BaseSearchResult {
  const targetIdx = validateTarget(target)
  const owned = normalizeOwned(ownedInput)
  const targetGenderIdx =
    options.targetGender !== undefined ? genderIndex(options.targetGender) : null

  const stepCost = options.stepCost ?? 1
  ensureBreedTable()
  const breedTable = breedOutcomeTable!
  const childTable = breedChildIndexTable!
  const n = pals.length * 2
  const dist = new Array<number>(n).fill(Infinity)
  const finalized = new Uint8Array(n)
  const parents = new Array<BreedParent | null>(n).fill(null)
  const sources = new Array<BaseSource | null>(n).fill(null)
  const heap = new MinHeap()

  function relaxBase(key: number, cost: number, source: BaseSource): void {
    if (cost >= dist[key]!) return
    dist[key] = cost
    sources[key] = source
    parents[key] = null
    heap.push({ key, cost })
  }

  for (const item of owned) {
    const palIdx = palIndexById.get(item.id)!
    const genders: Gender[] = item.gender ? [item.gender] : ['Male', 'Female']
    for (const gender of genders) {
      relaxBase(palIdx * 2 + genderIndex(gender), 0, { type: 'owned' })
    }
  }

  if (options.allowWild !== false) {
    const wild = computeWildSources(options, targetIdx)
    for (const [palIdx, { spawn, cost }] of wild) {
      for (const gender of ['Male', 'Female'] as const) {
        relaxBase(palIdx * 2 + genderIndex(gender), cost, { type: 'wild', spawn })
      }
    }
  }

  const isGoal = (key: number): boolean => {
    const gIdx = key % 2
    const palIdx = (key - gIdx) / 2
    return palIdx === targetIdx && (targetGenderIdx === null || gIdx === targetGenderIdx)
  }

  const finalizedByGender: [number[], number[]] = [[], []]
  let goalKey = -1

  while (heap.size > 0) {
    const entry = heap.pop()!
    const key = entry.key
    const cost = entry.cost
    if (finalized[key] || cost > dist[key]!) continue
    finalized[key] = 1
    if (isGoal(key)) {
      goalKey = key
      break
    }

    const gIdx = key % 2
    const palIdx = (key - gIdx) / 2
    const opp = 1 - gIdx
    const others = finalizedByGender[opp]!
    const base = key * palCount

    for (const otherKey of others) {
      if (options.bannedEdges?.has(breedEdgeKey(key, otherKey))) continue
      const otherPalIdx = (otherKey - opp) / 2
      const pairIndex = base + otherPalIdx
      const outcome = breedTable[pairIndex]
      if (!outcome) continue
      const childPalIdx = childTable[pairIndex]!
      const cand = combineCost(cost, dist[otherKey]!, options, stepCost)

      for (const cgIdx of possibleGenderIndices[childPalIdx]!) {
        const childKey = childPalIdx * 2 + cgIdx
        if (finalized[childKey]) continue
        if (cand < dist[childKey]!) {
          dist[childKey] = cand
          sources[childKey] = null
          parents[childKey] = { a: key, b: otherKey, outcome }
          heap.push({ key: childKey, cost: cand })
        }
      }
    }

    finalizedByGender[gIdx]!.push(key)
  }

  if (goalKey < 0) return notFoundResult(target)

  const memo = new Map<number, PlanNode>()
  function buildPlan(key: number): PlanNode {
    const existing = memo.get(key)
    if (existing) return existing
    const gIdx = key % 2
    const palIdx = (key - gIdx) / 2
    const pal = palIds[palIdx]!
    const gender = genderAt(gIdx)
    const parent = parents[key]
    let node: PlanNode
    if (parent) {
      node = {
        pal,
        gender,
        source: 'breed',
        cost: dist[key]!,
        combo: parent.outcome,
        parents: [buildPlan(parent.a), buildPlan(parent.b)],
      }
    } else {
      const source = sources[key]!
      node =
        source.type === 'owned'
          ? { pal, gender, source: 'owned', cost: dist[key]! }
          : { pal, gender, source: 'wild', cost: dist[key]!, spawn: source.spawn }
    }
    memo.set(key, node)
    return node
  }

  const plan = buildPlan(goalKey)
  return resultFromPlan(target, dist[goalKey]!, plan)
}

/** Q1: reach target using only what the player already owns. */
export function searchFromOwned(
  target: PalId,
  owned: OwnedInput[],
  options: SearchOptions = {},
): BaseSearchResult {
  return searchObtain(target, owned, { ...options, allowWild: false })
}

/** Q2: reach target allowing wild catches under region / level-cap rules. */
export function searchWithWild(
  target: PalId,
  owned: OwnedInput[],
  options: SearchOptions = {},
): BaseSearchResult {
  return searchObtain(target, owned, { ...options, allowWild: true })
}

/**
 * Q3 (passives): get all `wanted` passives onto `target`.
 * State is (species, gender, bitmask of wanted passives). Wild Pals can carry
 * one rollable wanted passive (plus their innate ones); breeding unions masks.
 */
export function searchPassive(
  target: PalId,
  wantedInput: PassiveId[],
  ownedInput: OwnedInput[],
  options: SearchOptions = {},
): PassiveSearchResult {
  const targetIdx = validateTarget(target)
  const owned = normalizeOwned(ownedInput)
  const wanted = [...new Set(wantedInput)]
  for (const id of wanted) {
    if (!passivesById.has(id)) throw new Error(`Unknown passive id: ${id}`)
  }
  const wantedIndex = new Map<PassiveId, number>(wanted.map((id, i) => [id, i]))
  const rollable = wanted.map((id) => passivesById.get(id)!.rollable)
  const includeInnate = options.includeInnatePassives ?? true
  const targetGenderIdx =
    options.targetGender !== undefined ? genderIndex(options.targetGender) : null

  const maskCount = 1 << wanted.length
  const fullMask = maskCount - 1
  const stepCost = options.stepCost ?? 1
  ensureBreedTable()
  const breedTable = breedOutcomeTable!
  const childTable = breedChildIndexTable!
  const stateKey = (palIdx: number, gIdx: number, mask: number): number =>
    (palIdx * 2 + gIdx) * maskCount + mask
  const decode = (key: number): { palIdx: number; gIdx: number; mask: number } => {
    const mask = key % maskCount
    const pairIdx = (key - mask) / maskCount
    const gIdx = pairIdx % 2
    const palIdx = (pairIdx - gIdx) / 2
    return { palIdx, gIdx, mask }
  }
  const maskToPassives = (mask: number): PassiveId[] =>
    wanted.filter((_, i) => (mask & (1 << i)) !== 0)

  const n = pals.length * 2 * maskCount
  const dist = new Array<number>(n).fill(Infinity)
  const finalized = new Uint8Array(n)
  const parents = new Array<BreedParent | null>(n).fill(null)
  const sources = new Array<BaseSource | null>(n).fill(null)
  const heap = new MinHeap()

  function relaxBase(key: number, cost: number, source: BaseSource): void {
    if (cost >= dist[key]!) return
    dist[key] = cost
    sources[key] = source
    parents[key] = null
    heap.push({ key, cost })
  }

  for (const item of owned) {
    const palIdx = palIndexById.get(item.id)!
    let mask = 0
    for (const passiveId of item.passives ?? []) {
      const bit = wantedIndex.get(passiveId)
      if (bit !== undefined) mask |= 1 << bit
    }
    const genders: Gender[] = item.gender ? [item.gender] : ['Male', 'Female']
    for (const gender of genders) {
      relaxBase(stateKey(palIdx, genderIndex(gender), mask), 0, { type: 'owned' })
    }
  }

  if (options.allowWild !== false) {
    const wild = computeWildSources(options, targetIdx)
    for (const [palIdx, { spawn, cost }] of wild) {
      const pal = pals[palIdx]!
      let innateMask = 0
      if (includeInnate) {
        for (const passiveId of pal.innatePassives) {
          const bit = wantedIndex.get(passiveId)
          if (bit !== undefined) innateMask |= 1 << bit
        }
      }
      const genders = possibleChildGenders(pal)
      for (const gender of genders) {
        const gIdx = genderIndex(gender)
        relaxBase(stateKey(palIdx, gIdx, innateMask), cost, { type: 'wild', spawn })
        for (let i = 0; i < wanted.length; i++) {
          if (!rollable[i] || (innateMask & (1 << i)) !== 0) continue
          relaxBase(stateKey(palIdx, gIdx, innateMask | (1 << i)), cost, {
            type: 'wild',
            spawn,
          })
        }
      }
    }
  }

  const isGoal = (key: number): boolean => {
    const { palIdx, gIdx, mask } = decode(key)
    return (
      palIdx === targetIdx &&
      mask === fullMask &&
      (targetGenderIdx === null || gIdx === targetGenderIdx)
    )
  }

  const finalizedByGender: [number[], number[]] = [[], []]
  let goalKey = -1

  while (heap.size > 0) {
    const entry = heap.pop()!
    const key = entry.key
    const cost = entry.cost
    if (finalized[key] || cost > dist[key]!) continue
    finalized[key] = 1
    if (isGoal(key)) {
      goalKey = key
      break
    }

    const { palIdx, gIdx, mask } = decode(key)
    const opp = 1 - gIdx
    const others = finalizedByGender[opp]!
    const base = (palIdx * 2 + gIdx) * palCount

    for (const otherKey of others) {
      const other = decode(otherKey)
      const pairIndex = base + other.palIdx
      const outcome = breedTable[pairIndex]
      if (!outcome) continue
      const childPalIdx = childTable[pairIndex]!
      const newMask = mask | other.mask
      const cand = combineCost(cost, dist[otherKey]!, options, stepCost)

      for (const cgIdx of possibleGenderIndices[childPalIdx]!) {
        const childKey = stateKey(childPalIdx, cgIdx, newMask)
        if (finalized[childKey]) continue
        if (cand < dist[childKey]!) {
          dist[childKey] = cand
          sources[childKey] = null
          parents[childKey] = { a: key, b: otherKey, outcome }
          heap.push({ key: childKey, cost: cand })
        }
      }
    }

    finalizedByGender[gIdx]!.push(key)
  }

  if (goalKey < 0) {
    return { ...notFoundResult(target), wantedPassives: wanted }
  }

  const memo = new Map<number, PlanNode>()
  function buildPlan(key: number): PlanNode {
    const existing = memo.get(key)
    if (existing) return existing
    const { palIdx, gIdx, mask } = decode(key)
    const pal = palIds[palIdx]!
    const gender = genderAt(gIdx)
    const parent = parents[key]
    let node: PlanNode
    if (parent) {
      node = {
        pal,
        gender,
        source: 'breed',
        cost: dist[key]!,
        combo: parent.outcome,
        parents: [buildPlan(parent.a), buildPlan(parent.b)],
        passives: maskToPassives(mask),
      }
    } else {
      const source = sources[key]!
      node = {
        pal,
        gender,
        source: source.type === 'owned' ? 'owned' : 'wild',
        cost: dist[key]!,
        ...(source.type === 'wild' ? { spawn: source.spawn } : {}),
        passives: maskToPassives(mask),
      }
    }
    memo.set(key, node)
    return node
  }

  const plan = buildPlan(goalKey)
  return {
    ...resultFromPlan(target, dist[goalKey]!, plan),
    wantedPassives: wanted,
  }
}

/**
 * Q3 (active skills): get `skill` onto `target`.
 * Checks natural learnset, egg-move pool (if enabled), and inheritance of
 * inheritable skills from either parent. Wild catches of a species that learns
 * the skill at level > 1 can level up to it (level is folded into cost).
 */
export function searchActiveSkill(
  target: PalId,
  skill: SkillId,
  ownedInput: OwnedInput[],
  options: SearchOptions = {},
): ActiveSkillSearchResult {
  const targetIdx = validateTarget(target)
  const owned = normalizeOwned(ownedInput)
  const skillInfo = activeSkillsById.get(skill)
  if (!skillInfo) throw new Error(`Unknown active skill id: ${skill}`)
  const inheritable = skillInfo.inheritable
  const useEggMoves = options.useEggMoves ?? true
  const targetGenderIdx =
    options.targetGender !== undefined ? genderIndex(options.targetGender) : null

  const stepCost = options.stepCost ?? 1
  ensureBreedTable()
  const breedTable = breedOutcomeTable!
  const childTable = breedChildIndexTable!
  const stateKey = (palIdx: number, gIdx: number, knows: 0 | 1): number =>
    (palIdx * 2 + gIdx) * 2 + knows
  const decode = (key: number): { palIdx: number; gIdx: number; knows: 0 | 1 } => {
    const knows = (key % 2) as 0 | 1
    const pairIdx = (key - knows) / 2
    const gIdx = pairIdx % 2
    const palIdx = (pairIdx - gIdx) / 2
    return { palIdx, gIdx, knows }
  }

  const n = pals.length * 2 * 2
  const dist = new Array<number>(n).fill(Infinity)
  const finalized = new Uint8Array(n)
  const parents = new Array<BreedParent | null>(n).fill(null)
  const sources = new Array<BaseSource | null>(n).fill(null)
  const baseMeta = new Array<{ levelUpTo?: number; skillSource?: SkillSource } | undefined>(n)
  const heap = new MinHeap()

  function relaxBase(
    key: number,
    cost: number,
    source: BaseSource,
    meta: { levelUpTo?: number; skillSource?: SkillSource },
  ): void {
    if (cost >= dist[key]!) return
    dist[key] = cost
    sources[key] = source
    parents[key] = null
    baseMeta[key] = meta
    heap.push({ key, cost })
  }

  function relaxBreed(key: number, cost: number, parent: BreedParent): void {
    if (cost >= dist[key]!) return
    dist[key] = cost
    sources[key] = null
    baseMeta[key] = undefined
    parents[key] = parent
    heap.push({ key, cost })
  }

  for (const item of owned) {
    const palIdx = palIndexById.get(item.id)!
    const learnLevel = learnLevelByPal[palIdx]!.get(skill) ?? null
    const alreadyKnown = item.skills?.includes(skill) ?? false
    const genders: Gender[] = item.gender ? [item.gender] : ['Male', 'Female']

    for (const gender of genders) {
      const gIdx = genderIndex(gender)
      if (alreadyKnown) {
        relaxBase(stateKey(palIdx, gIdx, 1), 0, { type: 'owned' }, { skillSource: 'owned' })
      } else if (learnLevel !== null && learnLevel <= 1) {
        relaxBase(stateKey(palIdx, gIdx, 1), 0, { type: 'owned' }, { skillSource: 'level1' })
      } else {
        relaxBase(stateKey(palIdx, gIdx, 0), 0, { type: 'owned' }, {})
        if (learnLevel !== null) {
          relaxBase(
            stateKey(palIdx, gIdx, 1),
            levelCost(0, learnLevel, options),
            { type: 'owned' },
            { levelUpTo: learnLevel, skillSource: 'learnset' },
          )
        }
      }
    }
  }

  if (options.allowWild !== false) {
    const wild = computeWildSources(options, targetIdx)
    for (const [palIdx, { spawn, cost }] of wild) {
      const pal = pals[palIdx]!
      const learnLevel = learnLevelByPal[palIdx]!.get(skill) ?? null
      for (const gender of possibleChildGenders(pal)) {
        const gIdx = genderIndex(gender)
        if (learnLevel !== null && learnLevel <= 1) {
          relaxBase(stateKey(palIdx, gIdx, 1), cost, { type: 'wild', spawn }, { skillSource: 'level1' })
        } else {
          relaxBase(stateKey(palIdx, gIdx, 0), cost, { type: 'wild', spawn }, {})
          if (learnLevel !== null) {
            relaxBase(
              stateKey(palIdx, gIdx, 1),
              levelCost(cost, learnLevel, options),
              { type: 'wild', spawn },
              { levelUpTo: learnLevel, skillSource: 'learnset' },
            )
          }
        }
      }
    }
  }

  const isGoal = (key: number): boolean => {
    const { palIdx, gIdx, knows } = decode(key)
    return (
      palIdx === targetIdx &&
      knows === 1 &&
      (targetGenderIdx === null || gIdx === targetGenderIdx)
    )
  }

  const finalizedByGender: [number[], number[]] = [[], []]
  let goalKey = -1

  while (heap.size > 0) {
    const entry = heap.pop()!
    const key = entry.key
    const cost = entry.cost
    if (finalized[key] || cost > dist[key]!) continue
    finalized[key] = 1
    if (isGoal(key)) {
      goalKey = key
      break
    }

    const { palIdx, gIdx, knows } = decode(key)
    const opp = 1 - gIdx
    const others = finalizedByGender[opp]!
    const base = (palIdx * 2 + gIdx) * palCount

    for (const otherKey of others) {
      const other = decode(otherKey)
      const pairIndex = base + other.palIdx
      const outcome = breedTable[pairIndex]
      if (!outcome) continue
      const childPalIdx = childTable[pairIndex]!
      const breedCost = combineCost(cost, dist[otherKey]!, options, stepCost)
      const learnLevel = learnLevelByPal[childPalIdx]!.get(skill) ?? null
      const eggMove = useEggMoves && eggMovesByPal[childPalIdx]!.has(skill)
      const freeSource: SkillSource | null =
        learnLevel !== null && learnLevel <= 1
          ? 'level1'
          : eggMove
            ? 'eggMove'
            : null
      const inherited = inheritable && (knows === 1 || other.knows === 1)

      for (const cgIdx of possibleGenderIndices[childPalIdx]!) {
        if (inherited || freeSource) {
          const skillSource: SkillSource = inherited ? 'inherited' : freeSource!
          const childKey = stateKey(childPalIdx, cgIdx, 1)
          relaxBreed(childKey, breedCost, {
            a: key,
            b: otherKey,
            outcome,
            skillSource,
          })
        } else {
          const falseKey = stateKey(childPalIdx, cgIdx, 0)
          relaxBreed(falseKey, breedCost, { a: key, b: otherKey, outcome })
          if (learnLevel !== null) {
            const trueKey = stateKey(childPalIdx, cgIdx, 1)
            relaxBreed(trueKey, levelCost(breedCost, learnLevel, options), {
              a: key,
              b: otherKey,
              outcome,
              levelUpTo: learnLevel,
              skillSource: 'learnset',
            })
          }
        }
      }
    }

    finalizedByGender[gIdx]!.push(key)
  }

  if (goalKey < 0) {
    return { ...notFoundResult(target), skill, inheritable }
  }

  const memo = new Map<number, PlanNode>()
  function buildPlan(key: number): PlanNode {
    const existing = memo.get(key)
    if (existing) return existing
    const { palIdx, gIdx } = decode(key)
    const pal = palIds[palIdx]!
    const gender = genderAt(gIdx)
    const parent = parents[key]
    let node: PlanNode
    if (parent) {
      node = {
        pal,
        gender,
        source: 'breed',
        cost: dist[key]!,
        combo: parent.outcome,
        parents: [buildPlan(parent.a), buildPlan(parent.b)],
        ...(parent.levelUpTo !== undefined ? { levelUpTo: parent.levelUpTo } : {}),
        ...(parent.skillSource !== undefined ? { skillSource: parent.skillSource } : {}),
      }
    } else {
      const source = sources[key]!
      const meta = baseMeta[key]
      node = {
        pal,
        gender,
        source: source.type === 'owned' ? 'owned' : 'wild',
        cost: dist[key]!,
        ...(source.type === 'wild' ? { spawn: source.spawn } : {}),
        ...(meta && meta.levelUpTo !== undefined ? { levelUpTo: meta.levelUpTo } : {}),
        ...(meta && meta.skillSource !== undefined ? { skillSource: meta.skillSource } : {}),
      }
    }
    memo.set(key, node)
    return node
  }

  const plan = buildPlan(goalKey)
  return {
    ...resultFromPlan(target, dist[goalKey]!, plan),
    skill,
    inheritable,
  }
}
