import { chatCompletion } from './aiClient.js'
import { actionChoicesMatchLanguage, buildActionChoicesInstruction, extractActionChoices } from '../utils/actionChoices.js'

function buildSystem(language = 'zh') {
  return `你为宝可梦角色扮演网页游戏生成玩家行动建议。
${buildActionChoicesInstruction(language)}
<actions> 区块以界面语言为准。剧情、预设或上下文使用其他语言时，四条建议仍须全部使用界面指定的语言。`
}

function buildPrompt({ recentContext = '', storyText = '', userText = '', playerName = '', retry = false }) {
  return [
    playerName ? `玩家角色：${playerName}` : '',
    recentContext ? `近期上下文：\n${recentContext.slice(-5000)}` : '',
    userText ? `玩家上次输入：\n${userText.slice(0, 1200)}` : '',
    `最新剧情正文：\n${storyText.slice(-4000)}`,
    retry ? '上次未能生成四条符合界面语言的有效选项。请重新生成，严格遵守行动选项的输出语言要求。' : '',
    '请生成恰好四条供玩家下一步选择的行动。',
  ].filter(Boolean).join('\n\n')
}

async function generateOnce(cfg, args, retry = false) {
  const language = args.language || 'zh'
  const reply = await chatCompletion(cfg, [
    { role: 'system', content: buildSystem(language) },
    { role: 'user', content: buildPrompt({ ...args, retry }) },
  ], { temperature: retry ? 0.55 : 0.75, maxTokens: 550, debugLabel: retry ? '行动建议 · 重试' : '行动建议', debugRole: 'action-choice' })
  const choices = extractActionChoices(reply, language)
  return actionChoicesMatchLanguage(choices, language) ? choices : []
}

export async function generateActionChoices(cfg, args) {
  if (!args?.storyText?.trim()) return []
  const first = await generateOnce(cfg, args, false)
  if (first.length === 4) return first
  // 旧模型或预设可能无法返回有效选项。仅用更严格的指令重试一次，不把模板残片显示给玩家。
  return generateOnce(cfg, args, true)
}
