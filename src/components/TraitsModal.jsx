import React, { useState } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { PERSONALITY_TRAITS, SUPERPOWERS } from '../data/characterTraits.js'
import {
  applyPerksToMon,
  resolveMechanicEffects,
  describeCustomMechanicEffects,
  syncTraitGrantedItems,
} from '../data/playerPerks.js'
import { normalizeGameMode, sanitizeTraitsForMode } from '../data/gameModes.js'

// 旅程开始前选择性格和能力
// 只有自定义描述中的明确规则才能改变数值。内置选项只用于角色扮演，取消单独的满值、经验和捕获率开关以防误触。

function ChoiceChip({ active, children, onClick, tone = 'amber', disabled = false }) {
  const color = tone === 'mint' ? 'var(--mint)' : 'var(--amber)'
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{
        border: `1px solid ${active ? color : 'var(--line)'}`,
        color: active ? color : 'var(--text-mid)',
        background: active ? `color-mix(in srgb, ${color} 9%, transparent)` : 'var(--bg-deep)',
        borderRadius: 999,
        padding: '7px 13px',
        fontSize: 12,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled && !active ? 0.45 : 1,
        transition: 'transform .15s ease, border-color .15s ease, background .15s ease',
      }}
    >
      {active ? '● ' : ''}{children}
    </button>
  )
}

function SectionHeading({ eyebrow, title, note }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ color: 'var(--amber)', fontSize: 9.5, fontWeight: 800, letterSpacing: '.14em' }}>{eyebrow}</div>
      <div style={{ color: 'var(--text-hi)', fontSize: 15, fontWeight: 750, marginTop: 2 }}>{title}</div>
      {note && <div style={{ color: 'var(--text-dim)', fontSize: 10.5, marginTop: 3, lineHeight: 1.55 }}>{note}</div>}
    </div>
  )
}

