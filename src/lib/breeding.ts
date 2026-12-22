import { appData, GENDERS, pals, palsById } from './data'
import type { BreedOutcome, Gender, Pal, PalId, UniqueCombo } from './types'

const comboByPair = new Map<string, UniqueCombo[]>()

function pairKey(a: PalId, b: PalId): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`
}

for (const combo of appData.uniqueCombos) {
  const [a, b] = combo.parents
  const key = pairKey(a, b)
  const list = comboByPair.get(key)
  if (list) list.push(combo)
  else comboByPair.set(key, [combo])
}

const formulaPoolPals: Pal[] = appData.formulaPool.map((id) => {
  const pal = palsById.get(id)
  if (!pal) throw new Error(`formulaPool references unknown pal: ${id}`)
  return pal
})

const breedCache = new Map<string, BreedOutcome | null>()
const pairOutcomesCache = new Map<string, BreedOutcome[]>()

function comboMatches(
  combo: UniqueCombo,
  a: PalId,
  b: PalId,
  genderA: Gender,
  genderB: Gender,
): boolean {
  if (!combo.genders) return true
  const [pa, pb] = combo.parents
  const [ga, gb] = combo.genders
  return (
    (a === pa && b === pb && genderA === ga && genderB === gb) ||
    (a === pb && b === pa && genderA === gb && genderB === ga)
  )
}

function formulaChild(a: PalId, b: PalId): BreedOutcome | null {
  const pa = palsById.get(a)
  const pb = palsById.get(b)
  if (!pa || !pb) return null

  const target = Math.ceil((pa.combiRank + pb.combiRank) / 2)
  let best: Pal | null = null
  let bestDistance = Infinity

  for (const candidate of formulaPoolPals) {
    const distance = Math.abs(candidate.combiRank - target)
    if (
      distance < bestDistance ||
      (distance === bestDistance &&
        best !== null &&
        candidate.combiDuplicatePriority > best.combiDuplicatePriority)
    ) {
      best = candidate
      bestDistance = distance
    }
  }

  return best ? { child: best.id, kind: 'formula' } : null
}

/**
 * Resolve the result of breeding two specific gendered pals.
 * Unique combos are checked first (in table order), then the generic rank
 * formula over the formula pool. Same-gender pairs cannot breed.
 */
export function breedChild(
  a: PalId,
  b: PalId,
  genderA: Gender,
  genderB: Gender,
): BreedOutcome | null {
  if (genderA === genderB) return null

  const key = `${a}|${genderA}|${b}|${genderB}`
  const cached = breedCache.get(key)
  if (cached !== undefined) return cached

  let outcome: BreedOutcome | null = null
  const combos = comboByPair.get(pairKey(a, b))
  if (combos) {
    for (const combo of combos) {
      if (comboMatches(combo, a, b, genderA, genderB)) {
        outcome = { child: combo.child, kind: 'unique', rowId: combo.rowId }
        break
      }
    }
  }
  if (!outcome) outcome = formulaChild(a, b)

  breedCache.set(key, outcome)
  return outcome
}

/**
 * All outcomes possible for an unordered pair, ignoring which parent is male
 * or female. Only the two CatMage + FoxMage combos depend on parent genders;
 * every other pair has a single outcome (unique recipe or rank formula).
 */
export function breedOutcomesForPair(a: PalId, b: PalId): BreedOutcome[] {
  const key = pairKey(a, b)
  const cached = pairOutcomesCache.get(key)
  if (cached) return cached

  const seen = new Set<string>()
  const outcomes: BreedOutcome[] = []
  for (const genderA of GENDERS) {
    for (const genderB of GENDERS) {
      const outcome = breedChild(a, b, genderA, genderB)
      if (!outcome) continue
      const outcomeKey = `${outcome.child}|${outcome.kind}|${outcome.rowId ?? ''}`
      if (seen.has(outcomeKey)) continue
      seen.add(outcomeKey)
      outcomes.push(outcome)
    }
  }
  pairOutcomesCache.set(key, outcomes)
  return outcomes
}

/** Child genders possible for a species based on maleProbability (0..100). */
export function possibleChildGenders(pal: Pal): Gender[] {
  if (pal.maleProbability <= 0) return ['Female']
  if (pal.maleProbability >= 100) return ['Male']
  return ['Male', 'Female']
}

export { pals }
