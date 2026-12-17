import { MOVE_CHANGE_CUE } from '../utils/pokemonMoveChanges.js'
import { ITEM_ALIASES, resolveItemByName } from '../data/shopItems.js'
import { getBuiltInZhPokemonSpeciesNames, getCachedZhPokemonSpeciesNames, normalizeLocalizedPokemonName } from '../utils/pokemonNameTranslations.js'
import { matchingStateFocusGroups, STATE_FOCUS_GROUPS } from '../utils/stateScanPlan.js'

const builtInNames = getBuiltInZhPokemonSpeciesNames()
const norm = value => String(value ?? '').normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replace(/đ/g, 'd')
const itemKey = name => resolveItemByName(name)?.id ?? norm(name).trim()
function monKey(value) {
  const name = normalizeLocalizedPokemonName(value)
  return getCachedZhPokemonSpeciesNames()?.byCanonical?.[name] || builtInNames.byCanonical[name] || name
}

export function createGameplayReceipt({ turnId, kind, events = [] } = {}) {
  const safeKind = String(kind ?? '').trim()
  const safeTurn = String(turnId ?? '').trim()
  if (!safeTurn || !safeKind) throw new Error('Gameplay receipt requires turnId and kind')
  const committedEvents = events.filter(Boolean).map((event, index) => ({
    ...event,
    eventId: `${safeTurn}:${safeKind}:${index}:${String(event.type ?? 'event')}`,
    authority: 'game-engine',
    status: 'committed',
  }))
  return { receiptId: `${safeTurn}:${safeKind}`, kind: safeKind, source: 'game-engine', committedEvents }
}

export function gameplayManifestFromReceipt(receipt) {
  const items = []
  const pokemons = []
  const levels = []
  const moneyEntries = []
  for (const event of receipt?.committedEvents ?? []) {
    if (!event) continue
    if (event.type === 'pokemon_captured' && event.species) {
      pokemons.push({ species: event.species, nickname: event.nickname ?? '' })
    }
    if (event.type === 'pokemon_level_up' && event.target && Number.isFinite(event.level)) {
      levels.push({ target: event.target, mode: 'absolute', value: event.level })
    }
    if (event.type === 'item_delta' && event.itemName && Number.isFinite(event.delta) && event.delta) {
      items.push({ name: event.itemName, qty: event.delta })
    }
    if (event.type === 'money_delta' && Number.isFinite(event.delta) && event.delta) {
      moneyEntries.push(event.delta)
    }
  }
  return { gameplay: receipt?.committedEvents ?? [], pokemons, levels, items, moneyEntries, money: moneyEntries.reduce((sum, value) => sum + value, 0) }
}

const domainByType = {
  pokemon_captured: 'pokemon', pokemon_level_up: 'pokemon', pokemon_exp_awarded: 'pokemon',
  pokemon_healed: 'pokemon', pc_transfer: 'pokemon', pc_organize: 'pokemon', battle_result: 'pokemon',
  money_delta: 'economy', item_delta: 'economy', item_used: 'economy', shop_closed: 'economy',
}

export function inspectGameplayReceipt(receipt) {
  if (receipt == null) return { ok: true, anomalies: [] }
  const anomalies = []
  const seen = new Set()
  if (!String(receipt.receiptId ?? '').endsWith(':' + receipt.kind) || receipt.source !== 'game-engine' || !['battle','shop','pokecenter'].includes(receipt.kind)
      || !Array.isArray(receipt.committedEvents)) return { ok: false, anomalies: ['invalid-receipt'] }
  for (const [i, event] of receipt.committedEvents.entries()) {
    if (!event?.eventId || seen.has(event.eventId)) anomalies.push('duplicate-or-missing-event-id')
    if (!event) continue
    seen.add(event.eventId)
    const { type, delta } = event
    if (!Object.hasOwn(domainByType, type) || event.authority !== 'game-engine' || event.status !== 'committed'
        || event.eventId !== [receipt.receiptId, i, type].join(':')) anomalies.push('invalid-event')
    if (type === 'pokemon_level_up' && (!event.target || !Number.isInteger(event.level) || event.level < 1 || event.level > 100)) anomalies.push('invalid-pokemon-level')
    if (type === 'pokemon_exp_awarded' && (!Number.isSafeInteger(event.amount) || event.amount <= 0)) anomalies.push('invalid-pokemon-exp')
    if (type === 'pokemon_captured' && (!event.species || !['party','PC','pc'].includes(event.destination))) anomalies.push('invalid-pokemon-capture')
    if (type === 'pc_transfer' && (!event.uid || !['party','pc'].includes(event.from) || !['party','pc'].includes(event.to))) anomalies.push('invalid-pokemon-transfer')
    if (type === 'item_delta' && (!event.itemName || !Number.isSafeInteger(delta) || !delta)) anomalies.push('invalid-item-delta')
    if (type === 'money_delta' && (!Number.isSafeInteger(delta) || !delta)) anomalies.push('invalid-money-delta')
  }
  return { ok: !anomalies.length, anomalies: [...new Set(anomalies)] }
}

