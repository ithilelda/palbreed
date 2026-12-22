import { breedOutcomesForPair } from './breeding'
import { activeSkillsById, passivesById, pals } from './data'
import type {
  BreedOutcome,
  PalId,
  PassiveId,
  SkillId,
  Spawn,
} from './types'

export type CostMode = 'level' | 'count'
export type CostCombine = 'max' | 'sum'
export type SkillSource = 'owned' | 'level1' | 'eggMove' | 'learnset' | 'inherited'
export type SearchObjective = 'cost' | 'depth'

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
  /**
   * What the shortest-path search optimizes: `cost` (default, earliest time
   * under the cost model) or `depth` (fewest breeding generations, tie-broken
   * by cost). `depth` ignores wild catch levels when choosing the plan.
   */
  objective?: SearchObjective
  /** Treat a species' egg-move hatch pool as available on its bred children (default false). */
  useEggMoves?: boolean
  /** Include species innate passives on wild-caught Pals (default true). */
  includeInnatePassives?: boolean
  /** Internal: unordered parent-state pairs that may not be used to breed. */
  bannedEdges?: ReadonlySet<string>
  /** Owned Pals that must each appear at least once in the route. */
  requiredOwned?: PalId[]
  /** Only an owned Pal tagged with the goal passives/skill may provide it. */
  ownedOnlyGoalSources?: boolean
}

export interface OwnedPal {
  id: PalId
  passives?: PassiveId[]
  skills?: SkillId[]
}

export type OwnedInput = PalId | OwnedPal

export interface MissingPal {
  pal: PalId
  spawn: Spawn
  cost: number
  levelUpTo?: number
}

export interface PlanNode {
  pal: PalId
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
  /** Number of sequential breeding generations in the plan (0 = caught / owned). */
  breedingDepth: number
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
  depth: number
}

type HeapLess = (a: HeapEntry, b: HeapEntry) => boolean

const costLess: HeapLess = (a, b) =>
  a.cost !== b.cost ? a.cost < b.cost : a.depth < b.depth
const depthLess: HeapLess = (a, b) =>
  a.depth !== b.depth ? a.depth < b.depth : a.cost < b.cost

class MinHeap {
  private items: HeapEntry[] = []
  private less: HeapLess

  constructor(less: HeapLess = costLess) {
    this.less = less
  }

  get size(): number {
    return this.items.length
  }

  push(entry: HeapEntry): void {
    const items = this.items
    let i = items.length
    items.push(entry)
    while (i > 0) {
      const parent = (i - 1) >> 1
      const parentItem = items[parent]!
      if (!this.less(entry, parentItem)) break
      items[i] = parentItem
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
      if (right < n && this.less(items[right]!, items[left]!)) smallest = right
      if (!this.less(items[smallest]!, last)) break
      items[i] = items[smallest]!
      i = smallest
    }
    items[i] = last
    return top
  }
}

const palIds = pals.map((p) => p.id)
const palIndexById = new Map<PalId, number>(palIds.map((id, i) => [id, i]))

