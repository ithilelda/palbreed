import { palsById, uniqueCombos } from './data'
import {
  breedEdgeKey,
  searchActiveSkill,
  searchFromOwned,
  searchPassive,
  searchWithWild,
  stateKeyOf,
  type BaseSearchResult,
  type OwnedInput,
  type PlanNode,
  type SearchOptions,
  type SkillSource,
} from './search'
import type { Gender, PalId, PassiveId, SkillId, Spawn, UniqueCombo } from './types'

export interface WildCatch {
  pal: PalId
  spawn: Spawn
  cost: number
  passives?: PassiveId[]
  skillSource?: SkillSource
  levelUpTo?: number
}

export interface RecipeStep {
  child: PalId
  parents: [PalId, PalId]
  kind: 'unique' | 'formula'
  /** Required parent genders for the two gender-gated unique recipes. */
  genders?: [Gender, Gender]
  passives?: PassiveId[]
  skillSource?: SkillSource
  levelUpTo?: number
}

export interface OwnedStarter {
  pal: PalId
  passives?: PassiveId[]
  skillSource?: SkillSource
  levelUpTo?: number
}

export type PathwayGoal =
  | { kind: 'passive'; passives: PassiveId[] }
  | { kind: 'active'; skill: SkillId }

export interface Pathway {
  rank: number
  cost: number
  /** Sequential breeding generations (0 = caught or owned directly). */
  depth: number
  steps: number
  plan: PlanNode
  recipe: RecipeStep[]
  ownedUsed: PalId[]
  ownedStarters: OwnedStarter[]
  wildCatches: WildCatch[]
  goal?: PathwayGoal
  uniqueSteps: number
  formulaSteps: number
  signature: string
}

export interface PathwaySearchResult {
  target: PalId
  found: boolean
  pathways: Pathway[]
  /** True when the requested limit was reached and other candidates remain. */
  truncated: boolean
  attempted: number
}

export interface PathwayOptions extends Omit<SearchOptions, 'bannedEdges'> {
  /** Maximum number of pathways to return (default 6). */
  limit?: number
  /** Safety cap on extra Dijkstra runs (default 60). */
  maxAttempts?: number
}

export type PathwaySort = 'earliest' | 'shortest'

const comboByRow = new Map<number, UniqueCombo>(
  uniqueCombos.map((combo) => [combo.rowId, combo]),
)

function recipeRequiredGenders(
  child: PalId,
  outcome: PlanNode['combo'],
  parentA: PalId,
  parentB: PalId,
): [Gender, Gender] | undefined {
  if (!outcome?.rowId) return undefined
  const combo = comboByRow.get(outcome.rowId)
  if (!combo?.genders) return undefined
  const [comboA, comboB] = combo.parents
  const [genderA, genderB] = combo.genders
  if (parentA === comboA && parentB === comboB) return [genderA, genderB]
  if (parentA === comboB && parentB === comboA) return [genderB, genderA]
  return undefined
}

/** Flatten a PlanNode DAG into breeding steps in dependency order. */
export function recipeFromPlan(plan: PlanNode): RecipeStep[] {
  const seen = new Set<PlanNode>()
  const recipe: RecipeStep[] = []

  function visit(node: PlanNode): void {
    if (seen.has(node)) return
    seen.add(node)
    if (node.source === 'breed' && node.parents) {
      const [a, b] = node.parents
      visit(a)
      visit(b)
      const step: RecipeStep = {
        child: node.pal,
        parents: [a.pal, b.pal],
        kind: node.combo?.kind ?? 'formula',
      }
      const genders = recipeRequiredGenders(node.pal, node.combo, a.pal, b.pal)
      if (genders) step.genders = genders
      if (node.passives?.length) step.passives = node.passives
      if (node.skillSource !== undefined) step.skillSource = node.skillSource
      if (node.levelUpTo !== undefined) step.levelUpTo = node.levelUpTo
      recipe.push(step)
    }
  }

  visit(plan)
  return recipe
}

function ownedUsedByPlan(plan: PlanNode): PalId[] {
  const seen = new Set<PlanNode>()
  const used = new Set<PalId>()
  function visit(node: PlanNode): void {
    if (seen.has(node)) return
    seen.add(node)
    if (node.source === 'owned') used.add(node.pal)
    if (node.source === 'breed' && node.parents) {
      visit(node.parents[0])
      visit(node.parents[1])
    }
  }
  visit(plan)
  return [...used].sort((a, b) => {
    const nameA = palsById.get(a)?.name ?? a
    const nameB = palsById.get(b)?.name ?? b
    return nameA.localeCompare(nameB)
  })
}

