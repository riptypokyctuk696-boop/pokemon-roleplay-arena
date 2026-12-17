// 对战面板展示环境和天气。双方招式均按属性修正伤害，剧情对战根据日历天气推断环境，开发测试可手动指定。

export const BATTLE_ENVS = [
  { key: 'none', label: '普通场地', desc: '天气晴朗，地形普通，无额外效果。', mods: {} },
  { key: 'rain', label: '🌧 下雨', desc: '水属性招式威力 ×1.5，火属性 ×0.5。', mods: { water: 1.5, fire: 0.5 } },
  { key: 'sun', label: '☀️ 大晴天', desc: '火属性招式威力 ×1.5，水属性 ×0.5。', mods: { fire: 1.5, water: 0.5 } },
  { key: 'storm', label: '⛈ 雷暴', desc: '电属性招式威力 +25%，水属性 +10%。', mods: { electric: 1.25, water: 1.1 } },
  { key: 'snow', label: '🌨 降雪 / 冰冻', desc: '冰属性宝可梦的防御 ×1.5。', mods: {} },
  { key: 'sandstorm', label: '🏜 沙暴', desc: '岩石属性宝可梦的特防 ×1.5。无法免疫的宝可梦会在回合结束时损失 HP。', mods: {} },
  { key: 'volcano', label: '🌋 火山热浪', desc: '火属性招式威力 +25%，水属性 −10%，冰属性 −25%。', mods: { fire: 1.25, water: 0.9, ice: 0.75 } },
  { key: 'cave', label: '🕳 昏暗洞穴', desc: '密闭的空间仅影响氛围，暂不改变能力值。', mods: {} },
]

export function getBattleEnv(key) {
  return BATTLE_ENVS.find((e) => e.key === key) ?? BATTLE_ENVS[0]
}

/** 从 weather.js 的天气描述识别对应场地。兼容历史越南语关键词，无显著影响时返回 null。 */
export function envFromWeather(weatherLabel) {
  if (!weatherLabel) return null
  const w = weatherLabel.toLowerCase()
  if (w.includes('hang')) return getBattleEnv('cave')
  if (w.includes('lưu huỳnh') || w.includes('núi lửa')) return getBattleEnv('volcano')
  if (w.includes('giông')) return getBattleEnv('storm')
  if (w.includes('tuyết') || w.includes('sương giá') || w.includes('lạnh quanh năm')) return getBattleEnv('snow')
  if (w.includes('mưa')) return getBattleEnv('rain')
  if (w.includes('nắng gắt') || w.includes('nóng hầm hập')) return getBattleEnv('sun')
  return null
}

/** 仅对正伤害应用环境倍率，结果至少为 1。 */
export function applyEnvToDamage(dmg, move, env) {
  if (!env || dmg <= 0) return dmg
  const mult = env.mods?.[move.type] ?? 1
  if (mult === 1) return dmg
  return Math.max(1, Math.round(dmg * mult))
}
