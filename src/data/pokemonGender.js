// 物种性别来自图鉴 gender 的 M、F、N 或 genderRatio 中的 M、F。迁移旧存档时使用稳定种子，确保出战个体、队伍、电脑和对战快照中的性别一致。

export const GENDER_DATA_VERSION = 2

export function normalizePokemonGender(value) {
  const key = String(value ?? '').trim().toLowerCase()
  if (['male', 'm', 'đực', 'duc', '♂', '雄', '雄性', '公', '男'].includes(key)) return 'male'
  if (['female', 'f', 'cái', 'cai', '♀', '雌', '雌性', '母', '女'].includes(key)) return 'female'
  if (['unknown', 'genderless', 'none', 'n', 'vô giới tính', 'vo gioi tinh', '—', '◇', '无性别', '無性別'].includes(key)) return 'unknown'
  return null
}

export function genderSymbol(value) {
  const gender = normalizePokemonGender(value)
  if (gender === 'male') return '♂'
  if (gender === 'female') return '♀'
  if (gender === 'unknown') return '◇'
  return '?'
}

export function genderLabel(value) {
  const gender = normalizePokemonGender(value)
  if (gender === 'male') return '雄性'
  if (gender === 'female') return '雌性'
  if (gender === 'unknown') return '无性别'
  return '尚未确定'
}

function normalizedRatio(speciesEntry) {
  if (!speciesEntry) return null
  const fixed = String(speciesEntry?.gender ?? '').toUpperCase()
  if (fixed === 'M') return { M: 1, F: 0 }
  if (fixed === 'F') return { M: 0, F: 1 }
  if (fixed === 'N') return { M: 0, F: 0 }

  const male = Number(speciesEntry?.genderRatio?.M)
  const female = Number(speciesEntry?.genderRatio?.F)
  // 图鉴已有物种条目但未写比例时按雌雄各半处理。完全找不到条目才视为缺少数据。
  if (!Number.isFinite(male) && !Number.isFinite(female)) return { M: 0.5, F: 0.5 }
  const m = Number.isFinite(male) ? Math.max(0, male) : Math.max(0, 1 - female)
  const f = Number.isFinite(female) ? Math.max(0, female) : Math.max(0, 1 - male)
  const total = m + f
  if (total <= 0) return { M: 0, F: 0 }
  return { M: m / total, F: f / total }
}

export function genderRatioForSpecies(speciesEntry) {
  return normalizedRatio(speciesEntry)
}

function foldStory(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/đ/g, 'd')
    .replace(/[^\p{L}\p{N}♂♀]+/gu, ' ').replace(/\s+/g, ' ').trim()
}

/** 从后往前查找正文性别证据，同一回合以最新更正为准。只检查包含目标的句子及紧随其后的一句，减少其他 NPC 代词造成的误判。 */
function findPokemonGenderEvidence(storyText, target) {
  if (!storyText || !target) return null
  const targetKey = foldStory(target)
  if (!targetKey) return null
  const lines = String(storyText).split(/(?<=[。！？])\s*|(?<=[.!?…])\s+|\n+/u).map((line) => line.trim()).filter(Boolean)
  const female = /(?:gioi\s*tinh|giong|ca\s*the|con|dang|hinh\s*thai|phien\s*ban|form)\s*(?::|la)?\s*(?:cai|female)\b|\bfemale(?:\s+form)?\b|♀|\bco\s*be\b|(?:性别|性別|个体|個體|形态|形態)?(?:为|為|是)?(?:雌性|雌|母|女性)/u
  const male = /(?:gioi\s*tinh|giong|ca\s*the|con|dang|hinh\s*thai|phien\s*ban|form)\s*(?::|la)?\s*(?:duc|male)\b|\bmale(?:\s+form)?\b|♂|\bcau\s*be\b|(?:性别|性別|个体|個體|形态|形態)?(?:为|為|是)?(?:雄性|雄|公|男性)/u
  for (let index = lines.length - 1; index >= 0; index--) {
    if (!foldStory(lines[index]).includes(targetKey)) continue
    const local = foldStory(lines.slice(index, Math.min(lines.length, index + 2)).join(' '))
    const isFemale = female.test(local)
    const isMale = male.test(local)
    if (isFemale !== isMale) {
      return { gender: isFemale ? 'female' : 'male', index, evidence: lines.slice(index, Math.min(lines.length, index + 2)).join(' ') }
    }
  }
  return null
}

export function inferPokemonGenderFromStory(storyText, target) {
  return findPokemonGenderEvidence(storyText, target)?.gender ?? null
}

