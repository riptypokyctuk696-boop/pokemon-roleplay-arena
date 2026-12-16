import React, { useEffect, useMemo, useState } from 'react'
import { useGame } from '../context/GameContext.jsx'
import MonAvatar from './MonAvatar.jsx'
import TypeBadge from './TypeBadge.jsx'
import { describeNature, expProgress, isSameMon, MAX_LEVEL, pokemonDisplayName, sortMovesForDisplay } from '../data/pokemonSpecies.js'
import { abilityLabel } from '../data/pokemonAbilities.js'
import { describeFriendship, friendshipTier, normalizeFriendship } from '../data/pokemonFriendship.js'
import { heldItemDescription, heldItemLabel } from '../data/pokemonHeldItems.js'
import { genderLabel, genderRatioLabel, genderSymbol } from '../data/pokemonGender.js'

const STAT_LABELS = {
  hp: 'HP', atk: '攻击', def: '防御', spa: '特攻', spd: '特防', spe: '速度',
}

const STAT_SHORT = { hp: 'HP', atk: '攻击', def: '防御', spa: '特攻', spd: '特防', spe: '速度' }

function pct(value, max) {
  return Math.max(0, Math.min(100, (Number(value) / Math.max(1, Number(max))) * 100))
}

function moveCategory(value) {
  if (value === 'Physical') return '物理'
  if (value === 'Special') return '特殊'
  return '变化'
}

function moveAccuracy(value) {
  if (value === true || value === undefined || value === null) return '—'
  return `${value}%`
}

function PartyEntry({ mon, selected, onClick }) {
  return (
    <button className={`summary-party__entry ${selected ? 'is-selected' : ''}`} onClick={onClick} type="button">
      <span className="summary-party__sprite"><MonAvatar mon={mon} side="enemy" /></span>
      <span className="summary-party__copy">
        <strong>{pokemonDisplayName(mon)} {mon.shiny && <span title="异色" aria-label="异色">✨</span>} <span aria-label={genderLabel(mon.gender)}>{genderSymbol(mon.gender)}</span></strong>
        <span>Lv.{mon.level}{mon.status ? ` · ${mon.status}` : ''}</span>
        <span className="summary-party__hp"><i style={{ width: `${pct(mon.hp, mon.maxHp)}%` }} /></span>
        <small>{mon.hp}/{mon.maxHp}</small>
      </span>
    </button>
  )
}

function MoveRow({ move, index, onToggleStar, displayName }) {
  return (
    <div className="summary-move">
      <button
        className="summary-move__number"
        type="button"
        aria-label={move.starred ? `取消置顶 ${displayName}` : `置顶 ${displayName}`}
        title={move.starred ? '取消收藏' : '标记星标，将招式置顶'}
        onClick={() => onToggleStar?.(!move.starred)}
        style={{ cursor: 'pointer', color: move.starred ? '#e5a91a' : undefined, border: 0, background: 'transparent', padding: 0 }}
      >{move.starred ? '★' : '☆'}</button>
      <div className="summary-move__main">
        <div className="summary-move__name" title={displayName !== move.name ? move.name : undefined}>{displayName}</div>
        <div className="summary-move__meta">
          <TypeBadge type={move.type ?? 'normal'} />
          <span>{moveCategory(move.category)}</span>
          <span>威力 {move.power > 0 ? move.power : '—'}</span>
          <span>命中 {moveAccuracy(move.accuracy)}</span>
          <span>PP {move.pp ?? '—'}</span>
        </div>
        {move.description && <p>{move.description}</p>}
      </div>
    </div>
  )
}

