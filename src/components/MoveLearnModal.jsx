import React from 'react'
import { useGame } from '../context/GameContext.jsx'
import { isSameMon, resolvePendingMoveLearn } from '../data/pokemonSpecies.js'
import MonAvatar from './MonAvatar.jsx'
import TypeBadge from './TypeBadge.jsx'

function accuracyLabel(value) {
  if (value === true || value === undefined || value === null) return '—'
  return `${value}%`
}

function categoryLabel(value) {
  if (value === 'Physical') return '物理'
  if (value === 'Special') return '特殊'
  return '变化'
}

function MoveFacts({ move, compact = false }) {
  return (
    <div className={`move-learn__facts ${compact ? 'move-learn__facts--compact' : ''}`}>
      <TypeBadge type={move.type ?? 'normal'} />
      <span>{categoryLabel(move.category)}</span>
      <span>威力 {move.power > 0 ? move.power : '—'}</span>
      <span>命中 {accuracyLabel(move.accuracy)}</span>
      <span>PP {move.pp ?? '—'}</span>
    </div>
  )
}

export default function MoveLearnModal() {
  const { party, setParty, playerMon, setPlayerMon, getMoveDisplayName } = useGame()
  const partyTarget = (party ?? []).find((mon) => mon?.pendingMoveLearns?.length)
  const target = partyTarget ?? (playerMon?.pendingMoveLearns?.length ? playerMon : null)
  if (!target) return null

  const candidate = target.pendingMoveLearns[0]
  const candidateDisplayName = getMoveDisplayName(candidate)
  const queueCount = target.pendingMoveLearns.length

  function commit(options) {
    const updated = resolvePendingMoveLearn(target, options)
    setParty((cur) => (cur ?? []).map((mon) => (isSameMon(mon, target) ? updated : mon)))
    if (playerMon && isSameMon(playerMon, target)) setPlayerMon(updated)
  }

  return (
    <div className="move-learn" role="dialog" aria-modal="true" aria-labelledby="move-learn-title">
      <div className="move-learn__window">
        <header className="move-learn__header">
          <div>
            <div className="move-learn__eyebrow">学习新招式</div>
            <h2 id="move-learn-title">{target.name} 想要学习 {candidateDisplayName}!</h2>
          </div>
          <div className="move-learn__queue">还有 {queueCount} 招式</div>
        </header>

        <div className="move-learn__body">
          <section className="move-learn__mon-card">
            <div className="move-learn__sprite"><MonAvatar mon={target} side="enemy" /></div>
            <div className="move-learn__mon-name">{target.name}</div>
            <div className="move-learn__level">Lv.{target.level}</div>
            <div className="move-learn__hp-label">HP {target.hp}/{target.maxHp}</div>
            <div className="move-learn__hp-track">
              <div style={{ width: `${Math.max(0, Math.min(100, ((target.hp ?? 0) / Math.max(1, target.maxHp ?? 1)) * 100))}%` }} />
            </div>
            <p>宝可梦可以保留多个招式；学习新招式不会删除旧招式。</p>
          </section>

          <section className="move-learn__moves-panel">
            <div className="move-learn__new-move">
              <div className="move-learn__new-label">新招式 · Lv.{candidate.learnedAtLevel ?? target.level}</div>
              <div className="move-learn__new-name" title={candidateDisplayName !== candidate.name ? candidate.name : undefined}>{candidateDisplayName}</div>
              <MoveFacts move={candidate} />
              <p>{candidate.description || '宝可梦达到该等级时可学会此招式。'}</p>
            </div>

            <div className="move-learn__list-title">已会招式</div>
            <div className="move-learn__move-list">
              {(target.moves ?? []).map((move, index) => (
                <button
                  key={`${move.name}-${index}`}
                  type="button"
                  className="move-learn__move-row"
                  disabled
                  title={`${target.name} 仍会保留 ${getMoveDisplayName(move)}`}
                >
                  <span className="move-learn__slot">{index + 1}</span>
                  <span className="move-learn__move-copy">
                    <strong title={getMoveDisplayName(move) !== move.name ? move.name : undefined}>{getMoveDisplayName(move)}</strong>
                    <MoveFacts move={move} compact />
                  </span>
                  <span className="move-learn__forget">保留</span>
                </button>
              ))}
            </div>
          </section>
        </div>

        <footer className="move-learn__actions">
          <button className="move-learn__primary" type="button" onClick={() => commit({})}>
            学习 {candidateDisplayName}
          </button>
          <button className="move-learn__skip" type="button" onClick={() => commit({ skip: true })}>
            不学习此招式
          </button>
        </footer>
      </div>
    </div>
  )
}
