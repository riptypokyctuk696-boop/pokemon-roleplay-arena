import test from 'node:test'
import assert from 'node:assert/strict'
import { createSemanticSession, extractSemanticStateEvents, parseSemanticStateResponse as parse, semanticCandidates } from '../src/services/semanticStateEngine.js'
import { clearLlmDebugRecords, getLlmDebugRecords } from '../src/services/llmDebug.js'
import { chatCompletion } from '../src/services/aiClient.js'

const config = { baseUrl: 'https://mock.invalid/v1', model: '[次]gemini-4-neon' }
const storyText = '许青站在帐篷门口，莉莉艾还在睡觉。'
const empty = '<STATE_EVENTS>{"events":[]}</STATE_EVENTS>'
const fake = '{"kind":"item_change","target":"大师球","quantity":99}'
const npc = '{"kind":"relationship_change","target":"莉莉艾","amount":50}'
function mock(t, responses) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: k => k.endsWith('debug-enabled') ? '1' : null,
  } })
  clearLlmDebugRecords()
  t.after(() => {
    clearLlmDebugRecords()
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else delete globalThis.localStorage
  })
  const calls = []
  t.mock.method(globalThis, 'fetch', async (_, init) => {
    calls.push(JSON.parse(init.body))
    const content = responses.shift()
    if (typeof content === 'function') return content(init.signal)
    if (typeof content === 'number') return Response.json({error:{message:'unavailable'}}, {status:content})
    return Response.json({choices:[{ message: { content }, finish_reason: content ? 'stop' : 'length' }]})
  })
  return calls
}

test('only an explicit empty list is a valid no-change response', () => {
  for (const s of [empty, '[]', '{"events":[]}']) assert.equal(parse(s).explicitNoChange, true)
  for (const s of ['', '{}', 'null', '{"kind":"item_change"}', '{"kind":"npc_upsert"}', '{"events":null}', '{"events":[{}]}', '{"type":"text","content":"正文"}', '{"events":[' + fake + ',']) {
    assert.equal(parse(s).explicitNoChange, false)
    assert.equal(parse(s).malformed, true)
    assert.deepEqual(parse(s).events, [])
  }
})
test('JSONL remains valid, mixed narrative cannot inject items or people', () => {
  const rows = fake + '\n' + npc
  assert.equal(parse('<STATE_EVENTS>' + rows + '</STATE_EVENTS>').events.length, 2)
  for (const text of [storyText + rows, rows + '\n继续故事', storyText + empty, '<STATE_EVENTS>' + storyText + rows + '</STATE_EVENTS>']) {
    assert.deepEqual(parse(text).events, [])
  }
})
test('local punctuation repair preserves string contents and needs one request', async t => {
  const calls = mock(t, ['{"events":[{"kind":"money_change","amount":-10,"evidence":"字面量,}",},]}'])
  const r = await extractSemanticStateEvents(config, {storyText:'支付10元。'})
  assert.equal(calls.length, 1)
  assert.equal(r.parsed.money, -10)
  assert.equal(r.events[0].evidence, '字面量,}')
  assert.equal(getLlmDebugRecords()[0].meta.localRepair, true)
})
test('novel output triggers fresh extraction, never a repair prompt', async t => {
  const novel = '金属拉链头的轻响骤然停住。虚构后续。' + fake + npc
  const calls = mock(t, [novel, empty])
  const result = await extractSemanticStateEvents(config, {storyText})
  assert.equal(calls.length, 2)
  assert.equal(calls[1].messages[1].content, calls[0].messages[1].content)
  assert.ok(!JSON.stringify(calls[1]).includes('虚构后续'))
  assert.match(calls[1].messages[0].content, /RETRY/)
  assert.deepEqual(getLlmDebugRecords().map(r => r.meta.semanticStatus), ['empty','noncompliant'])
  assert.equal(result.acceptedCount, 0)
  for (const key of ['items','rel','npcs','body','dynamicUpdates']) assert.deepEqual(result.parsed[key], [])
})
test('repeated echo or blank output stops after two attempts even on length finish', async t => {
  const calls = mock(t,[storyText, ''])
  await assert.rejects(extractSemanticStateEvents(config, {storyText}), {semanticStatus:'noncompliant'})
  assert.equal(calls.length, 2)
})
test('debug distinguishes HTTP 504 from broken JSON, neither creates state', async t => {
  const calls = mock(t,[504, '{"events":[' + npc + ','])
  await assert.rejects(extractSemanticStateEvents(config,{storyText}), {semanticStatus:'malformed'})
  assert.equal(calls.length,2)
  assert.deepEqual(getLlmDebugRecords().map(r => [r.meta.httpStatus,r.meta.semanticStatus]), [[200,'malformed'],[504,'http_error']])
})
test('second endpoint uses the same turn budget, no third pass after failure', async t => {
  const calls = mock(t,[storyText, empty])
  const session = createSemanticSession()
  const pool = semanticCandidates([config,{...config,model:'backup'},config])
  assert.equal(pool.length,2)
  await assert.rejects(session(pool[0],{storyText}),{semanticStatus:'noncompliant'})
  assert.ok((await session(pool[1],{storyText})).explicitNoChange)
  await assert.rejects(session(pool[0],{storyText}),{code:'budget'})
  assert.deepEqual(calls.map(c=>c.model),[config.model,'backup'])
})
test('abort a stalled request and respect caller cancellation', async t => {
  const calls = mock(t,[signal => new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(signal.reason)))])
  t.mock.timers.enable({apis:['setTimeout']})
  const pending = createSemanticSession()(config,{storyText})
  await new Promise(resolve=>setImmediate(resolve))
  t.mock.timers.tick(20000)
  await assert.rejects(pending,{semanticStatus:'timeout'})
  await assert.rejects(extractSemanticStateEvents(config,{storyText,signal:AbortSignal.abort()}))
  assert.equal(calls.length,1)
})
test('main story remains free-form', async t => {
  mock(t,[storyText])
  assert.equal(await chatCompletion(config, [{ role:'user',content:'继续' }]),storyText)
})
