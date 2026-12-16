import { localizeShopItem } from '../i18n/shopLocalization.js'
import React, { useState, useMemo } from 'react'
import { SHOP_ITEMS } from '../data/shopItems.js'
import { resolveHeldItemByName } from '../data/pokemonHeldItems.js'

// 第 69 版，分类背包
// 先选精灵球等分类，再展开具体道具，避免在单个长列表中查找。
//
// 对战内外共用。对战中可以使用道具，其他场景仅查看。

export const BAG_POCKETS = [
  { key: 'ball', icon: '◓', label: '精灵球', desc: '用于捕获宝可梦' },
  { key: 'heal', icon: '✚', label: '回复道具', desc: '回复 HP / 复活' },
  { key: 'status', icon: '✦', label: '治疗异常状态', desc: '中毒、麻痹、睡眠、灼伤' },
  { key: 'pokefood', icon: '🍖', label: '宝可梦食物', desc: '提高宝可梦饱食度' },
  { key: 'food', icon: '🍙', label: '人类食物', desc: '提高玩家饱食度' },
  { key: 'human', icon: '🩹', label: '人类医疗用品', desc: '绷带、急救用品' },
  { key: 'held', icon: '◆', label: '宝可梦携带道具', desc: '宝可梦在对战中携带的道具' },
  { key: 'accessory', icon: '✧', label: '饰品 / 配件', desc: '宝可梦专用饰品，不占携带道具槽' },
  { key: 'gimmick', icon: '💠', label: '训练家设备', desc: '钥石、Ｚ手环、太晶珠等' },
  { key: 'misc', icon: '🎒', label: '杂物', desc: '其他物品' },
]

// 超级进化、Ｚ招式、极巨化与太晶化设备单独归类。
const GIMMICK_IDS = /key-?stone|mega-?(ring|bracelet|stone)|z-?(ring|crystal|power)|dynamax-?band|tera-?orb/i

/* 确定道具所属的背包分类。 */
export function pocketOf(item) {
  if (!item) return 'misc'
  const equipment = resolveHeldItemByName(item)
  if (equipment?.category === 'gimmick' || GIMMICK_IDS.test(item.id ?? '')) return 'gimmick'
  if (equipment?.category === 'held') return 'held'
  const known = SHOP_ITEMS.find((s) => s.id === item.id)
  const cat = known?.category ?? item.category
  return BAG_POCKETS.some((p) => p.key === cat) ? cat : 'misc'
}

/* 按分类键整理背包，忽略空分类。 */
export function groupByPocket(inventory) {
  const out = {}
  for (const it of inventory ?? []) {
    const k = pocketOf(it)
    ;(out[k] ??= []).push(it)
  }
  return out
}

/**
 * @param {object[]} inventory
 * @param {(item)=>void} [onUse]      战斗中点击使用。不传时只能查看。
 * @param {(item)=>boolean} [canUse]  判断当前场景能否使用该物品
 * @param {boolean} [busy]
 * @param {()=>void} [onBack]
 */
export default function BagPanel({ inventory, onUse, canUse, busy = false, onBack }) {
  const [pocket, setPocket] = useState(null)
  const groups = useMemo(() => groupByPocket(inventory), [inventory])
  const pockets = BAG_POCKETS.filter((p) => (groups[p.key] ?? []).length > 0)

  if (!inventory?.length) {
    return (
      <div>
        <p style={{ fontSize: 12.5, color: 'var(--text-dim)', margin: '4px 0 12px' }}>
          背包为空——可在故事中的商店购买物品。
        </p>
        {onBack && (
          <button className="btn" style={{ width: '100%' }} onClick={onBack}>← 返回</button>
        )}
      </div>
    )
  }

  // 第一步，显示分类图标。
  if (!pocket) {
    return (
      <div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 8, margin: '4px 0 10px' }}>
          {pockets.map((p) => {
            const pocketItems = groups[p.key] ?? []
            const hasInfinite = pocketItems.some((it) => it.infinite)
            const count = pocketItems.reduce((a, it) => a + (it.qty ?? 1), 0)
            return (
              <button
                key={p.key}
                onClick={() => setPocket(p.key)}
                title={p.desc}
                style={{
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
                  padding: '10px 6px', border: '1px solid var(--line)', borderRadius: 10,
                  background: 'var(--bg-deep)', color: 'var(--text-main)', cursor: 'pointer',
                }}
              >
                <span style={{ fontSize: 22, lineHeight: 1 }}>{p.icon}</span>
                <span style={{ fontSize: 11, textAlign: 'center' }}>{p.label}</span>
                <span style={{ fontSize: 10, color: 'var(--text-dim)', fontFamily: 'var(--font-mono)' }}>
                  {hasInfinite ? '∞' : count} 件
                </span>
              </button>
            )
          })}
        </div>
        {onBack && (
          <button className="btn" style={{ width: '100%' }} onClick={onBack}>← 返回</button>
        )}
      </div>
    )
  }

  // 第二步，显示选中分类的道具。
  const info = BAG_POCKETS.find((p) => p.key === pocket)
  const items = groups[pocket] ?? []
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '2px 0 8px' }}>
        <span style={{ fontSize: 16 }}>{info?.icon}</span>
        <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-hi)' }}>{info?.label}</span>
        <span style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>· {info?.desc}</span>
      </div>
      <div style={{ marginBottom: 10, maxHeight: 220, overflowY: 'auto' }}>
        {items.map((it) => {
          const usable = onUse ? (canUse ? canUse(it) : true) : false
          const known = SHOP_ITEMS.find((s) => s.id === it.id)
          return (
            <button
              key={it.id}
              onClick={() => usable && onUse?.(it)}
              disabled={busy || !usable}
              title={localizeShopItem(it, 'zh').desc || known?.desc || it.name}
              style={{
                display: 'flex', justifyContent: 'space-between', width: '100%', alignItems: 'center',
                gap: 8, padding: '7px 10px', marginBottom: 4, border: '1px solid var(--line)',
                borderRadius: 8, background: 'transparent',
                color: usable || !onUse ? 'var(--text-main)' : 'var(--text-dim)',
                opacity: onUse && !usable ? 0.45 : 1,
                cursor: usable && !busy ? 'pointer' : 'default', fontSize: 12.5, textAlign: 'left',
              }}
            >
              <span data-ui-no-translate="true">{localizeShopItem(it, 'zh').name}</span>
              <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-mid)' }}>{it.infinite ? 'x∞' : `x${it.qty ?? 1}`}</span>
            </button>
          )
        })}
      </div>
      <button className="btn" style={{ width: '100%' }} onClick={() => setPocket(null)}>
        ← 其他分类
      </button>
    </div>
  )
}
