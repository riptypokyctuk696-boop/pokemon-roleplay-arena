import test from 'node:test'
import assert from 'node:assert/strict'
import { validateBattleDraft, battleOpening, extractStateTags } from '../src/utils/outputCleanup.js'
import { detectDoubleBattle, detectTrainerBattle } from '../src/data/storyScenes.js'
import { battleBelongsToPlayer } from '../src/utils/battleOwnership.js'
import { POKEMON_SPECIES } from '../src/data/pokemonSpecies.js'
import { getBuiltInZhPokemonSpeciesNames, zhSpeciesDetectOptions } from '../src/utils/pokemonNameTranslations.js'
import { buildStateScanPlan, pendingStateScans } from '../src/utils/stateScanPlan.js'
import { semanticLedger } from '../src/services/semanticStateEngine.js'
import { snapshotGame, applySnapshot } from '../src/utils/saveManager.js'
import { parseStoryStateTags, applyStoryState } from '../src/utils/storyStateProtocol.js'

const marker = '[[BATTLE]]'
const start = '对方点头应战。你派出皮卡丘。'
test('late marker discards moves, outcome, prize and stale footer before parsing', async () => {
  const raw = start + '皮卡丘，使用十万伏特！对手失去战斗能力。你获胜了！对手认输离开。[[MONEY +500]]' + marker + '[[BADGE demo]]'
  const legal = await validateBattleDraft(raw, assert.fail)
  assert.equal(legal, start + '\n\n' + marker)
  assert.deepEqual(extractStateTags(legal), [marker])
  assert.equal(parseStoryStateTags(legal).money, 0)
})

test('legitimate openings, including conditional wagers, survive intact', async () => {
  for (const wager of ['', '如果输了，就请客。', '要是你们输了，就留下来。', 'If you lost, pay up. ', 'Nếu đã thua, trả tiền. ']) {
    const text = wager + start + marker
    assert.equal(await validateBattleDraft(text + '你获胜了。', assert.fail), text)
  }
  assert.equal(battleOpening('You sent out Eevee. Eevee used Tackle. You won!' + marker), 'You sent out Eevee.\n\n' + marker)
  assert.equal(battleOpening('Bạn tung ra Eevee. Eevee tấn công. Bạn đã thắng!' + marker), 'Bạn tung ra Eevee.\n\n' + marker)
})

test('ambiguous result retries once and fails closed on another unsafe response', async () => {
  const bad = '对方认输离开。' + marker
  let calls = 0
  assert.equal(await validateBattleDraft(bad, async () => { calls++; return start + marker }), start + marker)
  assert.equal(calls, 1)
  await assert.rejects(validateBattleDraft(bad, async () => bad))
  await assert.rejects(validateBattleDraft(bad, async () => '没有标记'))
})