function ownedStartersByPlan(plan: PlanNode): OwnedStarter[] {
  const seen = new Set<PlanNode>()
  const starters = new Map<string, OwnedStarter>()

  function visit(node: PlanNode): void {
    if (seen.has(node)) return
    seen.add(node)
    if (node.source === 'owned') {
      const key = `${node.pal}|${(node.passives ?? []).join(',')}|${node.skillSource ?? ''}|${node.levelUpTo ?? ''}`
      if (!starters.has(key)) {
        starters.set(key, {
          pal: node.pal,
          ...(node.passives?.length ? { passives: node.passives } : {}),
          ...(node.skillSource !== undefined ? { skillSource: node.skillSource } : {}),
          ...(node.levelUpTo !== undefined ? { levelUpTo: node.levelUpTo } : {}),
        })
      }
    }
    if (node.source === 'breed' && node.parents) {
      visit(node.parents[0])
      visit(node.parents[1])
    }
  }

  visit(plan)
  return [...starters.values()].sort((a, b) =>
    (palsById.get(a.pal)?.name ?? a.pal).localeCompare(
      palsById.get(b.pal)?.name ?? b.pal,
    ),
  )
}

function wildCatchesByPlan(plan: PlanNode): WildCatch[] {
  const seen = new Set<PlanNode>()
  const unique = new Map<PalId, WildCatch>()

  function visit(node: PlanNode): void {
    if (seen.has(node)) return
    seen.add(node)
    if (node.source === 'wild' && node.spawn) {
      const existing = unique.get(node.pal)
      if (!existing || node.cost < existing.cost) {
        unique.set(node.pal, {
          pal: node.pal,
          spawn: node.spawn,
          cost: node.cost,
          ...(node.passives?.length ? { passives: node.passives } : {}),
          ...(node.skillSource !== undefined ? { skillSource: node.skillSource } : {}),
          ...(node.levelUpTo !== undefined ? { levelUpTo: node.levelUpTo } : {}),
        })
      }
    }
    if (node.source === 'breed' && node.parents) {
      visit(node.parents[0])
      visit(node.parents[1])
    }
  }

  visit(plan)
  return [...unique.values()].sort((a, b) => {
    if (a.cost !== b.cost) return a.cost - b.cost
    return (palsById.get(a.pal)?.name ?? a.pal).localeCompare(
      palsById.get(b.pal)?.name ?? b.pal,
    )
  })
}

function planSignature(plan: PlanNode): string {
  const edges: string[] = []
  const leaves: string[] = []
  const seen = new Set<PlanNode>()

  function visit(node: PlanNode): void {
    if (seen.has(node)) return
    seen.add(node)
    if (node.source === 'breed' && node.parents) {
      const a = node.parents[0].pal
      const b = node.parents[1].pal
      const pair = a < b ? `${a}|${b}` : `${b}|${a}`
      edges.push(`${pair}>${node.pal}:${node.combo?.kind ?? 'formula'}`)
      visit(node.parents[0])
      visit(node.parents[1])
    } else {
      leaves.push(`${node.pal}:${node.source}`)
    }
  }

  visit(plan)
  edges.sort()
  leaves.sort()
  return `${edges.join('|')}#${leaves.join(',')}`
}

function planEdgeKeys(plan: PlanNode): string[] {
  const edges = new Set<string>()
  const seen = new Set<PlanNode>()

  function visit(node: PlanNode): void {
    if (seen.has(node)) return
    seen.add(node)
    if (node.source === 'breed' && node.parents) {
      const a = stateKeyOf(node.parents[0].pal)
      const b = stateKeyOf(node.parents[1].pal)
      edges.add(breedEdgeKey(a, b))
      visit(node.parents[0])
      visit(node.parents[1])
    }
  }

  visit(plan)
  return [...edges]
}

interface Rankable {
  cost: number
  depth: number
  steps: number
  signature: string
}

interface Candidate extends Rankable {
  plan: PlanNode
}

function comparePathways(a: Rankable, b: Rankable, sort: PathwaySort): number {
  if (sort === 'shortest') {
    if (a.depth !== b.depth) return a.depth - b.depth
    if (a.steps !== b.steps) return a.steps - b.steps
    if (a.cost !== b.cost) return a.cost - b.cost
  } else {
    if (a.cost !== b.cost) return a.cost - b.cost
    if (a.depth !== b.depth) return a.depth - b.depth
    if (a.steps !== b.steps) return a.steps - b.steps
  }
  return a.signature.localeCompare(b.signature)
}

function toPathway(result: BaseSearchResult, rank: number, goal?: PathwayGoal): Pathway {
  const plan = result.plan!
  const recipe = recipeFromPlan(plan)
  return {
    rank,
    cost: result.cost ?? 0,
    depth: result.breedingDepth,
    steps: result.breedingSteps,
    plan,
    recipe,
    ownedUsed: ownedUsedByPlan(plan),
    ownedStarters: ownedStartersByPlan(plan),
    wildCatches: wildCatchesByPlan(plan),
    ...(goal ? { goal } : {}),
    uniqueSteps: recipe.filter((step) => step.kind === 'unique').length,
    formulaSteps: recipe.filter((step) => step.kind === 'formula').length,
    signature: planSignature(plan),
  }
}

