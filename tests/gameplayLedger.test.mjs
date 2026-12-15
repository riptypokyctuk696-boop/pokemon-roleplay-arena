import { semanticEventsToParsed } from '../src/services/semanticStateEngine.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { auditTargets, createGameplayReceipt, filterGameplayEchoes, gameplayManifestFromReceipt, inspectGameplayReceipt, needsNarrativeExtraction } from '../src/services/gameplayEngine.js'
import { captureEvent, commitGameplay, gameplayProgress, gameplaySource, itemUseEvent, LEDGER_KEY, purchaseChanges, recoverGameplay } from '../src/services/gameplayLedger.js'
import { applySnapshot, snapshotGame } from '../src/utils/saveManager.js'

function memoryStorage() {
  const map = new Map()
  return {
    get length() { return map.size }, key: i => [...map.keys()][i],
    getItem: k => map.get(k) ?? null, setItem: (k,v) => map.set(k,v), removeItem: k => map.delete(k),
  }
}
const ball = { name: 'Poké Ball', id: 'pokeball', qty: 2 }
const caught = { uid: 'g1', name: 'Haunter' }
const battle = { source: 'scene', kind: 'battle', position: 0 }
const useBall = { ...battle, events: [itemUseEvent(ball)], changes: { inventory: [{...ball,qty:1}] } }
const example = (kind, events) => createGameplayReceipt({ kind, events, turnId: 't' })
const receipt = example('battle', [itemUseEvent(ball), captureEvent(caught, 'PC'), { type: 'pokemon_level_up', target: 'Charmander', level: 8 }])

test('save, reload, checkpoint rewind, retry and a second distinct throw', t => {
  const storage = memoryStorage()
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else delete globalThis.localStorage
  })
  const initial = snapshotGame()
  const first = commitGameplay(useBall)
  const checkpoint = snapshotGame()
  assert.ok(checkpoint[LEDGER_KEY])
  const second = { ...battle, position: 1, events: [itemUseEvent(ball), captureEvent(caught, 'PC')], changes: { inventory: [], pcBox: [caught] } }
  assert.equal(commitGameplay(second).committedEvents.length, 3)
  assert.equal(commitGameplay(second), null)
  applySnapshot(checkpoint)
  assert.equal(commitGameplay(useBall), null)
  assert.equal(snapshotGame()['trainer-arena:inventory'], JSON.stringify([{...ball,qty:1}]))
  assert.equal(commitGameplay(second).committedEvents[0].eventId, first.committedEvents[0].eventId)
  assert.equal(gameplayProgress('scene','battle').committedEvents[2].destination, 'PC')
  applySnapshot(initial)
  assert.equal(commitGameplay(useBall).committedEvents.length, 1)
})

test('battle finish cannot award XP twice or be followed by a stale inventory change', () => {
  const db = memoryStorage()
  const award = { ...battle, events: [{ type:'pokemon_exp_awarded', amount:10, participantUids:['a'] }], changes:{party:[{uid:'a',exp:10}]}, close:true }
  assert.ok(commitGameplay(award,db))
  assert.equal(commitGameplay({...award,position:1,changes:{party:[{exp:20}]}},db),null)
  assert.equal(commitGameplay(useBall,db),null)
  assert.equal(JSON.parse(db.getItem('trainer-arena:party'))[0].exp,10)
})

test('a cart including a gift settles once, a second scene may buy the same cart', () => {
  const db = memoryStorage()
  const source = gameplaySource({id:'s1'},5)
  const cart = [{ ...ball, price:200 },{ id:'potion',name:'Potion',qty:1,price:0,gift:true }]
  const sale = {source,kind:'shop',position:0,close:true,...purchaseChanges(cart,400,{money:900},[]) }
  const result = commitGameplay(sale,db)
  assert.equal(result.committedEvents[2].gift,true)
  assert.equal(commitGameplay(sale,db),null)
  assert.equal(JSON.parse(db.getItem('trainer-arena:player-profile')).money,500)
  assert.equal(JSON.parse(db.getItem('trainer-arena:inventory'))[0].qty,2)
  assert.ok(commitGameplay({...sale,source:'s2',...purchaseChanges(cart,400,{money:500},sale.changes.inventory)},db))
  assert.equal(JSON.parse(db.getItem('trainer-arena:player-profile')).money,100)
  assert.throws(()=>purchaseChanges(cart,400,{money:20},[]))
  assert.throws(()=>purchaseChanges([{...ball,qty:-1}],0,{money:400},[]))
})