export default function PokemonInfoModal({ mon, party = [], activeMon = null, hunger = null, onSelect, onClose }) {
  const { setPokemonMoveStar, setPokemonNickname, getMoveDisplayName } = useGame()
  const [tab, setTab] = useState('summary')
  const [nicknameDraft, setNicknameDraft] = useState(String(mon?.nickname ?? ''))
  const current = useMemo(() => {
    if (!mon) return null
    return party.find((candidate) => isSameMon(candidate, mon)) ?? mon
  }, [mon, party])
  useEffect(() => { setNicknameDraft(String(current?.nickname ?? '')) }, [current?.uid, current?.nickname])
  if (!current) return null

  const bonded = normalizeFriendship(current)
  const friendship = friendshipTier(bonded.friendship)
  const exp = expProgress(current)
  const maxed = (current.level ?? 1) >= MAX_LEVEL
  const currentHunger = activeMon && isSameMon(activeMon, current) ? hunger : null
  const statValues = Object.keys(STAT_LABELS).map((key) => Number(key === 'hp' ? current.maxHp : current.stats?.[key])).filter(Number.isFinite)
  const maxDisplayedStat = Math.max(1, ...statValues)
  const evTotal = Object.keys(STAT_LABELS).reduce((sum, key) => sum + Math.max(0, Number(current.evs?.[key]) || 0), 0)

  return (
    <div className="pokemon-summary" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="pokemon-summary-title">
      <div className="pokemon-summary__window" onClick={(event) => event.stopPropagation()}>
        <aside className="summary-party">
          <div className="summary-party__title">队伍</div>
          {(party.length ? party : [current]).map((entry) => (
            <PartyEntry
              key={entry.uid ?? `${entry.name}-${entry.level}`}
              mon={entry}
              selected={isSameMon(entry, current)}
              onClick={() => {
                onSelect?.(entry)
                setTab('summary')
              }}
            />
          ))}
        </aside>

        <section className="pokemon-summary__content">
          <header className="pokemon-summary__header">
            <div>
              <div className="pokemon-summary__eyebrow">宝可梦详情</div>
              <h2 id="pokemon-summary-title">{pokemonDisplayName(current)} {current.shiny && <em className="summary-shiny-badge" title="异色宝可梦">✨ 异色</em>} <b title={genderLabel(current.gender)}>{genderSymbol(current.gender)}</b> <span>Lv.{current.level}</span></h2>
              {current.nickname && <div style={{ color: 'var(--text-dim)', fontSize: 11, marginTop: 3 }}>种类： {current.name}</div>}
              <div className="pokemon-summary__types">{(current.types ?? []).map((type) => <TypeBadge key={type} type={type} />)}</div>
            </div>
            <button className="pokemon-summary__close" onClick={onClose} type="button">关闭</button>
          </header>

          <nav className="pokemon-summary__tabs" aria-label="宝可梦信息页">
            {[['summary', '信息'], ['stats', '能力值'], ['moves', `招式 (${current.moves?.length ?? 0})`]].map(([key, label]) => (
              <button key={key} className={tab === key ? 'is-active' : ''} onClick={() => setTab(key)} type="button">{label}</button>
            ))}
          </nav>

          {tab === 'summary' && (
            <div className="summary-page summary-page--overview">
              <div className="summary-hero">
                <div className="summary-hero__sprite"><MonAvatar mon={current} side="enemy" /></div>
                <div className="summary-hero__bars">
                  <div className="summary-bar__label"><span>HP</span><strong>{current.hp}/{current.maxHp}</strong></div>
                  <div className="summary-bar summary-bar--hp"><i style={{ width: `${pct(current.hp, current.maxHp)}%` }} /></div>
                  <div className="summary-bar__label"><span>经验</span><strong>{maxed ? '已满' : `${exp.current}/${exp.need}`}</strong></div>
                  <div className="summary-bar summary-bar--exp"><i style={{ width: `${exp.ratio * 100}%` }} /></div>
                  {currentHunger !== null && currentHunger !== undefined && (
                    <>
                      <div className="summary-bar__label"><span>饱食度</span><strong>{currentHunger}/100</strong></div>
                      <div className="summary-bar summary-bar--hunger"><i style={{ width: `${currentHunger}%` }} /></div>
                    </>
                  )}
                </div>
              </div>

              <div className="summary-info-grid">
                <div className="summary-info-card" style={{ gridColumn: '1 / -1' }}>
                  <span>昵称</span>
                  <div style={{ display: 'flex', gap: 7, alignItems: 'center', flexWrap: 'wrap', marginTop: 4 }}>
                    <input
                      value={nicknameDraft}
                      maxLength={40}
                      placeholder={`留空 = ${current.name}`}
                      onChange={(event) => setNicknameDraft(event.target.value)}
                      onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); setPokemonNickname(current, nicknameDraft) } }}
                      style={{ flex: '1 1 180px', minWidth: 0 }}
                    />
                    <button className="btn" type="button" onClick={() => setPokemonNickname(current, nicknameDraft)}>保存昵称</button>
                    {current.nickname && <button className="btn" type="button" onClick={() => { setNicknameDraft(''); setPokemonNickname(current, '') }}>使用种类名称</button>}
                  </div>
                  <small>适用于所有模式；会同步同一个体在出战、队伍与 PC 中的数据。</small>
                </div>
                <div className="summary-info-card">
                  <span>个体 ID</span><strong>{current.pokemonId ?? current.uid ?? '—'}</strong><small>{current.shiny ? '✨ 异色' : '普通配色'} · {current.sizeClass ?? 'average'}</small>
                </div>
                <div className="summary-info-card">
                  <span>性别</span><strong>{genderSymbol(current.gender)} {genderLabel(current.gender)}</strong><small>{genderRatioLabel(current)}</small>
                </div>
                <div className="summary-info-card">
                  <span>性格</span><strong>{describeNature(current.nature)}</strong>
                </div>
                <div className="summary-info-card">
                  <span>特性</span><strong>{abilityLabel(current)}</strong><small>{current.abilityHidden ? '隐藏特性' : '个体特性'}</small>
                </div>
                <div className="summary-info-card">
                  <span>亲密度</span><strong>{describeFriendship(bonded)}</strong><small>{friendship.note}</small>
                </div>
                <div className="summary-info-card" title={heldItemDescription(current.heldItem)}>
                  <span>携带道具</span><strong>{heldItemLabel(current)}</strong><small>{current.heldItem ? heldItemDescription(current.heldItem) : '未携带道具'}</small>
                </div>
                <div className="summary-info-card">
                  <span>饰品 / 配件</span>
                  <strong>{(current.accessories?.length ?? 0) ? `${current.accessories.length} 件` : '没有'}</strong>
                  <small>{(current.accessories ?? []).map((item) => item.name).join(', ') || '用于外观或角色扮演的独立饰品，不占对战携带道具槽'}</small>
                </div>
                <div className="summary-info-card">
                  <span>状态</span><strong>{current.status || '正常'}</strong><small>{current.hp <= 0 ? '已倒下' : '可以战斗'}</small>
                </div>
                <div className="summary-info-card">
                  <span>距下一级所需 EXP</span><strong>{maxed ? '已达到 Lv.100' : `${Math.max(0, exp.need - exp.current)} EXP`}</strong><small>{maxed ? '无法继续升级' : `目标 Lv.${current.level + 1}`}</small>
                </div>
                <div className="summary-info-card">
                  <span>奖章 / 证章</span><strong>{(current.ribbons?.length ?? 0)} / {(current.marks?.length ?? 0)}</strong><small>{[...(current.ribbons ?? []), ...(current.marks ?? [])].join(', ') || '暂无个体称号'}</small>
                </div>
                {(current.customAttributes?.appearanceNote || current.customAttributes?.visualTraits) && (
                  <div className="summary-info-card">
                    <span>已确立的外观设定</span>
                    <strong>{current.customAttributes?.visualTraits || '特殊外观'}</strong>
                    <small>{current.customAttributes?.appearanceNote || current.customAttributes?.visualTraits}</small>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'stats' && (
            <div className="summary-page summary-page--stats">
              <div className="summary-stat-panel">
                <div className="summary-build__title">实际战斗能力值</div>
                <div className="summary-stat-list">
                  {Object.entries(STAT_LABELS).map(([key, label]) => {
                    const value = key === 'hp' ? current.maxHp : current.stats?.[key]
                    const numeric = Number(value)
                    return (
                      <div className="summary-stat" key={key}>
                        <span>{label}</span>
                        <strong>{Number.isFinite(numeric) ? numeric : '—'}</strong>
                        <div aria-hidden="true"><i style={{ width: `${Number.isFinite(numeric) ? pct(numeric, maxDisplayedStat) : 0}%` }} /></div>
                      </div>
                    )
                  })}
                </div>
                <p className="summary-stat-note">这是综合等级、种族值、IV、EV 与性格后，战斗实际使用的最终能力值。横条仅用于直观比较这只宝可梦自身的六项能力。</p>
              </div>

              <div className="summary-build-stack">
                <div className="summary-build summary-build--ivs">
                  <div className="summary-build__title">IV — 个体值</div>
                  <div className="summary-build__grid">
                    {Object.keys(STAT_LABELS).map((key) => {
                      const iv = Number(current.ivs?.[key])
                      return (
                        <div key={key}>
                          <span>{STAT_SHORT[key]}</span>
                          <strong>{Number.isFinite(iv) ? iv : '—'}</strong>
                          <small>{Number.isFinite(iv) ? `${iv}/31` : '未知'}</small>
                          <div className="summary-build__meter" aria-hidden="true"><i style={{ width: `${Number.isFinite(iv) ? pct(iv, 31) : 0}%` }} /></div>
                        </div>
                      )
                    })}
                  </div>
                  <p>IV 是每项能力的先天潜力，标准范围为 0–31，与 EV 不同。</p>
                </div>

                <div className="summary-build summary-build--evs">
                  <div className="summary-build__heading">
                    <div className="summary-build__title">EV — 努力值</div>
                    <b>总计 {evTotal}</b>
                  </div>
                  <div className="summary-build__grid">
                    {Object.keys(STAT_LABELS).map((key) => {
                      const ev = Math.max(0, Number(current.evs?.[key]) || 0)
                      return (
                        <div key={key}>
                          <span>{STAT_SHORT[key]}</span>
                          <strong>{ev}</strong>
                          <small>{ev}/252</small>
                          <div className="summary-build__meter summary-build__meter--ev" aria-hidden="true"><i style={{ width: `${pct(ev, 252)}%` }} /></div>
                        </div>
                      )
                    })}
                  </div>
                  <p>EV 可通过训练或道具提升。标准规则：单项最多 252、总和最多 510；若玩家在沙盒中选择自由配置，则可以突破总和限制。</p>
                </div>
              </div>
            </div>
          )}

          {tab === 'moves' && (
            <div className="summary-page summary-page--moves">
              <div className="summary-moves__head">
                <div><strong>当前招式表</strong><span>招式数量不限。点击 ☆ 可将常用招式固定到顶部。</span></div>
                {current.pendingMoveLearns?.length > 0 && <b>{current.pendingMoveLearns.length} 个待学习招式</b>}
              </div>
              <div className="summary-moves__list">
                {sortMovesForDisplay(current.moves).map((move, index) => (
                  <MoveRow
                    key={`${move.id ?? move.name}-${index}`}
                    move={move}
                    index={index}
                    displayName={getMoveDisplayName(move)}
                    onToggleStar={(starred) => setPokemonMoveStar(current, move.id ?? move.name, starred)}
                  />
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