// A receipt covers a particular action, not an entire category for all time.
// Distinguish a return/gift of a ball from consumption of that ball.
export function filterGameplayEchoes(extra, pre) {
  if (!pre) return extra
  const touched = pre.gameplay ?? []
  // A separately evidenced gift may be the same item as a purchase.
  function separateGift(item) {
    if (!(item.qty > 0)) return false
    const evidence = norm(item.evidence)
    return /额外|另赠|另外|还送|又送|又给|additional|another|also gave|tang them/u.test(evidence)
      && /赠|送|给|gift|gave|handed|tang/u.test(evidence)
      && !(pre.gameplay ?? []).some(e => e.gift && itemKey(e.itemName) === itemKey(item.name))
  }
  const owns = new Set((pre.pokemons ?? []).flatMap(p => [p.species, p.nickname]).filter(Boolean).map(monKey))
  const levels = new Set((pre.levels ?? []).map(l => monKey(l.target)))
  const healed = new Set()
  const blocked = new Set()
  for (const e of touched) {
    const keys = [e.uid, e.species, e.target, e.nickname].filter(Boolean).map(monKey)
    if (['pc_transfer', 'pokemon_captured'].includes(e.type)) keys.forEach(k => owns.add(k))
    if (e.type === 'pokemon_healed') keys.forEach(k => healed.add(k))
    if (e.type === 'pokemon_level_up') keys.forEach(k => levels.add(k))
    if (e.type === 'pokemon_exp_awarded') {
      for (const mon of e.recipients ?? []) {
        for (const v of [mon.uid, mon.name, mon.nickname]) if (v) levels.add(monKey(v))
      }
    }
    if (e.type === 'item_used') blocked.add(itemKey(e.itemName) + ':-1')
  }
  for (const item of pre.items ?? []) blocked.add(itemKey(item.name) + ':' + Math.sign(item.qty))
  const moneyEntries = [...(extra.moneyEntries?.length ? extra.moneyEntries : extra.money ? [extra.money] : [])]
  for (const delta of pre.moneyEntries ?? []) {
    const i = moneyEntries.indexOf(delta)
    if (i >= 0) moneyEntries.splice(i, 1)
  }
  const patches = (extra.pokemonPatches ?? []).map(patch => {
    const key = monKey(patch.target)
    const fields = { ...patch.fields }
    if (healed.has(key)) for (const k of ['hp','status','currentPp','pp']) delete fields[k]
    if (levels.has(key)) for (const k of ['level','exp','experience']) delete fields[k]
    return { ...patch, fields }
  }).filter(p => Object.keys(p.fields).length)
  return {
    ...extra, moneyEntries, money: moneyEntries.reduce((a,b) => a + Number(b), 0),
    items: (extra.items ?? []).filter(i => !blocked.has(itemKey(i.name) + ':' + Math.sign(i.qty)) || separateGift(i)),
    pokemons: (extra.pokemons ?? []).filter(p => !owns.has(monKey(p.species))),
    pokemonRemovals: (extra.pokemonRemovals ?? []).filter(p => !owns.has(monKey(p.target))),
    levels: (extra.levels ?? []).filter(l => !levels.has(monKey(l.target))),
    pokemonPatches: patches,
  }
}

