import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_UI_LANGUAGE, normalizeUiLanguage, UI_LANGUAGES } from '../src/i18n/uiLanguage.js'
import { buildStoryLanguageInstruction, resolveStoryLanguage } from '../src/i18n/storyLanguage.js'
import { calendarLabel } from '../src/i18n/calendar.js'
import { localizeShopItem } from '../src/i18n/shopLocalization.js'
import { resolveItemByName, createCustomItemDescriptor } from '../src/data/shopItems.js'
import { buildCustomSpeciesEntry } from '../src/data/customPokemon.js'
import { buildMonSmart } from '../src/data/pokemonSpecies.js'
import { applyDynamicStateUpdates } from '../src/data/dynamicState.js'
import { filterMoneyEntriesAgainstCanon, inferMoneyTransactions } from '../src/utils/stateEvidence.js'
import { applyStoryState, parseStoryStateTags } from '../src/utils/storyStateProtocol.js'
import { createSemanticSession, parseSemanticStateResponse, semanticEventsToParsed } from '../src/services/semanticStateEngine.js'
import { createGameplayReceipt, filterGameplayEchoes, gameplayManifestFromReceipt, needsNarrativeExtraction } from '../src/services/gameplayEngine.js'
import { captureEvent, commitGameplay, gameplayProgress, itemUseEvent, LEDGER_KEY } from '../src/services/gameplayLedger.js'
import { trainingExpMultiplier, catchRateBonus } from '../src/data/playerPerks.js'

const config = { baseUrl: 'https://example.invalid/v1', model: 'test' }
const wrap = events => '<STATE_EVENTS>\n' + events.map(e => JSON.stringify(e)).join('\n') + '\n</STATE_EVENTS>'
const storyText = '乔伊小姐递给我三瓶伤药。我把其中一瓶用在皮卡丘身上。我考虑买一颗进化石，但最终没有购买。'
const items = [
  {kind:'item_change', target:'伤药', quantity:3, status:'completed', evidence:'乔伊小姐递给我三瓶伤药。'},
  {kind:'item_change', target:'伤药', quantity:-1, operation:'consume', status:'completed', evidence:'我把其中一瓶用在皮卡丘身上。'},
  {kind:'item_change', target:'进化石', quantity:1, status:'cancelled', evidence:'最终没有购买。'},
]

// 只模拟模型的网络响应，实际请求构造、解析和状态模块均使用生产实现。
function respond(t, answers) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(new URL(url).pathname, '/v1/chat/completions')
    calls.push(JSON.parse(init.body))
    const content = answers.shift()
    assert.equal(typeof content, 'string')
    return Response.json({choices:[{message:{role:'assistant', content},finish_reason:'stop'}]})
  })
  return calls
}

test('界面与正文默认使用简体中文，保留用户明确指定的剧情语言', () => {
  assert.equal(DEFAULT_UI_LANGUAGE, 'zh')
  assert.equal(UI_LANGUAGES.find(l => l.key === DEFAULT_UI_LANGUAGE).htmlLang, 'zh-CN')
  for (const lang of [null, 'zh-CN', 'vi', 'en']) assert.equal(normalizeUiLanguage(lang), 'zh')
  assert.equal(resolveStoryLanguage(), 'zh')
  assert.match(buildStoryLanguageInstruction(), /简体中文/)
  assert.equal(resolveStoryLanguage('zh', {content:'Respond in English'}), 'en')
  assert.equal(resolveStoryLanguage('zh', {content:'Viết bằng tiếng Việt'}), 'vi')
  assert.equal(calendarLabel('sáng'), '早晨')
})

