import React from 'react'
import { useGame } from '../context/GameContext.jsx'
import { actionChoiceLabel } from '../utils/actionChoices.js'

export default function ActionChoices({ choices = [], pending = false, disabled = false, onChoose, onRefresh }) {
  const { uiLanguage } = useGame()
  if (!pending && !choices.length) return null
  return (
    <section className="action-choices" aria-label="建议行动选项">
      <div className="action-choices__head">
        <div>
          <div className="action-choices__eyebrow">下一步</div>
          <div className="action-choices__title">✦ 行动选择</div>
        </div>
        <div className="action-choices__controls">
          <span className="action-choices__hint">点击填入 · 发送前仍可编辑</span>
          {onRefresh && (
            <button
              type="button"
              className="action-choices__refresh"
              disabled={disabled || pending}
              onClick={onRefresh}
              title="丢弃当前建议，并根据本回合正文重新生成"
            >
              {pending ? '↻ 正在生成…' : '↻ 重新生成建议'}
            </button>
          )}
        </div>
      </div>
      {pending && !choices.length ? (
        <div className="action-choices__loading"><span /> 正在读取情境并准备建议……</div>
      ) : (
        <div className="action-choices__grid">
          {choices.map((choice, index) => (
            <button
              key={`${choice.id ?? index}-${choice.text}`}
              type="button"
              className="action-choice"
              disabled={disabled}
              onClick={() => onChoose?.(choice)}
              title="将此行动填入输入框"
            >
              <span className="action-choice__badge">{choice.id ?? String.fromCharCode(65 + index)}</span>
              <span className="action-choice__body">
                <span className="action-choice__label">{actionChoiceLabel(index, uiLanguage)}</span>
                <span className="action-choice__text">{choice.text}</span>
              </span>
              <span className="action-choice__arrow" aria-hidden="true">↗</span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
