import { moveLookupId } from '../i18n/moveNames.js'
import { normalizeMonTarget } from './ownedMonTarget.js'

const FLAMETHROWER = {
  id: 'flamethrower', name: 'Flamethrower', type: 'fire', power: 90, category: 'Special',
  accuracy: 100, pp: 15, target: 'normal', secondary: { chance: 10, status: 'brn' },
}
const TYPES = 'normal fire water electric grass ice fighting poison ground flying psychic bug rock ghost dragon dark steel fairy'.split(' ')
const CATEGORIES = ['Physical', 'Special', 'Status']
const STAT_KEYS = ['atk', 'def', 'spa', 'spd', 'spe', 'accuracy', 'evasion']

export const MOVE_CHANGE_CUE = /学会|习得|掌握|忘掉|忘记了|遗忘了|换成|替换为|\b(?:learned|learnt|mastered|forgot|replaced)\b|học được|quên chiêu/iu
const ACTIONS = {
  learn: /学会|习得|掌握|\b(?:learned|learnt|mastered)\b|học được/iu,
  forget: /忘掉|忘记|遗忘|不再会|\bforgot\b|quên chiêu/iu,
  replace: /换成|替换|取代|代替|\breplaced\b|thay thế/iu,
}
const NON_COMPLETION = /如果|假如|也许|可能|打算|准备|计划|想要|还没|并未|未能|未曾|未必|没有掌握|没掌握|没[有能]?学会|没[有能]?忘|没有|尚未|无法|将(?:来|要|会)|\b(?:if|could|would|might|will|plan(?:ned)?|not|never|tried)\b|chưa|sẽ|không/iu

function numeric(value, min, max, alternate) {
  if (value == null || value === '') return alternate
  const n = Number(value)
  if (!Number.isInteger(n) || n < min || n > max) throw new Error('招式数值超出可用范围。')
  return n
}

export function moveChangeKey(move) {
  const raw = typeof move === 'object' && move ? move.id || move.name : move
  return moveLookupId(raw) || normalizeMonTarget(raw)
}

function withPp(move) {
  const maxPp = Math.max(1, Number(move.maxPp ?? move.pp) || 10)
  return { ...move, maxPp, currentPp: Math.max(0, Math.min(maxPp, Number(move.currentPp ?? maxPp))) }
}

function customMove(raw) {
  const name = String(raw?.name ?? '').trim()
  const type = String(raw?.type ?? '').toLowerCase()
  const category = CATEGORIES.find(value => value.toLowerCase() === String(raw?.category).toLowerCase())
  if (!name || name.length > 60 || !TYPES.includes(type) || !category) throw new Error('自创招式需要名称、属性和分类。')
  const power = category === 'Status' ? 0 : numeric(raw.power, 1, 1000)
  if (power === undefined) throw new Error('攻击招式需要威力。')
  const status = raw.effect?.status
  if (status && !['brn', 'par', 'psn', 'tox', 'slp', 'frz'].includes(status)) throw new Error('不支持这种异常状态。')
  const boosts = Object.fromEntries(STAT_KEYS.filter(key => Number(raw.effect?.boosts?.[key]))
    .map(key => [key, numeric(raw.effect.boosts[key], -6, 6)]))
  const healPercent = numeric(raw.effect?.healPercent, 1, 100)
  const target = raw.effect?.target === 'self' || healPercent ? 'self' : 'normal'
  if (status && target === 'self' || healPercent && category !== 'Status') throw new Error('招式效果与所选目标或分类冲突。')
  if (category !== 'Status' && Object.keys(boosts).length) throw new Error('能力变化目前支持变化类自创招式。')
  if (category === 'Status' && !status && !healPercent && !Object.keys(boosts).length) throw new Error('变化招式需要可结算的效果。')
  return withPp({
    id: 'story' + Array.from(name.normalize('NFKC').toLowerCase()).map(char => char.codePointAt(0).toString(16)).join('z'),
    customMove: true, name, type, category, power, target,
    accuracy: numeric(raw.accuracy, 1, 100, 100), pp: numeric(raw.pp, 1, 99, 10),
    description: String(raw.description ?? '').slice(0, 400),
    ...(status && (category === 'Status' ? { status } : { secondary: { status, chance: numeric(raw.effect?.chance, 1, 100, 10) } })),
    ...(Object.keys(boosts).length ? { boosts } : {}),
    ...(healPercent ? { heal: [healPercent, 100] } : {}),
  })
}

function namesFor(move, zhNames) {
  return [move?.id, move?.name, zhNames?.[moveLookupId(move)], moveLookupId(move) === 'flamethrower' && '喷射火焰'].filter(Boolean)
}