/** Numeric Dijkstra state key for a Pal species. */
export function stateKeyOf(palId: PalId): number {
  const palIdx = palIndexById.get(palId)
  if (palIdx === undefined) throw new Error(`Unknown pal id: ${palId}`)
  return palIdx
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

interface BreedEdge {
  outcome: BreedOutcome
  childIdx: number
}

// Precomputed genderless breeding edges keyed by (palA * palCount + palB).
// Only the two gender-gated unique combos (CatMage + FoxMage) have two
// outcomes for the same parent pair. Built lazily on first search.
let breedEdgesTable: (BreedEdge[] | null)[] | null = null

function ensureBreedTable(): void {
  if (breedEdgesTable) return
  const size = palCount * palCount
  const table = new Array<BreedEdge[] | null>(size).fill(null)

  for (let aIdx = 0; aIdx < palCount; aIdx++) {
    for (let bIdx = aIdx; bIdx < palCount; bIdx++) {
      const outcomes = breedOutcomesForPair(palIds[aIdx]!, palIds[bIdx]!)
      if (outcomes.length === 0) continue
      const edges: BreedEdge[] = outcomes.map((outcome) => {
        const childIdx = palIndexById.get(outcome.child)
        if (childIdx === undefined) throw new Error(`Unknown pal id: ${outcome.child}`)
        return { outcome, childIdx }
      })
      table[aIdx * palCount + bIdx] = edges
      table[bIdx * palCount + aIdx] = edges
    }
  }

  breedEdgesTable = table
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

interface RequiredOwnedMask {
  bitsByPal: Map<number, number>
  maskCount: number
  fullMask: number
}

function buildRequiredMask(
  owned: NormalizedOwned[],
  requiredIds: PalId[] | undefined,
): RequiredOwnedMask {
  const ids = [...new Set(requiredIds ?? [])]
  if (ids.length > 8) throw new Error('Too many required owned Pals')
  const bitsByPal = new Map<number, number>()
  const ownedIds = new Set(owned.map((item) => item.id))
  ids.forEach((id, index) => {
    const palIdx = validateTarget(id)
    if (!ownedIds.has(id)) throw new Error(`Required owned pal is not owned: ${id}`)
    bitsByPal.set(palIdx, 1 << index)
  })
  return { bitsByPal, maskCount: 1 << ids.length, fullMask: (1 << ids.length) - 1 }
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
  breedingDepth: number
} {
  const seen = new Set<PlanNode>()
  const depthMemo = new Map<PlanNode, number>()
  const missing: MissingPal[] = []
  let breedingSteps = 0

  function depthOf(node: PlanNode): number {
    const cached = depthMemo.get(node)
    if (cached !== undefined) return cached
    let depth = 0
    if (node.source === 'breed' && node.parents) {
      depth = 1 + Math.max(depthOf(node.parents[0]), depthOf(node.parents[1]))
    }
    depthMemo.set(node, depth)
    return depth
  }

  function walk(node: PlanNode): void {
    depthOf(node)
    if (seen.has(node)) return
    seen.add(node)
    if (node.source === 'wild' && node.spawn) {
      missing.push({
        pal: node.pal,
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
  missing.sort((a, b) => a.pal.localeCompare(b.pal))
  return {
    missing,
    missingPals: [...new Set(missing.map((m) => m.pal))].sort(),
    breedingSteps,
    breedingDepth: depthOf(root),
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
    breedingDepth: 0,
  }
}

function resultFromPlan(target: PalId, cost: number, plan: PlanNode): BaseSearchResult {
  const summary = summarizePlan(plan)
  return { target, found: true, cost, plan, ...summary }
}

/**
 * Q1/Q2: find the cheapest breeding plan to reach `target`.
 * `allowWild` defaults to true (Q2); use searchFromOwned for Q1 (owned only).
 * Pal gender is abstracted away here; only the two gender-gated unique combos
 * expose required parent genders in their recipe step.
 */
export function searchObtain(
  target: PalId,
  ownedInput: OwnedInput[],
  options: SearchOptions = {},
): BaseSearchResult {
  const targetIdx = validateTarget(target)
  const owned = normalizeOwned(ownedInput)
  const objective = options.objective ?? 'cost'
  const byDepth = objective === 'depth'
  const stepCost = options.stepCost ?? 1
  ensureBreedTable()
  const edgesTable = breedEdgesTable!
  const required = buildRequiredMask(owned, options.requiredOwned)
  const usedMaskCount = required.maskCount
  const fullUsedMask = required.fullMask
  const stateOf = (palIdx: number, used: number): number =>
    palIdx * usedMaskCount + used
  const decode = (key: number): { palIdx: number; used: number } => {
    const used = key % usedMaskCount
    return { palIdx: (key - used) / usedMaskCount, used }
  }
  const n = pals.length * usedMaskCount
  const costs = new Array<number>(n).fill(Infinity)
  const depths = new Array<number>(n).fill(Infinity)
  const finalized = new Uint8Array(n)
  const finalizedList: number[] = []
  const parents = new Array<BreedParent | null>(n).fill(null)
  const sources = new Array<BaseSource | null>(n).fill(null)
  const heap = new MinHeap(byDepth ? depthLess : costLess)

  function isBetter(key: number, depthVal: number, costVal: number): boolean {
    const oldCost = costs[key]!
    if (oldCost === Infinity) return true
    if (byDepth) {
      return (
        depthVal < depths[key]! ||
        (depthVal === depths[key]! && costVal < oldCost)
      )
    }
    return (
      costVal < oldCost ||
      (costVal === oldCost && depthVal < depths[key]!)
    )
  }

  function relaxBase(key: number, cost: number, source: BaseSource): void {
    if (!isBetter(key, 0, cost)) return
    costs[key] = cost
    depths[key] = 0
    sources[key] = source
    parents[key] = null
    heap.push({ key, cost, depth: 0 })
  }

  for (const item of owned) {
    const palIdx = palIndexById.get(item.id)!
    const used = required.bitsByPal.get(palIdx) ?? 0
    relaxBase(stateOf(palIdx, used), 0, { type: 'owned' })
  }

  if (options.allowWild !== false) {
    const wild = computeWildSources(options, targetIdx)
    for (const [palIdx, { spawn, cost }] of wild) {
      relaxBase(stateOf(palIdx, 0), cost, { type: 'wild', spawn })
    }
  }

  let goalKey = -1

  while (heap.size > 0) {
    const entry = heap.pop()!
    const key = entry.key
    if (finalized[key]) continue
    if (
      entry.cost !== costs[key] ||
      entry.depth !== depths[key]
    ) {
      continue
    }
    finalized[key] = 1
    const { palIdx, used } = decode(key)
    if (palIdx === targetIdx && used === fullUsedMask) {
      goalKey = key
      break
    }

    for (const otherKey of finalizedList) {
      const other = decode(otherKey)
      if (options.bannedEdges?.has(breedEdgeKey(palIdx, other.palIdx))) continue
      const edges = edgesTable[palIdx * palCount + other.palIdx]
      if (!edges) continue
      const candDepth = Math.max(depths[key]!, depths[otherKey]!) + 1
      const candCost = combineCost(costs[key]!, costs[otherKey]!, options, stepCost)
      const childUsed = used | other.used

      for (const edge of edges) {
        const childKey = stateOf(edge.childIdx, childUsed)
        if (finalized[childKey]) continue
        if (!isBetter(childKey, candDepth, candCost)) continue
        costs[childKey] = candCost
        depths[childKey] = candDepth
        sources[childKey] = null
        parents[childKey] = { a: key, b: otherKey, outcome: edge.outcome }
        heap.push({ key: childKey, cost: candCost, depth: candDepth })
      }
    }

    finalizedList.push(key)
  }

  if (goalKey < 0) return notFoundResult(target)

  const memo = new Map<number, PlanNode>()
  function buildPlan(key: number): PlanNode {
    const existing = memo.get(key)
    if (existing) return existing
    const pal = palIds[decode(key).palIdx]!
    const parent = parents[key]
    let node: PlanNode
    if (parent) {
      node = {
        pal,
        source: 'breed',
        cost: costs[key]!,
        combo: parent.outcome,
        parents: [buildPlan(parent.a), buildPlan(parent.b)],
      }
    } else {
      const source = sources[key]!
      node =
        source.type === 'owned'
          ? { pal, source: 'owned', cost: costs[key]! }
          : { pal, source: 'wild', cost: costs[key]!, spawn: source.spawn }
    }
    memo.set(key, node)
    return node
  }

  const plan = buildPlan(goalKey)
  return resultFromPlan(target, costs[goalKey]!, plan)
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
 * State is (species, required-owned mask, wanted passive bitmask). Wild Pals
 * can carry one rollable wanted passive (plus their innate ones) unless
 * `ownedOnlyGoalSources` is set; breeding unions masks.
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
  if (wanted.length === 0) throw new Error('At least one passive is required')
  for (const id of wanted) {
    if (!passivesById.has(id)) throw new Error(`Unknown passive id: ${id}`)
  }
  const wantedIndex = new Map<PassiveId, number>(wanted.map((id, i) => [id, i]))
  const rollable = wanted.map((id) => passivesById.get(id)!.rollable)
  const includeInnate = options.includeInnatePassives ?? true
  const ownedOnlyGoalSources = options.ownedOnlyGoalSources ?? false
  const objective = options.objective ?? 'cost'
  const byDepth = objective === 'depth'
  const stepCost = options.stepCost ?? 1
  ensureBreedTable()
  const edgesTable = breedEdgesTable!
  const required = buildRequiredMask(owned, options.requiredOwned)
  const usedMaskCount = required.maskCount
  const fullUsedMask = required.fullMask

  const maskCount = 1 << wanted.length
  const fullMask = maskCount - 1
  const stateKey = (palIdx: number, used: number, mask: number): number =>
    (palIdx * usedMaskCount + used) * maskCount + mask
  const decode = (key: number): { palIdx: number; used: number; mask: number } => {
    const mask = key % maskCount
    const rest = (key - mask) / maskCount
    const used = rest % usedMaskCount
    return { palIdx: (rest - used) / usedMaskCount, used, mask }
  }
  const maskToPassives = (mask: number): PassiveId[] =>
    wanted.filter((_, i) => (mask & (1 << i)) !== 0)

  const n = pals.length * usedMaskCount * maskCount
  const dist = new Array<number>(n).fill(Infinity)
  const depths = new Array<number>(n).fill(Infinity)
  const finalized = new Uint8Array(n)
  const finalizedList: number[] = []
  const parents = new Array<BreedParent | null>(n).fill(null)
  const sources = new Array<BaseSource | null>(n).fill(null)
  const heap = new MinHeap(byDepth ? depthLess : costLess)

  function isBetter(key: number, depthVal: number, costVal: number): boolean {
    const oldCost = dist[key]!
    if (oldCost === Infinity) return true
    if (byDepth) {
      return (
        depthVal < depths[key]! ||
        (depthVal === depths[key]! && costVal < oldCost)
      )
    }
    return (
      costVal < oldCost ||
      (costVal === oldCost && depthVal < depths[key]!)
    )
  }

  function relaxBase(key: number, cost: number, source: BaseSource): void {
    if (!isBetter(key, 0, cost)) return
    dist[key] = cost
    depths[key] = 0
    sources[key] = source
    parents[key] = null
    heap.push({ key, cost, depth: 0 })
  }

  function relaxBreed(key: number, depth: number, cost: number, parent: BreedParent): void {
    if (!isBetter(key, depth, cost)) return
    dist[key] = cost
    depths[key] = depth
    sources[key] = null
    parents[key] = parent
    heap.push({ key, cost, depth })
  }

  for (const item of owned) {
    const palIdx = palIndexById.get(item.id)!
    const used = required.bitsByPal.get(palIdx) ?? 0
    let mask = 0
    for (const passiveId of item.passives ?? []) {
      const bit = wantedIndex.get(passiveId)
      if (bit !== undefined) mask |= 1 << bit
    }
    relaxBase(stateKey(palIdx, used, mask), 0, { type: 'owned' })
  }

  if (options.allowWild !== false) {
    const wild = computeWildSources(options, targetIdx)
    for (const [palIdx, { spawn, cost }] of wild) {
      if (ownedOnlyGoalSources) {
        relaxBase(stateKey(palIdx, 0, 0), cost, { type: 'wild', spawn })
        continue
      }
      const pal = pals[palIdx]!
      let innateMask = 0
      if (includeInnate) {
        for (const passiveId of pal.innatePassives) {
          const bit = wantedIndex.get(passiveId)
          if (bit !== undefined) innateMask |= 1 << bit
        }
      }
      relaxBase(stateKey(palIdx, 0, innateMask), cost, { type: 'wild', spawn })
      for (let i = 0; i < wanted.length; i++) {
        if (!rollable[i] || (innateMask & (1 << i)) !== 0) continue
        relaxBase(stateKey(palIdx, 0, innateMask | (1 << i)), cost, {
          type: 'wild',
          spawn,
        })
      }
    }
  }

  let goalKey = -1

  while (heap.size > 0) {
    const entry = heap.pop()!
    const key = entry.key
    if (finalized[key]) continue
    if (entry.cost !== dist[key] || entry.depth !== depths[key]) continue
    finalized[key] = 1
    const { palIdx, used, mask } = decode(key)
    if (palIdx === targetIdx && used === fullUsedMask && mask === fullMask) {
      goalKey = key
      break
    }

    for (const otherKey of finalizedList) {
      const other = decode(otherKey)
      if (options.bannedEdges?.has(breedEdgeKey(palIdx, other.palIdx))) continue
      const edges = edgesTable[palIdx * palCount + other.palIdx]
      if (!edges) continue
      const newMask = mask | other.mask
      const childUsed = used | other.used
      const candDepth = Math.max(depths[key]!, depths[otherKey]!) + 1
      const candCost = combineCost(dist[key]!, dist[otherKey]!, options, stepCost)

      for (const edge of edges) {
        const childKey = stateKey(edge.childIdx, childUsed, newMask)
        if (finalized[childKey]) continue
        relaxBreed(childKey, candDepth, candCost, {
          a: key,
          b: otherKey,
          outcome: edge.outcome,
        })
      }
    }

    finalizedList.push(key)
  }

  if (goalKey < 0) {
    return { ...notFoundResult(target), wantedPassives: wanted }
  }

  const memo = new Map<number, PlanNode>()
  function buildPlan(key: number): PlanNode {
    const existing = memo.get(key)
    if (existing) return existing
    const { palIdx, mask } = decode(key)
    const pal = palIds[palIdx]!
    const parent = parents[key]
    let node: PlanNode
    if (parent) {
      node = {
        pal,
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
 * Wild and owned bases can seed the skill from their level-up learnset unless
 * `ownedOnlyGoalSources` is set, in which case only owned Pals explicitly
 * tagged with the skill can provide it. Species egg-move hatch pools are only
 * used when `useEggMoves` is true (default false: every skill must originate
 * from a Pal's level-up learnset).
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
  const useEggMoves = options.useEggMoves ?? false
  const ownedOnlyGoalSources = options.ownedOnlyGoalSources ?? false
  const objective = options.objective ?? 'cost'
  const byDepth = objective === 'depth'
  const stepCost = options.stepCost ?? 1
  ensureBreedTable()
  const edgesTable = breedEdgesTable!
  const required = buildRequiredMask(owned, options.requiredOwned)
  const usedMaskCount = required.maskCount
  const fullUsedMask = required.fullMask

  const stateKey = (palIdx: number, used: number, knows: 0 | 1): number =>
    (palIdx * usedMaskCount + used) * 2 + knows
  const decode = (
    key: number,
  ): { palIdx: number; used: number; knows: 0 | 1 } => {
    const knows = (key % 2) as 0 | 1
    const rest = (key - knows) / 2
    const used = rest % usedMaskCount
    return { palIdx: (rest - used) / usedMaskCount, used, knows }
  }

  const n = pals.length * usedMaskCount * 2
  const dist = new Array<number>(n).fill(Infinity)
  const depths = new Array<number>(n).fill(Infinity)
  const finalized = new Uint8Array(n)
  const finalizedList: number[] = []
  const parents = new Array<BreedParent | null>(n).fill(null)
  const sources = new Array<BaseSource | null>(n).fill(null)
  const baseMeta = new Array<{ levelUpTo?: number; skillSource?: SkillSource } | undefined>(n)
  const heap = new MinHeap(byDepth ? depthLess : costLess)

  function isBetter(key: number, depthVal: number, costVal: number): boolean {
    const oldCost = dist[key]!
    if (oldCost === Infinity) return true
    if (byDepth) {
      return (
        depthVal < depths[key]! ||
        (depthVal === depths[key]! && costVal < oldCost)
      )
    }
    return (
      costVal < oldCost ||
      (costVal === oldCost && depthVal < depths[key]!)
    )
  }

  function relaxBase(
    key: number,
    cost: number,
    source: BaseSource,
    meta: { levelUpTo?: number; skillSource?: SkillSource },
  ): void {
    if (!isBetter(key, 0, cost)) return
    dist[key] = cost
    depths[key] = 0
    sources[key] = source
    parents[key] = null
    baseMeta[key] = meta
    heap.push({ key, cost, depth: 0 })
  }

  function relaxBreed(key: number, depth: number, cost: number, parent: BreedParent): void {
    if (!isBetter(key, depth, cost)) return
    dist[key] = cost
    depths[key] = depth
    sources[key] = null
    baseMeta[key] = undefined
    parents[key] = parent
    heap.push({ key, cost, depth })
  }

  for (const item of owned) {
    const palIdx = palIndexById.get(item.id)!
    const used = required.bitsByPal.get(palIdx) ?? 0
    const learnLevel = learnLevelByPal[palIdx]!.get(skill) ?? null
    const alreadyKnown = item.skills?.includes(skill) ?? false

    if (alreadyKnown) {
      relaxBase(stateKey(palIdx, used, 1), 0, { type: 'owned' }, { skillSource: 'owned' })
      continue
    }
    if (!ownedOnlyGoalSources && learnLevel !== null && learnLevel <= 1) {
      relaxBase(stateKey(palIdx, used, 1), 0, { type: 'owned' }, { skillSource: 'level1' })
      continue
    }
    relaxBase(stateKey(palIdx, used, 0), 0, { type: 'owned' }, {})
    if (!ownedOnlyGoalSources && learnLevel !== null) {
      relaxBase(
        stateKey(palIdx, used, 1),
        levelCost(0, learnLevel, options),
        { type: 'owned' },
        { levelUpTo: learnLevel, skillSource: 'learnset' },
      )
    }
  }

  if (options.allowWild !== false) {
    const wild = computeWildSources(options, targetIdx)
    for (const [palIdx, { spawn, cost }] of wild) {
      if (ownedOnlyGoalSources) {
        relaxBase(stateKey(palIdx, 0, 0), cost, { type: 'wild', spawn }, {})
        continue
      }
      const learnLevel = learnLevelByPal[palIdx]!.get(skill) ?? null
      if (learnLevel !== null && learnLevel <= 1) {
        relaxBase(stateKey(palIdx, 0, 1), cost, { type: 'wild', spawn }, { skillSource: 'level1' })
      } else {
        relaxBase(stateKey(palIdx, 0, 0), cost, { type: 'wild', spawn }, {})
        if (learnLevel !== null) {
          relaxBase(
            stateKey(palIdx, 0, 1),
            levelCost(cost, learnLevel, options),
            { type: 'wild', spawn },
            { levelUpTo: learnLevel, skillSource: 'learnset' },
          )
        }
      }
    }
  }

  let goalKey = -1

  while (heap.size > 0) {
    const entry = heap.pop()!
    const key = entry.key
    if (finalized[key]) continue
    if (entry.cost !== dist[key] || entry.depth !== depths[key]) continue
    finalized[key] = 1
    const { palIdx, used, knows } = decode(key)
    if (palIdx === targetIdx && used === fullUsedMask && knows === 1) {
      goalKey = key
      break
    }

    for (const otherKey of finalizedList) {
      const other = decode(otherKey)
      if (options.bannedEdges?.has(breedEdgeKey(palIdx, other.palIdx))) continue
      const edges = edgesTable[palIdx * palCount + other.palIdx]
      if (!edges) continue
      const candDepth = Math.max(depths[key]!, depths[otherKey]!) + 1
      const breedCost = combineCost(dist[key]!, dist[otherKey]!, options, stepCost)
      const childUsed = used | other.used
      const inherited = inheritable && (knows === 1 || other.knows === 1)

      for (const edge of edges) {
        const childPalIdx = edge.childIdx
        const childMetaParent = { a: key, b: otherKey, outcome: edge.outcome }

        if (ownedOnlyGoalSources) {
          if (inherited) {
            const childKey = stateKey(childPalIdx, childUsed, 1)
            if (finalized[childKey]) continue
            relaxBreed(childKey, candDepth, breedCost, {
              ...childMetaParent,
              skillSource: 'inherited',
            })
          } else {
            const childKey = stateKey(childPalIdx, childUsed, 0)
            if (finalized[childKey]) continue
            relaxBreed(childKey, candDepth, breedCost, childMetaParent)
          }
          continue
        }

        const learnLevel = learnLevelByPal[childPalIdx]!.get(skill) ?? null
        const eggMove = useEggMoves && eggMovesByPal[childPalIdx]!.has(skill)
        const freeSource: SkillSource | null =
          learnLevel !== null && learnLevel <= 1
            ? 'level1'
            : eggMove
              ? 'eggMove'
              : null

        if (inherited || freeSource) {
          const skillSource: SkillSource = inherited ? 'inherited' : freeSource!
          const childKey = stateKey(childPalIdx, childUsed, 1)
          if (finalized[childKey]) continue
          relaxBreed(childKey, candDepth, breedCost, {
            ...childMetaParent,
            skillSource,
          })
        } else {
          const falseKey = stateKey(childPalIdx, childUsed, 0)
          if (!finalized[falseKey]) {
            relaxBreed(falseKey, candDepth, breedCost, childMetaParent)
          }
          if (learnLevel !== null) {
            const trueKey = stateKey(childPalIdx, childUsed, 1)
            if (!finalized[trueKey]) {
              relaxBreed(trueKey, candDepth, levelCost(breedCost, learnLevel, options), {
                ...childMetaParent,
                levelUpTo: learnLevel,
                skillSource: 'learnset',
              })
            }
          }
        }
      }
    }

    finalizedList.push(key)
  }

  if (goalKey < 0) {
    return { ...notFoundResult(target), skill, inheritable }
  }

  const memo = new Map<number, PlanNode>()
  function buildPlan(key: number): PlanNode {
    const existing = memo.get(key)
    if (existing) return existing
    const { palIdx } = decode(key)
    const pal = palIds[palIdx]!
    const parent = parents[key]
    let node: PlanNode
    if (parent) {
      node = {
        pal,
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
