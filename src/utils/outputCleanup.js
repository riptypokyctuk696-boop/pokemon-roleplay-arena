import { applyPresetRegex, parseRegexLiteral } from './presetImport.js'
import { stripActionChoiceBlocks } from './actionChoices.js'

// 显示和保存前清理 AI 回复。Tawa、AvarsiSkull 等预设可能依次输出推理、标题、<content> 正文、剧情推进、日程、剧场与弹幕。第 43 次更新起，若存在 <content>，只取其内部正文，以免外层推理和后处理内容泄露到界面。

/** 提取 <content>...</content> 的内容。 */
function extractContent(text) {
  const re = /<content>\s*([\s\S]*?)\s*<\/content>/gi
  const parts = []
  let m
  while ((m = re.exec(text)) !== null) parts.push(m[1])
  if (parts.length) return parts.join('\n\n')
  // 流式输出中断时，从未闭合的 <content> 之后取到首个后处理区块。
  const openMatch = text.match(/<content>/i)
  if (openMatch) {
    let rest = text.slice(text.search(/<content>/i) + openMatch[0].length)
    // 在后处理区块的起始标签处截断，标签名允许字母、下划线和空格。
    rest = rest.split(/<(?:\/?\s*)?(?:Thúc đẩy|thinking|Technical_Footer|danmu|disclaimer|schedule|theater|recap|parallel|actions?|action_choices?|actionchoices|player_actions?|status|Hậu Trường|Bảng)/i)[0]
    return rest
  }
  return null // 没有正文标签
}

function extractStoryScene(text) {
  const parts = []
  const re = /<(?:story_scene|main_text|正文)\b[^>]*>\s*([\s\S]*?)\s*<\/(?:story_scene|main_text|正文)\s*>/gi
  let match
  while ((match = re.exec(text)) !== null) if (match[1].trim()) parts.push(match[1].trim())
  return parts.length ? parts.join('\n\n') : null
}

// 普通预设或无预设时可能没有 <content>，仅去除已知的推理和后处理区块。
const STRIP_BLOCKS = [
  /<thinking>[\s\S]*?<\/thinking>/gi,
  /<Thúc đẩy đồng nhân>[\s\S]*?<\/Thúc đẩy đồng nhân>/gi,
  /<Technical_Footer>[\s\S]*?<\/Technical_Footer>/gi,
  /<danmu>[\s\S]*?<\/danmu>/gi,
  /<disclaimer>[\s\S]*?<\/disclaimer>/gi,
  /<parallel_world>[\s\S]*?<\/parallel_world>/gi,
  /<recap>[\s\S]*?<\/recap>/gi,
  /<meow_FM\b[^>]*>[\s\S]*?<\/meow_FM>/gi,
  /<Bảng trạng thái nhân vật\b[^>]*>[\s\S]*?<\/Bảng trạng thái nhân vật>/gi,
  /<(?:character_status|status_panel|calendar_widget|author_note|profile|tableThink|tableEdit|hc)\b[^>]*>[\s\S]*?<\/(?:character_status|status_panel|calendar_widget|author_note|profile|tableThink|tableEdit|hc)>/gi,
  /<theater>[\s\S]*?<\/theater>/gi,
  /<schedule[^>]*>[\s\S]*?<\/schedule[^>]*>/gi,
]

const DEFAULT_SCRIPTS = [
  {
    findRegexRaw:
      '/(?:<thinking>\\s*\\[(?:metacognition|love_qkll)\\]|<thinking>|\\[(?:metacognition|love_qkll)\\])\\s*([\\s\\S]*?)<\\/thinking>/gi',
    replaceString: '',
  },
]


// 第 147 次更新。部分代理或模型把预填的 <thinking> 当作已有内容，仅返回续写，甚至会漏掉结束标签和 <content>。须同时出现明显规划特征时才按发布分界提取正文，避免误删普通叙述。
const NAKED_COT_STAGE_RE = /^\s*(?:(?:GIAI\s*ĐOẠN|STAGE|阶段)\s*[0-9]+|STEP\.[0-9]+|\[[0-9]+(?:\.[0-9A-Za-z]+)?\s*[—-])/iu
const NAKED_COT_SPEAKER_RE = /^\s*(?:AvarsiSkull|Tawa)\s*:/iu
const NAKED_COT_BULLET_RE = /^\s*(?:[·•+*-]|\d+[.)])\s*(?:STEP|Kích hoạt|Kiểm tra|TÌM KIẾM|PHÁN QUYẾT|Triệu hồi|Neo giữ|Định vị|Suy diễn|Nhân vật|Thực thi|Lượt|Thời gian|Vị trí|Khoảng cách|Góc nhìn|Đánh giá|Điểm neo|Tín hiệu|Không áp dụng|Cần|BẮT BUỘC)/iu
const NAKED_COT_PUBLISH_RE = /^\s*(?:\[BẮT BUỘC\]\s*)?(?:Xuất\s+thẻ\s+HTML\s+ẩn|BẮT\s*ĐẦU\s+CHÍNH\s*VĂN|CHÍNH\s*VĂN|FINAL\s+(?:ANSWER|PROSE|OUTPUT)|START\s+(?:CONTENT|PROSE)|开始正文|正文开始)\s*[:：]?\s*$/iu