function sameMove(move, name, zhNames) {
  return namesFor(move, zhNames).some(alias => moveChangeKey(alias) === moveChangeKey(name))
}

function officialMove(name, movesDb, zhNames) {
  const all = movesDb?.allMoves ?? {}
  const exactKey = moveLookupId(name)
  const canonical = Object.hasOwn(all, exactKey) ? all[exactKey] : null
  const aliasKey = Object.keys(zhNames ?? {}).find(id => normalizeMonTarget(zhNames[id]) === normalizeMonTarget(name))
  return canonical ?? (aliasKey && Object.hasOwn(all, aliasKey) ? all[aliasKey] : null)
    ?? (sameMove(FLAMETHROWER, name, zhNames) ? FLAMETHROWER : null)
    ?? Object.values(all).find(move => sameMove(move, name, zhNames))
}

export function resolveStoryMove(raw, movesDb, zhNames, existingMoves = []) {
  const name = typeof raw === 'string' ? raw : raw?.name || raw?.id
  const official = officialMove(name, movesDb, zhNames)
  if (official) return withPp(official)
  const existing = existingMoves.find(move => sameMove(move, name, zhNames))
  return existing ?? (raw?.custom === true ? customMove(raw) : null)
}

export function patchMoveList(mon, directive, { movesDb, zhNames } = {}) {
  const moves = [...(mon.moves ?? [])]
  const oldIndex = moves.findIndex(move => sameMove(move, directive.forgetMove, zhNames))
  const adds = directive.operation === 'learn' || directive.operation === 'replace'
  const removes = directive.operation === 'forget' || directive.operation === 'replace'
  if (!adds && !removes) return null
  const move = adds ? resolveStoryMove(directive.move, movesDb, zhNames, moves) : null
  if (adds && !move) return null
  const existingIndex = moves.findIndex(entry => moveChangeKey(entry) === moveChangeKey(move))
  if ((removes && oldIndex < 0) || (adds && existingIndex >= 0)) return null
  const declined = new Set(mon.declinedMoves ?? [])
  if (removes) {
    declined.add(moveChangeKey(moves[oldIndex]))
    moves.splice(oldIndex, 1, ...(move ? [move] : []))
  } else {
    moves.push(move)
  }
  if (adds) declined.delete(moveChangeKey(move))
  return {
    ...mon, moves, declinedMoves: [...declined], sandboxMoveSelection: true,
    pendingMoveLearns: (mon.pendingMoveLearns ?? []).filter(candidate =>
      !declined.has(moveChangeKey(candidate)) && !moves.some(known => moveChangeKey(known) === moveChangeKey(candidate))),
  }
}

export function verifiedMoveEvidence(directive, story, targetNames, options = {}) {
  const normalize = value => String(value ?? '').normalize('NFKC').replace(/\s+/g, ' ').trim()
  const quote = normalize(directive.evidence)
  if (!quote || quote.length > 400 || !normalize(story).includes(quote)) return false
  const contains = (text, names) => names.some(name => {
    const key = normalizeMonTarget(name)
    return key && (/\p{Script=Han}/u.test(key) ? text.includes(key) : (' '+text+' ').includes(' '+key+' '))
  })
  const actual = normalizeMonTarget(quote)
  if (!contains(actual, targetNames)) return false
  const move = directive.move && resolveStoryMove(directive.move, options.movesDb, options.zhNames)
  const old = options.oldMoves?.find(candidate => sameMove(candidate, directive.forgetMove, options.zhNames))
  const moveNames = [directive.move?.name ?? directive.move, ...namesFor(move, options.zhNames)].filter(Boolean)
  const oldNames = [directive.forgetMove, ...namesFor(old, options.zhNames)].filter(Boolean)
  const clauses = quote.split(/[，,。！？!?；;\n]/u)
  return clauses.some(clause => {
    const actionAt = clause.search(ACTIONS[directive.operation] ?? /a^/)
    if (actionAt < 0 || NON_COMPLETION.test(clause)) return false
    const subject = normalizeMonTarget(clause.slice(0, actionAt))
    if (!contains(subject, targetNames) || /看见|看到|听说|目睹|\b(?:saw|heard|watched)\b/iu.test(subject)) return false
    const at = quote.indexOf(clause)
    if (/(?:如果|假如|要是|\bif\b|nếu)[^。！？!?；;]*$/iu.test(quote.slice(0, at))) return false
    const text = normalizeMonTarget(clause)
    return (directive.operation === 'forget' || contains(text, moveNames)) &&
      (directive.operation === 'learn' || contains(text, oldNames))
  })
}

