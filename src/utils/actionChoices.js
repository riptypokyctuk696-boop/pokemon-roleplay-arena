// 行动选项（第 100 次更新）。只接受玩家能实际执行的行动。SillyTavern 预设也用 <selection> 或 <choice> 编排文风、剧情走向和段落，因此先限定标签，再用语义检查排除视角说明、状态标签等内容。

const ACTION_LABELS = Object.freeze({
  vi: ['Thận trọng', 'Chủ động', 'Kết nối', 'Sáng tạo'],
  en: ['Cautious', 'Proactive', 'Connect', 'Creative'],
  zh: ['谨慎', '主动', '互动', '创意'],
})

const ACTION_LANGUAGE_NAMES = Object.freeze({
  vi: '越南语',
  en: '英语',
  zh: '简体中文',
})

function normalizeActionLanguage(language = 'zh') {
  return ACTION_LABELS[language] ? language : 'zh'
}

export function actionChoiceLabel(index, language = 'zh') {
  const lang = normalizeActionLanguage(language)
  return ACTION_LABELS[lang][index] ?? `${String.fromCharCode(65 + index)}`
}

export function buildActionChoicesInstruction(language = 'zh') {
  const lang = normalizeActionLanguage(language)
  const labels = ACTION_LABELS[lang]
  const languageName = ACTION_LANGUAGE_NAMES[lang]
  return `玩家行动选项与界面语言
- 正文之后只输出一个 <actions>...</actions> 区块。若本回合停在 [[BATTLE]]，或正在等待购物、治疗或 PC 操作，则省略该区块。
- 行动选项的输出语言为${languageName}。该语言由界面设置决定，仅在 <actions> 内优先于剧情及预设的语言要求。若正文语言不同，不能照搬正文语言。
- 恰好生成 4 个选项。每项都应符合当前场景和玩家人设，写成玩家下一步可直接发送的具体行动或台词。
- 四个选项各有侧重。A 谨慎观察，B 主动推进剧情，C 与 NPC 或宝可梦互动，D 在合乎情理的前提下尝试有创意、冒险或幽默的做法。
- 不得使用角色尚未知晓的信息，不得替 NPC 决定反应或结果。不要提前宣告成功，不要虚构玩家没有的物品、宝可梦或能力。
- 每项简短写 1 至 2 句，不得包含提示词规则、写作指引、视角说明、状态标签、元数据或剧情规划。
- 标签由界面语言确定，必须原样使用下列标签，不得改成正文语言。
严格按以下格式输出
<actions>
[A|${labels[0]}] ...
[B|${labels[1]}] ...
[C|${labels[2]}] ...
[D|${labels[3]}] ...
</actions>
<actions> 仅供界面使用，正文中不得提及这些规则。`
}

const DEFAULT_LABELS = ACTION_LABELS.zh
const REQUIRED_CHOICES = 4
const TRUSTED_ACTION_TAG = /<(actions?|action_choices?|actionchoices|player_actions?)\b[^>]*>([\s\S]*?)<\/\1\s*>/gi
const LEGACY_GENERIC_TAG = /<(choices?|selection)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi

function decodeEntities(text) {
  return String(text ?? '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
}

function cleanText(text) {
  return decodeEntities(text)
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<!--([\s\S]*?)-->/g, '')
    .replace(/<[^>]+>/g, '')
    // 防止点击建议时把状态控制标签带回输入框。
    .replace(/\[\[[^\]\n]+\]\]/g, '')
    .replace(/^\s*[-–—•]\s*/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function fold(text) {
  return cleanText(text)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/đ/g, 'd')
}

function normalizeLabel(_label, index, language = 'zh') {
  // 第 134 次更新。四个类别标签属于界面，始终按界面语言显示，忽略模型或预设在 [A|...] 中生成的原标签。
  return actionChoiceLabel(index, language)
}

function splitLabelAndText(body, index, language = 'zh') {
  let text = cleanText(body)
  if (!text) return null

  // 有的预设按“正常推进剧情 - 具体行动”输出。只在前缀较短时拆分标签，以免误切句中的连字符。
  const dash = text.match(/^([^\n]{2,42}?)\s+[\-–—:]\s+(.{6,})$/)
  const labels = ACTION_LABELS[language] ?? DEFAULT_LABELS
  let label = labels[index]
  if (dash) {
    label = dash[1]
    text = dash[2]
  }

  text = text
    .replace(/^(?:nội dung\s+tùy\s*chọn|tùy\s*chọn\s*(?:hành\s*động)?\s*[:：])\s*/i, '')
    .trim()

  if (text.length < 6) return null
  if (text.length > 420) text = `${text.slice(0, 417).trimEnd()}…`
  return { label: normalizeLabel(label, index, language), text }
}

