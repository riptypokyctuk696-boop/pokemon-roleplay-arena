import { getActiveLoreEntries } from './lorebook.js'
import { getActiveWorldbookCollection } from './worldbook.js'
import { buildCanonTrainerNote } from '../data/canonTrainers.js'
import { applyPresetRegexToMessages, buildPresetMessages, isSystemDirective } from './presetImport.js'
import { buildSystemPrompt, applyPlaceholders, BATTLE_INSTRUCTION } from './promptBuilder.js'
import { STORY_STATE_INSTRUCTION } from './storyStateProtocol.js'
import { DIRECTOR_WORLD_INSTRUCTION } from '../data/storyDirector.js'
import { buildActionChoicesInstruction } from './actionChoices.js'
import { buildStoryLanguageInstruction, resolveStoryLanguage } from '../i18n/storyLanguage.js'
import { normalizeUiLanguage } from '../i18n/uiLanguage.js'

/**
 * 为主 API 的单次调用构建 apiMessages 和 callOptions，供 RoleplayChat、IntroScreen 和 DevPage 共用。
 * 优先使用 mainPreset 的 JSON 预设，否则使用支持 stylePreset 的默认 buildSystemPrompt。使用预设时也必须插入 BATTLE_INSTRUCTION，避免丢失 [[BATTLE]] 规则。
 * 
 * @param {{character, playerName, stylePreset, mainPreset, history: Array<{role,content}>, scanText: string, identityContext?: string}} params
 * @returns {{apiMessages: Array, callOptions: object, regexScripts: (Array|undefined)}}
 */
const PROSE_QUALITY_NOTE = '正文长度与质量要求：每回合都要完整叙述，分成多段，通常写 300 至 600 词，场景本身极短时可酌情缩短。用感官细节、动作和对话充实场景，不要只写一两句。结尾要给玩家留出行动空间。'

// 第 41 次更新。资料冲突时，用户世界书始终优先于 Bulbapedia。
function buildLoreWikiNote(wbActive, canonNote) {
  const parts = []
  if (canonNote) parts.push(canonNote)
  // 第 48 次更新。buildMainApiMessages 可能已在 canonNote 中合并官方固定阵容。
  if (wbActive.length && canonNote) {
    parts.push('资料优先级：若用户世界书与上述百科或官方资料冲突，必须以世界书为准。世界书未提及的细节可用百科资料补充。')
  }
  return parts.join('\n\n')
}

export function buildMainApiMessages({ character, playerName, stylePreset, mainPreset, history, scanText, identityContext = '', worldbook = null, canonNote, toneNote = '', lastUserMessage = '', uiLanguage = 'zh', storyLanguage = null }) {
  const resolvedStoryLanguage = storyLanguage || resolveStoryLanguage(uiLanguage, mainPreset, stylePreset)
  const languageInstruction = buildStoryLanguageInstruction(resolvedStoryLanguage)
  const actionChoiceLanguage = normalizeUiLanguage(uiLanguage)
  const actionChoicesInstruction = buildActionChoicesInstruction(actionChoiceLanguage)

  // 第 146 次更新。扫描全部已启用的世界书，与角色卡的旧设定条目合并，再填入 worldInfoBefore 及系统消息。
  const wbActive = getActiveWorldbookCollection(worldbook, scanText)
  // 聊天模块自行按版本检索，也可能明确返回空结果。仅在调用方未提供检索结果时才用旧阵容表。
  if (canonNote === undefined) canonNote = buildCanonTrainerNote(scanText)
  // 第 50 次更新。把玩家选定的难度和题材合并进系统说明，让预设和默认两条路径都能读到。
  if (toneNote) canonNote = [toneNote, canonNote].filter(Boolean).join('\n\n')
  if (mainPreset) {
    const activeLore = [...wbActive, ...getActiveLoreEntries(character.lorebook ?? [], scanText)]
    const { beforeHistoryMessages, afterHistoryMessages } = buildPresetMessages(mainPreset.blocks, {
      charDescription: applyPlaceholders(character.description, character.name, playerName),
      charPersonality: applyPlaceholders(character.personality, character.name, playerName),
      scenario: applyPlaceholders(character.scenario, character.name, playerName),
      worldInfoBefore: activeLore.join('\n'),
      dialogueExamples: character.mes_example || '',
      lastUserMessage: lastUserMessage || [...history].reverse().find((message) =>
        message.role === 'user' && !isSystemDirective(message.content),
      )?.content || '',
      playerName,
      characterName: character.name,
    })
    const presetHistory = applyPresetRegexToMessages(history, mainPreset.regexScripts)

    // 第 142 次更新。保留 SillyTavern 提示管理器的角色和顺序。将应用指令放在历史后置区块之前，让预设中的助手或用户预填内容仍位于请求末尾。
    const appControlMessages = [
      { role: 'system', content: languageInstruction },
      { role: 'system', content: BATTLE_INSTRUCTION },
      { role: 'system', content: STORY_STATE_INSTRUCTION },
      { role: 'system', content: DIRECTOR_WORLD_INSTRUCTION },
      { role: 'system', content: PROSE_QUALITY_NOTE },
      ...(identityContext ? [{ role: 'system', content: identityContext }] : []),
      ...(wbActive.length
        ? [{ role: 'system', content: `世界书资料（用户设定拥有最高优先级。即使预设文风不同，也必须尊重其中规定的人物性格和角色定位）：\n${wbActive.join('\n\n')}` }]
        : []),
      ...(wbActive.length || canonNote
        ? [{ role: 'system', content: buildLoreWikiNote(wbActive, canonNote) }]
        : []),
      { role: 'system', content: actionChoicesInstruction },
    ]

    const apiMessages = [
      ...beforeHistoryMessages,
      ...presetHistory,
      ...appControlMessages,
      ...afterHistoryMessages,
    ]
    const callOptions = {
      temperature: mainPreset.meta?.temperature,
      maxTokens: mainPreset.meta?.maxTokens,
    }
    return { apiMessages, callOptions, regexScripts: mainPreset.regexScripts }
  }

  const apiMessages = [
    { role: 'system', content: buildSystemPrompt(character, playerName, scanText, stylePreset, resolvedStoryLanguage) },
    // 第 31 次更新。默认路径也加入情境引导。
    { role: 'system', content: DIRECTOR_WORLD_INSTRUCTION },
    { role: 'system', content: PROSE_QUALITY_NOTE },
    ...(identityContext ? [{ role: 'system', content: identityContext }] : []),
    ...(wbActive.length
      ? [{ role: 'system', content: `世界书资料（用户设定拥有最高优先级。即使预设文风不同，也必须尊重其中规定的人物性格、外貌和角色定位）：\n${wbActive.join('\n\n')}` }]
      : []),
    ...(wbActive.length || canonNote
      ? [{ role: 'system', content: buildLoreWikiNote(wbActive, canonNote) }]
      : []),
    // 第 134 次更新。正文和行动建议分别指定语言。
    { role: 'system', content: languageInstruction },
    { role: 'system', content: actionChoicesInstruction },
    ...history,
  ]
  return { apiMessages, callOptions: {}, regexScripts: undefined }
}
