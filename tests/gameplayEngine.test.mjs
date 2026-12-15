import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createGameplayReceipt,
  gameplayManifestFromReceipt,
  inspectGameplayReceipt,
  needsNarrativeExtraction,
  selectRelevantDynamicState,
} from '../src/services/gameplayEngine.js'

test('battle UI transactions are authoritative and have stable event IDs', () => {
  const input = {
    turnId: 'turn-25',
    kind: 'battle',
    events: [
      { type: 'pokemon_captured', species: 'haunter', destination: 'party' },
      { type: 'item_delta', itemName: 'Poké Ball', delta: -1 },
      { type: 'pokemon_level_up', target: 'Charmander', level: 8 },
    ],
  }
  const first = createGameplayReceipt(input)
  const retry = createGameplayReceipt(input)
  assert.deepEqual(first, retry)
  assert.equal(new Set(first.committedEvents.map(event => event.eventId)).size, 3)
  assert.deepEqual(inspectGameplayReceipt(first), { ok: true, anomalies: [] })
  const ledger = gameplayManifestFromReceipt(first)
  assert.deepEqual(ledger.pokemons, [{ species: 'haunter', nickname: '' }])
  assert.deepEqual(ledger.items, [{ name: 'Poké Ball', qty: -1 }])
  assert.deepEqual(ledger.levels, [{ target: 'Charmander', mode: 'absolute', value: 8 }])
})

test('normal gameplay outcomes do not demand a semantic audit', () => {
  const receipt = createGameplayReceipt({ turnId: 'end-1', kind: 'battle', events: [] })
  assert.equal(needsNarrativeExtraction('鬼斯通被收服，小火龙升到了 Lv.8，大家回帐篷休息。', receipt), false)
  assert.equal(needsNarrativeExtraction('许青额外获得了一把神秘钥匙。', receipt), true)
  assert.equal(needsNarrativeExtraction('An NPC handed over a map.', null), true)
})

test('bad receipt triggers exception handling rather than blindly applying negative deltas', () => {
  const receipt = createGameplayReceipt({ turnId: 'end-2', kind: 'shop', events: [{ type: 'item_delta', itemName: 'Potion', delta: 0 }] })
  assert.equal(inspectGameplayReceipt(receipt).ok, false)
})

test('world-state retrieval is compact but does not mutate the saved data', () => {
  const records = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [
    'story:memory-' + i,
    { label: i === 5 ? '莉莉艾营地约定' : '无关记录-' + i, value: i },
  ]))
  const selected = selectRelevantDynamicState(records, '许青与莉莉艾再次谈到营地约定', 10)
  assert.ok(Object.keys(selected).length <= 10)
  assert.ok(selected['story:memory-5'])
  assert.equal(Object.keys(records).length, 40)
})
