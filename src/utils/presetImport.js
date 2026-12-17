// 读取 SillyTavern 的聊天补全 JSON 预设，供主 API 生成正文。prompts 保存提示区块，prompt_order 决定角色实际使用的顺序和开关，另有 temperature、top_p、openai_max_tokens 等生成参数。|八个固定标记 worldInfoBefore、charDescription、personaDescription、charPersonality、scenario、worldInfoAfter、dialogueExamples 和 chatHistory 用于填入设定、角色卡、对话示例及历史。|多阶段推理预设可能先消耗大量词元才输出几千字正文。只拦截明显异常的数值，允许 100000 等较大的上限。
const MAX_SAFE_TOKENS = 200000

function choosePromptOrderGroup(data) {
  const groups = Array.isArray(data.prompt_order) ? data.prompt_order.filter((g) => Array.isArray(g?.order)) : []
  if (!groups.length) return null

  // SillyTavern 的 character_id 100001 通常包含完整提示顺序，100000 常只有默认系统标记。不能只取第一项，否则可能遗漏中日文预设的大部分自定义区块。
  return groups.find((g) => Number(g.character_id) === 100001)
    ?? groups.find((g) => Number(g.character_id) === 100000)
    ?? groups.reduce((best, group) => ((group.order?.length ?? 0) > (best.order?.length ?? 0) ? group : best), groups[0])
}

function normalizeOrder(data) {
  const byId = new Map(data.prompts.map((p) => [p.identifier, p]))
  const orderGroup = choosePromptOrderGroup(data)
  const orderEntry = orderGroup?.order

  const sequence = orderEntry
    ? orderEntry.map((o) => ({ identifier: o.identifier, enabled: o.enabled }))
    : data.prompts.map((p) => ({ identifier: p.identifier, enabled: p.enabled }))

  return sequence
    .map(({ identifier, enabled }) => {
      const block = byId.get(identifier)
      if (!block) return null
      const role = ['system', 'user', 'assistant'].includes(block.role) ? block.role : 'system'
      return {
        identifier,
        name: block.name || identifier,
        marker: Boolean(block.marker),
        content: block.content || '',
        // 开关以 prompt_order 为准。自定义区块即使已启用，prompts[].enabled 仍可能为 false，因此不能将二者相与。
        enabled: enabled !== false,
        role,
        injectionPosition: Number.isFinite(Number(block.injection_position)) ? Number(block.injection_position) : null,
        injectionDepth: Number.isFinite(Number(block.injection_depth)) ? Number(block.injection_depth) : null,
        forbidOverrides: Boolean(block.forbid_overrides),
      }
    })
    .filter(Boolean)
}

// 将 JS 正则字面量字符串 /pattern/flags 解析为 RegExp，失败时返回 null，避免应用崩溃。
export function parseRegexLiteral(str) {
  if (typeof str !== 'string' || !str.trim()) return null
  const source = str.trim()
  let pattern = source
  let flags = 'g'
  // 兼容 /.../gi 和直接书写的正则字符串。许多中文和越南语预设使用后一种格式。
  if (source.startsWith('/')) {
    const lastSlash = source.lastIndexOf('/')
    if (lastSlash <= 0) return null
    pattern = source.slice(1, lastSlash)
    flags = source.slice(lastSlash + 1).trim()
  }
  flags = [...new Set(`${flags}g`.split('').filter((flag) => 'dgimsuvy'.includes(flag)))].join('')
  try {
    return new RegExp(pattern, flags)
  } catch {
    return null
  }
}

// 预设可在 SPresetSettings 的 JSON 中嵌入 RegexBinding.regexes，直接对模型输出进行查找替换。读取后可在设置中逐个切换脚本。
function extractRegexScripts(data) {
  const candidates = []
  if (Array.isArray(data.extensions?.regex_scripts)) candidates.push(...data.extensions.regex_scripts)
  const settingsBlock = data.prompts.find((p) => p.identifier === 'SPresetSettings')
  if (settingsBlock?.content) {
    try {
      const inner = JSON.parse(settingsBlock.content)
      if (Array.isArray(inner?.RegexBinding?.regexes)) candidates.push(...inner.RegexBinding.regexes)
    } catch {
      // 附加设置的 JSON 损坏时，预设的其他部分仍可用。
    }
  }
  const seen = new Set()
  return candidates
    .map((r) => {
      const regex = parseRegexLiteral(r.findRegex)
      if (!regex) return null
      const dedupeKey = r.id ? `id:${r.id}` : `${r.scriptName ?? ''}|${r.findRegex}|${r.replaceString ?? ''}`
      if (seen.has(dedupeKey)) return null
      seen.add(dedupeKey)
      const replaceString = r.replaceString ?? ''
      // 美化脚本常插入大量 HTML 和 CSS。当前正文区域不直接渲染这些内容，因此默认关闭，保留在列表中供用户手动启用。
      const isDecorative = /<style|<div|<button|class="/i.test(replaceString)
      return {
        id: r.id || r.scriptName || `regex-${seen.size}`,
        scriptName: r.scriptName || r.id || `正则表达式 ${seen.size}`,
        findRegexRaw: r.findRegex,
        replaceString,
        placement: Array.isArray(r.placement) ? r.placement.map(Number).filter(Number.isFinite) : [2],
        minDepth: r.minDepth !== null && r.minDepth !== undefined && r.minDepth !== '' && Number.isFinite(Number(r.minDepth)) ? Number(r.minDepth) : null,
        maxDepth: r.maxDepth !== null && r.maxDepth !== undefined && r.maxDepth !== '' && Number.isFinite(Number(r.maxDepth)) ? Number(r.maxDepth) : null,
        markdownOnly: Boolean(r.markdownOnly),
        promptOnly: Boolean(r.promptOnly),
        isDecorative,
        enabled: !r.disabled && !isDecorative,
      }
    })
    .filter(Boolean)
}

