import test from 'node:test'
import assert from 'node:assert/strict'
import { POKEMON_SPECIES } from '../src/data/pokemonSpecies.js'
import { buildDoubleOpponent, doubleTurnActions, enemyActive, isWildDouble, resolveDoubleThrow, throwBall } from '../src/data/battleCapture.js'

const opponent = (name, wild = true) => buildDoubleOpponent(POKEMON_SPECIES.find(p => p.name === name), 15, null, null, wild)
function battle(size = 2) {
  return {
    enemies: [opponent('Gastly'), opponent('Haunter')],
    team: Array.from({ length: size }, () => opponent('Pikachu')),
    targetIndex: 0, trainerId: 'test', playerTraits: [], isWild: true,
    inventory: [{ id: 'masterball', qty: 2 }], id: 'masterball',
  }
}

function turn(state) {
  const queue = [{ side: 'player' }, ...[1, 0].map(actorIndex => ({ side: 'enemy', actorIndex }))]
  const acted = []
  let result
  for (const action of doubleTurnActions(queue, state.enemies)) {
    if (action.side === 'player') {
      result = resolveDoubleThrow(state)
      state.inventory = result.inventory
    } else acted.push(state.enemies[action.actorIndex].name)
  }
  return { acted, result }
}

test('wild double is distinct from trainer doubles, including previous wild-request snapshots', () => {
  assert.equal(isWildDouble({ doubleReason: 'wild-request' }), true)
  assert.equal(isWildDouble({ doubleReason: 'gym' }), false)
  assert.equal(isWildDouble({ isWild: false, doubleReason: 'wild-request' }), false)
  assert.equal(opponent('Haunter').isTrainerMon, false)
  assert.equal(opponent('Gastly', false).isTrainerMon, true)
})

test('first catch removes only that slot, keeps attributes and survives resume without another spend', () => {
  const state = battle()
  state.targetIndex = 1
  const target = state.enemies[1]
  target.shiny = true
  const { acted, result } = turn(state)
  assert.deepEqual(acted, ['Gastly'])
  assert.equal(result.finished, false)
  assert.equal(state.team.length, 3)
  for (const key of ['name', 'uid', 'level', 'shiny', 'moves', 'ivs', 'nature', 'ability']) {
    assert.deepEqual(state.team[2][key], target[key])
  }
  assert.equal(state.team[2].currentTrainerId, 'test')
  const restored = JSON.parse(JSON.stringify(state))
  assert.equal(resolveDoubleThrow(restored), null)
  assert.equal(restored.inventory[0].qty, 1)
  assert.equal(restored.team.length, 3)
  assert.equal(restored.enemies.filter(enemyActive).length, 1)
  restored.targetIndex = 0
  const last = turn(restored)
  assert.equal(last.result.finished, true)
  assert.deepEqual(last.acted, [])
  assert.deepEqual(restored.inventory, [])
  assert.equal(restored.team.length, 4)
})

test('one fainted and one captured ends the battle, fainted targets cost nothing', () => {
  const state = battle()
  state.enemies[0].hp = 0
  assert.equal(resolveDoubleThrow(state), null)
  state.targetIndex = 1
  assert.equal(turn(state).result.finished, true)
  assert.equal(state.inventory[0].qty, 1)
})

test('failed throw consumes exactly one ball and both enemies act in queue order', () => {
  const state = { ...battle(), inventory: [{ id: 'pokeball', qty: 1 }], id: 'pokeball', random: () => 0.999 }
  const { result, acted } = turn(state)
  assert.equal(result.caught, null)
  assert.deepEqual(acted, ['Haunter', 'Gastly'])
  assert.deepEqual(state.inventory, [])
  assert.equal(state.team.length, 2)
  assert.equal(resolveDoubleThrow({ ...state, targetIndex: 1 }), null)
})

test('trainer battle and individual trainer flag both block throws', () => {
  const state = battle()
  assert.equal(resolveDoubleThrow({ ...state, isWild: false }), null)
  state.enemies[0].isTrainerMon = true
  assert.equal(resolveDoubleThrow(state), null)
  assert.equal(state.inventory[0].qty, 2)
  assert.equal(state.team.length, 2)
})

test('two throws with one party vacancy send only the second catch to PC', () => {
  const state = battle(5)
  assert.equal(turn(state).result.destination, 'party')
  state.targetIndex = 1
  const { result } = turn(state)
  assert.equal(result.destination, 'PC')
  assert.equal(result.caught.name, 'Haunter')
  assert.equal(state.team.length, 6)
  assert.equal(resolveDoubleThrow(state), null)
})

test('single and double use identical odds, infinite stock and status bonus', () => {
  const state = { ...battle(), inventory: [{ id: 'greatball', infinite: true }], id: 'greatball', random: () => 0.999 }
  const target = state.enemies[0]
  target.catchRate = 45
  target.status = null
  const base = throwBall({ ...state, target })
  target.status = 'slp'
  const single = throwBall({ ...state, target })
  const double = resolveDoubleThrow(state)
  assert.ok(single.chance > base.chance)
  assert.equal(single.chance, double.chance)
  assert.equal(double.inventory, state.inventory)
})
