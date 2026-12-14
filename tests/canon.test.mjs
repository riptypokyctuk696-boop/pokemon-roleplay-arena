import test from 'node:test'
import assert from 'node:assert/strict'
import { buildMainApiMessages } from '../src/utils/buildMainMessages.js'

let serial = 0
const fresh = () => import('../src/services/wikiLookup.js?test=' + ++serial)
const response = extract => ({ ok: true, json: async () => ({ query: { pages: { 1: { extract } } } }) })
const never = () => new Promise(() => {})

test('Chinese names, aliases and whole Latin words', async () => {
  const { detectCanonMentions: find } = await fresh()
  assert.equal(find('小智和小霞遇到小刚、竹兰、坂木、莉莉艾与瑟蕾娜。', 1, 10).length, 7)
  assert.deepEqual(find('小智 Ash Ketchum Satoshi 小智', 1), [{ name: 'Ash Ketchum', title: 'Ash Ketchum' }])
  assert.equal(find('希罗娜与Cynthia，莎莉娜和Serena', 1, 10).length, 2)
  assert.deepEqual(find('Redwood Ashley Brocket BILLION Serena2 N May red ash misty', 1), [])
  assert.equal(find('遇见Misty和Brock', 1).length, 2)
})

test('all seven profiles work offline without cache or HTTP', async t => {
  const wiki = await fresh()
  const fetch = t.mock.method(globalThis, 'fetch', never)
  for (const name of ['小智', 'Misty', '小剛', '竹兰', '坂木', 'Lillie', 'Serena']) {
    assert.match(await wiki.fetchWikiSummary(name), /https:\/\//)
  }
  assert.equal(fetch.mock.callCount(), 0)
  assert.equal(wiki.getWikiCacheCount(), 0)
})

test('world settings select one continuity, ambiguous settings keep common facts', async () => {
  const note = async world => (await fresh()).buildCanonNote('Serena，莉莉艾', 1, { world })
  const anime = await note('动画版')
  assert.match(anime, /白滚滚/)
  assert.match(anime, /表演家/)
  assert.doesNotMatch(anime, /劲敌|小星云/)
  const game = await note('游戏版')
  assert.match(game, /劲敌/)
  assert.match(game, /小星云/)
  assert.doesNotMatch(game, /白滚滚|表演家/)
  for (const world of ['', '漫画', 'game + anime']) {
    const common = await note(world)
    assert.match(common, /卡洛斯/)
    assert.doesNotMatch(common, /劲敌|小星云|白滚滚|表演家/)
  }
  assert.match(await (await fresh()).buildCanonNote('特别篇中的小霞', 1), /赤红/)
  assert.match(await note('漫画特别篇'), /祭典/)
  assert.doesNotMatch(await note('漫画特别篇'), /表演家|劲敌|白滚滚/)
})

test('no names, disabled lookup, two per turn and ten-turn alias protection', async t => {
  const wiki = await fresh()
  const fetch = t.mock.method(globalThis, 'fetch', never)
  assert.equal(await wiki.buildCanonNote('走进了宝可梦中心', 1), null)
  wiki.setWikiEnabled(false)
  assert.equal(await wiki.buildCanonNote('小智', 2), null)
  wiki.setWikiEnabled(true)
  const note = await wiki.buildCanonNote('小智 小霞 小刚', 3)
  assert.equal(note.match(/^### /gm).length, 2)
  assert.equal(await wiki.buildCanonNote('Satoshi', 12), null)
  assert.ok(await wiki.buildCanonNote('Satoshi', 13))
  assert.equal(fetch.mock.callCount(), 0)
})

test('bridge 403 is visible to diagnostic even with local Misty; local note survives', async t => {
  const wiki = await fresh()
  globalThis.window = { location: { origin: 'https://example.org' } }
  t.after(() => { delete globalThis.window })
  const fetch = t.mock.method(globalThis, 'fetch', async url => {
    if (url !== '/api-bridge') throw new TypeError('CORS')
    return { ok: false, status: 403 }
  })
  assert.match(await wiki.buildCanonNote('小霞和Nemona', 1), /华蓝/)
  await assert.rejects(wiki.testWikiConnection(), /HTTP 403/)
  assert.equal(fetch.mock.callCount(), 4)
  assert.equal(wiki.getWikiCacheCount(), 0)
})

test('no negative caching on HTTP error, empty or invalid response, or CORS', async t => {
  const wiki = await fresh()
  const replies = [{ ok: false, status: 403 }, { ok: false, status: 504 }, response('  '),
    { ok: true, json: () => { throw Error('HTML') } }, null, response('Recovered')]
  t.mock.method(globalThis, 'fetch', async () => {
    const r = replies.shift()
    if (!r) throw new TypeError('CORS')
    return r
  })
  for (let i = 0; i < 5; i++) {
    assert.equal(await wiki.buildCanonNote('Nemona', i), null)
    assert.equal(wiki.getWikiCacheCount(), 0)
  }
  assert.match(await wiki.buildCanonNote('Nemona', 5), /Recovered/)
})

test('only positive online summaries persist for seven days, clear and offline toggle work', async t => {
  const key = 'trainer-arena:wiki-cache-v1'
  const data = new Map([[key, JSON.stringify({ Nemona: { ts: Date.now(), text: null } })]])
  globalThis.localStorage = { getItem: k => data.get(k), setItem: (k,v) => data.set(k,v), removeItem: k => data.delete(k) }
  t.after(() => { delete globalThis.localStorage })
  const wiki = await fresh()
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  const fetch = t.mock.method(globalThis, 'fetch', async () => response('Online'))
  assert.equal(await wiki.fetchWikiSummary('Nemona'), 'Online')
  now += 7 * 86400000 - 1
  assert.equal(await (await fresh()).fetchWikiSummary('Nemona'), 'Online')
  assert.equal(fetch.mock.callCount(), 1)
  now++
  assert.equal(wiki.getWikiCacheCount(), 0)
  await wiki.fetchWikiSummary('Nemona')
  wiki.clearWikiCache()
  wiki.setWikiOnline(false)
  assert.equal(await wiki.fetchWikiSummary('Nemona'), null)
  assert.equal(fetch.mock.callCount(), 2)
  assert.ok([...data.keys()].every(k => k.startsWith('trainer-arena:wiki-')))
})

test('stalled body cannot block a turn; hard timeout aborts underlying request', async t => {
  const wiki = await fresh()
  let signal
  t.mock.method(globalThis, 'fetch', async (_, opts) => {
    signal = opts.signal
    return { ok: true, json: never }
  })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const pending = wiki.buildCanonNote('小智和Nemona', 1)
  await new Promise(resolve => setImmediate(resolve))
  t.mock.timers.tick(350)
  assert.match(await pending, /皮卡丘/)
  t.mock.timers.tick(1250)
  assert.equal(signal.aborted, true)
  assert.equal(wiki.getWikiCacheCount(), 0)
})

test('default and preset prompts preserve player lore without a second forced game roster', async () => {
  const wiki = await fresh()
  const canonNote = await wiki.buildCanonNote('Misty', 1, { world: 'anime' })
  for (const mainPreset of [null, { blocks: [] }]) {
    const { apiMessages } = buildMainApiMessages({
      character: { name: 'NPC', description: '', personality: '', scenario: '' },
      playerName: 'Mel', history: [], scanText: 'Misty', canonNote, mainPreset,
      worldbook: { entries: [{ constant: true, content: '小霞是原创城市的校长' }] },
    })
    const prompt = apiMessages.map(m => m.content).join('\n')
    assert.match(prompt, /小霞是原创城市的校长/)
    assert.match(prompt, /take priority/)
    assert.match(prompt, /可达鸭/)
    assert.doesNotMatch(prompt, /ĐỘI HÌNH CANON|Starmie Lv/)
  }
})
