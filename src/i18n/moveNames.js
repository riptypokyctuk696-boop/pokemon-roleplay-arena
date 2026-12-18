// 招式本地化（第 141 版）。对战数据始终保留 move.id 与英文标准名，只有界面显示译名。

export const MOVE_NAME_MODE_STORAGE_KEY = 'trainer-arena:move-name-mode'
export const DEFAULT_MOVE_NAME_MODE = 'ui'

export function normalizeMoveNameMode(value) {
  return value === 'en' ? 'en' : DEFAULT_MOVE_NAME_MODE
}

export function moveLookupId(value) {
  if (!value) return ''
  const raw = typeof value === 'object'
    ? (value.id ?? value.name ?? value.baseMoveName ?? '')
    : value
  return String(raw).toLowerCase().replace(/[^a-z0-9]+/g, '')
}

/** 按显示偏好选择名称。原名模式和缺少中文译名时使用标准英文名，不回写 move.name。 */
export function displayMoveName(move, uiLanguage, mode, zhNames = {}) {
  const canonical = typeof move === 'string'
    ? move
    : String(move?.name ?? move?.baseMoveName ?? move?.id ?? '')
  if (!canonical) return ''
  if (normalizeMoveNameMode(mode) === 'en' || uiLanguage !== 'zh') return canonical

  // 极巨招式和 Z 招式可能沿用基础招式 ID。优先按极巨招式本身的名字查表。
  if (typeof move === 'object' && move?.isMaxMove) {
    const maxName = zhNames?.[moveLookupId(move.name)]
    if (maxName) return maxName
  }
  if (typeof move === 'object' && move?.isZMove && move?.baseMoveName) {
    const base = zhNames?.[moveLookupId(move.baseMoveName)] || move.baseMoveName
    return `Z-${base}`
  }

  const id = moveLookupId(typeof move === 'object' ? (move.id ?? move.baseMoveName ?? move.name) : move)
  return zhNames?.[id] || (id === 'flamethrower' ? '喷射火焰' : canonical)
}