test('failed storage write rolls back both stores and allows a retry', () => {
  const db = memoryStorage()
  db.setItem('trainer-arena:party','[1]')
  const put = db.setItem
  db.setItem = (k,v) => { if(k === LEDGER_KEY) throw Error('quota'); put(k,v) }
  const tx = {...battle,events:[captureEvent(caught,'party')],changes:{party:[caught],inventory:[]}}
  assert.throws(()=>commitGameplay(tx,db),/quota/)
  assert.equal(db.getItem('trainer-arena:party'),'[1]')
  assert.equal(db.length,1)
  db.setItem = put
  assert.ok(commitGameplay(tx,db))
})

test('recovery distinguishes interrupted writes from a committed receipt', () => {
  const db = memoryStorage()
  const key = 'trainer-arena:gameplay-pending-v1'
  const pending = { id:'scene:battle',last:'scene:battle:0:item_delta',before:{inventory:'[]'} }
  db.setItem(key,JSON.stringify(pending))
  recoverGameplay(db)
  assert.equal(db.getItem('trainer-arena:inventory'),'[]')
  commitGameplay(useBall,db)
  db.setItem(key,JSON.stringify(pending))
  recoverGameplay(db)
  assert.equal(JSON.parse(db.getItem('trainer-arena:inventory'))[0].qty,1)
  assert.equal(db.getItem(key),null)
})

test('PC swap and healing protect both identities and allow unrelated metadata', () => {
  const events = [ {type:'pc_transfer',uid:'p1',species:'Pikachu',from:'party',to:'pc'},
    {type:'pc_transfer',uid:'p2',species:'Eevee',from:'pc',to:'party'},
    {type:'pokemon_healed',uid:'p2',target:'Eevee'} ]
  const pre = gameplayManifestFromReceipt(example('pokecenter',events))
  const filtered = filterGameplayEchoes({pokemons:[{species:'伊布'}],pokemonRemovals:[{target:'p1'}],
    pokemonPatches:[{target:'伊布',fields:{hp:20,status:null,ability:'Run Away'}}]},pre)
  assert.deepEqual(filtered.pokemons,[])
  assert.deepEqual(filtered.pokemonRemovals,[])
  assert.deepEqual(filtered.pokemonPatches[0].fields,{ability:'Run Away'})
})

test('same-sign echoes are removed across aliases; a fresh reward survives', () => {
  const pre = gameplayManifestFromReceipt(receipt)
  const extra = filterGameplayEchoes({ items:[{name:'精灵球',qty:-2},{name:'Poké Ball',qty:1},{name:'伤药',qty:2}],
    pokemons:[{species:'鬼斯通',nickname:'ghost'}],levels:[{target:'小火龙',mode:'delta',value:1}] },pre)
  assert.deepEqual(extra.items.map(i=>i.qty),[1,2])
  assert.deepEqual(extra.pokemons,[])
  assert.deepEqual(extra.levels,[])
  const infinite = gameplayManifestFromReceipt(example('battle',[itemUseEvent({...ball,infinite:true})]))
  assert.equal(infinite.items.length,0)
  assert.deepEqual(filterGameplayEchoes({items:[{name:'精灵球',qty:-1}]},infinite).items,[])
})

