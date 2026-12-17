import { getActiveLoreEntries } from './lorebook.js'

import { STORY_STATE_INSTRUCTION } from './storyStateProtocol.js'
import { buildStoryLanguageInstruction } from '../i18n/storyLanguage.js'

export const BATTLE_MARKER = '[[BATTLE]]'

// 按 SillyTavern 角色卡的通用约定，将 {{char}}、{{user}} 及 <char>、<user> 替换为实际名称。
export function applyPlaceholders(text, charName, userName) {
  if (!text) return text
  return text
    .replace(/\{\{char\}\}|<char>/gi, charName || '角色')
    .replace(/\{\{user\}\}|<user>/gi, userName || '玩家')
}

export const BATTLE_INSTRUCTION = `重要：在以下节点停笔，等待玩家操作。
对战由程序接管。双方应战、参战者就位后，在第一道招式指令之前单独输出 [[BATTLE]] 并立即停止。禁止提前写出招、伤害、胜负、奖励或离场。赌约只写条件。
1）对战。主角受邀对战或即将开始宝可梦对战时，在开战前停笔，另起一行原样写出 ${BATTLE_MARKER}，并在此结束本条消息。特别注意野生遭遇。一只具体的野生宝可梦一旦在玩家面前现身并成为本次遭遇的对象，就停在现身或对峙的瞬间，插入 ${BATTLE_MARKER}。不得擅自描写玩家的宝可梦扑咬或使出招式，不得写野生宝可梦反击，也不得用文字解决这次遭遇。无论正文使用越南语、英语还是简体中文，都须遵守同一规则。即使在中文正文中，也不得翻译或更改标记 ${BATTLE_MARKER}。在单独写出 ${BATTLE_MARKER} 的那一行后，绝对不要添加任何文字。不得续写战斗过程、胜负、逃跑方或战后场景。玩家会亲自对战，必须等系统报告真实结果（胜利、失败、玩家成功逃跑或对方逃跑）后才能续写。虚构结果可能与实际结果冲突，破坏剧情。
1b）双打对战（2v2，试验功能）。野生对战仅在玩家明确要求 2v2，且双方各有两只宝可梦参战时允许双打，标记前要写明四只宝可梦的名字。另外两种允许双打的情况是对战发生在对战俱乐部（Battle Club），或玩家主动向道馆馆主提出双打且馆主同意。紧接标记 ${BATTLE_MARKER} 之前的正文必须明确写出“双打对战 2v2”，并写明或展示对方两只宝可梦。其他情况一律单打，不得擅自改成双打。
2）对战结果。收到系统通知后，仔细确认是哪一方逃跑。“玩家已成功逃跑”表示主角逃离战斗。必须据实叙述，不能把逃跑方写反。
3）购物。只有正文明确写出角色已经进入店内，正站在柜台前或查看货架时，才停下来让玩家选购物品。仅抵达城市、经过或看到商店，或打算以后购买，都不能开启购物界面。无需写 SHOP 或 MONEY 标签，语义状态引擎会读取正文并同步已完成的交易。`

/**
 * @param {object} character { name, description, personality, scenario, lorebook }
 * @param {string} playerName 玩家自定名称，用于替换 {{user}}
 * @param {string} scanText 用于触发世界信息条目的近期文本
 * @param {string} stylePreset 自定义文风，非空时替换默认说明
 */
export function buildSystemPrompt(character, playerName, scanText = '', stylePreset = '', storyLanguage = 'zh') {
  const name = character.name
  const desc = applyPlaceholders(character.description, name, playerName)
  const personality = applyPlaceholders(character.personality, name, playerName)
  const scenario = applyPlaceholders(character.scenario, name, playerName)

  const activeLore = getActiveLoreEntries(character.lorebook ?? [], scanText)

  const styleLine = stylePreset?.trim()
    ? stylePreset.trim()
    : `采用自然流畅的小说文风，可在对话之间穿插 *动作* 描写。写成连贯的段落，不要使用聊天记录或短信格式。`

  return [
    `请以互动小说的形式引导角色扮演故事，根据场景选择第二或第三人称。始终保持角色身份，不要提及自己是 AI。`,
    `主要角色或场景名称：${name}`,
    desc && `描述：${desc}`,
    personality && `性格：${personality}`,
    scenario && `背景：${scenario}`,
    playerName && `玩家（主角）姓名：${playerName}`,
    activeLore.length > 0 &&
      `相关世界设定（必须遵循，不得另行编造相冲突的设定）：\n${activeLore
        .map((c) => `- ${c}`)
        .join('\n')}`,
    buildStoryLanguageInstruction(storyLanguage),
    styleLine,
    BATTLE_INSTRUCTION,
    STORY_STATE_INSTRUCTION,
  ]
    .filter(Boolean)
    .join('\n')
}
