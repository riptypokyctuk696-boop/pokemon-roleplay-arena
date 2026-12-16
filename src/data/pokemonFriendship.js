// 亲密度范围为 0 到 255，跟随个体 uid 跨进化、队伍和电脑盒子保存。它影响提示词中的行为和正文中明确发生的变化，不会凭空提升伤害。

export const FRIENDSHIP_MIN = 0
export const FRIENDSHIP_MAX = 255
export const DEFAULT_FRIENDSHIP = 70

export function clampFriendship(value) {
  return Math.max(FRIENDSHIP_MIN, Math.min(FRIENDSHIP_MAX, Math.round(Number(value) || 0)))
}

export function normalizeFriendship(mon, fallback = DEFAULT_FRIENDSHIP) {
  if (!mon) return mon
  if (Number.isFinite(mon.friendship)) {
    const friendship = clampFriendship(mon.friendship)
    return friendship === mon.friendship ? mon : { ...mon, friendship }
  }
  return { ...mon, friendship: clampFriendship(fallback) }
}

export function adjustFriendship(mon, delta) {
  if (!mon) return mon
  const amount = Number(delta)
  if (!Number.isFinite(amount) || amount === 0) return normalizeFriendship(mon)
  const current = Number.isFinite(mon.friendship) ? mon.friendship : DEFAULT_FRIENDSHIP
  return { ...mon, friendship: clampFriendship(current + amount) }
}

export function friendshipTier(value) {
  const n = clampFriendship(value)
  if (n >= 220) return { key: 'devoted', label: '生死与共', note: '深深信任训练家，会主动保护对方，几乎无需指令就能配合' }
  if (n >= 160) return { key: 'close', label: '非常亲密', note: '信任训练家，乐于配合，也常主动关心对方' }
  if (n >= 100) return { key: 'friendly', label: '友好', note: '已经熟悉并较为信任训练家，仍保有自己的个性' }
  if (n >= 50) return { key: 'neutral', label: '逐渐熟悉', note: '关系还不够亲近，服从度一般，仍在观察' }
  if (n >= 20) return { key: 'wary', label: '戒备', note: '缺乏信任，受到强迫时容易犹豫或自我防卫' }
  return { key: 'hostile', label: '关系破裂', note: '几乎毫无信任可言，需要耐心和善意才能修复关系' }
}

export function describeFriendship(mon) {
  const normalized = normalizeFriendship(mon)
  const tier = friendshipTier(normalized?.friendship)
  return `${normalized?.friendship ?? DEFAULT_FRIENDSHIP}/255 — ${tier.label}`
}