function isNakedCotScaffoldLine(line) {
  const value = String(line ?? '').trim()
  if (!value) return false
  return NAKED_COT_STAGE_RE.test(value)
    || NAKED_COT_SPEAKER_RE.test(value)
    || NAKED_COT_BULLET_RE.test(value)
    || /^\s*\[(?:LỆNH|THEME|TEXT_STYLE|CHECK|EDITOR|KHÓA|BANNED|THỰC THI|PIPELINE)/iu.test(value)
}

function splitNakedThinkingScaffold(text) {
  const source = String(text ?? '')
  if (!source.trim()) return null
  // 外层标签完整时，优先使用上面的标准处理流程。
  if (/<(?:thinking|suy_ngh[ĩi]|content|story_scene|main_text|正文)\b/i.test(source)) return null

  const lines = source.split(/\r?\n/)
  const inspect = lines.slice(0, Math.min(lines.length, 260))
  let stageHits = 0
  let speakerHits = 0
  let scaffoldHits = 0
  for (const line of inspect) {
    if (NAKED_COT_STAGE_RE.test(line)) stageHits += 1
    if (NAKED_COT_SPEAKER_RE.test(line)) speakerHits += 1
    if (isNakedCotScaffoldLine(line)) scaffoldHits += 1
  }
  // 必须有多项特征同时出现，避免误删含 stage 或 step 的正文。
  if (scaffoldHits < 7 || stageHits < 2 || speakerHits < 2) return null

  let boundary = inspect.findIndex((line) => NAKED_COT_PUBLISH_RE.test(line))
  if (boundary < 0) {
    // 类似预设缺少输出标签指令时，从第 7 阶段之后寻找第一个不再像检查清单的长段落。
    let finalStage = -1
    for (let i = 0; i < inspect.length; i++) {
      if (/(?:GIAI\s*ĐOẠN|STAGE|阶段)\s*7|Kết\s*thúc\s*CoT|Đóng\s*Gói\s*Tư\s*Duy/iu.test(inspect[i])) finalStage = i
    }
    if (finalStage >= 0) {
      for (let i = finalStage + 1; i < inspect.length; i++) {
        const value = inspect[i].trim()
        if (!value || isNakedCotScaffoldLine(value)) continue
        if (/^\s*(?:\[|<|```|AvarsiSkull:|Tawa:)/iu.test(value)) continue
        if (value.length >= 120 && /[.!?…]/u.test(value)) {
          boundary = i - 1
          break
        }
      }
    }
  }
  if (boundary < 0) return null

  let storyStart = boundary + 1
  while (storyStart < lines.length && !lines[storyStart].trim()) storyStart += 1
  if (storyStart >= lines.length) return null
  const story = lines.slice(storyStart).join('\n').trim()
  const thinking = lines.slice(0, storyStart).join('\n').trim()
  if (story.length < 80 || !thinking) return null
  return { thinking, story }
}

// 双语翻译流程（第 45 次更新）。旧预设可能先在 <jp> 中写日文草稿，再在 <vn> 中给出越南语译文，用 HTML 注释控制循环。只显示译文。
function resolveDualLanguage(text) {
  // 第一步，移除所有 HTML 注释，包括因流式中断而未闭合的注释。
  let out = text.replace(/<!--[\s\S]*?-->/g, '').replace(/<!--[\s\S]*$/g, '')
  if (!/<vn>/i.test(out) && !/<jp>/i.test(out)) return out

  // 第二步，有 <vn> 时只取其中内容。最后一段未闭合时，截到下一个 <jp> 前或字符串末尾。
  if (/<vn>/i.test(out)) {
    const parts = []
    const re = /<vn>([\s\S]*?)(?:<\/vn>|(?=<jp>)|$)/gi
    let m
    while ((m = re.exec(out)) !== null) {
      const seg = m[1].trim()
      if (seg) parts.push(seg)
    }
    if (parts.length) return parts.join('\n\n')
  }

  // 第三步，若只有 <jp>，说明译文尚未完成。移除日文草稿，保留其他正文。
  out = out.replace(/<jp>[\s\S]*?<\/jp>/gi, '').replace(/<jp>[\s\S]*$/gi, '')
  return out
}

// 第 47 次更新。缺失或损坏的 <thinking>、<content> 标签可能让推理阶段和 [ChapterInfo] 标题直接出现在开头。清理到 ChapterInfo 行尾之前，先把误放在前面的 [[MONEY]] 等状态标签移到末尾，避免丢失金钱或事实记录。
const CHAPTERINFO_LINE_RE = /^[ \t]*\[ChapterInfo[^\]\n]*\][ \t]*$/im
const STATE_TAG_RE = /\[\[\s*(?:MONEY|REL|BODY|SHOP|LOOT|POKECENTER|NPC|FACT|POKEMON|EVOLVE|EVOLUTION|LEVEL|LV|FRIEND|FRIENDSHIP|ITEM|EQUIP|UNEQUIP|TRAIN|HUNGER|DATE|MOVE|BADGE|QUEST|REP|WANTED|RIBBON|MARK|LEGENDARY_ACCESS|BATTLE)[^\]]*\]\]/gi

function stripPresetScaffold(text) {
  let out = text
  const m = out.match(CHAPTERINFO_LINE_RE)
  if (m) {
    const cutEnd = out.indexOf(m[0]) + m[0].length
    const head = out.slice(0, cutEnd)
    const salvaged = head.match(STATE_TAG_RE) ?? []
    out = out.slice(cutEnd)
    if (salvaged.length) out = `${out}\n\n${salvaged.join('\n')}`
  }
  return out
    // 移除残留的 [ChapterInfo] 和 [Metadata] 行，包括正文中间的标头。位置检测使用原始回复，不受显示清理影响。
    .replace(/^[ \t]*\[(?:ChapterInfo|Metadata)[^\]\n]*\][ \t]*$/gim, '')
    .replace(/\[(?:ChapterInfo|Metadata)\|[^\]\n]*\]/gi, '')
    // 去除单独成行的 [7.X — ...]、[3.2 — ...] 等推理阶段标题。
    .replace(/^[ \t]*\[\d+(?:\.[\wXx]+)?\s*—[^\]\n]*\][ \t]*$/gim, '')
}

export function cleanAiOutput(text, customScripts) {
  if (!text) return text

  // 按预设的适用范围和深度运行正则。如果有文字的回复被错误清空，则保留原文。
  const regexProcessed = applyPresetRegex(text, customScripts, {
    phase: 'display', role: 'assistant', depth: 0,
  })
  const originalHasProseBlock = /<(?:content|story_scene|main_text|正文)\b/i.test(text)
  const regexKeptProseBlock = /<(?:content|story_scene|main_text|正文)\b/i.test(regexProcessed)
  const suspiciousLoss = regexProcessed.trim().length < Math.min(240, text.trim().length * 0.18)
    && originalHasProseBlock && !regexKeptProseBlock
  const working = regexProcessed.trim() && !suspiciousLoss ? regexProcessed : text
  const extracted = extractContent(working) ?? extractStoryScene(working)
  const nakedSplit = extracted === null ? splitNakedThinkingScaffold(working) : null
  let cleaned
  if (extracted !== null) {
    // 有 <content> 时取其内部正文，再清理误嵌的弹幕等标签。
    cleaned = extracted
    // 第 45 次更新。两条路径都运行预设正则，确保正文内部的双语模板和循环注释也能清掉。
    for (const re of STRIP_BLOCKS) cleaned = cleaned.replace(re, '')
  } else {
    // 没有 <content> 但仍有推理框架时，从发布分界后提取正文。部分 Gemini 代理使用 Tawa 或 AvarsiSkull 预填时会出现这种情况。
    cleaned = nakedSplit?.story ?? working
    if (!(customScripts ?? []).some((script) => script.enabled)) {
      for (const s of DEFAULT_SCRIPTS) {
        const regex = parseRegexLiteral(s.findRegexRaw)
        if (!regex) continue
        try { cleaned = cleaned.replace(regex, s.replaceString ?? '') } catch { /** 忽略错误 */ }
      }
    }
    for (const re of STRIP_BLOCKS) cleaned = cleaned.replace(re, '')
  }

  // 行动选项供界面使用，调用前从原始回复单独提取，此处移除预设残留格式。
  cleaned = stripActionChoiceBlocks(cleaned)

  // 第 45 次更新。处理 jp、vn 双语标签和 HTML 控制注释。
  cleaned = resolveDualLanguage(cleaned)
  // 第 47 次更新。清理漏入正文的推理框架、ChapterInfo 和 Metadata。
  cleaned = stripPresetScaffold(cleaned)

  // 移除插入词中的 <safe> 标签，直接拼接两侧文字。
  cleaned = cleaned.replace(/<\/?safe>/gi, '')
  // 清理已知区块残留的孤立标签和未配对标签。
  cleaned = cleaned
    // 移除预设导致的玩家输入回显。
    .replace(/<(?:user_input|interactive_input)\b[^>]*>[\s\S]*?<\/(?:user_input|interactive_input)\s*>/gi, '')
    .replace(/<\/?(?:content|thinking|Technical_Footer|danmu|disclaimer|parallel_world|recap|theater|jp|vn|story_scene|main_text|正文|user_input|interactive_input)>/gi, '')
    .replace(/<\/?\s*Thúc đẩy đồng nhân\s*>/gi, '')

  return cleaned.replace(/\n{3,}/g, '\n\n').trim()
}

export function extractStateTags(raw) {
  const nakedSplit = splitNakedThinkingScaffold(raw)
  const eligible = String(nakedSplit?.story ?? raw ?? '')
    .replace(/<(?:thinking|suy_nghĩ|suy_nghi|tableThink)\b[^>]*>[\s\S]*?<\/(?:thinking|suy_nghĩ|suy_nghi|tableThink)>/gi, '')
    .replace(/<(?:user_input|interactive_input)\b[^>]*>[\s\S]*?<\/(?:user_input|interactive_input)>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
  return eligible.match(STATE_TAG_RE) ?? []
}


// 第 48 次更新。从原始回复提取推理内容，供每条消息的变量更新面板查看。
export function extractThinking(raw) {
  if (!raw) return ''
  const parts = []
  for (const re of [/<thinking>([\s\S]*?)<\/thinking>/gi, /<suy_ngh[ĩi]>([\s\S]*?)<\/suy_ngh[ĩi]>/gi]) {
    let m
    while ((m = re.exec(raw)) !== null) {
      const seg = m[1].trim()
      if (seg) parts.push(seg)
    }
  }
  if (parts.length) return parts.join('\n\n---\n\n')
  // 有 <content> 但没有推理标签时，前置内容视作后台推理，例如编辑审校段落。
  const ci = raw.search(/<content>/i)
  if (ci > 0) return raw.slice(0, ci).trim()
  // 第 147 次更新。即使代理丢失所有外层标签，也只在调试面板保留推理框架，不能混入正文。
  return splitNakedThinkingScaffold(raw)?.thinking ?? ''
}

// 预设私有变量只用于显示。真实存档必须经 [[...]] 协议和校验器更新。
export function extractPresetUiVariables(raw) {
  if (!raw) return []
  const results = []
  const seen = new Set()
  const blocked = new Set([
    'content', 'thinking', 'story_scene', 'main_text', 'user_input', 'interactive_input',
    'jp', 'vn', 'safe', 'details', 'summary', 'style', 'script',
  ])
  const push = (key, value, group = '预设') => {
    const cleanKey = String(key ?? '').replace(/[_-]+/g, ' ').trim()
    const cleanValue = String(value ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
    if (!cleanKey || !cleanValue || cleanValue.length > 300 || blocked.has(cleanKey.toLowerCase())) return
    const token = `${cleanKey.toLowerCase()}|${cleanValue}`
    if (seen.has(token)) return
    seen.add(token)
    results.push({ key: cleanKey, value: cleanValue, group })
  }

  // 匹配 Tawa、Mie、Minh Nguyệt 和 Ako 常见的 XML 叶节点。
  const leaf = /<([\p{L}][\p{L}\p{N}_-]{1,50})\b[^>]*>\s*([^<>\r\n]{1,300})\s*<\/\1\s*>/gu
  let match
  while ((match = leaf.exec(raw)) !== null && results.length < 80) push(match[1], match[2], 'XML 预设')

  // 紧凑状态格式为方括号内用竖线分隔名称、值和备注，排除应用的元数据和状态标签。
  const pipeLine = /^\s*\[([^\]\n|]{1,60})\|([^\]\n]{1,300})\]\s*$/gm
  while ((match = pipeLine.exec(raw)) !== null && results.length < 80) {
    if (/^(?:ChapterInfo|Metadata|MONEY|REL|BODY|SHOP|LOOT|POKEMON|ITEM|FACT|MOVE|QUEST|BADGE)$/i.test(match[1].trim())) continue
    push(match[1], match[2].split('|').join(' · '), '预设面板')
  }
  return results
}

// 在等待玩家操作处截断正文（第 66 次更新）。模型可能在中间插入 [[BATTLE]] 后继续虚构胜负、逃跑方和战后剧情，与真实结果冲突。对战或购物开始前，丢弃标记后的所有续写。
const BATTLE_MARK = '[[BATTLE]]'

export function truncateAfterInteractiveMarker(text) {
  if (!text) return text
  const i = text.indexOf(BATTLE_MARK)
  if (i === -1) return text
  // 保留引入段落和标记本身，丢弃其后的续写。
  return text.slice(0, i + BATTLE_MARK.length).trimEnd()
}

// 只检查第一个标记之前的分句。禁止将猜测的结果传入状态解析、历史档案或记忆索引。
const CONDITIONAL = /如果|要是|若是?|假如|万一|一旦|只要|倘若|(?:输|赢)了的话|\b(?:if|unless|suppose|should you|nếu|giả sử)\b/iu
const READY = /应战|迎战|接受.{0,8}挑战|双方.{0,8}(?:就位|确认|准备|同意|站定)|派出|放出|出战|对峙|战斗姿态|准备战斗|野生.{1,30}(?:出现|现身|拦住)|wild .{1,30}appeared|sent out|send out|accept(?:s|ed)? .{0,12}challenge|squared off|tung ra|ra sân|nhận lời|chấp nhận|sẵn sàng/iu
const FINISHED = /获胜|胜出|胜利|赢了|赢得|赢下|取胜|落败|败北|胜者|赢家|战败|输掉|输了|打败|击败|认输|投降|失去(?:了)?战斗能力|倒下|倒地|(?:战斗|对战|比赛).{0,6}(?:结束|落幕|分出胜负)|(?:对手|对方).{0,8}(?:离开|逃走|退场)|\b(?:won|lost|defeated|victory|fainted|surrendered|gave up|battle (?:was )?(?:over|ended))\b|chiến thắng|đã thắng|đã thua|nhận thua|đầu hàng|gục ngã|mất khả năng chiến đấu|trận đấu kết thúc/iu
const ACTION = /使出|用出|释放了|用.{0,8}(?:攻击|打中|轰中)|使用(?!了?(?:道具|物品|药水|伤药|精灵球))|施展|发动.{0,6}(?:攻击|招式)|发起攻击|喷出|击中|命中|反击|闪避|扑向|冲向|十万伏特|电光一闪|喷射火焰|暗影球|\b(?:used|uses|attacks?|attacked|dodged|hit|struck|countered)\b|sử dụng|dùng chiêu|tung chiêu|tấn công|đánh trúng/iu

export function battleOpening(text) {
  const [body] = text.split(BATTLE_MARK)
  let safeEnd = 0
  for (const match of body.matchAll(/[^。！？!?，,；;\n.]+[。！？!?，,；;\n.]*/gu)) {
    const clause = match[0]
    if (CONDITIONAL.test(clause)) continue
    if (FINISHED.test(clause) || ACTION.test(clause)) {
      if (!safeEnd) return null
      return body.slice(0, safeEnd).trimEnd().replace(/[，,]$/, '') + '\n\n' + BATTLE_MARK
    }
    if (READY.test(clause)) safeEnd = match.index + clause.length
  }
  return truncateAfterInteractiveMarker(text)
}

export async function validateBattleDraft(text, regenerate) {
  if (!text.includes(BATTLE_MARK)) return text
  const opening = battleOpening(text)
  if (opening && opening.split(BATTLE_MARK)[0].trim()) return opening
  const revised = await regenerate()
  const safe = revised?.includes(BATTLE_MARK) && battleOpening(revised)
  if (!safe || !READY.test(safe.split(BATTLE_MARK)[0])) {
    throw new Error('无法确认战斗开场，请重试。')
  }
  return safe
}

export function normalizeMarker(body, raw) {
  const normalized = body.replace(/\[\[\s*battle\s*\]\]/gi, BATTLE_MARK)
  return !normalized.includes(BATTLE_MARK) && extractStateTags(raw).some(t => /^\[\[\s*battle\s*\]\]$/i.test(t))
    ? normalized + '\n' + BATTLE_MARK : normalized
}