test('提取请求逐字携带玩家最终所见长正文，保留中文规则、事件名和 JSONL 示例', async t => {
  const prose = '远处的车站传来一声汽笛。'.repeat(250) + storyText
  const calls = respond(t,[wrap(items)])
  const result = await createSemanticSession()(config, {storyText:prose,userText:'想买一颗进化石'})
  const [system,user] = calls[0].messages
  assert.ok(user.content.endsWith(prose))
  assert.match(system.content,/代词.*省略.*间接/)
  assert.match(system.content,/EXTRACTOR/)
  const example = system.content.match(/<STATE_EVENTS>[\s\S]+?<\/STATE_EVENTS>/)[0]
  assert.deepEqual(parseSemanticStateResponse(example).events.map(x => x.kind), ['item_change','pokemon_acquired','money_change'])
  assert.equal(result.malformed,false)
  assert.deepEqual(result.parsed.items.map(x => [x.name,x.qty]), [['伤药',3],['伤药',-1]])
  assert.equal(result.parsed.money,0)
})

test('审核携带最新账本，只接收所选范围内的遗漏项', async t => {
  const bonus = {kind:'money_change', amount:300, evidence:'转账到账三百元。'}
  const calls = respond(t,[wrap(items),wrap([bonus,{kind:'pokemon_acquired',target:'皮卡丘'}])])
  const session = createSemanticSession()
  const first = await session(config,{storyText})
  const review = await session({...config, model:'second'}, {
    storyText:storyText+'转账到账三百元。', appliedState:first.parsed, scanMode:'auditor', focus:{id:'economy'},
  })
  assert.equal(calls[1].model,'second')
  assert.match(calls[1].messages[0].content,/AUDITOR.*仅补充遗漏/)
  assert.match(calls[1].messages[0].content,/专项审核仅检查 money_change/)
  assert.ok(calls[1].messages[1].content.includes(JSON.stringify(first.parsed.items)))
  assert.equal(review.parsed.money,300)
  assert.equal(review.parsed.pokemons.length,0)
})

test('计划、未完成、失败或取消的事件不能进入状态', () => {
  const raw = wrap(['planned','intent','pending','future','failed','cancelled'].map(status=>({
    kind:'money_change', amount:-200, status, evidence:'我考虑购买，最终没有买。',
  })))
  const result = parseSemanticStateResponse(raw)
  assert.equal(result.malformed,false)
  assert.deepEqual(result.events,[])
  assert.equal(semanticEventsToParsed(result.events).parsed.money,0)
})

test('自创道具、宝可梦及世界设定可进入各自的数据结构，保留原名', () => {
  const events = [
    {kind:'item_change',target:'回声信笺',quantity:1,details:{customAttributes:{ink:'银色'}}},
    {kind:'pokemon_acquired',target:'雾铃兽',level:7,details:{ability:'朝露',types:['Water']}},
    {kind:'custom_state',namespace:'world',target:'云港通行证',operation:'set',value:'有效',evidence:'获准入港'},
  ]
  const {parsed,acceptedEvents}=semanticEventsToParsed(parseSemanticStateResponse(wrap(events)).events)
  assert.equal(acceptedEvents.length,3)
  const item = createCustomItemDescriptor(parsed.items[0].name,parsed.items[0])
  assert.equal(item.name,'回声信笺')
  const mon = parsed.pokemons[0]
  const member = buildMonSmart(buildCustomSpeciesEntry(mon.species,mon.details),mon.level)
  assert.equal(member.name,'雾铃兽')
  assert.equal(member.level,7)
  const applied = applyDynamicStateUpdates({},parsed.dynamicUpdates,{turn:2, sourceMessageId:'scene'})
  assert.equal(Object.values(applied.state.values)[0].value,'有效')
})

test('中文名称和历史别名指向同一目录项，用户自定义内容原样保留', () => {
  for (const name of ['未鉴定的精灵球','Poké Ball chưa xác định']) assert.equal(resolveItemByName(name)?.id,'unknown-pokemon-ball')
  assert.equal(resolveItemByName('伤药').id,resolveItemByName('Potion').id)
  const old = Object.freeze({id:'masterball',name:'Master Ball',qty:1})
  assert.equal(localizeShopItem(old,'zh').name,'大师球')
  assert.equal(old.name,'Master Ball')
  const user = Object.freeze({id:'custom-letter',custom:true,name:'Mưa · 雨',desc:'未拆封'})
  assert.deepEqual(localizeShopItem(user,'zh'),{name:user.name,desc:user.desc})
  for(const text of ['Max IV/EV, luyện tập EXP x2, tỉ lệ bắt +15%', 'Max IV/EV，训练经验 x2，捕获率 +15%']) {
    const power = {superpower:'custom',customPower:text}
    assert.equal(trainingExpMultiplier(power),2)
    assert.equal(catchRateBonus(power),15)
  }
})