export default function TraitsModal({ onClose }) {
  const { playerTraits, setPlayerTraits, party, setParty, setPlayerMon, setInventory, storyTone, gameStarted } = useGame()
  const realistic = normalizeGameMode(storyTone) === 'realistic'
  const [draft, setDraft] = useState(() => ({
    personality: playerTraits?.personality ?? [],
    superpower: playerTraits?.superpower ?? 'none',
    customPower: playerTraits?.customPower ?? '',
    // 第 74 版，为兼容旧存档保留字段，但始终禁用内置加成。
    perks: [],
  }))

  function togglePersonality(key) {
    setDraft((d) => ({
      ...d,
      personality: d.personality.includes(key)
        ? d.personality.filter((k) => k !== key)
        : [...d.personality, key],
    }))
  }

  const safeDraft = sanitizeTraitsForMode(draft, storyTone)
  const detectedCustom = describeCustomMechanicEffects(safeDraft)
  const resolvedEffects = resolveMechanicEffects(safeDraft)

  // 组件内再次校验，防止旧页面或测试代码在旅程开始后重新打开窗口并修改性格或天赋。
  if (gameStarted) {
    return (
      <div
        onClick={onClose}
        style={{ position: 'fixed', inset: 0, zIndex: 95, padding: 18, display: 'grid', placeItems: 'center', background: 'rgba(3,8,12,.82)', backdropFilter: 'blur(8px)' }}
      >
        <div onClick={(event) => event.stopPropagation()} className="panel" style={{ width: 'min(460px, 94vw)', textAlign: 'center' }}>
          <div style={{ fontSize: 30, marginBottom: 8 }}>🔒</div>
          <div className="page-title" style={{ margin: '0 0 8px' }}>档案已锁定</div>
          <p style={{ color: 'var(--text-mid)', fontSize: 12.5, lineHeight: 1.7 }}>
            性格与天赋只能在旅程开始前选择，游戏进行中无法修改。
          </p>
          <button className="btn" style={{ marginTop: 8 }} onClick={onClose}>关闭</button>
        </div>
      </div>
    )
  }

  function save() {
    const nextTraits = sanitizeTraitsForMode(draft, storyTone)
    setPlayerTraits(nextTraits)

    // 仅在自定义描述中识别到对应规则时应用机制。
    if (resolvedEffects.maxIvEv) {
      setParty((cur) => (cur ?? []).map((m) => applyPerksToMon(m, nextTraits)))
      setPlayerMon((cur) => (cur ? applyPerksToMon(cur, nextTraits) : cur))
    }
    setInventory((cur) => syncTraitGrantedItems(cur, nextTraits))
    onClose()
  }

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 95, padding: 18,
        display: 'grid', placeItems: 'center',
        background: 'radial-gradient(circle at 50% 16%, rgba(120,200,170,.13), transparent 38%), rgba(3,8,12,.78)',
        backdropFilter: 'blur(8px)',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="panel"
        style={{
          width: 'min(760px, 96vw)', maxHeight: '91vh', overflow: 'hidden', padding: 0,
          borderRadius: 16, boxShadow: '0 28px 90px rgba(0,0,0,.52)',
        }}
      >
        <div
          style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16,
            padding: '16px 18px', borderBottom: '1px solid var(--line)',
            background: 'linear-gradient(135deg, rgba(232,184,74,.09), rgba(120,200,170,.06))',
          }}
        >
          <div>
            <div style={{ color: 'var(--amber)', fontSize: 9.5, fontWeight: 800, letterSpacing: '.15em' }}>角色档案</div>
            <div className="page-title" style={{ margin: '3px 0 0' }}>性格与能力</div>
          </div>
          <button className="btn" style={{ padding: '7px 12px' }} onClick={onClose}>✕ 关闭</button>
        </div>

        <div style={{ padding: 18, overflowY: 'auto', maxHeight: 'calc(91vh - 132px)' }}>
          <section style={{ padding: 14, border: '1px solid var(--line)', borderRadius: 12, background: 'var(--bg-deep)' }}>
            <SectionHeading
              eyebrow="性格"
              title="角色会如何反应？"
              note="可自由选择任意数量的特质。这些会稳定指导叙事，不会直接修改游戏数值。"
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
              {PERSONALITY_TRAITS.map((t) => (
                <ChoiceChip key={t.key} active={draft.personality.includes(t.key)} onClick={() => togglePersonality(t.key)}>
                  {t.label}
                </ChoiceChip>
              ))}
            </div>
          </section>

          <section style={{ marginTop: 14, padding: 14, border: '1px solid var(--line)', borderRadius: 12, background: 'var(--bg-deep)' }}>
            <SectionHeading
              eyebrow="能力"
              title={realistic ? '选择一个内置能力' : '选择角色扮演素材，或自行编写规则'}
              note={realistic
                ? '现实模式会锁定开局选择的能力；自定义能力与所有作弊效果也会在数据层被阻止。'
                : '现成选项主要影响叙事。若需要特殊机制，请选择“自定义……”。'}
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
              {SUPERPOWERS.filter((p) => !realistic || p.key !== 'custom').map((p) => (
                <ChoiceChip
                  key={p.key}
                  active={draft.superpower === p.key}
                  tone={p.key === 'custom' ? 'mint' : 'amber'}
                  disabled={realistic}
                  onClick={() => setDraft((d) => ({ ...d, superpower: p.key }))}
                >
                  {p.label}
                </ChoiceChip>
              ))}
            </div>

            {!realistic && draft.superpower === 'custom' && (
              <>
                <textarea
                  className="input"
                  style={{ width: '100%', marginTop: 12, minHeight: 112, resize: 'vertical', lineHeight: 1.65 }}
                  placeholder={'请清楚说明你想要的规则。例如：\n• 拥有的宝可梦 IV/EV 全满\n• 战后经验 ×3\n• 未出战的队员也能获得经验\n• 无限神奇糖果'}
                  value={draft.customPower}
                  onChange={(e) => setDraft((d) => ({ ...d, customPower: e.target.value }))}
                />

                <div
                  style={{
                    marginTop: 10, borderRadius: 10, padding: '11px 12px',
                    border: `1px solid ${detectedCustom.length ? 'var(--mint)' : 'var(--line)'}`,
                    background: detectedCustom.length ? 'rgba(120,200,170,.06)' : 'rgba(255,255,255,.015)',
                  }}
                >
                  <div style={{ color: detectedCustom.length ? 'var(--mint)' : 'var(--text-mid)', fontWeight: 750, fontSize: 11.5 }}>
                    {detectedCustom.length ? '✓ 应用已识别该机制' : '○ 尚未识别到明确的数值机制'}
                  </div>
                  {detectedCustom.length > 0 ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 7, marginTop: 9 }}>
                      {detectedCustom.map((label) => (
                        <div key={label} style={{ padding: '7px 9px', borderRadius: 8, background: 'rgba(0,0,0,.16)', color: 'var(--text-hi)', fontSize: 11 }}>
                          ⚙ {label}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ color: 'var(--text-dim)', fontSize: 10.5, lineHeight: 1.65, marginTop: 6 }}>
                      描述内容仍会进入叙事。只有当文字足够明确且属于已支持机制时，应用才会修改实际变量。
                    </div>
                  )}
                </div>
              </>
            )}

            {draft.superpower !== 'custom' && (
              <div style={{ marginTop: 12, padding: '9px 11px', borderRadius: 9, border: '1px dashed var(--line)', color: 'var(--text-dim)', fontSize: 10.5, lineHeight: 1.65 }}>
                标准模式：不会自动满 IV/EV，不提供经验倍率、无限神奇糖果或额外捕获率。
              </div>
            )}
          </section>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 9, padding: '13px 18px', borderTop: '1px solid var(--line)', background: 'var(--bg-panel)' }}>
          <button className="btn" onClick={onClose}>取消</button>
          <button className="btn" style={{ borderColor: 'var(--mint)', color: 'var(--mint)', paddingInline: 18 }} onClick={save}>
            ✓ 保存更改
          </button>
        </div>
      </div>
    </div>
  )
}
