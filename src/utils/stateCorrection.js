// 第 149 次更新。在剧情之外依据证据修正宝可梦属性。候选方案不能直接写入状态，必须逐字引用助手此前的有效正文，并由玩家在界面确认。
import { genderRatioForSpecies, normalizePokemonGender } from '../data/pokemonGender.js'

const SUPPORTED_FIELDS = new Set(['gender', 'nickname', 'shiny'])
const GENDER_WORDS = {
  male: /(?:\bmale\b|♂|\bduc\b|\bđực\b|雄性|公的|公宝可梦|雄宝可梦)/iu,
  female: /(?:\bfemale\b|♀|\bcai\b|\bcái\b|雌性|母的|母宝可梦|雌宝可梦)/iu,
  unknown: /(?:genderless|无性别|無性別|vô giới tính)/iu,
}

export function parseCorrectionJson(raw) {
  const text = String(raw ?? '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
  try { return JSON.parse(text) } catch {
    const start = text.indexOf('{'), end = text.lastIndexOf('}')
    if (start < 0 || end <= start) return null
    try { return JSON.parse(text.slice(start, end + 1)) } catch { return null }
  }
}

export function normalizedQuote(value) {
  return String(value ?? '').replace(/\s+/gu, ' ').trim()
}

export function validateCorrectionProposal(proposal, { mon, speciesEntry, canonMessages, aliases = [] } = {}) {
  if (!mon?.uid || !proposal || typeof proposal !== 'object') return { ok: false, error: '宝可梦或修正方案无效。' }
  if (proposal.targetUid !== mon.uid) return { ok: false, error: '修正方案指向了另一只宝可梦的 UID。' }
  if (!SUPPORTED_FIELDS.has(proposal.field)) return { ok: false, error: '该字段不受支持或存在风险，未修改任何状态。' }
  const quote = normalizedQuote(proposal.evidenceQuote)
  if (quote.length < 5 || quote.length > 400) return { ok: false, error: '缺少引文或引文无效。' }
  const evidenceSource = (canonMessages ?? []).find((message) => {
    if (message.role !== 'assistant' || message.hidden) return false
    return normalizedQuote(message.meta?.evidenceText || message.content).includes(quote)
  })
  if (!evidenceSource) return { ok: false, error: '在已确认的剧情正文中找不到完全一致的引文。' }
  // 引文必须明确指向这一物种或个体。
  const names = [mon.species, mon.name, mon.nickname, ...aliases].filter(Boolean)
  const normalizeName = (value) => String(value ?? '').toLocaleLowerCase().replace(/[\s·・.()（）'’"“”\-—_:：]+/gu, '')
  if (!names.some((name) => normalizeName(quote).includes(normalizeName(name)))) {
    return { ok: false, error: '引文没有明确指向这只宝可梦，可能指的是 NPC 或其他物种。' }
  }
  let value = proposal.value
  if (proposal.field === 'gender') {
    value = normalizePokemonGender(value)
    if (!value || !GENDER_WORDS[value]?.test(quote)
      || (value === 'male' && GENDER_WORDS.female.test(quote))
      || (value === 'female' && GENDER_WORDS.male.test(quote))) {
      return { ok: false, error: '引文无法明确证明该性别。' }
    }
    const ratio = genderRatioForSpecies(speciesEntry)
    if (ratio && ((value === 'male' && ratio.M === 0) || (value === 'female' && ratio.F === 0) || (value === 'unknown' && ratio.M + ratio.F > 0))) {
      return { ok: false, error: '所选性别与该物种的官方设定冲突。' }
    }
  } else if (proposal.field === 'shiny') {
    const positive = /(?:shiny|闪光|異色|异色|màu sắc khác thường|ánh kim)/iu.test(quote)
    const negative = /(?:not\s+shiny|non[- ]shiny|không\s+(?:phải\s+)?shiny|không\s+(?:phải\s+)?dị\s+sắc|并非闪光|不是闪光|非闪光|不是异色|並非異色)/iu.test(quote)
    if (typeof value !== 'boolean' || (value ? !positive || negative : !negative)) return { ok: false, error: '没有明确证据能证明是否为异色宝可梦。' }
  } else if (proposal.field === 'nickname') {
    if (typeof value !== 'string' || !value.trim() || value.length > 60 || !quote.includes(value)
      || !/(biệt\s*danh|đặt\s*tên|gọi\s+(?:nó\s+)?là|nickname|named|called|绰号|昵称|取名|命名|叫做|称为)/iu.test(quote)) {
      return { ok: false, error: '引文中未明确写出该昵称。' }
    }
    value = value.trim()
  }
  if (mon[proposal.field] === value) return { ok: false, error: '这只宝可梦的当前属性值与建议值相同。' }
  return { ok: true, patch: { targetUid: mon.uid, field: proposal.field, before: mon[proposal.field] ?? null, value, evidenceQuote: quote, sourceMessageId: evidenceSource.id ?? null } }
}

export function patchPokemonAcrossRoster(mon, patch) {
  if (!mon || mon.uid !== patch?.targetUid) return mon
  if (!SUPPORTED_FIELDS.has(patch.field)) return mon
  return {
    ...mon,
    [patch.field]: patch.value,
    ...(patch.field === 'gender' ? { genderSource: 'manual-correction', genderEvidenceMessageId: patch.sourceMessageId ?? null } : {}),
  }
}

export function undoPokemonCorrection(mon, correction) {
  if (!mon || mon.uid !== correction?.targetUid || mon[correction.field] !== correction.value) return mon
  return {
    ...mon,
    [correction.field]: correction.before,
    ...(correction.field === 'gender' ? { genderSource: 'manual-undo', genderEvidenceMessageId: null } : {}),
  }
}

export function correctionHistoryKey(trainerId) {
  return `trainer-arena:correction-history:${String(trainerId ?? '')}`
}
