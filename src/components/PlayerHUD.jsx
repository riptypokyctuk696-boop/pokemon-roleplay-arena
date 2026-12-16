import { localizeShopItem } from '../i18n/shopLocalization.js'
import React, { useState, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useGame } from '../context/GameContext.jsx'
import { SHOP_ITEMS, SHOP_CATEGORY_LABELS, displayInventoryCategory, isPokemonAccessoryItem } from '../data/shopItems.js'
import BodyFigure, { BODY_PARTS } from './BodyFigure.jsx'
import PokemonInfoModal from './PokemonInfoModal.jsx'
import MonAvatar from './MonAvatar.jsx'
import { genderLabel, genderSymbol } from '../data/pokemonGender.js'
import AvatarPicker from './AvatarPicker.jsx'
import { PERSONALITY_TRAITS, SUPERPOWERS } from '../data/characterTraits.js'
import { describeCustomMechanicEffects } from '../data/playerPerks.js'
import { pokemonDisplayName, levelUpMon, isSameMon } from '../data/pokemonSpecies.js'
import { heldItemDescription, heldItemLabel, isHoldableItem, isTrainerGear, normalizeHeldItem, resolveHeldItemByName } from '../data/pokemonHeldItems.js'
import { translateUiText } from '../i18n/uiLanguage.js'

// 游戏中的左侧状态栏
// 参考文字游戏《凡人修仙》的纵向布局，展示头像、基本信息、各部位生命状态、六格队伍及 NPC 关系等。

function SectionTitle({ children }) {
  return (
    <div className="tv-section"
      style={{
        fontSize: 10.5,
        letterSpacing: '0.12em',
        fontWeight: 700,
        color: 'var(--amber)',
        borderBottom: '1px solid var(--line)',
        padding: '10px 0 4px',
        marginBottom: 8,
      }}
    >
      ◆ {children}
    </div>
  )
}

function AffinityBar({ value }) {
  // 好感度范围为 -100 至 100。中点为 0，向右绿色表示好感，向左红色表示敌意。
  const pct = Math.min(100, Math.abs(value)) / 2 // 每个方向各占一半。
  const positive = value >= 0
  return (
    <div style={{ position: 'relative', height: 6, background: 'var(--bg-deep)', borderRadius: 3, border: '1px solid var(--line)' }}>
      <div style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, background: 'var(--line)' }} />
      <div
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          [positive ? 'left' : 'right']: '50%',
          width: `${pct}%`,
          background: positive ? 'var(--mint)' : '#d94f4f',
          borderRadius: 3,
        }}
      />
    </div>
  )
}