const receive = /获得|得到|收到|收下|领到|捡到|送给|递给|交给|赠予|赠送|送了|给了|交到|塞给|买下|买了|购买|奖励|赚到|\b(?:received|obtained|got|gained|earned|picked up|handed|gave|gifted|bought|purchased|awarded|nhan|tang|trao|dua cho|nhat duoc|mua|thuong)\b/u
const spend = /支付|付了|花了|消耗|用掉|扣除|失去|丢弃|卖出|交还|归还|扔出|投出|使用了|\b(?:paid|spent|sold|lost|used|consumed|threw|returned|thanh toan|da tra|su dung|tieu hao|nem|ban di)\b/u
const other = [
  ['progress', /(?:接受|完成|失败|接下|领取).{0,15}(?:任务|委托|挑战)|徽章|许可证|声望|(?:任务|委托).{0,10}(?:完成|失败)|\b(?:quest|mission|badge|reputation|license|nhiem vu|huy hieu|danh tieng)\b/u],
  ['pokemon', /进化|学会|领悟|亲密度|羁绊|孵化|放生|\b(?:evolved|learned|hatched|released|friendship|tien hoa|hoc duoc|than mat)\b/u],
  ['world', /好感|信任度|关系值|抵达|到达|前往|进入|受伤|流血|第二天|次日|离开.{0,14}(?:城|镇|村|道路|森林|洞穴|研究所)|\b(?:arrived|reached|entered|injured|trust|next day|da den|dat chan|bi thuong|hom sau)\b/u],
]
const concreteObject = /钥匙|地图|信件|通行证|\b(?:key|map|letter|chia khoa|ban do)\b/u
const extraCue = /额外|另外|还送|又给|又送|另赠|还给|随后|此外|\b(?:additional|another|also|extra|then|them|sau do)\b/u
const incidental = /如果|假如|要是|打算|准备|将(?:会)?(?:获得|收到|得到|领取|支付)|可以(?:获得|领取)|并未|没有|未能|尚未|\b(?:if|unless|would|will|could|did not|never|neu|chua|se duoc)\b/u

export function narrativeDomains(text, receipt) {
  const domains = new Set()
  if (MOVE_CHANGE_CUE.test(String(text ?? ''))) domains.add('pokemon')
  const events = Array.isArray(receipt?.committedEvents) ? receipt.committedEvents.filter(Boolean) : []
  const items = events.filter(e => e.type === 'item_delta' || e.type === 'item_used')
  for (let line of norm(text).split(/[。！？!?；;\n，]|(?<!\d)[.,]|[.,](?!\d)/u)) {
    if (incidental.test(line)) continue
    for (const [id, pattern] of other) if (pattern.test(line)) domains.add(id)
    // Remove the reward phrase, not the sentence: "earned 5 EXP and received a key".
    if (receipt?.kind === 'battle') {
      line = line.replace(/(?:获得|得到|收获|增加|earned|received|gained|got|nhan(?: duoc)?|duoc cong)\s*(?:了)?\s*[\d., ]*(?:点|diem)?\s*(?:经验值?|exp(?:erience)?(?: points?)?|xp|kinh nghiem)/gu, '')
    }
    // Shop payments without a stated price and transfer to the PC are
    // common paraphrases of a receipt, not additional transactions.
    if (receipt?.kind === 'shop' && !/\d/u.test(line)
        && /^(?:you (?:paid|settled the bill)|你付了钱|你完成了支付|ban da thanh toan)$/u.test(line.trim())) continue
    const credit = receive.test(line)
    const debit = spend.test(line)
    if (!credit && !debit) continue
    const coveredItem = items.some(e => {
      if (Number(e.delta ?? -1) > 0 ? !credit : !debit) return false
      const id = itemKey(e.itemName)
      return [e.itemName, e.itemId, id, ...(ITEM_ALIASES[id] ?? [])].some(alias => alias && line.includes(norm(alias)))
    })
    const coveredMoney = events.some(e => e.type === 'money_delta' && (e.delta > 0 ? credit : debit)
      && line.replace(/(\d)[.,](?=\d{3})/gu, '$1').match(/\d+/gu)?.includes(String(Math.abs(e.delta))))
    const newObject = concreteObject.test(line) && !items.some(e =>
      line.includes(norm(e.itemName)) && concreteObject.test(norm(e.itemName)))
    const extra = extraCue.test(line) || newObject
    if (extra || (!coveredItem && !coveredMoney)) domains.add('economy')
  }
  return [...domains]
}

