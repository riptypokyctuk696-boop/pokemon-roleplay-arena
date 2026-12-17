import { createStableId, ensurePokemonIdentity } from './persistentIdentity.js'
import { ensurePokemonGender } from './pokemonGender.js'

export const CONTEST_CATEGORIES = [
  { key: 'cool', label: '帅气', stat: 'atk' },
  { key: 'beauty', label: '美丽', stat: 'spa' },
  { key: 'cute', label: '可爱', stat: 'spd' },
  { key: 'clever', label: '聪明', stat: 'spe' },
  { key: 'tough', label: '强壮', stat: 'def' },
]

export const DEFAULT_POKEMON_LIFE = { eggs: [], contestRecords: [], campLog: [] }

export function normalizePokemonLife(value) {
  const raw = value ?? {}
  return {
    eggs: Array.isArray(raw.eggs) ? raw.eggs : [],
    contestRecords: Array.isArray(raw.contestRecords) ? raw.contestRecords : [],
    campLog: Array.isArray(raw.campLog) ? raw.campLog : [],
  }
}

export function rollPokemonLifeTraits(mon, ownerTrainerId = null, speciesEntry = null) {
  const base = ensurePokemonIdentity(mon, ownerTrainerId)
  if (!base) return base
  const shiny = mon.shiny === undefined ? Math.random() < 1 / 4096 : Boolean(mon.shiny)
  const sizeClass = mon.sizeClass ?? (Math.random() < 0.06 ? 'tiny' : Math.random() > 0.94 ? 'jumbo' : 'average')
  const marks = [...(base.marks ?? [])]
  if (marks.length === 0 && Math.random() < 1 / 80) {
    const pool = ['好奇之证', '冷静之证', '活力之证', '贪吃之证', '流浪之证']
    marks.push(pool[Math.floor(Math.random() * pool.length)])
  }
  return ensurePokemonGender({ ...base, shiny, sizeClass, marks }, speciesEntry)
}

export function breedingCompatibility(first, second) {
  if (!first || !second || first.uid === second.uid) return { ok: false, reason: '请选择两只不同的宝可梦。' }
  const a = String(first.species ?? first.name ?? '').toLowerCase()
  const b = String(second.species ?? second.name ?? '').toLowerCase()
  const ditto = a === 'ditto' || b === 'ditto'
  const firstGroups = new Set((first.eggGroups ?? []).map((group) => String(group).toLowerCase()))
  const secondGroups = new Set((second.eggGroups ?? []).map((group) => String(group).toLowerCase()))
  // 按蛋群判定生蛋条件。未发现群会排除大多数传说宝可梦，同时保留玛纳霏或霏欧纳与百变怪配对的例外。
  if (firstGroups.has('undiscovered') || secondGroups.has('undiscovered')) {
    return { ok: false, reason: '其中一只宝可梦属于未发现群，无法生蛋。' }
  }
  if (ditto && (a === 'ditto' && b === 'ditto')) return { ok: false, reason: '两只百变怪无法生蛋。' }
  if (!ditto && (!firstGroups.size || !secondGroups.size || ![...firstGroups].some((group) => secondGroups.has(group)))) {
    return { ok: false, reason: '这两只宝可梦没有共同的蛋群。' }
  }
  if (!ditto && (first.gender === 'unknown' || second.gender === 'unknown')) {
    return { ok: false, reason: '无性别的宝可梦需要与百变怪配对。' }
  }
  if (!ditto && first.gender === second.gender) {
    return { ok: false, reason: '两只同性别的宝可梦无法生蛋。' }
  }
  return { ok: true, reason: '可以配对。' }
}