/** 只拦截明确的提示词或写作框架。保留“不”等常用词，允许“不急着回答，先观察……”之类的行动。 */
export function isActionChoiceMetaScaffold(value) {
  const text = fold(value)
  if (!text) return true
  const metaPatterns = [
    /\btag trang thai\b/, /\bstate tags?\b/, /\bdinh huong cau chuyen\b/,
    /\bstory direction\b/, /\bphan doan\b/, /\bgoc nhin\b/, /\bpoint of view\b/,
    /\bvan phong\b/, /\bnhac nen\b/, /\bnhip ke\b/, /\bchinh van\b/,
    /\bprompt\b/, /\bsystem message\b/, /\bmetadata\b/, /\btemperature\b/,
    /\bmax tokens?\b/, /\bdinh dang dau ra\b/, /\bquy tac cap nhat\b/,
    /\bquy tac viet\b/, /\bkhong dung tu\b/, /\bkhong nhac toi quy tac\b/,
    /\btao (?:dung )?4 lua chon\b/, /\blua chon hanh dong cho nguoi choi\b/,
    /\bdo sau\b.*\bpreset\b/, /\bregex\b.*\bpreset\b/,
  ]
  return metaPatterns.some((pattern) => pattern.test(text))
}

export function isUsableActionChoice(choice) {
  if (!choice?.text || isActionChoiceMetaScaffold(choice.text)) return false
  const text = cleanText(choice.text)
  if (text.length < 6 || text.length > 420) return false
  // 排除无法直接作为角色扮演输入的 JSON、XML 或提示词片段。
  if (/^\s*[<{][\s\S]*[>}]\s*$/.test(text)) return false
  if (/^\s*(?:system|assistant|user)\s*:/i.test(text)) return false
  return true
}

function parseBlock(block, language = 'zh') {
  const normalized = String(block ?? '')
    .replace(/<br\s*\/?\s*>/gi, '\n')
    .replace(/<\/p>|<\/li>/gi, '\n')
    .replace(/<p[^>]*>|<li[^>]*>/gi, '')

  const lines = normalized.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const parsed = []

  for (const line of lines) {
    let match = line.match(/^\[\s*(?:tùy\s*chọn\s*)?(\d+|[A-D])\s*(?:[·|]\s*([^\]]+))?\]\s*(.+)$/i)
    if (match) {
      const item = splitLabelAndText(match[3], parsed.length, language)
      if (item) parsed.push({ ...item, label: normalizeLabel(match[2] || item.label, parsed.length, language) })
      continue
    }

    match = line.match(/^\[\s*([A-D])\s*\|\s*([^\]]+)\]\s*(.+)$/i)
    if (match) {
      const item = splitLabelAndText(match[3], parsed.length, language)
      if (item) parsed.push({ ...item, label: normalizeLabel(match[2], parsed.length, language) })
      continue
    }

    match = line.match(/^(?:tùy\s*chọn\s*)?(\d+|[A-D])\s*[.)、:：-]\s*(.+)$/i)
    if (match) {
      const item = splitLabelAndText(match[2], parsed.length, language)
      if (item) parsed.push(item)
      continue
    }

    // 只在已确认的行动区块内接受 Markdown 列表。
    match = line.match(/^[-–—•]\s+(.+)$/)
    if (match) {
      const item = splitLabelAndText(match[1], parsed.length, language)
      if (item) parsed.push(item)
    }
  }

  return parsed
}

function hasExplicitActionMarkers(block) {
  const text = String(block ?? '')
  const matches = text.match(/^\s*\[\s*[A-D]\s*\|[^\]]+\]/gim) ?? []
  return matches.length >= 3
}

function collectBlocks(raw) {
  const text = String(raw ?? '')
  const blocks = []
  let match

  TRUSTED_ACTION_TAG.lastIndex = 0
  while ((match = TRUSTED_ACTION_TAG.exec(text)) !== null) blocks.push(match[2])

  // Ako 和 Tawa 有时用带明确摘要的 <details> 包裹行动选项。
  const details = /<details\b[^>]*>\s*<summary\b[^>]*>[^<]*(?:tùy\s*chọn\s*hành\s*động|lựa\s*chọn\s*hành\s*động|action choices?)[^<]*<\/summary>([\s\S]*?)<\/details>/gi
  while ((match = details.exec(text)) !== null) blocks.push(match[1])

  // 兼容旧预设。仅接受有明确行动类型或 [A|标签] 标记的 <selection> 和 <choice>。
  LEGACY_GENERIC_TAG.lastIndex = 0
  while ((match = LEGACY_GENERIC_TAG.exec(text)) !== null) {
    const attrs = String(match[2] ?? '')
    const body = match[3]
    if (/\b(?:type|kind|role)\s*=\s*["']?(?:action|actions|player-action)/i.test(attrs)
      || hasExplicitActionMarkers(body)) blocks.push(body)
  }

  // 模型漏掉外层标签时，只接受连续的 [A|...]、[B|...] 等标记。普通字母或数字列表可能只是预设模板。
  if (!blocks.length) {
    const loose = text.match(/(?:^|\n)\s*\[\s*A\s*\|[^\]]+\][^\n]*(?:\n\s*\[\s*[B-D]\s*\|[^\]]+\][^\n]*){2,3}/i)
    if (loose) blocks.push(loose[0])
  }
  return blocks
}

