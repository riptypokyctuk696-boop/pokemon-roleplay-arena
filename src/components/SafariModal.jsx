import { captureEvent } from '../services/gameplayLedger.js'
import React, { useState, useEffect, useRef } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { chatCompletion } from '../services/aiClient.js'
import { buildStoryLanguageInstruction, resolveStoryLanguage } from '../i18n/storyLanguage.js'
import { cleanAiOutput } from '../utils/outputCleanup.js'
import MonAvatar from './MonAvatar.jsx'
import TypeBadge from './TypeBadge.jsx'
import { musicManager } from '../utils/musicManager.js'
import { applyPerksToMon } from '../data/playerPerks.js'
import { describeNatureBehavior, normalizeAcquiredMon } from '../data/pokemonSpecies.js'
import { genderLabel, genderSymbol } from '../data/pokemonGender.js'
import { ensurePokemonIdentity } from '../data/persistentIdentity.js'

// 第 37 版，狩猎地带
// 在狩猎地带触发遭遇后禁止战斗，可投球、投饵或交谈。投饵提高捕获率和逃跑率，交谈成功则提高捕获率并降低逃跑率。用完 30 个狩猎球或宝可梦逃跑后结束，捕获时返回 caught。

const SAFARI_BALLS = 30

export default function SafariModal({ onGameplay, onClose, onSafariEnd }) {
  const { enemyMon, party, pcBox, playerMon, apiConfig, playerLocation, storyDate, playerTraits, markPokedexSeen, markPokedexCaught, trainerId, uiLanguage, mainPreset, stylePreset } = useGame()
  const storyLanguage = resolveStoryLanguage(uiLanguage, mainPreset, stylePreset)
  const [balls, setBalls] = useState(SAFARI_BALLS)
  const [catchScore, setCatchScore] = useState(20) // 范围 0–100，按随机值判定捕获。
  const [fleeChance, setFleeChance] = useState(15) // 每次行动后的逃跑概率（百分比）。
  const [log, setLog] = useState([])
  const [busy, setBusy] = useState(false)
  const [finished, setFinished] = useState(null) // null | 'caught' | 'fled' | 'out'
  const [talkInput, setTalkInput] = useState('')
  const [showTalk, setShowTalk] = useState(false)
  const continuingRef = useRef(false)

  useEffect(() => {
    musicManager.pushOverride('safari', ['exploration'])
    return () => musicManager.popOverride('safari')
  }, [])

  useEffect(() => {
    if (!enemyMon) return
    markPokedexSeen(enemyMon, { source: 'safari', location: playerLocation, date: storyDate })
  }, [enemyMon, markPokedexSeen, playerLocation, storyDate])

  function push(text) {
    setLog((l) => [...l, text])
  }

  // 行动后判定宝可梦是否逃跑。
  function rollFlee() {
    if (Math.random() * 100 < fleeChance) {
      push(`${enemyMon.name} 警觉起来，纵身一跃，消失在灌木丛中！`)
      setFinished('fled')
      return true
    }
    return false
  }

  function throwBall() {
    if (busy || finished) return
    const left = balls - 1
    setBalls(left)
    // 根据捕获率和随机数判定结果。
    const roll = Math.random() * 100
    if (roll < catchScore) {
      push(`你扔出狩猎球……1……2……3……✦ 成功捕获 ${enemyMon.name}!`)
      setFinished('caught')
      return
    }
    push(`球摇晃了 ${Math.floor(roll / 34) + 1} 下， ${enemyMon.name} 挣脱了！(捕获率约为${catchScore}%)`)
    if (left <= 0) {
      push('你的狩猎球用完了，只好让它离开。')
      setFinished('out')
      return
    }
    rollFlee()
  }

  function throwBait() {
    if (busy || finished) return
    // 诱饵将捕获率提高 12 点，逃跑率也提高 10 点。
    setCatchScore((s) => Math.min(95, s + 12))
    setFleeChance((f) => Math.min(80, f + 10))
    push(`你投出了诱饵。 ${enemyMon.name} 凑过来吃了起来，似乎更感兴趣了，也更加警觉。`)
    rollFlee()
  }

  async function doTalk() {
    const q = talkInput.trim()
    if (!q || busy || finished) return
    setBusy(true)
    setTalkInput('')
    setShowTalk(false)
    push(`你："${q}"`)
    try {
      const cfg = apiConfig
      const raw = await chatCompletion(cfg, [
        {
          role: 'system',
          content: [
            `你负责裁定狩猎地带中玩家吸引野生宝可梦的效果。这里禁止战斗。`,
            `宝可梦： ${enemyMon.name} ${genderSymbol(enemyMon.gender)} ${genderLabel(enemyMon.gender)}，属性为 ${enemyMon.types.join('/')}。性格和气质： ${describeNatureBehavior(enemyMon)}。玩家正试着通过言语或行动赢得它的信任，让它愿意跟自己走。`,
            `阅读玩家的言语和行动，结合物种习性、当前性格、真诚程度及接近方式，评估其说服力。同样的话对胆小、固执、慎重或天真的宝可梦可能有不同效果。`,
            buildStoryLanguageInstruction(storyLanguage),
            `用上面指定的输出语言写一到两句话，描述符合该宝可梦种类和性格的反应。最后单独一行输出标签 [[DUDO catch=+N flee=-M]]。N（0–20）表示捕获率增加值，M（0–15）表示逃跑率降低值。若效果很差或使它受惊，N 应较小或为 0，且可使用 flee=+ 表示逃跑率上升。`,
          ].join('\n'),
        },
        { role: 'user', content: q },
      ], { temperature: 0.7, maxTokens: 220 })
      const tag = raw.match(/\[\[\s*DUDO\s+catch\s*=\s*([+-]?\d+)\s+flee\s*=\s*([+-]?\d+)\s*\]\]/i)
      const speech = cleanAiOutput(raw.replace(/\[\[\s*DUDO[^\]]*\]\]/gi, '')).trim()
      push(speech || `${enemyMon.name} 歪着头打量你。`)
      if (tag) {
        const dc = Math.max(-20, Math.min(20, parseInt(tag[1], 10) || 0))
        const df = parseInt(tag[2], 10) || 0
        setCatchScore((s) => Math.max(0, Math.min(95, s + dc)))
        setFleeChance((f) => Math.max(0, Math.min(80, f + df)))
        push(`(捕获率 ${dc >= 0 ? '+' : ''}${dc}%，警戒度 ${df >= 0 ? '+' : ''}${df}%)`)
      }
      rollFlee()
    } catch (err) {
      push(`(调用 AI 失败： ${err.message} — 本次不消耗回合。)`)
    } finally {
      setBusy(false)
    }
  }

  function handleContinue() {
    if (continuingRef.current) return
    continuingRef.current = true
    if (finished === 'caught') {
      const caught = ensurePokemonIdentity(applyPerksToMon(normalizeAcquiredMon(enemyMon), playerTraits), trainerId)
      const destination = party.length < 6 ? 'party' : 'PC'
      const changes = destination === 'party' ? { party: [...party, caught] } : { pcBox: [...pcBox, caught] }
      if (!playerMon) changes.playerMon = caught
      if (!onGameplay({ events: [captureEvent(caught, destination)], changes })) {
        continuingRef.current = false
        return
      }
      markPokedexCaught(caught, { source: 'safari', location: playerLocation, date: storyDate })
      onSafariEnd('caught', { team: changes.party ?? party, mode: 'safari' })
      return
    }
    onSafariEnd(finished === 'fled' ? 'flee' : 'escaped')
  }

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: 20 }}>
      <div className="panel" style={{ width: 'min(480px, 100%)', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <span className="page-title" style={{ margin: 0 }}>🌿 狩猎地带</span>
          <button className="btn" style={{ padding: '4px 10px' }} onClick={onClose}>隐藏</button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12, border: '1px solid var(--line)', borderRadius: 8, padding: 10, marginBottom: 8 }}>
          <MonAvatar mon={enemyMon} side="enemy" />
          <div>
            <div style={{ fontWeight: 700 }}>{enemyMon.shiny ? '✨ ' : ''}{enemyMon.name} <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>Lv{enemyMon.level}</span></div>
            <div style={{ display: 'flex', gap: 4, marginTop: 4 }}>
              {enemyMon.types.map((t) => <TypeBadge key={t} type={t} />)}
            </div>
          </div>
          <div style={{ marginLeft: 'auto', textAlign: 'right', fontSize: 11, color: 'var(--text-mid)' }}>
            <div>狩猎球： <b>{balls}</b></div>
            <div style={{ color: 'var(--mint)' }}>捕获概率 ~{catchScore}%</div>
            <div style={{ color: fleeChance > 40 ? '#d94f4f' : 'var(--text-dim)' }}>警戒 {fleeChance}%</div>
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', border: '1px solid var(--line)', borderRadius: 8, padding: 10, marginBottom: 8, fontSize: 12.5, lineHeight: 1.6, minHeight: 120 }}>
          {log.length === 0 && (
            <div style={{ color: 'var(--text-dim)' }}>
              一只 {enemyMon.name} 正警觉地注视着你。狩猎地带禁止战斗，你只能投球、投放诱饵，或通过交谈取得它的信任。
            </div>
          )}
          {log.map((line, i) => (
            <div key={i} style={{ marginBottom: 4, color: line.startsWith('(') ? 'var(--text-dim)' : 'inherit' }}>{line}</div>
          ))}
        </div>

        {!finished ? (
          showTalk ? (
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                value={talkInput}
                onChange={(e) => setTalkInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') doTalk() }}
                placeholder="说些什么 / 做些什么来吸引它跟随你…"
                disabled={busy}
                autoFocus
                style={{ flex: 1 }}
              />
              <button className="btn btn--primary" onClick={doTalk} disabled={busy || !talkInput.trim()}>交谈</button>
              <button className="btn" onClick={() => setShowTalk(false)} disabled={busy}>✕</button>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button className="btn btn--primary" onClick={throwBall} disabled={busy}>
                投掷狩猎球 <span style={{ fontSize: 10, color: 'var(--text-dim)' }}>({balls})</span>
              </button>
              <button className="btn" onClick={throwBait} disabled={busy}>投喂诱饵</button>
              <button className="btn" onClick={() => setShowTalk(true)} disabled={busy}>交谈 / 吸引</button>
              <button className="btn" onClick={() => { setFinished('out'); push('你悄悄后退，让它独处。') }} disabled={busy}>离开</button>
            </div>
          )
        ) : (
          <button className="btn btn--primary" style={{ width: '100%' }} onClick={handleContinue}>
            继续故事
          </button>
        )}
      </div>
    </div>
  )
}
