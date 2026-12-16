// 自动更新剧情摘要（第 30 次更新）。每新增 SUMMARY_EVERY 条消息，由主模型合并旧摘要和新剧情，生成一份不超过约 350 词的摘要。它会插入提示词开头，便于在历史窗口缩短时延续剧情脉络。后台执行，失败不影响剧情。

import { chatCompletion } from '../services/aiClient.js'
import { cleanAiOutput } from './outputCleanup.js'
import { stripInlineTags } from './inlineFormat.jsx'

const STORAGE_KEY = 'trainer-arena:story-summary-v1'
/** 第 48 次更新。将摘要更新间隔由 12 条消息缩短至 2 条，即每轮玩家与 AI 交流后更新。每回合多一次后台调用，可减少历史截断造成的遗忘。 */
const SUMMARY_EVERY = 2
/** 每条消息在摘要提示词中允许保留的最大字符数。 */
const CLIP_CHARS = 900

let cache = null // {text, coveredTurns}
let updating = false
const listeners = new Set()

function load() {
  if (cache) return cache
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null
    if (saved) {
      const p = JSON.parse(saved)
      cache = { text: p.text ?? '', coveredTurns: p.coveredTurns ?? 0 }
      return cache
    }
  } catch { /** 重新初始化 */ }
  cache = { text: '', coveredTurns: 0 }
  return cache
}

function persist() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(cache)) } catch { /** 忽略错误 */ }
}

function notify() {
  for (const fn of listeners) {
    try { fn() } catch { /** 忽略错误 */ }
  }
}

export function subscribeSummary(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

export function getSummary() {
  return { ...load() }
}

export function isSummaryUpdating() {
  return updating
}

export function clearSummary() {
  cache = { text: '', coveredTurns: 0 }
  try { localStorage.removeItem(STORAGE_KEY) } catch { /** 忽略错误 */ }
  notify()
}


/** 第 61 次更新。删除消息后将 coveredTurns 限制到剩余消息数以内，以免后续摘要沿用已删除的剧情。 */
export function trimSummaryCoverage(newMessageCount) {
  const st = load()
  if (st.coveredTurns > newMessageCount) {
    cache = { ...st, coveredTurns: Math.max(0, newMessageCount) }
    persist()
    notify()
  }
}

/** 玩家在笔记本中手动修改摘要。 */
export function setSummaryText(text) {
  const s = load()
  cache = { ...s, text: text ?? '' }
  persist()
  notify()
}

function clip(t) {
  const s = (t ?? '').trim()
  return s.length > CLIP_CHARS ? `${s.slice(0, CLIP_CHARS)}…` : s
}

/**
 * 每次 AI 回复后异步检查消息数是否足够更新摘要。用锁避免并发执行，错误交由调用方捕获并记录。
 * @param {{baseUrl,apiKey,model}} apiCfg 主 API
 * @param {Array<{role,content,hidden?}>} messages 当前全部消息
 */
export async function maybeUpdateSummary(apiCfg, messages, { force = false } = {}) {
  const s = load()
  if (updating) return null
  if (!apiCfg?.baseUrl || !apiCfg?.model) {
    if (force) throw new Error('请先在“API 设置”中配置主 API，生成摘要需要使用该接口。')
    return null
  }
  // 第 47 次更新。点击笔记本按钮时，force 可绕过消息数阈值并立即执行。
  if (!force && messages.length - s.coveredTurns < SUMMARY_EVERY) return null
  if (force && messages.length - s.coveredTurns <= 0) return null

  updating = true
  notify()
  try {
    const slice = messages.slice(s.coveredTurns)
    const transcript = slice
      // 隐藏消息是系统指令，如对战结果和购物记录。单独标记，避免误认为玩家发言。
      .map((m) => `${m.role === 'assistant' ? '剧情' : m.hidden ? '系统' : '玩家'}: ${clip(stripInlineTags(m.content))}`)
      .join('\n')
    const prompt = [
      '你负责记录一款宝可梦角色扮演游戏的剧情。请更新剧情摘要。',
      '使用与最新剧情相同的语言，切勿自行翻译成其他语言。按时间顺序用简洁流畅的文字概括，最多约 350 词。保留主角当前目标、重要 NPC 的姓名及关系、队伍中的宝可梦、未兑现的承诺或未了的恩怨、关键地点与时间节点。省略琐碎细节和逐字对白。',
      '只返回更新后的摘要正文，不要加开场白或标题。',
      '',
      s.text ? `原摘要\n${s.text}` : '暂无原摘要，本次为首次生成。',
      '',
      `待合并的新剧情\n${transcript}`,
    ].join('\n')

    const reply = await chatCompletion(apiCfg, [{ role: 'user', content: prompt }], {
      temperature: 0.3,
      // 第 47 次更新。部分 Gemini 或 Claude 代理会把思考词元计入 max_tokens，为防止实际摘要被截空，将上限从 700 提高至 2000。
      maxTokens: 2000,
    })
    // 存储前清理代理模型附带的 <thinking> 等内容。
    const summaryText = (cleanAiOutput(reply) || reply).trim()
    cache = { text: summaryText, coveredTurns: messages.length }
    persist()
    notify()
    return cache.text
  } finally {
    updating = false
    notify()
  }
}

/** 按玩家要求立即生成摘要，跳过消息数阈值。 */
export function forceUpdateSummary(apiCfg, messages) {
  return maybeUpdateSummary(apiCfg, messages, { force: true })
}

/** 构建摘要提示词，没有摘要时返回 null。 */
export function buildSummaryNote() {
  const s = load()
  if (!s.text) return null
  return `[系统：以下是截至目前的剧情摘要，用于保持剧情连贯。不要照搬原文，也不要提及这条提示。]\n${s.text}`
}
