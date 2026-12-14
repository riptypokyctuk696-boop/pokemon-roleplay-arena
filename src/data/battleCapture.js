import { getBossTier } from './bossTiers.js'
import { applyPerksToMon, catchRateBonus } from './playerPerks.js'
import { normalizeAcquiredMon, buildMonSmart } from './pokemonSpecies.js'
import { ensurePokemonIdentity } from './persistentIdentity.js'

const bonuses = { pokeball: 1, greatball: 1.5, ultraball: 2, masterball: Infinity }
export const isBall = id => Object.hasOwn(bonuses, id)
export const isWildDouble = message => (message?.isWild ?? (message?.doubleReason === 'wild-request')) === true

export function buildDoubleOpponent(entry, level, movesDb, types, isWild) {
  return buildMonSmart(entry, level, movesDb, types, !isWild)
}

export function availableBall(inventory, id) {
  return isBall(id) && inventory?.find(item => item.id === id && (item.infinite || Number(item.qty ?? 1) >= 1))
}

export function spendBall(inventory, id) {
  const ball = availableBall(inventory, id)
  if (!ball || ball.infinite) return inventory
  const next = inventory.slice()
  const index = next.indexOf(ball)
  if (Number(ball.qty ?? 1) === 1) next.splice(index, 1)
  else next[index] = { ...ball, qty: ball.qty - 1 }
  return next
}

export function throwBall({ isWild, target, inventory, id, playerTraits, trainerId, random = Math.random }) {
  if (!isWild || target?.isTrainerMon || target?.captured || !(target?.hp > 0) || !availableBall(inventory, id)) return null
  const status = !target.status ? 1 : ['slp', 'frz'].includes(target.status) ? 2.5 : 1.5
  const rate = Number.isFinite(target.catchRate) ? target.catchRate : (getBossTier(target.name) ? 3 : 120)
  const value = (3 * target.maxHp - 2 * target.hp) * rate * bonuses[id] * status / Math.max(1, 3 * target.maxHp)
  const chance = id === 'masterball' ? 100
    : Math.max(1, Math.min(95, Math.round(100 * Math.pow(Math.min(1, value / 255), 0.75) + catchRateBonus(playerTraits))))
  const caught = random() * 100 < chance
    ? ensurePokemonIdentity(applyPerksToMon(normalizeAcquiredMon(target), playerTraits), trainerId)
    : null
  return { chance, caught, inventory: spendBall(inventory, id) }
}

export const enemyActive = mon => !mon?.captured && mon?.hp > 0

// Only mutate the round's working copies. Keep enemy indices stable for queued actions and resume.
export function resolveDoubleThrow({ enemies, team, targetIndex, ...options }) {
  const target = enemies[targetIndex]
  const result = throwBall({ ...options, target })
  if (!result?.caught) return result
  const destination = team.length < 6 ? 'party' : 'PC'
  if (destination === 'party') team.push(result.caught)
  enemies[targetIndex] = { ...target, hp: 0, captured: destination, uid: 'removed-' + result.caught.uid }
  return { ...result, destination, finished: !enemies.some(enemyActive) }
}

// Recheck the live slots after each action. A failed throw leaves the queue intact.
export function* doubleTurnActions(queue, enemies) {
  for (const action of queue) {
    if (!enemies.some(enemyActive) && enemies.some(mon => mon.captured)) return
    if (action.side === 'enemy' && !enemyActive(enemies[action.actorIndex])) continue
    yield action
  }
}