test('narrated battle results avoid extraction in three languages, mixed rewards do not', () => {
  for(const line of ['鬼斯通被收服，小火龙升到了 Lv.8。','你消耗了一颗精灵球。','You earned 100 EXP.', 'Bạn nhận được 100 điểm kinh nghiệm.', '如果赢了，你将获得奖励。']) {
    assert.equal(needsNarrativeExtraction(line,receipt),false,line)
  }
  for(const line of ['战后，乔伊送给你两瓶伤药。','你获得了伤药。','你消耗了一颗精灵球，随后又收到一颗精灵球。','An NPC handed over a map.','You earned 100 EXP and received a key.', 'Bạn được tặng một chiếc chìa khóa.','她接受了新的任务。']) {
    assert.equal(needsNarrativeExtraction(line,receipt),true,line)
  }
  assert.equal(needsNarrativeExtraction('你离开了宝可梦中心。',example('pokecenter',[])),false)
  assert.equal(needsNarrativeExtraction('普通对话',null),true)
})

test('payment and merchandise echoes stay quiet; exact cost and extra payment are distinct', () => {
  const shop = example('shop',[{ type:'money_delta',delta:-300 },{type:'item_delta',itemName:'Potion',delta:1}])
  for(const line of ['你买了一瓶伤药，支付了300元。','You paid 300 for a Potion.', 'Bạn đã mua Potion.']) {
    assert.equal(needsNarrativeExtraction(line,shop),false,line)
  }
  assert.equal(needsNarrativeExtraction('你支付了300元，又收到了一把钥匙。',shop),true)
  assert.deepEqual(filterGameplayEchoes({moneyEntries:[-300,-60]},gameplayManifestFromReceipt(shop)).moneyEntries,[-60])
})

test('anomalies do not commit and only the affected department is rechecked', () => {
  const db = memoryStorage()
  assert.throws(()=>commitGameplay({...battle,events:[{type:'item_delta',delta:0}],changes:{inventory:[]}},db))
  assert.equal(db.length,0)
  assert.equal(inspectGameplayReceipt({committedEvents:[null]}).ok,false)
  const bad = structuredClone(receipt)
  bad.committedEvents.push(bad.committedEvents[0])
  assert.equal(inspectGameplayReceipt(bad).ok,false)
  const args={receipt,storyText:'收服后收到一把钥匙。',covered:true}
  assert.deepEqual(auditTargets({...args,result:{parsed:{items:[{name:'钥匙'}]}}}),[])
  assert.deepEqual(auditTargets({...args,result:{parsed:{}}}).map(g=>g.id),['economy'])
  assert.deepEqual(auditTargets({...args,storyText:'',anomalies:['invalid-pokemon-level']}).map(g=>g.id),['pokemon'])
})

test('recipient determines the sign of a gift even when a transfer verb was used', () => {
  for (const [evidence, expected] of [
    ['乔伊送给你两瓶伤药',2], ['你把两瓶伤药交给乔伊',-2],
    ['Joy gave you two potions',2], ['You gave Joy two potions',-2],
    ['Joy đưa cho bạn hai chai thuốc',2], ['Bạn đã tặng Joy hai chai thuốc',-2],
  ]) {
    const { parsed } = semanticEventsToParsed([{kind:'item_change',target:'Potion',quantity:2,evidence}])
    assert.equal(parsed.items[0].qty,expected,evidence)
  }
})

test('a separate gift of the purchased product is allowed, including a checkout freebie is not', () => {
  const item = { type:'item_delta', itemName:'Potion', delta:1 }
  const extra = { items:[{ name:'伤药', qty:1, evidence:'乔伊又送给你一瓶伤药' }] }
  for (const gift of [true,false]) {
    const pre = gameplayManifestFromReceipt(example('shop',[{ ...item, gift }]))
    assert.equal(filterGameplayEchoes(extra,pre).items.length, gift ? 0 : 1)
  }
})

test('missing world and Pokémon changes trigger only their own checks', () => {
  const review = (storyText, parsed) => auditTargets({storyText,receipt,result:{parsed},covered:true}).map(g=>g.id)
  assert.deepEqual(review('战后伊布进化了。',{}),['pokemon'])
  assert.deepEqual(review('你抵达了常青市。',{}),['world'])
  assert.deepEqual(review('你抵达了常青市。',{moveDirectives:[{place:'常青市'}]}),[])
})
