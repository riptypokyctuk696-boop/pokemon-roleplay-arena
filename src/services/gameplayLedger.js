import { createGameplayReceipt, inspectGameplayReceipt } from './gameplayEngine.js'

// The normal save, branch checkpoints and exports all include trainer-arena:*.
// Use the scene that offered the action, never the newly generated narration.
export const LEDGER_KEY = 'trainer-arena:gameplay-ledger-v1'
const JOURNAL = 'trainer-arena:gameplay-pending-v1'
const fields = {
  inventory: 'inventory', party: 'party', pcBox: 'pc-box',
  playerMon: 'player-mon', playerProfile: 'player-profile',
}
const gameKey = key => 'trainer-arena:' + fields[key]

export function gameplaySource(message, index) {
  if (!message || !Number.isInteger(index) || index < 0) throw new Error('Missing gameplay scene')
  return message.id || message.meta?.branchCheckpointId || 'legacy-' + index + '-' + String(message.content ?? '').slice(0, 72)
}

function readLedger(storage) {
  const data = JSON.parse(storage.getItem(LEDGER_KEY) ?? '{}')
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid gameplay ledger')
  return data
}

export function gameplayProgress(source, kind, storage = localStorage) {
  const row = readLedger(storage)[source + ':' + kind]
  if (row && (!Array.isArray(row.committedEvents) || !inspectGameplayReceipt(row).ok)) {
    throw new Error('结算记录损坏，已暂停该操作。请检查存档。')
  }
  return row ?? { committedEvents: [], closed: false }
}

// Undo an interrupted multi-key write unless its commit marker landed.
// Recovery runs before GameProvider reads the roster or inventory.
export function recoverGameplay(storage = localStorage) {
  const pending = JSON.parse(storage.getItem(JOURNAL) ?? 'null')
  if (!pending) return
  const saved = readLedger(storage)[pending.id]
  if (saved?.committedEvents?.at(-1)?.eventId !== pending.last) {
    for (const [key, value] of Object.entries(pending.before)) {
      if (!Object.hasOwn(fields, key)) throw new Error('Unknown gameplay field')
      if (value == null) storage.removeItem(gameKey(key))
      else storage.setItem(gameKey(key), value)
    }
  }
  storage.removeItem(JOURNAL)
}

// One synchronous transaction per player action. Position is captured by the
// originating render, so two invocations of one handler cannot advance twice.
// A different action (even another throw of the same ball) gets a new position.
export function commitGameplay({ source, kind, position, events, changes = {}, close = false }, storage = localStorage) {
  recoverGameplay(storage)
  const prior = gameplayProgress(source, kind, storage)
  if (prior.closed || position !== prior.committedEvents.length) return null
  if (!events?.length || events.some(event => !event)) throw new Error('Empty gameplay operation')
  const receipt = createGameplayReceipt({ turnId: source, kind, events: [...prior.committedEvents, ...events] })
  const inspection = inspectGameplayReceipt(receipt)
  if (!inspection.ok) throw new Error(inspection.anomalies.join(', '))
  const ledger = readLedger(storage)
  const known = new Set(Object.values(ledger).flatMap(row => row.committedEvents.map(event => event.eventId)))
  const additions = receipt.committedEvents.slice(position)
  if (additions.some(event => known.has(event.eventId))) return null
  const before = {}
  const after = {}
  for (const [key, value] of Object.entries(changes)) {
    if (!Object.hasOwn(fields, key) || value === undefined) throw new Error('Invalid gameplay field: ' + key)
    before[key] = storage.getItem(gameKey(key))
    after[key] = JSON.stringify(value)
  }
  const id = receipt.receiptId
  ledger[id] = { ...receipt, closed: close }
  storage.setItem(JOURNAL, JSON.stringify({ id, last: additions.at(-1).eventId, before }))
  try {
    for (const [key, value] of Object.entries(after)) storage.setItem(gameKey(key), value)
    storage.setItem(LEDGER_KEY, JSON.stringify(ledger))
  } catch (error) {
    recoverGameplay(storage)
    throw error
  }
  storage.removeItem(JOURNAL)
  return receipt
}

export function purchaseChanges(bought, total, profile, inventory) {
  const money = Number(profile.money)
  if (!Number.isSafeInteger(total) || total < 0 || !Number.isSafeInteger(money) || money < total || (!bought.length && total)) {
    throw new Error('购买金额无效或余额不足。')
  }
  const next = [...inventory]
  const events = total ? [{ type: 'money_delta', delta: -total }] : []
  for (const { price, gift, qty, ...item } of bought) {
    if (!item.id || !item.name || !Number.isSafeInteger(qty) || qty <= 0) throw new Error('购买数量无效。')
    const index = next.findIndex(it => it.id === item.id)
    const owned = next[index]
    const count = Number(owned?.qty ?? 0) + qty
    if (!Number.isSafeInteger(count)) throw new Error('物品数量超出范围。')
    next[index < 0 ? next.length : index] = { ...owned, ...item, qty: count }
    events.push({ type: 'item_delta', itemId: item.id, itemName: item.name, delta: qty, gift: Boolean(gift || price === 0) })
  }
  events.push({ type: 'shop_closed', total, balance: money - total })
  return { events, changes: bought.length ? { playerProfile: { ...profile, money: money - total }, inventory: next } : {} }
}

export function captureEvent(mon, destination) {
  return { type: 'pokemon_captured', uid: mon.uid, species: mon.species || mon.name, nickname: mon.nickname ?? '', destination }
}

export function itemUseEvent(item) {
  return item.infinite
    ? { type: 'item_used', itemId: item.id, itemName: item.name || item.id }
    : { type: 'item_delta', itemId: item.id, itemName: item.name || item.id, delta: -1 }
}
