// ---------- 性格与特殊能力（第 61 轮）----------
// 玩家在创建角色时选择。未明确说明时，
// AI 容易把主角写成冷漠、务实、精于算计的人。
// 提供明确的性格选项，方便 AI 准确塑造角色。

import { buildPerksNote, buildCustomMechanicNote } from './playerPerks.js'

export const PERSONALITY_TRAITS = [
  { key: 'warm', label: '温暖善良', note: '温暖友善，常常关心他人' },
  { key: 'cheerful', label: '开朗乐观', note: '开朗乐观，充满活力' },
  { key: 'brave', label: '勇敢无畏', note: '勇敢有胆识，敢于直面困难' },
  { key: 'gentle', label: '温和谦逊', note: '待人温柔，处事平和' },
  { key: 'curious', label: '好奇好学', note: '充满好奇，热衷探索和学习新事物' },
  { key: 'loyal', label: '忠诚仗义', note: '忠诚可靠，重视友情和承诺' },
  { key: 'stubborn', label: '倔强坚定', note: '有些固执，认准目标便坚持到底' },
  { key: 'playful', label: '调皮幽默', note: '俏皮幽默，爱开玩笑' },
  { key: 'shy', label: '害羞内向', note: '害羞含蓄，需要时间敞开心扉' },
  { key: 'proud', label: '骄傲自信', note: '心气高，对自己充满信心' },
  { key: 'calm', label: '沉稳成熟', note: '冷静老练，考虑周全' },
  { key: 'hotblooded', label: '热血冲动', note: '热情洋溢，有时行事冲动' },
  { key: 'cunning', label: '机灵狡黠', note: '鬼点子多，善于变通周旋' },
  { key: 'cold', label: '冷淡寡言', note: '冷淡少言，难以亲近却心地不坏' },
  { key: 'ambitious', label: '果断有野心', note: '胸怀大志，行事果断，渴望出人头地' },
  { key: 'kindhearted', label: '富有同情心', note: '心怀怜悯，容易对弱者感同身受' },
]

export const SUPERPOWERS = [
  { key: 'none', label: '无（普通人）', note: null },
  { key: 'aura', label: '波导之力', note: '如原作中的路卡利欧或利欧路一样感知和操纵波导，读懂生灵的情绪，短暂增强体能' },
  { key: 'psychic', label: '超能力', note: '拥有轻微念动力，能模糊感知他人想法，与超能力属性宝可梦有特殊互动' },
  { key: 'viridian', label: '常磐之力', note: '与常磐森林相连的神秘力量，能与自然及野生宝可梦共鸣，偶尔感知大地的能量流动' },
  { key: 'beckon', label: '宝可梦共感', note: '天生比常人更懂宝可梦，能与其深入交流，让野生宝可梦放松警惕，更容易建立信任' },
  { key: 'foresight', label: '预感与预知', note: '对即将发生的危险或事件产生模糊直觉，灵光乍现，无法看清未来' },
  { key: 'elemental', label: '元素感应', note: '感应一种元素（火、水、电等），对该元素耐受力更强，能与同属性宝可梦产生轻微共鸣' },
  { key: 'custom', label: '自行描述…', note: null }, // 由玩家填写
]

/** 将性格和特殊能力写入提示词（未选择时返回 null）。
 * 第 70 轮纳入机制天赋（playerPerks.js）。此前天赋只在代码中生效，
 * AI 并不知情，可能写出和界面数值矛盾的故事。 */
export function buildCharacterTraitsNote({ personality = [], superpower = 'none', customPower = '', perks = [] }, modeValue = 'anime') {
  const sandbox = (typeof modeValue === 'string' ? modeValue : modeValue?.difficulty) === 'sandbox'
  const parts = []
  const traits = personality.map((k) => PERSONALITY_TRAITS.find((t) => t.key === k)?.note).filter(Boolean)
  if (traits.length) {
    parts.push(
      `主角性格由玩家选择，请准确刻画以下特质。若列表中没有冷漠、功利或无情等特质，严禁擅自套用。具体特质为${traits.join('、')}。`,
    )
  }
  if (superpower === 'custom' && customPower.trim()) {
    // 第 72 轮须让 AI 知道可用标签落实玩家自定义能力造成的数值变化，
    // 避免测试中“写了吃糖升到 11 级，
    // 实际变量却没有更新”的问题。
    // 这也是玩家唯一可以自定规则的地方。
    const customMechanicNote = buildCustomMechanicNote({ personality, superpower, customPower, perks })
    parts.push(
      `玩家自定的特殊能力为“${customPower.trim()}”。请忠实遵循原文。`
      + (sandbox
        ? '沙盒模式。不得擅自削弱、重新平衡或添加玩家未写明的代价和限制。此能力是角色的既定设定，后续仍按动画节奏叙事。'
        : '发挥此能力要适度，符合情节，别让角色无敌。')
      + '重要提示。若能力带来应用尚未自行处理的可量化变化（获得物品、资金变动、'
      + '获得宝可梦、直接升级等），请在正文里明确写出已经发生的结果。语义状态引擎将自动同步游戏数据，'
      + '避免口头说变了，数值却原地不动。'
      + (customMechanicNote ? `\n${customMechanicNote}` : ''),
    )
  } else if (superpower && superpower !== 'none') {
    const p = SUPERPOWERS.find((s) => s.key === superpower)
    if (p?.note) {
      parts.push(`特殊能力为${p.note}。${sandbox ? '沙盒模式。此为已选定的正式设定，禁止在描述之外添加代价或限制。' : '适度发挥，贴合剧情，保留能力的限制和代价，别让角色无敌。'}`)
    }
  }
  const perksNote = buildPerksNote(perks)
  if (perksNote) parts.push(perksNote)
  return parts.length ? parts.join('\n') : null
}