/** 按当前名称、物种名、进化前名称等别名查找，采用正文中最后出现的证据。 */
export function inferPokemonGenderForMonFromStory(storyText, mon, aliases = []) {
  if (!mon) return null
  const targets = [...new Set([
    mon.name,
    mon.species,
    mon.evolvedFrom,
    ...aliases,
  ].filter(Boolean).map((value) => String(value).trim()).filter(Boolean))]
  let best = null
  for (const target of targets) {
    const found = findPokemonGenderEvidence(storyText, target)
    if (found && (!best || found.index > best.index)) best = found
  }
  return best?.gender ?? null
}

function stableUnit(value) {
  let hash = 2166136261
  for (const char of String(value ?? '')) {
    hash ^= char.charCodeAt(0)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0) / 4294967296
}

function stableGenderSeed(mon) {
  return [
    mon?.uid,
    mon?.pokemonId,
    mon?.acquisitionSourceId,
    mon?.originalTrainerId,
    mon?.species,
    mon?.name,
  ].filter(Boolean).join('|')
}

export function rollGenderForSpecies(speciesEntry, random = Math.random) {
  const ratio = normalizedRatio(speciesEntry)
  if (!ratio) return random() < 0.5 ? 'male' : 'female'
  if (ratio.M === 0 && ratio.F === 0) return 'unknown'
  if (ratio.M >= 1) return 'male'
  if (ratio.F >= 1) return 'female'
  return random() < ratio.M ? 'male' : 'female'
}

function ratioEqual(a, b) {
  if (!a && !b) return true
  if (!a || !b) return false
  return Math.abs(Number(a.M) - Number(b.M)) < 1e-9
    && Math.abs(Number(a.F) - Number(b.F)) < 1e-9
}

/** 迁移旧个体时保留有效性别，优先修正仅雄、仅雌或无性别的物种，其余缺失值按物种比例和稳定种子补全。 */
export function ensurePokemonGender(mon, speciesEntry) {
  if (!mon) return mon
  const ratio = normalizedRatio(speciesEntry)
  if (!ratio) return mon

  const current = normalizePokemonGender(mon.gender)
  let gender
  if (ratio.M === 0 && ratio.F === 0) gender = 'unknown'
  else if (ratio.M >= 1) gender = 'male'
  else if (ratio.F >= 1) gender = 'female'
  else if (current === 'male' || current === 'female') gender = current
  else {
    const seed = stableGenderSeed(mon)
    const unit = seed ? stableUnit(seed) : Math.random()
    gender = unit < ratio.M ? 'male' : 'female'
  }

  const nextRatio = { ...ratio }
  if (gender === mon.gender && ratioEqual(mon.genderRatio, nextRatio)
    && mon.genderDataVersion === GENDER_DATA_VERSION) return mon
  return { ...mon, gender, genderRatio: nextRatio, genderDataVersion: GENDER_DATA_VERSION }
}

/** 将正文性别证据写入个体并复查物种规则。固定性别或无性别的物种遵从图鉴，其余物种的正文证据优先于随机结果。 */
export function applyNarrativeGenderEvidence(mon, storyText, speciesEntry, aliases = [], sourceMessageId = '') {
  if (!mon) return mon
  const inferred = inferPokemonGenderForMonFromStory(storyText, mon, [
    speciesEntry?.name,
    speciesEntry?.species,
    ...aliases,
  ])
  const seeded = inferred ? { ...mon, gender: inferred } : mon
  const ensured = ensurePokemonGender(seeded, speciesEntry)
  if (!inferred || normalizePokemonGender(ensured?.gender) !== inferred) return ensured
  const evidenceId = sourceMessageId || mon.genderEvidenceMessageId || null
  if (ensured.genderSource === 'story' && ensured.genderEvidenceMessageId === evidenceId) return ensured
  return {
    ...ensured,
    genderSource: 'story',
    ...(evidenceId ? { genderEvidenceMessageId: evidenceId } : {}),
  }
}

export function genderRatioLabel(monOrEntry) {
  const ratio = normalizedRatio(monOrEntry)
  if (!ratio) return '尚未加载该物种的性别比例'
  if (ratio.M === 0 && ratio.F === 0) return '该物种无性别'
  if (ratio.M >= 1) return '该物种只有雄性'
  if (ratio.F >= 1) return '该物种只有雌性'
  const percent = (value) => {
    const n = value * 100
    return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '')
  }
  return `性别比例：${percent(ratio.M)}% 雄性 · ${percent(ratio.F)}% 雌性`
}
