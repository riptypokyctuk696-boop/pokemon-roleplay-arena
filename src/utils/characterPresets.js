// 保存与加载角色档案（第 61 次更新）。将姓名、外貌、身份、性格、超能力和剧情基调等设置保存在玩家设备的 localStorage 中，重玩时可直接使用。

const KEY = 'trainer-arena:char-presets'

export function loadCharacterPresets() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw)
  } catch { /** 忽略错误 */ }
  return []
}

function persist(list) {
  try { localStorage.setItem(KEY, JSON.stringify(list)) } catch { /** 超出配额时忽略 */ }
}

/** 保存预设，重名时覆盖并返回新列表。 */
export function saveCharacterPreset(name, data) {
  const clean = (name || '').trim() || '未命名角色'
  const list = loadCharacterPresets()
  const idx = list.findIndex((p) => p.name.toLowerCase() === clean.toLowerCase())
  const entry = { name: clean, savedAt: Date.now(), data }
  if (idx >= 0) list[idx] = entry
  else list.unshift(entry)
  // 档案只占少量 JSON 空间，不自动删除第 21 份档案。
  persist(list)
  return list
}

export function deleteCharacterPreset(name) {
  const list = loadCharacterPresets().filter((p) => p.name.toLowerCase() !== (name || '').toLowerCase())
  persist(list)
  return list
}
