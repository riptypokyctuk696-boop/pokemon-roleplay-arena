import React, { useState, useEffect, useRef } from 'react'
import { useGame, healPartyMember } from '../context/GameContext.jsx'
import { musicManager } from '../utils/musicManager.js'
import { POKECENTER_TRACK_KEYS } from '../data/musicTracks.js'
import { pokemonDisplayName, isSameMon } from '../data/pokemonSpecies.js'
import MonAvatar from './MonAvatar.jsx'

// 第 71 版，宝可梦中心
// 战后不再自动恢复 HP，服务台提供两个选项。
// 治疗时护士接过精灵球托盘，设备启动后全队恢复健康。
// PC 盒子可通过拖放在队伍和盒子间移动宝可梦。
// 打开时播放中心音乐，关闭时恢复。

const BALL_SPIN_MS = 2600

/* 恢复设备动画使用的 SVG 精灵球。 */
function Ball({ size = 34, delay = 0, spinning }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      style={{
        display: 'block',
        animation: spinning ? `pc-ball-spin 1.1s ${delay}ms linear infinite` : 'none',
        filter: spinning ? 'drop-shadow(0 0 6px rgba(233,106,92,0.85))' : 'none',
        transition: 'filter 0.3s ease',
      }}
    >
      <circle cx="20" cy="20" r="18" fill="#eef3f6" stroke="#0d131a" strokeWidth="2" />
      <path d="M2 20a18 18 0 0136 0z" fill="#ea6a5c" stroke="#0d131a" strokeWidth="2" />
      <line x1="2" y1="20" x2="38" y2="20" stroke="#0d131a" strokeWidth="2" />
      <circle cx="20" cy="20" r="6" fill="#eef3f6" stroke="#0d131a" strokeWidth="2" />
      <circle cx="20" cy="20" r="2.4" fill="#0d131a" />
    </svg>
  )
}

/* 可拖放的宝可梦格子。 */
function MonSlot({ mon, from, index, onDragStart, onDrop, selected, onClick, empty }) {
  if (!mon) {
    return (
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); onDrop?.(from, index) }}
        onClick={() => onClick?.(from, index)}
        style={{
          aspectRatio: '1', border: '1px dashed var(--line)', borderRadius: 8,
          background: 'var(--bg-deep)', display: 'flex', alignItems: 'center',
          justifyContent: 'center', color: 'var(--text-dim)', fontSize: 13,
          cursor: empty ? 'default' : 'pointer',
        }}
      >
        —
      </div>
    )
  }
  const hpRatio = Math.max(0, Math.min(1, (mon.hp ?? 0) / Math.max(1, mon.maxHp ?? 1)))
  const fainted = (mon.hp ?? 0) <= 0
  return (
    <div
      draggable
      onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; onDragStart?.(from, index) }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); onDrop?.(from, index) }}
      onClick={() => onClick?.(from, index)}
      title={`${pokemonDisplayName(mon)} Lv${mon.level} — ${mon.hp}/${mon.maxHp} HP${fainted ? ' （已倒下）' : ''}`}
      style={{
        aspectRatio: '1', borderRadius: 8, padding: 3, cursor: 'grab',
        border: `1px solid ${selected ? 'var(--amber)' : 'var(--line)'}`,
        background: selected ? 'rgba(232,184,74,0.12)' : 'var(--bg-deep)',
        display: 'flex', flexDirection: 'column', alignItems: 'center',
        justifyContent: 'center', overflow: 'hidden', position: 'relative',
        opacity: fainted ? 0.55 : 1,
      }}
    >
      <MonAvatar
        mon={mon}
        side="enemy"
        size={54}
        title={`${pokemonDisplayName(mon)}${mon.shiny ? ' · 异色' : ''}`}
        style={{ maxWidth: '72%', maxHeight: '56%', filter: fainted ? 'grayscale(1)' : 'none' }}
      />
      <span style={{ fontSize: 8, fontFamily: 'var(--font-mono)', color: 'var(--text-mid)', lineHeight: 1.3 }}>
        {mon.shiny ? '✨ ' : ''}Lv{mon.level}
      </span>
      <div style={{ width: '80%', height: 3, borderRadius: 999, background: 'var(--bg-panel)', overflow: 'hidden', marginTop: 1 }}>
        <div
          style={{
            width: `${hpRatio * 100}%`, height: '100%',
            background: hpRatio < 0.25 ? '#d94f4f' : hpRatio < 0.5 ? '#e8b84a' : 'var(--mint)',
          }}
        />
      </div>
    </div>
  )
}

