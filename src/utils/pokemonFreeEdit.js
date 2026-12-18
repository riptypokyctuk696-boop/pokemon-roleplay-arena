import { evolveOwnedMon, expForLevel, recomputeMonStats } from '../data/pokemonSpecies.js'
import { moveChangeKey, patchMoveList } from './pokemonMoveChanges.js'

const EDITABLE_STATS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe']
const PROGRESS_FIELDS = [
  'level', 'exp', 'freeEditLevelCap', 'stats', 'hp', 'maxHp', 'ivs', 'evs', 'baseStats', 'species', 'name',
  'forme', 'baseSpeciesId', 'spriteId', 'dexNum', 'gen', 'types', 'catchRate', 'hasEvo',
  'hasPrevo', 'genderRatio', 'eggGroups', 'eggSpecies', 'eggSpeciesName', 'ability',
  'abilitySlot', 'abilityHidden', 'abilitySource', 'abilityOverride', 'moves',
  'pendingMoveLearns', 'declinedMoves', 'sandboxMoveSelection', 'movesetSource',
  'movesetDataVersion', 'moveDataVersion', 'storyMoveEvents', 'friendship', 'gender', 'shiny', 'isLegendary',
  'isMythical', 'isUltraBeast', 'isParadox', 'custom',
]
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const snapshot = value => JSON.parse(JSON.stringify(value))

function unchangedField(key, value, expected) {
  if (!Array.isArray(value) || !Array.isArray(expected)) return equal(value, expected)
  if (key === 'pendingMoveLearns') return equal(value.map(moveChangeKey), expected.map(moveChangeKey))
  if (key !== 'moves') return equal(value, expected)
  // 读档可能补齐官方招式资料并重排列表。实际招式、剩余 PP 或自创效果变化时仍拒绝覆盖。
  const comparable = moves => moves.map(move => ({
    id: moveChangeKey(move), pp: Number(move?.currentPp ?? move?.maxPp ?? move?.pp ?? 35),
    starred: Boolean(move?.starred), custom: move?.customMove ? move : null,
  })).sort((a, b) => a.id.localeCompare(b.id))
  return equal(comparable(value), comparable(expected))
}

function integer(value, min, max, label) {
  if (!String(value ?? '').trim() || !Number.isInteger(Number(value)) || Number(value) < min || Number(value) > max) {
    throw new Error(label + '须为 ' + min + '–' + max + ' 的整数。')
  }
  return Number(value)
}

export function previewFreePokemonEdit(mon, request, { findSpecies, movesDb, zhNames } = {}) {
  if (!mon?.uid || !request) throw new Error('请选择宝可梦。')
  const {field, value} = request
  let next
  const labels = { species: '物种 / 形态', level: '等级', ability: '特性', moves: '招式', ivs: '个体值', evs: '努力值', baseStats: '种族值', hp: '当前 HP' }
  if (field === 'species') {
    const entry = findSpecies(String(value ?? '').trim())
    if (!entry) throw new Error('未找到该物种或形态，请使用图鉴名称。')
    next = { ...evolveOwnedMon(mon, entry, movesDb), level: mon.level, exp: mon.exp, moves: mon.moves,
      custom: Boolean(entry.custom), isLegendary: Boolean(entry.isLegendary), isMythical: Boolean(entry.isMythical),
      isUltraBeast: Boolean(entry.isUltraBeast), isParadox: Boolean(entry.isParadox) }
    next = recomputeMonStats(next)
  } else if (field === 'level') {
    const level = integer(value, 1, 200, '等级')
    next = level === mon.level ? mon : recomputeMonStats({ ...mon, level, exp: expForLevel(level), freeEditLevelCap: level > 100 ? level : undefined })
  } else if (field === 'ability') {
    const ability = String(value ?? '').trim()
    if (!ability || ability.length > 80) throw new Error('请输入 1–80 字的特性名。')
    next = { ...mon, ability, abilityOverride: true, abilitySource: 'free-edit', abilitySlot: null, abilityHidden: false }
  } else if (field === 'moves') {
    next = patchMoveList(mon, value, { movesDb, zhNames })
    if (!next) throw new Error('招式未找到、已学会，或要遗忘的招式不在列表中。')
  } else if (['ivs', 'evs', 'baseStats'].includes(field)) {
    const stat = value?.stat
    if (!EDITABLE_STATS.includes(stat)) throw new Error('无效的能力项。')
    const n = integer(value.number, field === 'baseStats' ? 1 : 0, {ivs:31,evs:252,baseStats:255}[field],labels[field])
    next = recomputeMonStats({ ...mon, [field]: { ...mon[field], [stat]: n } })
  } else if (field === 'hp') {
    next = { ...mon, hp: integer(value, 0, mon.maxHp, '当前 HP') }
  } else {
    throw new Error('此字段不支持自由编辑。')
  }
  const changes = PROGRESS_FIELDS.filter(key => !equal(mon[key], next[key])).map(key => ({
    key, beforeExists: mon[key] !== undefined, afterExists: next[key] !== undefined,
    before: mon[key] === undefined ? null : snapshot(mon[key]),
    after: next[key] === undefined ? null : snapshot(next[key]),
  }))
  if (!changes.length) throw new Error('数值没有变化。')
  const display = (record) => {
    if (field === 'moves') return (record.moves ?? []).map(move => move.name ?? move).join('、') || '无招式'
    if (field === 'species') return record.name
    if (['ivs','evs','baseStats'].includes(field)) return record[field]?.[value.stat]
    return record[field]
  }
  return { kind: 'free_pokemon_edit', field: labels[field], targetUid: mon.uid,
    before: display(mon) ?? '—', value: display(next) ?? '—', changes }
}

export function applyFreePokemonEdit(mon, patch, undo = false) {
  if (mon?.uid !== patch.targetUid) return mon
  const next = { ...mon }
  const expected = undo ? 'after' : 'before'
  const write = undo ? 'before' : 'after'
  for (const change of patch.changes) {
    if (!PROGRESS_FIELDS.includes(change.key) || !unchangedField(change.key, mon[change.key], change[expected+'Exists'] ? change[expected] : undefined)) {
      throw new Error('宝可梦数据已变更，无法应用这份修改记录。')
    }
    if (change[write+'Exists']) next[change.key] = snapshot(change[write])
    else delete next[change.key]
  }
  return next
}