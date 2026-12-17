// 从状态标签定位具体宝可梦（第 74 次更新）。模型可能写“我的呱呱泡蛙”“宝可梦呱呱泡蛙”或“出战中的宝可梦”。共用纯函数处理变量和回归测试，避免实际找不到目标却报告升级。

import { isSameMon } from '../data/pokemonSpecies.js'

export function normalizeMonTarget(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

export function isActiveMonTarget(target) {
  const t = normalizeMonTarget(target)
  return [
    'pokemon dang ra tran',
    'dang ra tran',
    'active',
    'pokemon active',
    'pokemon hien tai',
    'hien tai',
  ].includes(t)
}

/** 匹配已确定的个体。优先按 UID 查找，旧存档才回退到名称。 */
export function monIdentityMatches(mon, identity) {
  if (!mon || !identity) return false
  if (identity.uid && mon.uid) return identity.uid === mon.uid
  return normalizeMonTarget(mon.name) === normalizeMonTarget(identity.name)
}

function monTargetScore(mon, target, activeMon = null) {
  if (!mon) return -1
  if (isActiveMonTarget(target)) return activeMon && isSameMon(mon, activeMon) ? 1000 : -1

  const wanted = normalizeMonTarget(target)
  if (!wanted) return -1
  const names = [mon.name, mon.species, mon.nickname, mon.displayName]
    .map(normalizeMonTarget)
    .filter(Boolean)
  const ids = [mon.uid, mon.pokemonId].map(normalizeMonTarget).filter(Boolean)

  let best = ids.includes(wanted) ? 1200 : -1
  for (const name of names) {
    if (wanted === name) best = Math.max(best, 900)
    else if (wanted.includes(name)) best = Math.max(best, 700 + Math.min(100, name.length))
    else if (name.includes(wanted) && wanted.length >= 4) best = Math.max(best, 600 + Math.min(100, wanted.length))
  }
  return best
}

/** 查找 [[LEVEL]] 目标，优先 UID 和精确匹配，也允许自然语言中包含名称。仅在玩家只有一只宝可梦时才默认选它。 */
export function resolveOwnedMonTarget(target, activeMon, party) {
  const unique = []
  for (const mon of [activeMon, ...(party ?? [])]) {
    if (!mon) continue
    if (!unique.some((x) => isSameMon(x, mon))) unique.push(mon)
  }

  const ranked = unique
    .map((mon) => ({ mon, score: monTargetScore(mon, target, activeMon) }))
    .filter((x) => x.score >= 0)
    .sort((a, b) => b.score - a.score)

  if (ranked.length > 0) return ranked[0].mon
  return unique.length === 1 ? unique[0] : null
}

/** 为旧版 [[POKEMON 物种 | LvN]] 语法查找已有物种。 */
export function resolveOwnedSpeciesTarget(species, activeMon, party) {
  const wanted = normalizeMonTarget(species)
  const unique = []
  for (const mon of [activeMon, ...(party ?? [])]) {
    if (!mon || unique.some((x) => isSameMon(x, mon))) continue
    unique.push(mon)
  }
  return unique.find((mon) => [mon.name, mon.species].map(normalizeMonTarget).includes(wanted)) ?? null
}