export default function PokecenterModal({ onGameplay, centerName, initialTab = 'menu', onClose, onFinish }) {
  const { party, pcBox, playerMon } = useGame()
  const [tab, setTab] = useState(initialTab) // menu | heal | pc
  const [healing, setHealing] = useState(false)
  const [healed, setHealed] = useState(false)
  const dragRef = useRef(null) // {from:'party'|'pc', index}
  const [picked, setPicked] = useState(null) // 支持移动端点击选择。

  // 打开时切换至宝可梦中心音乐，关闭时恢复。
  useEffect(() => {
    musicManager.pushOverride('pokecenter', POKECENTER_TRACK_KEYS)
    return () => musicManager.popOverride('pokecenter')
  }, [])

  const hurt = [...(party ?? [])].filter((m) => (m.hp ?? 0) < (m.maxHp ?? 0) || m.status)

  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])

  function startHeal() {
    if (healing || healed || timer.current || !party?.length) return
    setTab('heal')
    setHealing(true)
    timer.current = setTimeout(() => {
      timer.current = null
      const events = party.map(mon => ({
        type: 'pokemon_healed', uid: mon.uid, target: mon.name,
        beforeHp: mon.hp, afterHp: mon.maxHp, statusBefore: mon.status ?? null,
      }))
      const changes = { party: party.map(healPartyMember), playerMon: healPartyMember(playerMon) }
      const receipt = onGameplay({ events, changes })
      setHealing(false)
      setHealed(Boolean(receipt))
      if (!receipt) setTab('menu')
    }, BALL_SPIN_MS)
  }

  // 在队伍和 PC 盒子之间移动宝可梦
  // 队伍必须保留 1 至 6 只。拖到空格为移动，拖到已有宝可梦的格子为交换。
  function moveMon(from, fromIdx, to, toIdx) {
    const p = [...(party ?? [])]
    const b = [...(pcBox ?? [])]
    const src = from === 'party' ? p : b
    const dst = to === 'party' ? p : b
    const mon = src[fromIdx]
    if (!mon) return
    if (from === to && fromIdx === toIdx) return
    if (from === 'party' && to === 'pc' && p.length <= 1) {
      window.alert('队伍中必须至少保留 1 只宝可梦。')
      return
    }
    const target = dst[toIdx]
    if (target) {
      // 交换不改变双方数量，无需检查容量。
      src[fromIdx] = target
      dst[toIdx] = mon
    } else {
      // 仅跨列表移动时校验容量。队伍内部重排时数量不变，不能因已有六只而拒绝。
      if (to === 'party' && from !== 'party' && p.length >= 6) return
      src.splice(fromIdx, 1)
      if (to === 'party') dst.push(mon)
      else dst.splice(Math.min(toIdx, dst.length), 0, mon)
    }
    const transfer = (member, origin, destination, before, after) => ({
      type: 'pc_transfer', uid: member.uid, species: member.species || member.name,
      nickname: member.nickname ?? '', from: origin, to: destination, fromIndex: before, toIndex: after,
    })
    const events = [transfer(mon, from, to, fromIdx, dst.indexOf(mon))]
    if (target) events.push(transfer(target, to, from, toIdx, src.indexOf(target)))
    const changes = { party: p.filter(Boolean), pcBox: b.filter(Boolean) }
    if (playerMon && !p.some(m => m && isSameMon(m, playerMon))) changes.playerMon = changes.party[0] ?? null
    onGameplay({ events, changes })
  }

  function handleDragStart(from, index) { dragRef.current = { from, index }; setPicked(null) }
  function handleDrop(to, toIdx) {
    const d = dragRef.current
    dragRef.current = null
    if (d) moveMon(d.from, d.index, to, toIdx)
  }
  // 也可先点击选择宝可梦，再点击目标位置，适合手机操作。
  function handleClick(where, index) {
    if (!picked) {
      const list = where === 'party' ? party : pcBox
      if (!list?.[index]) return
      setPicked({ from: where, index })
      return
    }
    moveMon(picked.from, picked.index, where, index)
    setPicked(null)
  }

  const boxSlots = Math.max(30, (pcBox ?? []).length + 6)

  return (
    <div
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.68)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: 20 }}
    >
      <style>{`
        @keyframes pc-ball-spin { from { transform: rotate(0deg) } to { transform: rotate(360deg) } }
        @keyframes pc-ball-rise { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-9px) } }
        @keyframes pc-glow { 0%,100% { opacity: 0.35 } 50% { opacity: 1 } }
      `}</style>

      <div
        onClick={(e) => e.stopPropagation()}
        className="panel"
        style={{ width: 'min(620px, 96vw)', maxHeight: '90vh', overflowY: 'auto' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <span className="page-title" style={{ margin: 0 }}>✚ {centerName || '宝可梦中心'}</span>
          <button className="btn" style={{ padding: '4px 10px' }} onClick={onClose}>关闭</button>
        </div>

        {/* 服务台的两个选项 */}
        {tab === 'menu' && (
          <>
            <p style={{ fontSize: 12.5, color: 'var(--text-mid)', margin: '0 0 16px', lineHeight: 1.7 }}>
              “欢迎来到宝可梦中心！我们可以为你的宝可梦治疗，你也可以使用 PC 整理队伍。”
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <button
                onClick={startHeal}
                style={{
                  border: '1px solid #e05a5a', background: 'var(--bg-deep)', borderRadius: 12,
                  padding: '22px 10px', cursor: 'pointer', color: 'inherit',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10,
                }}
              >
                {/* 红十字 */}
                <svg width="46" height="46" viewBox="0 0 40 40">
                  <rect x="15" y="4" width="10" height="32" rx="2.5" fill="#e05a5a" />
                  <rect x="4" y="15" width="32" height="10" rx="2.5" fill="#e05a5a" />
                </svg>
                <span style={{ fontSize: 14, fontWeight: 700, color: '#e05a5a' }}>治疗</span>
                <span style={{ fontSize: 10.5, color: 'var(--text-dim)', textAlign: 'center', lineHeight: 1.5 }}>
                  {hurt.length > 0
                    ? `${hurt.length} 只宝可梦受伤`
                    : '全队状态良好'}
                </span>
              </button>

              <button
                onClick={() => setTab('pc')}
                style={{
                  border: '1px solid var(--mint)', background: 'var(--bg-deep)', borderRadius: 12,
                  padding: '22px 10px', cursor: 'pointer', color: 'inherit',
                  display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10,
                }}
              >
                {/* 电脑屏幕 */}
                <svg width="46" height="46" viewBox="0 0 40 40">
                  <rect x="4" y="6" width="32" height="22" rx="3" fill="none" stroke="var(--mint)" strokeWidth="2.5" />
                  <rect x="8" y="10" width="24" height="14" rx="1.5" fill="var(--mint)" opacity="0.25" />
                  <rect x="15" y="30" width="10" height="3" fill="var(--mint)" />
                  <rect x="10" y="33" width="20" height="3" rx="1.5" fill="var(--mint)" />
                </svg>
                <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--mint)' }}>PC</span>
                <span style={{ fontSize: 10.5, color: 'var(--text-dim)', textAlign: 'center', lineHeight: 1.5 }}>
                  队伍 {(party ?? []).length}/6 · 盒子 {(pcBox ?? []).length} 只
                </span>
              </button>
            </div>
          </>
        )}

        {/* 治疗时的旋转精灵球动画 */}
        {tab === 'heal' && (
          <div style={{ textAlign: 'center', padding: '10px 0 4px' }}>
            {/* 恢复设备的托盘 */}
            <div
              style={{
                display: 'inline-flex', gap: 14, padding: '20px 26px', borderRadius: 14,
                background: 'var(--bg-deep)', border: '1px solid var(--line)',
                boxShadow: healing ? '0 0 26px rgba(233,106,92,0.35)' : 'none',
                transition: 'box-shadow 0.4s ease',
              }}
            >
              {Array.from({ length: Math.max(1, Math.min(6, (party ?? []).length || 1)) }).map((_, i) => (
                <div key={i} style={{ animation: healing ? `pc-ball-rise 1.1s ${i * 140}ms ease-in-out infinite` : 'none' }}>
                  <Ball delay={i * 140} spinning={healing} />
                </div>
              ))}
            </div>

            <p style={{ fontSize: 13.5, color: healed ? 'var(--mint)' : 'var(--text-mid)', marginTop: 20, lineHeight: 1.8 }}>
              {healing ? (
                <span style={{ animation: 'pc-glow 1.2s ease-in-out infinite' }}>
                  设备正在运行……请稍候。
                </span>
              ) : (
                <>
                  “你的宝可梦已经完全恢复健康！”
                  <br />
                  <span style={{ fontSize: 11.5, color: 'var(--text-dim)' }}>
                    全队 HP 已完全恢复，并清除了所有异常状态。
                  </span>
                </>
              )}
            </p>

            {!healing && (
              <div className="btn-row" style={{ justifyContent: 'center', marginTop: 8 }}>
                <button className="btn" onClick={() => setTab('menu')}>返回服务台</button>
                <button
                  className="btn"
                  style={{ borderColor: 'var(--mint)', color: 'var(--mint)' }}
                  onClick={() => onFinish?.('heal')}
                >
                  离开宝可梦中心
                </button>
              </div>
            )}
          </div>
        )}

        {/* PC 盒子 */}
        {tab === 'pc' && (
          <div>
            <p style={{ fontSize: 11.5, color: 'var(--text-dim)', margin: '0 0 12px', lineHeight: 1.6 }}>
              拖放宝可梦即可在队伍和盒子间移动，也可以先选中宝可梦，再点击目标位置。若目标位置已有宝可梦，双方会交换位置。队伍中必须至少保留 1 只宝可梦。
              {picked && <strong style={{ color: 'var(--amber)' }}> — 已选中，点击目标位置进行移动。</strong>}
            </p>

            <div style={{ fontSize: 11.5, color: 'var(--text-mid)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.6 }}>
              队伍（{(party ?? []).length}/6)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6, marginBottom: 18 }}>
              {Array.from({ length: 6 }).map((_, i) => (
                <MonSlot
                  key={`p${i}`}
                  mon={(party ?? [])[i]}
                  from="party"
                  index={i}
                  onDragStart={handleDragStart}
                  onDrop={handleDrop}
                  onClick={handleClick}
                  selected={picked?.from === 'party' && picked.index === i}
                />
              ))}
            </div>

            <div style={{ fontSize: 11.5, color: 'var(--text-mid)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: 0.6 }}>
              PC 盒子（{(pcBox ?? []).length} 只）
            </div>
            <div
              style={{
                display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6,
                maxHeight: 250, overflowY: 'auto', padding: 6,
                border: '1px solid var(--line)', borderRadius: 10, background: 'var(--bg-deep)',
              }}
            >
              {Array.from({ length: boxSlots }).map((_, i) => (
                <MonSlot
                  key={`b${i}`}
                  mon={(pcBox ?? [])[i]}
                  from="pc"
                  index={i}
                  onDragStart={handleDragStart}
                  onDrop={handleDrop}
                  onClick={handleClick}
                  selected={picked?.from === 'pc' && picked.index === i}
                />
              ))}
            </div>

            <div className="btn-row" style={{ justifyContent: 'space-between', marginTop: 14 }}>
              <button className="btn" onClick={() => { setPicked(null); setTab('menu') }}>返回服务台</button>
              <button
                className="btn"
                style={{ borderColor: 'var(--mint)', color: 'var(--mint)' }}
                onClick={() => onFinish?.('pc')}
              >
                离开宝可梦中心
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