test('旧标签字段仍可读，解析后的余额、关系和伤势跨回合累积', () => {
  const old = parseStoryStateTags('[[POKEMON Froakie | Lv.7]] [[MONEY +200]] [[DATE buổi=tối]]')
  assert.equal(old.pokemons[0].species,'Froakie')
  assert.equal(old.datePart,'tối')
  const state = {profile:{money:500},rel:[],body:{}}
  const setters = {
    setPlayerProfile: fn => {state.profile=fn(state.profile)},
    setRelationships: fn => {state.rel=fn(state.rel)},
    setBodyStatus: fn => {state.body=fn(state.body)},
  }
  applyStoryState(old,setters)
  for(const [amount,change] of [[-150,5],[100,-2]]) {
    const {parsed}=semanticEventsToParsed([
      {kind:'money_change',amount}, {kind:'relationship_change',target:'小林',delta:change},
      {kind:'body_change',part:'leftArm',delta:change},
    ])
    applyStoryState(parsed,setters)
  }
  assert.equal(state.profile.money,650)
  assert.equal(state.rel[0].affinity,3)
  assert.equal(state.body.leftArm,3)
})

test('旧账本恢复后拒绝重放同一操作，重扫不重复扣球、收服或升级', () => {
  const events=[itemUseEvent({id:'masterball',name:'Master Ball'}),captureEvent({uid:'g1',name:'Gastly'},'PC'),
    {type:'pokemon_level_up',target:'Pikachu',level:16}]
  const original=createGameplayReceipt({kind:'battle',turnId:'old',events})
  const entries = new Map([[LEDGER_KEY,JSON.stringify({'old:battle':{...original,closed:true}})]])
  const db={getItem:k=>entries.get(k)??null,setItem:(k,v)=>entries.set(k,v),removeItem:k=>entries.delete(k)}
  const restored=gameplayProgress('old','battle',db)
  assert.deepEqual(restored.committedEvents,original.committedEvents)
  assert.equal(commitGameplay({source:'old',kind:'battle',position:0,events},db),null)
  assert.equal(needsNarrativeExtraction('鬼斯被收服了。',restored),false)
  const repeated={items:[{name:'大师球',qty:-1},{name:'伤药',qty:2}],pokemons:[{species:'鬼斯'}],levels:[{target:'皮卡丘',level:16}]}
  const result=filterGameplayEchoes(repeated,gameplayManifestFromReceipt(restored))
  assert.deepEqual(result.items,[{name:'伤药',qty:2}])
  assert.deepEqual(result.pokemons,[])
  assert.deepEqual(result.levels,[])
})

test('玩家收取中文金额的奖励与同额余额说明只入账一次', () => {
  for (const text of [
    '你还收到了三百元奖金，余额变为5300元。',
    '你收到了300元奖金。余额从5000元增加到5300元。',
  ]) {
    assert.deepEqual(inferMoneyTransactions(text).map(event => event.delta), [300])
    assert.deepEqual(filterMoneyEntriesAgainstCanon([300, 5300, 300], text), { accepted: [300], rejected: [5300, 300] })
    assert.deepEqual(filterMoneyEntriesAgainstCanon([300], text, { alreadyApplied: { moneyEntries: [300] } }).accepted, [])
  }
  for (const text of [
    '乔伊小姐收到了三百元奖金。',
    '你还没有收到三百元奖金。',
    '如果你收到了三百元奖金，你会去买药。',
    '你收到了三瓶伤药。',
  ]) assert.deepEqual(inferMoneyTransactions(text), [], text)
  const separate = '你收到了300元奖金。你又收到了300元奖金。'
  assert.deepEqual(filterMoneyEntriesAgainstCanon([300, 300], separate).accepted, [300, 300])
})