export function needsNarrativeExtraction(storyText, receipt) {
  return !receipt || !inspectGameplayReceipt(receipt).ok || narrativeDomains(storyText, receipt).length > 0
}

// Only departments with missing evidence or rejected proposals can retry.
export function auditTargets({ storyText, receipt, result, covered, anomalies = [] }) {
  const ids = new Set()
  for (const a of anomalies) {
    if (/item|money/.test(a)) ids.add('economy')
    else if (/pokemon/.test(a)) ids.add('pokemon')
    else ids.add(receipt?.kind === 'shop' ? 'economy' : 'pokemon')
  }
  const expected = narrativeDomains(storyText, receipt)
  const parsed = result?.parsed ?? {}
  if (MOVE_CHANGE_CUE.test(String(storyText ?? '')) && !parsed.pokemonMoves?.length) ids.add('pokemon')
  for (const id of expected) {
    if (id === 'economy' && !parsed.items?.length && !parsed.money && !parsed.loots?.length && !parsed.equipment?.length) ids.add(id)
    if (id === 'progress' && !parsed.quests?.length && !parsed.badges?.length && !parsed.facts?.length && !parsed.reputations?.length) ids.add(id)
    if (id === 'pokemon' && !parsed.pokemons?.length && !parsed.pokemonPatches?.length && !parsed.evolutions?.length
        && !parsed.pokemonRemovals?.length && !parsed.friendships?.length && !parsed.moves?.length) ids.add(id)
    if (id === 'world' && !parsed.rel?.length && !parsed.body?.length && !parsed.moves?.length
        && !parsed.moveDirectives?.length && !parsed.dateAdvance && !parsed.datePart && !parsed.dynamicUpdates?.length) ids.add(id)
  }
  for (const { event } of result?.rejectedEvents ?? []) {
    const kind = event?.kind ?? ''
    ids.add(/money|item|loot|shop|equip/.test(kind) ? 'economy' : /pokemon|friend|hunger/.test(kind) ? 'pokemon'
      : /badge|quest|fact|legend|dynamic/.test(kind) ? 'progress' : 'world')
  }
  if (!covered || result?.malformed || (result?.rejectedCount && !result.rejectedEvents?.length)) {
    for (const id of expected) ids.add(id)
    if (!ids.size) for (const group of matchingStateFocusGroups(storyText)) ids.add(group.id)
  }
  return STATE_FOCUS_GROUPS.filter(group => ids.has(group.id))
}

// Build a compact prompt view. The persisted dynamic world state is untouched.
// Keep the newest entries as continuity anchors; retrieve older records only
// when their names/labels occur in the current scene. Never dump the full DB.
export function selectRelevantDynamicState(dynamicMap, storyText = '', limit = 24) {
  const entries = Object.entries(dynamicMap ?? {})
  const budget = Math.max(1, Math.floor(Number(limit) || 24))
  if (entries.length <= budget) return dynamicMap ?? {}
  const context = norm(storyText)
  const ranked = entries.map(([key, value], index) => {
    const label = String(value?.label ?? '')
    const words = norm(key + ' ' + label).match(/[\p{Script=Han}]{2,}|[\p{L}\p{N}]{4,}/gu) ?? []
    const tokens = new Set(words.flatMap(word => /\p{Script=Han}/u.test(word)
      ? Array.from({ length: word.length - 1 }, (_, i) => word.slice(i, i + 2)) : [word]))
    const matched = [...tokens].filter(token => context.includes(token)).length
    const critical = /当前位置|location|穿越时长|身份|主线|current_location|active_quest/u.test(key) ? 1 : 0
    const recent = index >= entries.length - 6 ? 1 : 0
    return { key, value, index, score: matched * 10 + critical * 3 + recent * 2 }
  })
  ranked.sort((a, b) => b.score - a.score || b.index - a.index)
  const chosen = new Set(ranked.slice(0, budget).map(item => item.key))
  return Object.fromEntries(entries.filter(([key]) => chosen.has(key)))
}
