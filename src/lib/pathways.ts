import { palsById } from './data'
import {
  breedEdgeKey,
  searchFromOwned,
  stateKeyOf,
  type BaseSearchResult,
  type OwnedInput,
  type PlanNode,
  type SearchOptions,
} from './search'
import type { Gender, PalId } from './types'

export interface RecipeStep {
  child: PalId
  childGender: Gender
  parents: [{ pal: PalId; gender: Gender }, { pal: PalId; gender: Gender }]
  kind: 'unique' | 'formula'
}

export interface Pathway {
  rank: number
  cost: number
  steps: number
  plan: PlanNode
  recipe: RecipeStep[]
  ownedUsed: PalId[]
  uniqueSteps: number
  formulaSteps: number
}

export interface PathwaySearchResult {
  target: PalId
  found: boolean
  pathways: Pathway[]
  /** True when the requested limit was reached and other candidates remain. */
  truncated: boolean
  attempted: number
}

export interface PathwayOptions extends Omit<SearchOptions, 'allowWild' | 'bannedEdges'> {
  /** Maximum number of pathways to return (default 6). */
  limit?: number
  /** Safety cap on extra Dijkstra runs (default 60). */
  maxAttempts?: number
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
      recipe.push({
        child: node.pal,
        childGender: node.gender,
        parents: [
          { pal: a.pal, gender: a.gender },
          { pal: b.pal, gender: b.gender },
        ],
        kind: node.combo?.kind ?? 'formula',
      })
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
      const a = stateKeyOf(node.parents[0].pal, node.parents[0].gender)
      const b = stateKeyOf(node.parents[1].pal, node.parents[1].gender)
      edges.add(breedEdgeKey(a, b))
      visit(node.parents[0])
      visit(node.parents[1])
    }
  }

  visit(plan)
  return [...edges]
}

interface Candidate {
  plan: PlanNode
  cost: number
  steps: number
  signature: string
}

function compareCandidates(a: Candidate, b: Candidate): number {
  if (a.cost !== b.cost) return a.cost - b.cost
  if (a.steps !== b.steps) return a.steps - b.steps
  return a.signature.localeCompare(b.signature)
}

function toPathway(result: BaseSearchResult, rank: number): Pathway {
  const plan = result.plan!
  const recipe = recipeFromPlan(plan)
  return {
    rank,
    cost: result.cost ?? 0,
    steps: result.breedingSteps,
    plan,
    recipe,
    ownedUsed: ownedUsedByPlan(plan),
    uniqueSteps: recipe.filter((step) => step.kind === 'unique').length,
    formulaSteps: recipe.filter((step) => step.kind === 'formula').length,
  }
}

/**
 * Enumerate several distinct owned-only breeding plans, shortest first.
 * Uses edge-removal branching: for each accepted plan, ban one of its
 * breeding transitions and re-run the shortest-path search. This is a
 * practical k-best search for the small (306-species) graph.
 */
export function findPathways(
  target: PalId,
  owned: OwnedInput[],
  options: PathwayOptions = {},
): PathwaySearchResult {
  const { limit = 6, maxAttempts = 60, ...searchOptions } = options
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
      steps: result.breedingSteps,
      signature,
    })
    queue.sort(compareCandidates)
  }

  attempted++
  enqueue(searchFromOwned(target, owned, searchOptions))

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
      },
      pathways.length + 1,
    )
    pathways.push(pathway)
    if (pathways.length >= limit) break

    for (const edge of planEdgeKeys(candidate.plan)) {
      if (attempted >= maxAttempts) break
      if (triedBans.has(edge)) continue
      triedBans.add(edge)
      attempted++
      const result = searchFromOwned(target, owned, {
        ...searchOptions,
        bannedEdges: new Set([edge]),
      })
      enqueue(result)
    }
  }

  pathways.sort((a, b) => a.cost - b.cost || a.steps - b.steps)
  pathways.forEach((pathway, index) => {
    pathway.rank = index + 1
  })

  const truncated = queue.length > 0 || attempted >= maxAttempts

  return {
    target,
    found: pathways.length > 0,
    pathways,
    truncated,
    attempted,
  }
}