function isInDepth(script, depth) {
  if (script.minDepth !== null && depth < script.minDepth) return false
  if (script.maxDepth !== null && depth > script.maxDepth) return false
  return true
}

/** 按 SillyTavern 范围应用正则。placement 1 表示用户，2 表示助手。 */
export function applyPresetRegex(text, scripts, { phase = 'display', role = 'assistant', depth = 0 } = {}) {
  let out = String(text ?? '')
  const placement = role === 'user' ? 1 : 2
  for (const script of scripts ?? []) {
    if (!script?.enabled || !isInDepth(script, depth)) continue
    const legacyScript = script.promptOnly === undefined && script.markdownOnly === undefined
      && script.placement === undefined && script.minDepth === undefined && script.maxDepth === undefined
    // 旧存档只保留输出正则，缺少生效范围。不可将这些正则用于提示词，以免删除输入。重新加载预设后可按完整元数据运行两个阶段。
    if (phase === 'prompt' && legacyScript) continue
    if (script.placement?.length && !script.placement.includes(placement)) continue
    // promptOnly 只改发给模型的副本，markdownOnly 只改屏幕显示的副本。两者都为 false 时可用于两个阶段。
    if (phase === 'display' && script.promptOnly && !script.markdownOnly) continue
    if (phase === 'prompt' && script.markdownOnly && !script.promptOnly) continue
    const regex = parseRegexLiteral(script.findRegexRaw)
    if (!regex) continue
    try { out = out.replace(regex, script.replaceString ?? '') } catch { /** 跳过无效的预设正则 */ }
  }
  return out
}

// 新指令和旧存档中的系统消息都不应套用玩家输入正则。
export function isSystemDirective(content) {
  const text = String(content ?? '')
  return text.startsWith('[系统') || text.startsWith('[Hệ thống')
}

/** 对历史消息应用正则，确保玩家最新输入不会丢失。 */
export function applyPresetRegexToMessages(messages, scripts) {
  const eligible = messages
    .map((message, index) => ({ message, index }))
    .filter(({ message }) =>
      (message?.role === 'user' || message?.role === 'assistant')
      && !isSystemDirective(message.content),
    )
  const depthByIndex = new Map(eligible.slice().reverse().map(({ index }, depth) => [index, depth]))
  return messages.map((message, index) => {
    if (!depthByIndex.has(index) || isSystemDirective(message.content)) return message
    const depth = depthByIndex.get(index)
    const original = String(message.content ?? '')
    let content = applyPresetRegex(original, scripts, { phase: 'prompt', role: message.role, depth })
    // 预设可缩短早期历史，但最新玩家输入必须保留。若清理正则把它删空，则按通用协议重新包裹。
    if (message.role === 'user' && depth === 0 && !content.trim() && original.trim()) {
      content = `<user_input>\n${original}\n</user_input>`
    }
    return { ...message, content }
  })
}

export async function importMainPreset(file) {
  const text = await file.text()
  let data
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('JSON 文件无效，解析失败。')
  }
  if (!Array.isArray(data.prompts)) {
    throw new Error('文件缺少 prompts 数组，不符合聊天补全预设格式。')
  }

  const blocks = normalizeOrder(data)

  const selectedOrderGroup = choosePromptOrderGroup(data)
  const meta = {
    temperature: typeof data.temperature === 'number' ? data.temperature : undefined,
    maxTokens:
      typeof data.openai_max_tokens === 'number'
        ? Math.min(data.openai_max_tokens, MAX_SAFE_TOKENS)
        : undefined,
    assistantPrefill: typeof data.assistant_prefill === 'string' ? data.assistant_prefill : '',
    promptOrderCharacterId: selectedOrderGroup?.character_id ?? null,
  }

  const regexScripts = extractRegexScripts(data)

  return { fileName: file.name, blocks, meta, regexScripts }
}

