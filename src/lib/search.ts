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
  /** Treat a target's egg moves as available on any child of that species. */
  useEggMoves?: boolean
  /** Include species innate passives on wild-caught Pals (default true). */
  includeInnatePassives?: boolean
  /** Internal: unordered parent-state pairs that may not be used to breed. */
  bannedEdges?: ReadonlySet<string>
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
  const n = pals.length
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
    relaxBase(palIdx, 0, { type: 'owned' })
  }

  if (options.allowWild !== false) {
    const wild = computeWildSources(options, targetIdx)
    for (const [palIdx, { spawn, cost }] of wild) {
      relaxBase(palIdx, cost, { type: 'wild', spawn })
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
    if (key === targetIdx) {
      goalKey = key
      break
    }

    for (const otherKey of finalizedList) {
      if (options.bannedEdges?.has(breedEdgeKey(key, otherKey))) continue
      const edges = edgesTable[key * palCount + otherKey]
      if (!edges) continue
      const candDepth = Math.max(depths[key]!, depths[otherKey]!) + 1
      const candCost = combineCost(costs[key]!, costs[otherKey]!, options, stepCost)

      for (const edge of edges) {
        const childKey = edge.childIdx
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
    const pal = palIds[key]!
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
 * State is (species, bitmask of wanted passives). Wild Pals can carry one
 * rollable wanted passive (plus their innate ones); breeding unions masks.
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

  const maskCount = 1 << wanted.length
  const fullMask = maskCount - 1
  const stepCost = options.stepCost ?? 1
  ensureBreedTable()
  const edgesTable = breedEdgesTable!
  const stateKey = (palIdx: number, mask: number): number => palIdx * maskCount + mask
  const decode = (key: number): { palIdx: number; mask: number } => {
    const mask = key % maskCount
    const palIdx = (key - mask) / maskCount
    return { palIdx, mask }
  }
  const maskToPassives = (mask: number): PassiveId[] =>
    wanted.filter((_, i) => (mask & (1 << i)) !== 0)

  const n = pals.length * maskCount
  const dist = new Array<number>(n).fill(Infinity)
  const finalized = new Uint8Array(n)
  const finalizedList: number[] = []
  const parents = new Array<BreedParent | null>(n).fill(null)
  const sources = new Array<BaseSource | null>(n).fill(null)
  const heap = new MinHeap()

  function relaxBase(key: number, cost: number, source: BaseSource): void {
    if (cost >= dist[key]!) return
    dist[key] = cost
    sources[key] = source
    parents[key] = null
    heap.push({ key, cost, depth: 0 })
  }

  function relaxBreed(key: number, cost: number, parent: BreedParent): void {
    if (cost >= dist[key]!) return
    dist[key] = cost
    sources[key] = null
    parents[key] = parent
    heap.push({ key, cost, depth: 0 })
  }

  for (const item of owned) {
    const palIdx = palIndexById.get(item.id)!
    let mask = 0
    for (const passiveId of item.passives ?? []) {
      const bit = wantedIndex.get(passiveId)
      if (bit !== undefined) mask |= 1 << bit
    }
    relaxBase(stateKey(palIdx, mask), 0, { type: 'owned' })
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
      relaxBase(stateKey(palIdx, innateMask), cost, { type: 'wild', spawn })
      for (let i = 0; i < wanted.length; i++) {
        if (!rollable[i] || (innateMask & (1 << i)) !== 0) continue
        relaxBase(stateKey(palIdx, innateMask | (1 << i)), cost, {
          type: 'wild',
          spawn,
        })
      }
    }
  }

  const isGoal = (key: number): boolean => {
    const { palIdx, mask } = decode(key)
    return palIdx === targetIdx && mask === fullMask
  }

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

    const { palIdx, mask } = decode(key)
    for (const otherKey of finalizedList) {
      const other = decode(otherKey)
      const edges = edgesTable[palIdx * palCount + other.palIdx]
      if (!edges) continue
      const newMask = mask | other.mask
      const cand = combineCost(cost, dist[otherKey]!, options, stepCost)

      for (const edge of edges) {
        const childKey = stateKey(edge.childIdx, newMask)
        if (finalized[childKey]) continue
        relaxBreed(childKey, cand, {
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

  const stepCost = options.stepCost ?? 1
  ensureBreedTable()
  const edgesTable = breedEdgesTable!
  const stateKey = (palIdx: number, knows: 0 | 1): number => palIdx * 2 + knows
  const decode = (key: number): { palIdx: number; knows: 0 | 1 } => {
    const knows = (key % 2) as 0 | 1
    const palIdx = (key - knows) / 2
    return { palIdx, knows }
  }

  const n = pals.length * 2
  const dist = new Array<number>(n).fill(Infinity)
  const finalized = new Uint8Array(n)
  const finalizedList: number[] = []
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
    heap.push({ key, cost, depth: 0 })
  }

  function relaxBreed(key: number, cost: number, parent: BreedParent): void {
    if (cost >= dist[key]!) return
    dist[key] = cost
    sources[key] = null
    baseMeta[key] = undefined
    parents[key] = parent
    heap.push({ key, cost, depth: 0 })
  }

  for (const item of owned) {
    const palIdx = palIndexById.get(item.id)!
    const learnLevel = learnLevelByPal[palIdx]!.get(skill) ?? null
    const alreadyKnown = item.skills?.includes(skill) ?? false

    if (alreadyKnown) {
      relaxBase(stateKey(palIdx, 1), 0, { type: 'owned' }, { skillSource: 'owned' })
    } else if (learnLevel !== null && learnLevel <= 1) {
      relaxBase(stateKey(palIdx, 1), 0, { type: 'owned' }, { skillSource: 'level1' })
    } else {
      relaxBase(stateKey(palIdx, 0), 0, { type: 'owned' }, {})
      if (learnLevel !== null) {
        relaxBase(
          stateKey(palIdx, 1),
          levelCost(0, learnLevel, options),
          { type: 'owned' },
          { levelUpTo: learnLevel, skillSource: 'learnset' },
        )
      }
    }
  }

  if (options.allowWild !== false) {
    const wild = computeWildSources(options, targetIdx)
    for (const [palIdx, { spawn, cost }] of wild) {
      const learnLevel = learnLevelByPal[palIdx]!.get(skill) ?? null
      if (learnLevel !== null && learnLevel <= 1) {
        relaxBase(stateKey(palIdx, 1), cost, { type: 'wild', spawn }, { skillSource: 'level1' })
      } else {
        relaxBase(stateKey(palIdx, 0), cost, { type: 'wild', spawn }, {})
        if (learnLevel !== null) {
          relaxBase(
            stateKey(palIdx, 1),
            levelCost(cost, learnLevel, options),
            { type: 'wild', spawn },
            { levelUpTo: learnLevel, skillSource: 'learnset' },
          )
        }
      }
    }
  }

  const isGoal = (key: number): boolean => {
    const { palIdx, knows } = decode(key)
    return palIdx === targetIdx && knows === 1
  }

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

    const { palIdx, knows } = decode(key)
    for (const otherKey of finalizedList) {
      const other = decode(otherKey)
      const edges = edgesTable[palIdx * palCount + other.palIdx]
      if (!edges) continue
      const breedCost = combineCost(cost, dist[otherKey]!, options, stepCost)

      for (const edge of edges) {
        const childPalIdx = edge.childIdx
        const learnLevel = learnLevelByPal[childPalIdx]!.get(skill) ?? null
        const eggMove = useEggMoves && eggMovesByPal[childPalIdx]!.has(skill)
        const freeSource: SkillSource | null =
          learnLevel !== null && learnLevel <= 1
            ? 'level1'
            : eggMove
              ? 'eggMove'
              : null
        const inherited = inheritable && (knows === 1 || other.knows === 1)

        if (inherited || freeSource) {
          const skillSource: SkillSource = inherited ? 'inherited' : freeSource!
          const childKey = stateKey(childPalIdx, 1)
          if (finalized[childKey]) continue
          relaxBreed(childKey, breedCost, {
            a: key,
            b: otherKey,
            outcome: edge.outcome,
            skillSource,
          })
        } else {
          const falseKey = stateKey(childPalIdx, 0)
          if (!finalized[falseKey]) {
            relaxBreed(falseKey, breedCost, { a: key, b: otherKey, outcome: edge.outcome })
          }
          if (learnLevel !== null) {
            const trueKey = stateKey(childPalIdx, 1)
            if (!finalized[trueKey]) {
              relaxBreed(trueKey, levelCost(breedCost, learnLevel, options), {
                a: key,
                b: otherKey,
                outcome: edge.outcome,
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
