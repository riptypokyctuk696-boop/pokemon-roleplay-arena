import React, { useState, useMemo } from 'react'
import { getBossTier } from '../data/bossTiers.js'

// 对战测试中的双方共用种类与等级选择器，支持浏览器原生下拉搜索。
function SidePicker({ label, species, onChangeSpecies, level, onChangeLevel, pokedexSpecies }) {
  // 第 26 版，先按输入的名称过滤上千种宝可梦，再更新下拉菜单。
  const [search, setSearch] = useState('')
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return pokedexSpecies
    return pokedexSpecies.filter((s) => s.name.toLowerCase().includes(q) || s.species.includes(q.replace(/[^a-z0-9]/g, '')))
  }, [search, pokedexSpecies])

  // 若传说或幻之宝可梦属于 BOSS_TIERS，等级上限按级别设为 120、150 或 200。普通宝可梦上限为 100。
  const tier = species ? getBossTier(species.name) : null
  const maxLevel = tier ? tier.maxLevel : 100

  function handleSpeciesChange(e) {
    const found = pokedexSpecies.find((s) => s.species === e.target.value)
    onChangeSpecies(found ?? null)
    const foundTier = found ? getBossTier(found.name) : null
    const newMax = foundTier ? foundTier.maxLevel : 100
    if (level > newMax) onChangeLevel(newMax)
  }

  return (
    <div className="field">
      <label>{label}</label>
      <input
        value={search}
        onChange={(e) => {
          setSearch(e.target.value)
          // 仅剩一个匹配结果时自动选中。
          const q = e.target.value.trim().toLowerCase()
          if (q) {
            const matches = pokedexSpecies.filter((s) => s.name.toLowerCase().includes(q))
            if (matches.length === 1) {
              onChangeSpecies(matches[0])
              const t = getBossTier(matches[0].name)
              const mx = t ? t.maxLevel : 100
              if (level > mx) onChangeLevel(mx)
            }
          }
        }}
        placeholder="🔎 搜索种类…（例如：ho-oh、chariz、dialga）"
        style={{ marginBottom: 6 }}
      />
      <select value={species?.species ?? ''} onChange={handleSpeciesChange}>
        <option value="">— 选择种类 —（{filtered.length} 个结果）</option>
        {filtered.map((s) => (
          <option key={s.species} value={s.species}>
            {s.name}
            {getBossTier(s.name) ? ` (首领，Lv≤${getBossTier(s.name).maxLevel})` : ''}
          </option>
        ))}
      </select>
      <div style={{ marginTop: 8 }}>
        <label style={{ fontSize: 11.5 }}>
          等级： {level} {tier && <span style={{ color: 'var(--amber)' }}>（最多 {maxLevel} — 首领)</span>}
        </label>
        <input
          type="range"
          min="1"
          max={maxLevel}
          value={level}
          onChange={(e) => onChangeLevel(Number(e.target.value))}
        />
      </div>
    </div>
  )
}

export default SidePicker
