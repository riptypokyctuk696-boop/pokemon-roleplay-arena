import { createStableId, ensurePokemonIdentity, publicTrainerCode } from './persistentIdentity.js'
import { modeAllowsTrading } from './gameModes.js'
import { evolveOwnedMon, isDirectEvolution, validateEvolutionRequirements } from './pokemonSpecies.js'

export const DEFAULT_TRADE_STATE = { escrow: [], claimedTransfers: [], receipts: [] }

export function normalizeTradeState(value) {
  const raw = value ?? {}
  return {
    escrow: Array.isArray(raw.escrow) ? raw.escrow : [],
    claimedTransfers: Array.isArray(raw.claimedTransfers) ? raw.claimedTransfers : [],
    receipts: Array.isArray(raw.receipts) ? raw.receipts : [],
  }
}

function checksum(text) {
  let value = 0
  for (const char of String(text)) value = (Math.imul(value, 31) + char.charCodeAt(0)) >>> 0
  return value.toString(36).toUpperCase()
}

export function makeTradeOffer(mon, senderTrainerId, recipientTrainerCode, mode, adminOverride = false) {
  if (!modeAllowsTrading(mode, adminOverride)) throw new Error('交换仅在现实模式或管理员会话中可用。')
  if (!mon?.uid || !senderTrainerId) throw new Error('缺少发送方或宝可梦的固定编号。')
  if (mon.currentTrainerId && mon.currentTrainerId !== senderTrainerId) throw new Error('这名训练家目前并不拥有这只宝可梦。')
  const normalizedRecipient = String(recipientTrainerCode ?? '').trim().toUpperCase()
  if (normalizedRecipient && !/^TR-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(normalizedRecipient)) {
    throw new Error('接收方编号须符合 TR-XXXX-XXXX 格式，留空即可发出公开邀请。')
  }
  const payload = {
    version: 1,
    transferId: createStableId('trade'),
    senderTrainerId,
    recipientTrainerCode: normalizedRecipient || null,
    pokemon: ensurePokemonIdentity(mon, senderTrainerId),
    createdAt: new Date().toISOString(),
  }
  return { ...payload, checksum: checksum(JSON.stringify(payload)) }
}

export function encodeTradePacket(packet) {
  return JSON.stringify(packet)
}

export function decodeTradePacket(text) {
  let packet
  try { packet = JSON.parse(String(text ?? '').trim()) } catch { throw new Error('交换码不是有效的 JSON。') }
  const { checksum: provided, ...payload } = packet ?? {}
  if (!provided || checksum(JSON.stringify(payload)) !== provided) throw new Error('交换码不完整或已被修改。')
  if (payload.version !== 1 || !payload.transferId || !payload.senderTrainerId || !payload.pokemon?.uid) throw new Error('交换数据包缺少必要信息。')
  return packet
}

export function acceptTradePacket(packet, receiverTrainerId, receiverTrainerCode, tradeState, ownedMons, mode, adminOverride = false) {
  if (!modeAllowsTrading(mode, adminOverride)) throw new Error('交换仅在现实模式或管理员会话中可用。')
  const state = normalizeTradeState(tradeState)
  if (packet.senderTrainerId === receiverTrainerId) throw new Error('不能接收使用自己训练家编号创建的数据包。')
  if (packet.pokemon.currentTrainerId && packet.pokemon.currentTrainerId !== packet.senderTrainerId) throw new Error('数据包无法证明发送方是当前持有者。')
  if (packet.recipientTrainerCode && packet.recipientTrainerCode !== String(receiverTrainerCode ?? '').toUpperCase()) throw new Error('该数据包已指定其他训练家接收。')
  if (state.claimedTransfers.includes(packet.transferId)) throw new Error('当前存档已接收过这个交换数据包。')
  if ((ownedMons ?? []).some((mon) => mon?.uid === packet.pokemon.uid)) throw new Error('当前存档中已存在这只宝可梦。')
  const received = ensurePokemonIdentity({
    ...packet.pokemon,
    currentTrainerId: receiverTrainerId,
    tradeHistory: [...(packet.pokemon.tradeHistory ?? []), {
      transferId: packet.transferId,
      from: packet.senderTrainerId,
      to: receiverTrainerId,
      at: new Date().toISOString(),
    }],
  }, receiverTrainerId)
  const receiptPayload = { version: 1, transferId: packet.transferId, receiverTrainerId, pokemonUid: received.uid }
  const receipt = { ...receiptPayload, checksum: checksum(JSON.stringify(receiptPayload)) }
  return {
    pokemon: received,
    receipt,
    tradeState: { ...state, claimedTransfers: [...state.claimedTransfers, packet.transferId], receipts: [...state.receipts, receipt] },
  }
}

function speciesKey(value) {
  return String(value ?? '').toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]/g, '')
}

/** 所有权变更后立即处理符合标准交换进化条件的分支。 */
export function evolveReceivedTradePokemon(mon, pokedexSpecies, movesDb = null) {
  if (!mon?.tradeHistory?.length) return { pokemon: mon, evolved: false }
  const source = (pokedexSpecies ?? []).find((entry) =>
    [entry.name, entry.species, entry.baseSpeciesId].some((value) => speciesKey(value) === speciesKey(mon.species ?? mon.name)),
  )
  if (!source) return { pokemon: mon, evolved: false }
  const candidates = (pokedexSpecies ?? []).filter((entry) =>
    /trade/i.test(String(entry.evoType ?? '')) && isDirectEvolution(source, entry),
  )
  for (const target of candidates) {
    const check = validateEvolutionRequirements(mon, source, target, {
      mode: 'realistic', adminMode: false, inventory: [], storyText: '',
    })
    if (check.ok) return { pokemon: evolveOwnedMon(mon, target, movesDb), evolved: true, from: mon.name, to: target.name }
  }
  return { pokemon: mon, evolved: false }
}

export function verifyReceipt(text, offer) {
  let receipt
  try { receipt = JSON.parse(String(text ?? '').trim()) } catch { throw new Error('回执不是有效的 JSON。') }
  const { checksum: provided, ...payload } = receipt ?? {}
  if (!provided || checksum(JSON.stringify(payload)) !== provided) throw new Error('回执已被修改。')
  if (payload.version !== 1 || !payload.receiverTrainerId
    || payload.transferId !== offer.transferId || payload.pokemonUid !== offer.pokemon.uid) {
    throw new Error('回执与本次交换邀请不符。')
  }
  if (offer.recipientTrainerCode && publicTrainerCode(payload.receiverTrainerId) !== offer.recipientTrainerCode) {
    throw new Error('回执并非来自邀请中指定的训练家。')
  }
  return receipt
}