const input = '我派出皮卡丘、小火龙，对阵野生鬼斯通和鬼斯，生成2v2的宝可梦对战'
const species = POKEMON_SPECIES
const healthy = ['Bulbasaur','Pikachu','Charmander'].map(name => ({ ...species.find(x => x.name === name), hp: 20 }))
const options = zhSpeciesDetectOptions(getBuiltInZhPokemonSpeciesNames())
function resolve(userText, story = '双方应战。' + marker, team = healthy) {
  return detectDoubleBattle(story, detectTrainerBattle(userText + '\n' + story), { userText, healthy: team, species, options })
}
test('wild doubles retain the requested leads and distinct overlapping aliases past 2400 characters', () => {
  for (const story of ['双方应战。', '夜色。'.repeat(1200) + '你派出皮卡丘和小火龙。']) {
    const ctx = resolve(input, story + marker)
    assert.equal(ctx.reason, 'wild-request')
    assert.deepEqual(ctx.enemies.map(x => x.name), ['Haunter', 'Gastly'])
    assert.deepEqual(ctx.allies.map(x => x.name), ['Pikachu', 'Charmander'])
  }
})
test('single, missing opponent, no second ally and spectators cannot create a wild pair', () => {
  for (const line of [input.replace('2v2',''), input.replace('和鬼斯',''), input.replace('小火龙',''), '不要双打。野生鬼斯出现了。']) {
    assert.equal(resolve(line).isDouble, false)
  }
  assert.equal(resolve(input, undefined, healthy.slice(1,2)).isDouble, false)
  assert.equal(battleBelongsToPlayer({ userText: '我旁观同伴的2v2', storyText: '同伴派出皮卡丘和小火龙。', ownNames: ['皮卡丘'] }), false)
  assert.equal(detectDoubleBattle('Battle Club', { isTrainer: true }).reason, 'battle-club')
  assert.equal(detectDoubleBattle('xin chủ gym đấu đôi', { tier: 'gym', isTrainer: true }).reason, 'gym-request')
})
test('density and wagers alone never justify an economy request', () => {
  const plan = buildStateScanPlan({ storyText: '训练家进入战场。获得先机。要是你们输了，支付500元。双方应战。' + marker, explicitOperationCount: 15 })
  assert.ok(!plan.some(x => x.focus?.id === 'economy'))
  assert.ok(plan.some(x => x.role === 'auditor' && !x.focus))
  for (const storyText of ['你支付了500元。', 'You bought a potion.', 'Bạn đã mua thuốc.', '[[ITEM +1 Potion]]']) {
    assert.ok(buildStateScanPlan({ storyText }).some(x => x.focus?.id === 'economy'))
  }
})
test('successful scans are reused, failed audits remain pending, focus ledger is scoped', () => {
  const plan = buildStateScanPlan({ storyText: '支付500元' })
  const audit = { auditor: {}, focused: [{ id: 'economy' }] }
  assert.deepEqual(pendingStateScans(plan, audit), [])
  audit.focused[0].error = 'timeout'
  assert.deepEqual(pendingStateScans(plan, audit).map(x => x.focus.id), ['economy'])
  assert.deepEqual(pendingStateScans(plan, { error: 'failed' }), plan)
  assert.deepEqual(semanticLedger({ money: 20, items: [], npcs: ['A'] }, { id: 'economy' }), { money: 20 })
})
test('legacy save round-trip and money sync use isolated storage only', t => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const memory = new Map()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    get length() { return memory.size }, key: i => [...memory.keys()][i],
    getItem: k => memory.get(k), setItem: (k,v) => memory.set(k,v), removeItem: k => memory.delete(k),
  } })
  t.after(() => { if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else delete globalThis.localStorage })
  const key = 'trainer-arena:profile'
  const old = { [key]: '{"money":100}', 'trainer-arena:messages': '[{"battleMode":"double","doubleBattleRuntime":{"activeIds":["1","2"]}}]' }
  applySnapshot(old)
  assert.deepEqual(snapshotGame(), old)
  applyStoryState(parseStoryStateTags('[[MONEY -20]]'), {
    setPlayerProfile: update => memory.set(key, JSON.stringify(update(JSON.parse(memory.get(key))))),
  })
  assert.equal(JSON.parse(snapshotGame()[key]).money, 80)
  assert.equal(snapshotGame()['trainer-arena:messages'], old['trainer-arena:messages'])
})

test('combat moves and spectator rewards are not inventory transactions', () => {
  for (const storyText of ['鬼斯通使用暗影球，获得先机。', 'Gastly used Shadow Ball.', '如果输了就支付500元。']) {
    assert.equal(buildStateScanPlan({ storyText }).some(x => x.focus?.id === 'economy'), false)
  }
})
test('marker outside the prose wrapper cannot smuggle a reward into the ledger', async () => {
  const { cleanAiOutput, normalizeMarker } = await import('../src/utils/outputCleanup.js')
  const raw = '<content>' + start + '你获胜了。</content>[[MONEY +500]][[BATTLE]]'
  const text = await validateBattleDraft(normalizeMarker(cleanAiOutput(raw), raw), assert.fail)
  assert.equal(text, start + '\n\n' + marker)
})