export default function PlayerHUD({ mobile = false }) {
  const {
    playerName, playerProfile, setPlayerProfile, bodyStatus, setBodyStatus, hunger, setHunger, playerTraits,
    party, setParty, playerMon, setPlayerMon,
    relationships, inventory, setInventory, movesDb, uiLanguage,
  } = useGame()
  const [infoMon, setInfoMon] = useState(null)
  // 第 54 版，游玩时点击头像即可替换。
  const [avatarOpen, setAvatarOpen] = useState(false)
  const customMechanics = describeCustomMechanicEffects(playerTraits)

  return (
    <>
    <aside className="tv-rail tv-left"
      style={{
        // 第 53 版，移动端横向铺满并采用自然高度，避免两侧固定栏占用过多空间。
        width: mobile ? '100%' : 232,
        flexShrink: 0,
        borderRight: mobile ? 'none' : '1px solid var(--line)',
        borderBottom: mobile ? '1px solid var(--line)' : undefined,
        background: 'var(--bg-panel)',
        padding: '14px 14px 18px',
        position: mobile ? 'static' : 'sticky',
        top: 0,
        alignSelf: 'flex-start',
        height: mobile ? 'auto' : '100vh',
        overflowY: 'auto',
      }}
    >
      <section className="tv-id">
        <SectionTitle>个人信息</SectionTitle>
        <div className="tv-profile">
          <button type="button" className="tv-avatar" onClick={() => setAvatarOpen(true)} title="点击更换头像">
            <span>{(playerName || '?')[0]?.toUpperCase()}</span>
            {playerProfile.avatarUrl && <img key={playerProfile.avatarUrl} src={playerProfile.avatarUrl} alt="头像" onError={e => { e.currentTarget.hidden = true }} />}
          </button>
          <div><strong>{playerName || '—'}</strong>
            <div>年龄 · {playerProfile.age}</div>
            <b>₽{Number(playerProfile.money).toLocaleString('zh-CN')}</b>
          </div>
        </div>
      </section>
      {/* 六格队伍 */}
      <SectionTitle>队伍</SectionTitle>
      <div className="tv-squad" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
        {Array.from({ length: 6 }).map((_, i) => {
          const mon = party[i]
          return (
            <button disabled={!mon}
              key={i}
              onClick={() => mon && setInfoMon(mon)}
              title={mon ? `${pokemonDisplayName(mon)} ${genderSymbol(mon.gender)} ${genderLabel(mon.gender)} · Lv${mon.level} — ${mon.hp}/${mon.maxHp} HP${(mon.hp ?? 0) <= 0 ? ' （已倒下——需要宝可梦中心）' : ''}${mon.status ? ` [${mon.status}]` : ''} — 点击查看详情` : '空槽位'}
              style={{
                aspectRatio: '1',
                border: mon ? '1px solid var(--line)' : '1px dashed var(--line)',
                borderRadius: 8,
                background: 'var(--bg-deep)',
                cursor: mon ? 'pointer' : 'default',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 2,
                overflow: 'hidden',
              }}
            >
              {mon ? (
                <>
                  <MonAvatar mon={mon} side="enemy" size={44} />
                  <span style={{ maxWidth: '92%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 8.5, fontFamily: 'var(--font-mono)', color: 'var(--text-hi)' }}>
                    {pokemonDisplayName(mon)}
                  </span>
                  <span style={{ fontSize: 8, fontFamily: 'var(--font-mono)', color: 'var(--text-mid)' }}>
                    {mon.shiny ? '✨ · ' : ''}{genderSymbol(mon.gender)} · Lv{mon.level}
                  </span>
                  {/* 第 71 版起，战后不再自动恢复 HP，队伍中需显示伤势，方便玩家判断何时前往宝可梦中心。 */}
                  {(() => {
                    const r = Math.max(0, Math.min(1, (mon.hp ?? 0) / Math.max(1, mon.maxHp ?? 1)))
                    return (
                      <div style={{ width: '82%', height: 3, borderRadius: 999, background: 'var(--bg-panel)', overflow: 'hidden', marginTop: 2 }}>
                        <div style={{ width: `${r * 100}%`, height: '100%', background: r <= 0 ? '#6b6b6b' : r < 0.25 ? '#d94f4f' : r < 0.5 ? '#e8b84a' : 'var(--mint)' }} />
                      </div>
                    )
                  })()}
                </>
              ) : (
                <span style={{ color: 'var(--text-dim)', fontSize: 14 }}>—</span>
              )}
            </button>
          )
        })}
      </div>

      {/* 各部位生命状态 */}
      <SectionTitle>生命状态</SectionTitle>
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <BodyFigure bodyStatus={bodyStatus} size={92} />
      </div>
      <div style={{ fontSize: 9.5, color: 'var(--text-dim)', textAlign: 'center', marginTop: 2 }}>
        灰色健康 · 黄色轻伤 · 橙色中伤 · 红色重伤 · 黑色缺失
      </div>

      {/* 第 36 版，饱食度随日期递减，进食时结合 AI 标签更新。 */}
      {/* 第 69 版，在状态栏中直接显示性格和天赋，便于了解当前设定。 */}
      <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <SectionTitle>性格与天赋</SectionTitle>
            <span
              title="性格与天赋已在旅程开始时锁定"
              style={{ border: '1px solid var(--line)', borderRadius: 6, color: 'var(--text-dim)', fontSize: 9.5, padding: '1px 7px', marginTop: 12, whiteSpace: 'nowrap' }}
            >
              🔒 已锁定
            </span>
          </div>
          <div style={{ fontSize: 11, lineHeight: 1.7, marginBottom: 10 }}>
            {playerTraits?.personality?.length > 0 && (
              <div style={{ color: 'var(--text-mid)' }}>
                {playerTraits.personality
                  .map((k) => translateUiText(PERSONALITY_TRAITS.find((t) => t.key === k)?.label ?? '', uiLanguage))
                  .filter(Boolean)
                  .join(' · ')}
              </div>
            )}
            {playerTraits?.superpower && playerTraits.superpower !== 'none' && (
              <div style={{ color: 'var(--amber)', marginTop: 3 }}>
                ✦ {playerTraits.superpower === 'custom'
                  ? (playerTraits.customPower || translateUiText('自定义能力', uiLanguage))
                  : translateUiText(SUPERPOWERS.find((sp) => sp.key === playerTraits.superpower)?.label ?? playerTraits.superpower, uiLanguage)}
              </div>
            )}
            {/* 第 74 版，此处只显示从自定义描述中提取的规则。 */}
            {customMechanics.map((label) => (
              <div key={`custom-${label}`} style={{ color: 'var(--mint)', marginTop: 3 }}>
                ⚙ 自定义 — {label}
              </div>
            ))}
            {!(playerTraits?.personality?.length > 0)
              && (!playerTraits?.superpower || playerTraits.superpower === 'none')
              && customMechanics.length === 0 && (
              <div style={{ color: 'var(--text-dim)' }}>初始档案中未选择。</div>
            )}
          </div>
        </>

      <SectionTitle>饱食度</SectionTitle>
      {/* 第 48 版，点击队伍中的出战宝可梦，在详情窗口查看其饱食度，保持状态栏紧凑。 */}
      {[['玩家', hunger.player]].map(([label, val]) => (
        <div key={label} style={{ marginBottom: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--text-mid)' }}>
            <span>{label}</span>
            <span style={{ color: val < 30 ? '#d94f4f' : 'var(--text-dim)' }}>{val}/100{val < 30 ? ' — 饥饿！' : ''}</span>
          </div>
          <div style={{ height: 6, borderRadius: 999, background: 'var(--bg-deep)', border: '1px solid var(--line)', overflow: 'hidden' }}>
            <div
              style={{
                width: `${val}%`, height: '100%', transition: 'width 0.4s ease',
                background: val < 30 ? '#d94f4f' : val < 60 ? '#e8b84a' : 'var(--mint)',
              }}
            />
          </div>
        </div>
      ))}


      {/* 第 26 版，分类背包，点击道具即可使用。 */}
      <SectionTitle>背包</SectionTitle>
      <InventoryPanel
        inventory={inventory}
        setInventory={setInventory}
        party={party}
        setParty={setParty}
        playerMon={playerMon}
        setPlayerMon={setPlayerMon}
        bodyStatus={bodyStatus}
        setBodyStatus={setBodyStatus}
        hunger={hunger}
        setHunger={setHunger}
        movesDb={movesDb}
      />

      {/* NPC 关系 */}
      <SectionTitle>关系</SectionTitle>
      {relationships.length === 0 ? (
        <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>尚未遇到任何 NPC。</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {relationships.map((r) => (
            <div key={r.id}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginBottom: 3 }}>
                <span>{r.name}</span>
                <span style={{ fontFamily: 'var(--font-mono)', color: r.affinity >= 0 ? 'var(--mint)' : '#d94f4f' }}>
                  {r.affinity > 0 ? '+' : ''}
                  {r.affinity}
                </span>
              </div>
              <AffinityBar value={r.affinity} />
              {r.note && <div style={{ fontSize: 9.5, color: 'var(--text-dim)', marginTop: 2 }}>{r.note}</div>}
            </div>
          ))}
        </div>
      )}

    </aside>

    {/* 弹窗必须脱离固定侧栏的层叠上下文，否则正文和行动选项可能遮挡高层级的宝可梦窗口。 */}
    {typeof document !== 'undefined' && createPortal(<>
      {avatarOpen && (
        <div
          onClick={() => setAvatarOpen(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 90, padding: 20 }}
        >
          <div onClick={(e) => e.stopPropagation()} className="panel" style={{ width: 'min(460px, 96vw)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <span className="page-title" style={{ margin: 0 }}>头像</span>
              <button className="btn" style={{ padding: '4px 10px' }} onClick={() => setAvatarOpen(false)}>关闭</button>
            </div>
            <AvatarPicker
              value={playerProfile.avatarUrl}
              onChange={(v) => setPlayerProfile({ ...playerProfile, avatarUrl: v })}
              fallbackLetter={(playerName || '?')[0]?.toUpperCase()}
              size={120}
            />
          </div>
        </div>
      )}

      {infoMon && <PokemonInfoModal mon={infoMon} party={party} activeMon={playerMon} hunger={hunger.mon} onSelect={setInfoMon} onClose={() => setInfoMon(null)} />}
    </>, document.body)}
    </>
  )
}

// 交互式背包
// 按商店分类整理道具，点击后查看详情和使用选项。
// 选择一只队员恢复 HP。全复药还能解除异常状态，活力碎片只能用于倒下的宝可梦。
// 人用药品按部位减轻伤势，绷带减 10，急救包减 30。
// 异常状态药品可在对战外使用，精灵球等道具则根据对战或剧情情境使用。
const HEAL_AMOUNTS = { potion: 20, superpotion: 60, hyperpotion: 120, freshwater: 30 }
const STATUS_CURES = {
  antidote: ['psn', 'tox'], paralyzeheal: ['par'], awakening: ['slp'], burnheal: ['brn'],
  iceheal: ['frz'], fullheal: ['psn', 'tox', 'par', 'slp', 'brn', 'frz'],
}
const HUMAN_HEAL = { bandage: 10, firstaidkit: 18, medkit: 30 }

function InventoryPanel({ inventory, setInventory, party, setParty, playerMon, setPlayerMon, bodyStatus, setBodyStatus, hunger, setHunger, movesDb }) {
  const [openCat, setOpenCat] = useState('heal')
  const [openItem, setOpenItem] = useState(null) // 正在查看详情的道具 ID。
  const [feedback, setFeedback] = useState(null)

  const catalog = useMemo(() => Object.fromEntries(SHOP_ITEMS.map((it) => [it.id, it])), [])
  const grouped = useMemo(() => {
    const g = {}
    for (const it of (inventory ?? [])) {
      // 未知分类的开放世界道具也必须显示。
      const cat = displayInventoryCategory(it)
      ;(g[cat] ??= []).push(it)
    }
    return g
  }, [inventory, catalog])

  function addInventoryItem(item) {
    if (!item) return
    const resolved = resolveHeldItemByName(item) ?? item
    setInventory((cur) => {
      const list = [...(cur ?? [])]
      const idx = list.findIndex((it) => it.id === resolved.id)
      if (idx >= 0) list[idx] = { ...list[idx], qty: (list[idx].qty ?? 1) + 1 }
      else list.push({ ...resolved, id: resolved.id, name: resolved.name, qty: 1 })
      return list
    })
  }

  function consume(itemId) {
    setInventory((cur) =>
      (cur ?? [])
        .map((it) => (it.id === itemId && !it.infinite ? { ...it, qty: (it.qty ?? 1) - 1 } : it))
        .filter((it) => it.infinite || (it.qty ?? 0) > 0),
    )
  }

  function healPartyMon(item, monIndex) {
    const mon = party[monIndex]
    if (!mon) return
    const isRevive = item.id === 'revive'
    const isFull = item.id === 'fullrestore'
    if (isRevive && mon.hp > 0) {
      setFeedback(`${mon.name} 尚未倒下。活力碎片只能用于已倒下的宝可梦。`)
      return
    }
    if (!isRevive && mon.hp <= 0) {
      setFeedback(`${mon.name} 已倒下，请先使用活力碎片。`)
      return
    }
    if (!isRevive && mon.hp >= mon.maxHp && (!isFull || !mon.status)) {
      setFeedback(`${mon.name} 暂时不需要使用 ${localizeShopItem(item, 'zh').name} 。`)
      return
    }
    let newHp
    if (isRevive) newHp = Math.max(1, Math.floor(mon.maxHp / 2))
    else if (isFull) newHp = mon.maxHp
    else newHp = Math.min(mon.maxHp, mon.hp + (HEAL_AMOUNTS[item.id] ?? 20))
    const updated = { ...mon, hp: newHp, ...(isFull ? { status: null, sleepTurns: undefined, toxicCounter: undefined } : {}) }
    setParty(party.map((m, i) => (i === monIndex ? updated : m)))
    // 优先按 uid 同步出战个体，只有旧存档才按名称匹配。
    if (playerMon && isSameMon(playerMon, mon)) {
      setPlayerMon({ ...playerMon, hp: newHp, ...(isFull ? { status: null, sleepTurns: undefined, toxicCounter: undefined } : {}) })
    }
    consume(item.id)
    setFeedback(`已使用 ${localizeShopItem(item, 'zh').name} ，对象为 ${mon.name} → HP ${newHp}/${mon.maxHp}.`)
  }

  function curePartyMon(item, monIndex) {
    const mon = party[monIndex]
    const cures = STATUS_CURES[item.id] ?? []
    if (!mon || mon.hp <= 0 || !mon.status || !cures.includes(mon.status)) {
      setFeedback(`${localizeShopItem(item, 'zh').name} 无法解除以下宝可梦当前的异常状态： ${mon?.name ?? '这只宝可梦'}.`)
      return
    }
    const updated = { ...mon, status: null, sleepTurns: undefined, toxicCounter: undefined }
    setParty(party.map((entry, index) => index === monIndex ? updated : entry))
    if (playerMon && isSameMon(playerMon, mon)) setPlayerMon({ ...playerMon, status: null, sleepTurns: undefined, toxicCounter: undefined })
    consume(item.id)
    setFeedback(`已使用 ${localizeShopItem(item, 'zh').name}; ${mon.name} 已恢复正常状态。`)
  }

  // 第 72 版，神奇糖果
  // 将剧情中提及的神奇糖果实现为真实道具，使用时同步提升等级。
  function feedRareCandy(item, monIndex) {
    const mon = party[monIndex]
    if (!mon) return
    if ((mon.level ?? 1) >= 100) {
      setFeedback(`${mon.name} 已达到等级上限（Lv.100）。`)
      return
    }
    const leveled = levelUpMon(mon, movesDb)
    setParty(party.map((m, i) => (i === monIndex ? leveled : m)))
    if (playerMon && isSameMon(playerMon, mon)) setPlayerMon(leveled)
    consume(item.id)
    setFeedback(`${mon.name} 吃下了 ${localizeShopItem(item, 'zh').name} → Lv.${mon.level} ⭢ Lv.${leveled.level}! (HP ${leveled.hp}/${leveled.maxHp})`)
  }


  function equipHeldItem(item, monIndex) {
    const mon = party[monIndex]
    const equipment = resolveHeldItemByName(item)
    if (!mon || !equipment) return
    if (!equipment.holdable) {
      setFeedback(`${equipment.name} 是训练家设备，不能让宝可梦携带。`)
      return
    }
    if (!item.infinite && (item.qty ?? 1) <= 0) return
    const oldItem = mon.heldItem ? resolveHeldItemByName(mon.heldItem) : null
    if (oldItem?.id === equipment.id) {
      setFeedback(`${mon.name} 正在携带 ${equipment.name}.`)
      return
    }
    // 先计算完整结果，再调用 setState，避免同时卸下和装备道具时覆盖背包或队伍的数据。
    const updated = { ...mon, heldItem: normalizeHeldItem({ ...equipment, fromInfinite: Boolean(item.infinite) }) }
    const nextParty = party.map((m, i) => (i === monIndex ? updated : m))
    setParty(nextParty)
    if (playerMon && isSameMon(playerMon, mon)) setPlayerMon({ ...playerMon, heldItem: updated.heldItem })
    setInventory((cur) => {
      let next = (cur ?? []).map((it) => (
        it.id === item.id && !it.infinite ? { ...it, qty: (it.qty ?? 1) - 1 } : it
      )).filter((it) => it.infinite || (it.qty ?? 0) > 0)
      if (oldItem && !mon.heldItem?.fromInfinite) {
        const idx = next.findIndex((it) => it.id === oldItem.id)
        if (idx >= 0) next[idx] = { ...next[idx], qty: (next[idx].qty ?? 1) + 1 }
        else next.push({ id: oldItem.id, name: oldItem.name, qty: 1 })
      }
      return next
    })
    setFeedback(`${mon.name} 已携带 ${equipment.name}.${oldItem && !mon.heldItem?.fromInfinite ? ` ${oldItem.name} 已放回背包。` : ''}`)
  }

  function unequipHeldItem(monIndex) {
    const mon = party[monIndex]
    const oldItem = resolveHeldItemByName(mon?.heldItem)
    if (!mon || !oldItem) return
    const updated = { ...mon, heldItem: null }
    setParty(party.map((m, i) => (i === monIndex ? updated : m)))
    if (playerMon && isSameMon(playerMon, mon)) setPlayerMon({ ...playerMon, heldItem: null })
    if (!mon.heldItem?.fromInfinite) addInventoryItem(oldItem)
    setFeedback(mon.heldItem?.fromInfinite
      ? `已卸下 ${oldItem.name} ，原携带者为 ${mon.name}。无限道具仍在背包中。`
      : `已卸下 ${oldItem.name} ，原携带者为 ${mon.name} 。道具已放回背包。`)
  }


  // 第 116 版，宝可梦饰品和配件
  // 外观和角色扮演饰品使用独立槽位，不占用对战携带道具槽。
  function equipPokemonAccessory(item, monIndex) {
    const mon = party[monIndex]
    if (!mon || !isPokemonAccessoryItem(item)) return
    if (!item.infinite && (item.qty ?? 1) <= 0) return
    const accessories = Array.isArray(mon.accessories) ? mon.accessories : []
    if (accessories.some((entry) => entry?.id === item.id)) {
      setFeedback(`${pokemonDisplayName(mon)} 已佩戴 ${localizeShopItem(item, 'zh').name}.`)
      return
    }
    const accessory = {
      ...item,
      category: 'accessory',
      wearable: true,
      pokemonAccessory: true,
      fromInfinite: Boolean(item.infinite),
    }
    const updated = { ...mon, accessories: [...accessories, accessory] }
    setParty(party.map((entry, index) => index === monIndex ? updated : entry))
    if (playerMon && isSameMon(playerMon, mon)) setPlayerMon({ ...playerMon, accessories: updated.accessories })
    if (!item.infinite) consume(item.id)
    setFeedback(`${pokemonDisplayName(mon)} 已佩戴 ${localizeShopItem(item, 'zh').name}。饰品不占对战携带道具槽。`)
  }

  function unequipPokemonAccessory(monIndex, accessoryIndex) {
    const mon = party[monIndex]
    const accessories = Array.isArray(mon?.accessories) ? mon.accessories : []
    const accessory = accessories[accessoryIndex]
    if (!mon || !accessory) return
    const nextAccessories = accessories.filter((_, index) => index !== accessoryIndex)
    const updated = { ...mon, accessories: nextAccessories }
    setParty(party.map((entry, index) => index === monIndex ? updated : entry))
    if (playerMon && isSameMon(playerMon, mon)) setPlayerMon({ ...playerMon, accessories: nextAccessories })
    if (!accessory.fromInfinite) addInventoryItem({ ...accessory, fromInfinite: undefined, qty: 1 })
    setFeedback(accessory.fromInfinite
      ? `已卸下 ${accessory.name} ，原携带者为 ${pokemonDisplayName(mon)}。无限道具仍在背包中。`
      : `已卸下 ${accessory.name} ，原携带者为 ${pokemonDisplayName(mon)} 。道具已放回背包。`)
  }

  function healBodyPart(item, partKey) {
    const amount = Number(item.humanHeal) || HUMAN_HEAL[item.id] || 10
    if ((bodyStatus[partKey] ?? 0) <= 0) {
      setFeedback(`${BODY_PARTS.find((b) => b.key === partKey)?.label} 没有受伤，无需使用 ${localizeShopItem(item, 'zh').name}.`)
      return
    }
    const next = { ...bodyStatus, [partKey]: Math.max(0, (bodyStatus[partKey] ?? 0) - amount) }
    setBodyStatus(next)
    consume(item.id)
    const label = BODY_PARTS.find((b) => b.key === partKey)?.label
    setFeedback(`已使用 ${localizeShopItem(item, 'zh').name} ，对象为 ${label} → 剩余伤势 ${next[partKey]}/100.`)
  }

  function feedPlayer(item) {
    const gain = Math.max(0, Number(item.hungerPlayer) || 0)
    if (!gain) return
    if ((hunger?.player ?? 100) >= 100) {
      setFeedback('角色目前很饱，无需使用该物品。')
      return
    }
    const nextValue = Math.min(100, (hunger?.player ?? 0) + gain)
    setHunger((cur) => ({ ...cur, player: nextValue }))
    consume(item.id)
    setFeedback(`已使用 ${localizeShopItem(item, 'zh').name}，玩家饱食度 ${hunger?.player ?? 0} → ${nextValue}.`)
  }

  function feedPokemon(item, monIndex) {
    const mon = party[monIndex]
    const gain = Math.max(0, Number(item.hungerMon) || 0)
    if (!mon || !gain) return
    if ((hunger?.mon ?? 100) >= 100 && !(Number(item.friendship) > 0)) {
      setFeedback('宝可梦目前很饱，无需使用该物品。')
      return
    }
    const friendshipGain = Math.max(0, Number(item.friendship) || 0)
    const updated = friendshipGain ? { ...mon, friendship: Math.min(255, (Number(mon.friendship) || 70) + friendshipGain) } : mon
    if (updated !== mon) {
      setParty(party.map((entry, index) => index === monIndex ? updated : entry))
      if (playerMon && isSameMon(playerMon, mon)) setPlayerMon(updated)
    }
    const nextValue = Math.min(100, (hunger?.mon ?? 0) + gain)
    setHunger((cur) => ({ ...cur, mon: nextValue }))
    consume(item.id)
    setFeedback(`已让 ${mon.name} 使用 ${localizeShopItem(item, 'zh').name}，宝可梦饱食度 ${hunger?.mon ?? 0} → ${nextValue}${friendshipGain ? `，亲密度 +${friendshipGain}` : ''}.`)
  }

  if ((inventory ?? []).length === 0 && !party.some((mon) => mon?.heldItem || (mon?.accessories?.length ?? 0) > 0)) {
    return <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>空——可在故事中购买或获得物品。</div>
  }

  return (
    <div>
      {party.some((mon) => mon.heldItem) && (
        <div style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 7, marginBottom: 8 }}>
          <div style={{ fontSize: 10.5, color: 'var(--amber)', marginBottom: 5 }}>当前携带装备</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {party.map((mon, i) => mon.heldItem && (
              <div key={mon.uid ?? i} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', fontSize: 10.5 }}>
                <span title={heldItemDescription(mon.heldItem)}>{pokemonDisplayName(mon)} — {heldItemLabel(mon)}</span>
                <button className="btn" style={{ fontSize: 9.5, padding: '2px 7px' }} onClick={() => unequipHeldItem(i)}>卸下</button>
              </div>
            ))}
          </div>
        </div>
      )}
      {party.some((mon) => (mon?.accessories?.length ?? 0) > 0) && (
        <div style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 7, marginBottom: 8 }}>
          <div style={{ fontSize: 10.5, color: 'var(--mint)', marginBottom: 5 }}>✧ 当前饰品</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {party.flatMap((mon, monIndex) => (mon.accessories ?? []).map((accessory, accessoryIndex) => (
              <div key={`${mon.uid ?? monIndex}-acc-${accessory.id ?? accessoryIndex}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', fontSize: 10.5 }}>
                <span>{pokemonDisplayName(mon)} — {accessory.name}</span>
                <button className="btn" style={{ fontSize: 9.5, padding: '2px 7px' }} onClick={() => unequipPokemonAccessory(monIndex, accessoryIndex)}>卸下</button>
              </div>
            )))}
          </div>
        </div>
      )}
      {/* 显示全部分类，空分类置灰。 */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 8 }}>
        {Object.entries(SHOP_CATEGORY_LABELS).map(([cat, label]) => {
          const hasInfinite = grouped[cat]?.some((it) => it.infinite) ?? false
          const count = grouped[cat]?.reduce((n, it) => n + (it.qty ?? 0), 0) ?? 0
          return (
            <button
              key={cat}
              onClick={() => { setOpenCat(cat); setOpenItem(null) }}
              style={{
                fontSize: 9.5,
                padding: '3px 8px',
                borderRadius: 999,
                border: `1px solid ${openCat === cat ? 'var(--amber)' : 'var(--line)'}`,
                background: openCat === cat ? 'var(--bg-deep)' : 'transparent',
                color: count > 0 ? 'var(--text-hi)' : 'var(--text-dim)',
                cursor: 'pointer',
              }}
            >
              {label} {hasInfinite ? '(∞)' : count > 0 ? `(${count})` : ''}
            </button>
          )
        })}
      </div>

      {(grouped[openCat] ?? []).length === 0 ? (
        <div style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>此处为空。</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {grouped[openCat].map((it) => {
            const info = catalog[it.id] ?? resolveHeldItemByName(it) ?? it
            const isOpen = openItem === it.id
            const canHealMon = it.id in HEAL_AMOUNTS || it.id === 'fullrestore' || it.id === 'revive'
            const canCureMon = Boolean(STATUS_CURES[it.id])
            const canHealHuman = it.id in HUMAN_HEAL || Number(info?.humanHeal) > 0
            const canFeedPlayer = Number(info?.hungerPlayer) > 0
            const canFeedMon = Number(info?.hungerMon) > 0
            const canEquip = isHoldableItem(info)
            const canAccessory = isPokemonAccessoryItem(it) || isPokemonAccessoryItem(info)
            const trainerGear = isTrainerGear(info)
            return (
              <div key={it.id} style={{ border: '1px solid var(--line)', borderRadius: 7 }}>
                <button
                  onClick={() => setOpenItem(isOpen ? null : it.id)}
                  style={{
                    width: '100%', display: 'flex', justifyContent: 'space-between',
                    background: 'transparent', border: 'none', color: 'var(--text-hi)',
                    padding: '5px 8px', fontSize: 11.5, cursor: 'pointer',
                  }}
                >
                  <span data-ui-no-translate="true">{localizeShopItem(it, 'zh').name}</span>
                  <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-mid)' }}>{it.infinite ? 'x∞' : `x${it.qty}`}</span>
                </button>
                {isOpen && (
                  <div style={{ padding: '0 8px 8px', fontSize: 10.5 }}>
                    <div style={{ color: 'var(--text-dim)', marginBottom: 6 }} data-ui-no-translate="true">{localizeShopItem(it, 'zh').desc || info?.desc}</div>
                    {it.id === 'rarecandy' && (
                      <div>
                        <div style={{ marginBottom: 4 }}>给宝可梦食用（+1 级）：</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {party.map((mon, i) => (
                            <button key={i} className="btn" style={{ fontSize: 10, padding: '2px 8px', borderColor: 'var(--amber)', color: 'var(--amber)' }} onClick={() => feedRareCandy(info, i)}>
                              {pokemonDisplayName(mon)} (Lv.{mon.level})
                            </button>
                          ))}
                          {party.length === 0 && <span style={{ color: 'var(--text-dim)' }}>队伍为空。</span>}
                        </div>
                      </div>
                    )}
                    {canHealMon && (
                      <div>
                        <div style={{ marginBottom: 4 }}>使用对象：</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {party.map((mon, i) => (
                            <button key={i} className="btn" style={{ fontSize: 10, padding: '2px 8px' }} onClick={() => healPartyMon(info, i)}>
                              {pokemonDisplayName(mon)} ({mon.hp}/{mon.maxHp})
                            </button>
                          ))}
                          {party.length === 0 && <span style={{ color: 'var(--text-dim)' }}>队伍为空。</span>}
                        </div>
                      </div>
                    )}
                    {canCureMon && (
                      <div>
                        <div style={{ marginBottom: 4 }}>治疗异常状态：</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {party.map((mon, i) => (
                            <button key={mon.uid ?? i} className="btn" style={{ fontSize: 10, padding: '2px 8px' }} onClick={() => curePartyMon(info, i)}>
                              {pokemonDisplayName(mon)} {mon.status ? `[${mon.status.toUpperCase()}]` : '· 正常'}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {canHealHuman && (
                      <div>
                        <div style={{ marginBottom: 4 }}>急救部位：</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {BODY_PARTS.map((b) => (
                            <button key={b.key} className="btn" style={{ fontSize: 10, padding: '2px 8px' }} onClick={() => healBodyPart(info, b.key)}>
                              {b.label} ({bodyStatus[b.key] ?? 0})
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {canFeedPlayer && (
                      <button className="btn" style={{ fontSize: 10, padding: '3px 9px' }} onClick={() => feedPlayer(info)}>
                        饮食 · 玩家饱食度 {hunger?.player ?? 0}/100
                      </button>
                    )}
                    {canFeedMon && (
                      <div>
                        <div style={{ marginBottom: 4 }}>给宝可梦使用：</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {party.map((mon, index) => <button key={mon.uid ?? index} className="btn" style={{ fontSize: 10, padding: '2px 8px' }} onClick={() => feedPokemon(info, index)}>{pokemonDisplayName(mon)}</button>)}
                        </div>
                      </div>
                    )}
                    {canEquip && (
                      <div>
                        <div style={{ marginBottom: 4, color: 'var(--amber)' }}>让宝可梦携带：</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {party.map((mon, i) => (
                            <button key={mon.uid ?? i} className="btn" style={{ fontSize: 10, padding: '2px 8px' }} onClick={() => equipHeldItem(it, i)}>
                              {pokemonDisplayName(mon)} · 当前携带： {heldItemLabel(mon)}
                            </button>
                          ))}
                          {party.length === 0 && <span style={{ color: 'var(--text-dim)' }}>队伍为空。</span>}
                        </div>
                      </div>
                    )}
                    {canAccessory && (
                      <div>
                        <div style={{ marginBottom: 4, color: 'var(--mint)' }}>作为饰品佩戴（不占携带道具槽）：</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                          {party.map((mon, i) => (
                            <button key={mon.uid ?? i} className="btn" style={{ fontSize: 10, padding: '2px 8px' }} onClick={() => equipPokemonAccessory(it, i)}>
                              {pokemonDisplayName(mon)} · {(mon.accessories ?? []).length} 饰品
                            </button>
                          ))}
                          {party.length === 0 && <span style={{ color: 'var(--text-dim)' }}>队伍为空。</span>}
                        </div>
                      </div>
                    )}
                    {trainerGear && (
                      <div style={{ color: 'var(--text-dim)' }}>该设备保存在训练家背包中，在使用 Mega/Z/极巨化/太晶化时会自动检查；不能让宝可梦携带。</div>
                    )}
                    {!canHealMon && !canCureMon && !canHealHuman && !canFeedPlayer && !canFeedMon && !canEquip && !canAccessory && !trainerGear && it.id !== 'rarecandy' && (
                      <div style={{ color: 'var(--text-dim)' }}>该物品目前没有可直接在界面中执行的操作。</div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      {feedback && (
        <div style={{ fontSize: 10, color: 'var(--mint)', marginTop: 6 }}>{feedback}</div>
      )}
    </div>
  )
}