function normalizeActionChoices(items, language = 'zh') {
  const seen = new Set()
  const out = []
  for (const item of items) {
    if (!isUsableActionChoice(item)) continue
    const key = item.text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push({
      id: String.fromCharCode(65 + out.length),
      label: normalizeLabel(item.label, out.length, language),
      text: cleanText(item.text),
    })
    if (out.length >= REQUIRED_CHOICES) break
  }
  // 零散的 1 至 3 条选项很可能是误读的预设模板。此时交给 RoleplayChat 通过专用 API 重新生成。
  return out.length === REQUIRED_CHOICES ? out : []
}


const VIETNAMESE_MARKS = /[ăâđêôơưáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ]/giu
const HAN_CHARACTERS = /[\u3400-\u9fff\uf900-\ufaff]/gu

function countMatches(text, regex) {
  return String(text ?? '').match(regex)?.length ?? 0
}

/** 用字符集和常用词检查模型生成的建议，无需远程翻译或语言识别。若与界面语言不符，RoleplayChat 可丢弃整组并让专用生成器重试。 */
export function actionChoicesMatchLanguage(choices, language = 'zh') {
  if (!Array.isArray(choices) || choices.length !== REQUIRED_CHOICES) return false
  const lang = normalizeActionLanguage(language)
  const text = choices.map((choice) => cleanText(choice?.text)).join(' ').trim()
  if (!text) return false

  const hanCount = countMatches(text, HAN_CHARACTERS)
  const viMarkCount = countMatches(text, VIETNAMESE_MARKS)
  const folded = ` ${fold(text)} `

  if (lang === 'zh') {
    // 即使保留拉丁字母专名，四条各一两句的中文建议也应含有足够的汉字。
    return hanCount >= 8
  }

  if (lang === 'en') {
    if (hanCount > 0 || viMarkCount > 0) return false
    const englishSignals = countMatches(folded, /\b(?:the|a|an|to|and|with|ask|look|watch|check|try|go|talk|tell|wait|approach|follow|investigate|use|move|stay|help|search|observe)\b/gi)
    return englishSignals >= 3
  }

  if (hanCount > 0) return false
  const vietnameseSignals = countMatches(folded, /\b(?:toi|minh|ban|cau|anh|chi|em|khong|mot|voi|va|de|cho|den|vao|ra|nhin|thu|hoi|noi|danh|choi|doi|tiep|quan sat|kiem tra)\b/gi)
  return viMarkCount >= 2 || vietnameseSignals >= 4
}

export function extractActionChoices(raw, language = 'zh') {
  if (!raw) return []
  return normalizeActionChoices(collectBlocks(raw).flatMap((block) => parseBlock(block, language)), language)
}

function legacyBlockIsRealAction(body, attrs = '') {
  if (!(/\b(?:type|kind|role)\s*=\s*["']?(?:action|actions|player-action)/i.test(attrs)
    || hasExplicitActionMarkers(body))) return false
  return normalizeActionChoices(parseBlock(body)).length === REQUIRED_CHOICES
}

function legacyBlockIsMetaScaffold(body) {
  const parsed = parseBlock(body)
  if (parsed.length >= 2) {
    const metaCount = parsed.filter((item) => isActionChoiceMetaScaffold(item.text)).length
    if (metaCount >= Math.ceil(parsed.length * 0.6)) return true
  }
  return isActionChoiceMetaScaffold(body)
}

/** 从显示文本移除行动选项，保留其他预设内容。 */
export function stripActionChoiceBlocks(text) {
  if (!text) return text
  let output = String(text)
    .replace(/<(actions?|action_choices?|actionchoices|player_actions?)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<details\b[^>]*>\s*<summary\b[^>]*>[^<]*(?:tùy\s*chọn\s*hành\s*động|lựa\s*chọn\s*hành\s*động|action choices?)[^<]*<\/summary>[\s\S]*?<\/details>/gi, '')

  // 通用标签 <selection> 和 <choice> 也可能用于预设。只清理通过严格检查的行动或已识别的提示模板。
  output = output.replace(/<(choices?|selection)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi, (whole, _tag, attrs, body) => (
    legacyBlockIsRealAction(body, attrs) || legacyBlockIsMetaScaffold(body) ? '' : whole
  ))

  // 没有外层标签时，必须完整解析出四个行动才移除。
  const looseTail = output.match(/(?:^|\n)\s*\[\s*A\s*\|[^\]]+\][^\n]*(?:\n\s*\[\s*[B-D]\s*\|[^\]]+\][^\n]*){3}\s*$/i)
  if (looseTail && normalizeActionChoices(parseBlock(looseTail[0])).length === REQUIRED_CHOICES) {
    output = output.slice(0, looseTail.index).trimEnd()
  }
  return output
}