export function createEgg(first, second, trainerId, storyDate) {
  const compatibility = breedingCompatibility(first, second)
  if (!compatibility.ok) throw new Error(compatibility.reason)
  const firstIsDitto = String(first.species ?? first.name).toLowerCase() === 'ditto'
  const secondIsDitto = String(second.species ?? second.name).toLowerCase() === 'ditto'
  const child = firstIsDitto ? second : secondIsDitto ? first : first.gender === 'female' ? first : second
  const childSpecies = String(child.eggSpecies ?? child.species ?? child.name)
  const manaphyEgg = childSpecies.toLowerCase().replace(/[^a-z0-9]/g, '') === 'manaphy'
  const inheritedIvs = {}
  const statKeys = ['hp', 'atk', 'def', 'spa', 'spd', 'spe']
  for (const stat of statKeys.sort(() => Math.random() - 0.5).slice(0, 3)) {
    const source = Math.random() < 0.5 ? first : second
    const inherited = Number(source.ivs?.[stat])
    if (Number.isFinite(inherited)) inheritedIvs[stat] = inherited
  }
  return {
    id: createStableId('egg'),
    eggCode: `EG-${String(createStableId('e')).slice(-8).toUpperCase()}`,
    species: manaphyEgg ? 'phione' : childSpecies,
    speciesName: manaphyEgg ? 'Phione' : (child.eggSpeciesName ?? child.name),
    inheritedIvs,
    inheritedNature: Math.random() < 0.5 ? first.nature : second.nature,
    parentIds: [first.uid, second.uid],
    ownerTrainerId: trainerId,
    createdDate: storyDate ? { ...storyDate } : null,
    care: 0,
    neededCare: 4,
    status: 'incubating',
  }
}

export function careForEgg(egg, storyDate = null) {
  const sameDay = storyDate && egg.lastCareDate
    && storyDate.day === egg.lastCareDate.day
    && storyDate.month === egg.lastCareDate.month
    && storyDate.year === egg.lastCareDate.year
  if (sameDay) throw new Error('今天已经照料过这枚蛋，请等剧情推进到下一天。')
  const care = Math.min(egg.neededCare ?? 4, (egg.care ?? 0) + 1)
  return { ...egg, care, lastCareDate: storyDate ? { ...storyDate } : egg.lastCareDate, status: care >= (egg.neededCare ?? 4) ? 'ready' : 'incubating' }
}

export function campWithPokemon(mon, storyDate) {
  if (!mon) return mon
  return {
    ...mon,
    friendship: Math.min(255, (Number(mon.friendship) || 70) + 3),
    campedAt: storyDate ? { ...storyDate } : null,
  }
}

export function contestScore(mon, categoryKey) {
  const category = CONTEST_CATEGORIES.find((item) => item.key === categoryKey) ?? CONTEST_CATEGORIES[0]
  const stat = Number(mon?.stats?.[category.stat]) || 20
  const friendship = Number(mon?.friendship) || 70
  const ribbonBonus = (mon?.ribbons ?? []).length * 4
  const markBonus = (mon?.marks ?? []).length * 2
  const natureVariance = [...String(mon?.nature ?? '')].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 16
  return Math.round(stat * 0.45 + friendship * 0.28 + ribbonBonus + markBonus + natureVariance)
}

export function awardContest(mon, categoryKey, rank = 'Normal') {
  const category = CONTEST_CATEGORIES.find((item) => item.key === categoryKey) ?? CONTEST_CATEGORIES[0]
  const rankName = { Master: '大师级', Hyper: '高级', Great: '超级', Normal: '普通级' }[rank] ?? rank
  // 同一级别的旧版奖章仍有效，避免重复计入得分。
  const legacy = `${category.key[0].toUpperCase()}${category.key.slice(1)} Ribbon · ${rank}`
  const ribbon = mon.ribbons?.includes(legacy) ? legacy : `${category.label}奖章 · ${rankName}`
  const ribbons = [...new Set([...(mon.ribbons ?? []), ribbon])]
  return { ...mon, ribbons }
}

export function addCollectionAward(mon, kind, name) {
  if (!mon || !name) return mon
  const key = kind === 'mark' ? 'marks' : 'ribbons'
  return { ...mon, [key]: [...new Set([...(mon[key] ?? []), name])] }
}