/** Sort pathways for display and assign fresh 1-based ranks. */
export function sortPathways(pathways: Pathway[], sort: PathwaySort): Pathway[] {
  return [...pathways]
    .sort((a, b) => comparePathways(a, b, sort))
    .map((pathway, index) => ({ ...pathway, rank: index + 1 }))
}

/** Merge pathway lists from multiple objectives, removing duplicate plans. */
export function mergePathwayResults(
  target: PalId,
  results: PathwaySearchResult[],
): PathwaySearchResult {
  const seen = new Set<string>()
  const pathways: Pathway[] = []
  for (const result of results) {
    for (const pathway of result.pathways) {
      if (seen.has(pathway.signature)) continue
      seen.add(pathway.signature)
      pathways.push(pathway)
    }
  }
  const sorted = sortPathways(pathways, 'earliest')
  return {
    target,
    found: sorted.length > 0,
    pathways: sorted,
    truncated: results.some((result) => result.truncated),
    attempted: results.reduce((sum, result) => sum + result.attempted, 0),
  }
}

/**
 * Enumerate several distinct breeding plans using edge-removal branching:
 * for each accepted plan, ban one of its breeding transitions and re-run the
 * shortest-path search.
 */
function enumeratePathways(
  target: PalId,
  options: PathwayOptions,
  runSearch: (searchOptions: SearchOptions) => BaseSearchResult,
  goal?: PathwayGoal,
): PathwaySearchResult {
  const { limit = 6, maxAttempts = 60, ...searchOptions } = options
  const sort: PathwaySort = options.objective === 'depth' ? 'shortest' : 'earliest'
  const queue: Candidate[] = []
  const knownSignatures = new Set<string>()
  const triedBans = new Set<string>()
  const pathways: Pathway[] = []
  let attempted = 0

  function enqueue(result: BaseSearchResult): void {
    if (!result.found || !result.plan) return
    const signature = planSignature(result.plan)
    if (knownSignatures.has(signature)) return
    knownSignatures.add(signature)
    queue.push({
      plan: result.plan,
      cost: result.cost ?? 0,
      depth: result.breedingDepth,
      steps: result.breedingSteps,
      signature,
    })
    queue.sort((a, b) => comparePathways(a, b, sort))
  }

  attempted++
  enqueue(runSearch(searchOptions))

  while (queue.length > 0 && pathways.length < limit && attempted < maxAttempts) {
    const candidate = queue.shift()!
    const pathway = toPathway(
      {
        target,
        found: true,
        cost: candidate.cost,
        plan: candidate.plan,
        missing: [],
        missingPals: [],
        breedingSteps: candidate.steps,
        breedingDepth: candidate.depth,
      },
      pathways.length + 1,
      goal,
    )
    pathways.push(pathway)
    if (pathways.length >= limit) break

    for (const edge of planEdgeKeys(candidate.plan)) {
      if (attempted >= maxAttempts) break
      if (triedBans.has(edge)) continue
      triedBans.add(edge)
      attempted++
      const result = runSearch({
        ...searchOptions,
        bannedEdges: new Set([edge]),
      })
      enqueue(result)
    }
  }

  const sorted = sortPathways(pathways, sort)

  return {
    target,
    found: sorted.length > 0,
    pathways: sorted,
    truncated: queue.length > 0 || attempted >= maxAttempts,
    attempted,
  }
}

/**
 * Enumerate breeding plans for reaching a target species.
 * Owned-only by default; pass `allowWild: true` with `regions`/`levelCap`
 * to allow wild catches (Q2). `objective: 'cost'` ranks by the cost model
 * (earliest time for Q2); `objective: 'depth'` ranks by breeding generations
 * (shortest first).
 */
export function findPathways(
  target: PalId,
  owned: OwnedInput[],
  options: PathwayOptions = {},
): PathwaySearchResult {
  const runner = options.allowWild ? searchWithWild : searchFromOwned
  return enumeratePathways(target, options, (searchOptions) =>
    runner(target, owned, searchOptions),
  )
}

/** Q3: enumerate plans that end with `wantedPassives` on the target. */
export function findPassivePathways(
  target: PalId,
  wantedPassives: PassiveId[],
  owned: OwnedInput[],
  options: PathwayOptions = {},
): PathwaySearchResult {
  return enumeratePathways(
    target,
    options,
    (searchOptions) => searchPassive(target, wantedPassives, owned, searchOptions),
    { kind: 'passive', passives: wantedPassives },
  )
}

/** Q3: enumerate plans that end with `skill` on the target. */
export function findActiveSkillPathways(
  target: PalId,
  skill: SkillId,
  owned: OwnedInput[],
  options: PathwayOptions = {},
): PathwaySearchResult {
  return enumeratePathways(
    target,
    options,
    (searchOptions) => searchActiveSkill(target, skill, owned, searchOptions),
    { kind: 'active', skill },
  )
}