// 预设宏处理。支持 {{setvar::name::value}}、setglobalvar、{{getvar::name}} 和 {{trim}}，允许跨区块读写变量。暂不支持的 if、random、pick、add 等 STscript 命令保留原始双花括号形式。
export function resolveSetvarMacros(text) {
  const vars = {}
  // SillyTavern 支持 Unicode 变量名，中文预设中的汉字变量不能用只匹配 ASCII 的正则读取。
  const setterRegex = /\{\{(?:setvar|setglobalvar)::([^:{}\r\n]+?)::([\s\S]*?)\}\}/gu

  // ST 注释宏只供预设作者阅读，无需发送给模型。
  let withoutSetters = String(text ?? '').replace(/\{\{\/\/[\s\S]*?\}\}/gu, '')
  withoutSetters = withoutSetters.replace(setterRegex, (_match, name, value) => {
    vars[String(name).trim()] = value
    return ''
  })

  const getterRegex = /\{\{getvar::([^{}\r\n:]+?)\}\}/gu
  let resolved = withoutSetters
  // 迭代几次，处理变量值通过 {{getvar}} 引用其他变量的情况。
  for (let i = 0; i < 8; i++) {
    const next = resolved.replace(getterRegex, (_match, name) => vars[String(name).trim()] ?? '')
    if (next === resolved) break
    resolved = next
  }

  resolved = resolved.replace(/\{\{trim\}\}/gu, '')
  resolved = resolved.replace(/\n{3,}/g, '\n\n').trim()
  return resolved
}

/** 将预设区块转为聊天补全消息，并保留原始角色。 */
function replaceCommonMacros(text, dynamic) {
  return String(text ?? '')
    .replace(/\{\{lastUserMessage\}\}/gi, dynamic.lastUserMessage ?? '')
    .replace(/\{\{lastUsermessage\}\}/gi, dynamic.lastUserMessage ?? '')
    .replace(/\{\{user\}\}/gi, dynamic.user ?? dynamic.playerName ?? '')
    .replace(/\{\{char\}\}/gi, dynamic.char ?? dynamic.characterName ?? '')
}

const BLOCK_SENTINEL_PREFIX = '\u0000__PRESET_BLOCK_'
const BLOCK_SENTINEL_SUFFIX = '__\u0000'

/** 按照 prompt_order 渲染预设，保留每块的角色，避免把用户和助手自定义提示都强制当作系统消息。 */
export function buildPresetMessages(blocks, dynamic) {
  const markerMap = {
    worldInfoBefore: dynamic.worldInfoBefore ?? '',
    charDescription: dynamic.charDescription ?? '',
    personaDescription: dynamic.personaDescription ?? '',
    charPersonality: dynamic.charPersonality ?? '',
    scenario: dynamic.scenario ?? '',
    worldInfoAfter: dynamic.worldInfoAfter ?? '',
    dialogueExamples: dynamic.dialogueExamples ?? '',
  }

  const active = (blocks ?? []).filter((b) => b.enabled)
  const parts = active.map((block, index) => {
    const rawContent = block.identifier === 'chatHistory'
      ? ''
      : (block.marker ? markerMap[block.identifier] ?? '' : block.content)
    return `${BLOCK_SENTINEL_PREFIX}${index}${BLOCK_SENTINEL_SUFFIX}\n${replaceCommonMacros(rawContent, dynamic)}`
  })

  // 在整个预设范围内统一处理 setvar 和 getvar，允许后续区块引用前面声明的变量。
  const resolvedAll = resolveSetvarMacros(parts.join('\n'))
  const contentByIndex = new Map()
  const boundary = /\u0000__PRESET_BLOCK_(\d+)__\u0000/g
  const matches = [...resolvedAll.matchAll(boundary)]
  for (let i = 0; i < matches.length; i++) {
    const index = Number(matches[i][1])
    const from = matches[i].index + matches[i][0].length
    const to = i + 1 < matches.length ? matches[i + 1].index : resolvedAll.length
    contentByIndex.set(index, resolvedAll.slice(from, to).trim())
  }

  const beforeHistoryMessages = []
  const afterHistoryMessages = []
  let afterHistory = false

  active.forEach((block, index) => {
    if (block.identifier === 'chatHistory') {
      afterHistory = true
      return
    }
    const content = contentByIndex.get(index)?.trim() ?? ''
    if (!content) return
    const message = {
      role: ['system', 'user', 'assistant'].includes(block.role) ? block.role : 'system',
      content,
    }
    ;(afterHistory ? afterHistoryMessages : beforeHistoryMessages).push(message)
  })

  return { beforeHistoryMessages, afterHistoryMessages }
}

/** 为旧调用方与测试保留返回字符串的接口。 */
export function buildPresetPrompt(blocks, dynamic) {
  const { beforeHistoryMessages, afterHistoryMessages } = buildPresetMessages(blocks, dynamic)
  return {
    beforeHistory: beforeHistoryMessages.map((message) => message.content).join('\n\n'),
    afterHistory: afterHistoryMessages.map((message) => message.content).join('\n\n'),
  }
}

