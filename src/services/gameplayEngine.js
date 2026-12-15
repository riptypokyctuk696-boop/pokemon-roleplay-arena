// Deterministic gameplay authority for battle/shop/UI transitions.
// A receipt acknowledges changes already committed by the game UI. AI may
// narrate them, but must never apply the same gameplay transition again.

const NON_GAMEPLAY_CHANGE_CUES = [
  /(?:获得|收到|捡到|赠送|交给|归还|失去|丢弃|消耗|使用).{0,22}(?:信件|钥匙|道具|物品|金币|金钱|奖励|徽章|许可证|证件|地图|宝物)/u,
  /(?:领取|完成|接受|失败).{0,14}(?:任务|委托|挑战)/u,
  /(?:好感度|亲密度|信任度|关系值|声望).{0,10}(?:提升|增加|降低|减少|变化|改变|\+|\-)/u,
  /(?:抵达|到达|进入|离开|前往).{0,20}(?:城|镇|村|道路|森林|洞穴|研究所|宝可梦中心)/u,
  /(?:学会|掌握|领悟).{0,18}(?:能力|技巧|波导|招式)/u,
  /(?:received|obtained|picked up|earned|paid|purchased|sold|completed (?:a |the )?quest|arrived at|left the)/iu,
  /(?:nhận được|mua được|hoàn thành nhiệm vụ|đến nơi|rời khỏi)/iu,
]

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
  return { pokemons, levels, items, moneyEntries, money: moneyEntries.reduce((sum, value) => sum + value, 0) }
}

// Check the RECEIPT, not a speculative interpretation of the prose.
// An anomaly may request targeted reconciliation, never blindly subtract
// already saved EXP, Poké Balls, or Pokémon.
export function inspectGameplayReceipt(receipt) {
  if (!receipt) return { ok: true, anomalies: [] }
  const anomalies = []
  const seen = new Set()
  for (const event of receipt.committedEvents ?? []) {
    if (!event?.eventId || seen.has(event.eventId)) anomalies.push('duplicate-or-missing-event-id')
    seen.add(event.eventId)
    if (event.type === 'pokemon_level_up' && (!Number.isInteger(event.level) || event.level < 1 || event.level > 100)) {
      anomalies.push('invalid-pokemon-level')
    }
    if (event.type === 'item_delta' && (!Number.isInteger(event.delta) || event.delta === 0)) {
      anomalies.push('invalid-item-delta')
    }
    if (event.type === 'money_delta' && !Number.isSafeInteger(event.delta)) {
      anomalies.push('invalid-money-delta')
    }
  }
  return { ok: anomalies.length === 0, anomalies }
}

// If a gameplay UI already settled the transaction, normal prose confirming
// that transaction should not launch another whole-save semantic extraction.
// Explicit unrelated changes still use the existing semantic engine.
export function needsNarrativeExtraction(storyText, receipt) {
  if (!receipt || !['battle', 'shop', 'pokecenter'].includes(receipt.kind)) return true
  return NON_GAMEPLAY_CHANGE_CUES.some((pattern) => pattern.test(String(storyText ?? '')))
}

// Build a compact prompt view. The persisted dynamic world state is untouched.
// Keep the newest entries as continuity anchors; retrieve older records only
// when their names/labels occur in the current scene. Never dump the full DB.
export function selectRelevantDynamicState(dynamicMap, storyText = '', limit = 24) {
  const entries = Object.entries(dynamicMap ?? {})
  const budget = Math.max(1, Math.floor(Number(limit) || 24))
  if (entries.length <= budget) return dynamicMap ?? {}
  const context = String(storyText ?? '').normalize('NFKC').toLowerCase()
  const ranked = entries.map(([key, value], index) => {
    const label = String(value?.label ?? '')
    const tokens = `${key} ${label}`.match(/[\\p{Script=Han}]{2,5}|[a-zA-Z]{4,}/gu) ?? []
    const matched = tokens.filter(token => context.includes(token.toLowerCase())).length
    const critical = /当前位置|location|穿越时长|身份|主线|current_location|active_quest/u.test(key) ? 1 : 0
    const recent = index >= entries.length - 6 ? 1 : 0
    return { key, value, index, score: matched * 10 + critical * 3 + recent * 2 }
  })
  ranked.sort((a, b) => b.score - a.score || b.index - a.index)
  const chosen = new Set(ranked.slice(0, budget).map(item => item.key))
  return Object.fromEntries(entries.filter(([key]) => chosen.has(key)))
}
