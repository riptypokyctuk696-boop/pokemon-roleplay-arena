import { captureEvent, itemUseEvent } from '../services/gameplayLedger.js'
import { doubleTurnActions, availableBall, enemyActive, resolveDoubleThrow } from '../data/battleCapture.js'
import BattleFeed from './BattleFeed.jsx'
import React, { useEffect, useRef, useState } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { getEffectivenessMulti } from '../data/pokemonTypes.js'
import { applyEnvToDamage, getBattleEnv } from '../data/battleEnvironments.js'
import { pokemonDisplayName, isSameMon, repairEncounterMonMoves, sortMovesForDisplay } from '../data/pokemonSpecies.js'
import { computeDamage, STAGE_ZERO } from './BattleModal.jsx'
import HealthBar from './HealthBar.jsx'
import MonAvatar from './MonAvatar.jsx'
import TypeBadge from './TypeBadge.jsx'
import {
  abilityLabel, allyGuardMultiplier, clearBattleVolatile, contactAbilityEffect, effectiveSpeed,
  endTurnAbilityEffect, endTurnStatusEffect, hasAbility, knockoutAbilityEffect, modifyBoostsByAbility,
  modifyDamageByAbilities, moveHitsWithAbilities, movePriorityWithAbility, redirectTargetByAbility,
  moveStatusIsBlocked, statusIsBlocked, switchOutAbility, weatherFromAbility, weatherIsSuppressed,
} from '../data/pokemonAbilities.js'
import {
  afterDamageHeldItem, afterMoveHeldItem, afterStatusHeldItem, beforeDamageHeldItem, clearHeldItemVolatile,
  endTurnHeldItemEffect, heldItemLabel, heldItemMoveAllowed, heldItemPriorityPenalty, defenderTypesWithHeldItem,
  heldItemSpeedMultiplier, lockChoiceMove, restoreTransientHeldItem, weatherTurnsFromHeldItem,
} from '../data/pokemonHeldItems.js'

const STATUS_INFO = {
  brn: { label: '灼伤', short: '灼伤' },
  par: { label: '麻痹', short: '麻痹' },
  slp: { label: '睡眠', short: '睡眠' },
  psn: { label: '中毒', short: '中毒' },
  tox: { label: '剧毒', short: '剧毒' },
  frz: { label: '冰冻', short: '冰冻' },
}
const HEAL_AMOUNT = { potion: 20, superpotion: 60, hyperpotion: 120, freshwater: 30, fullrestore: 9999 }
const STATUS_CURE = {
  antidote: ['psn', 'tox'], paralyzeheal: ['par'], awakening: ['slp'], burnheal: ['brn'],
  iceheal: ['frz'], fullheal: ['psn', 'tox', 'par', 'slp', 'brn', 'frz'],
  fullrestore: ['psn', 'tox', 'par', 'slp', 'brn', 'frz'],
}

function monKey(mon, fallback = '') {
  return mon?.uid ?? `${mon?.name ?? 'mon'}-${mon?.level ?? 0}-${fallback}`
}

function cloneMon(mon) {
  return mon ? { ...mon, heldItem: mon.heldItem ? { ...mon.heldItem } : null, moves: [...(mon.moves ?? [])], stats: mon.stats ? { ...mon.stats } : mon.stats } : null
}

function buildInitialTeam(party, playerMon) {
  const out = (party ?? []).map(cloneMon)
  if (playerMon) {
    const at = out.findIndex((mon) => isSameMon(mon, playerMon))
    if (at >= 0) out[at] = cloneMon(playerMon)
    else out.unshift(cloneMon(playerMon))
  }
  // 早期存档可能没有 uid。双打需区分两个位置，写回上下文前按队伍位置分配稳定的 uid。
  return out.map((mon, index) => mon.uid ? mon : {
    ...mon,
    uid: `legacy-${String(mon.species ?? mon.name ?? 'mon').toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${index}`,
  })
}

function zeroStagesFor(mons) {
  const result = {}
  for (const mon of mons ?? []) result[monKey(mon)] = { ...STAGE_ZERO }
  return result
}

function stageLabel(delta) {
  if (delta >= 2) return '大幅上升'
  if (delta === 1) return '上升'
  if (delta === -1) return '下降'
  return '大幅下降'
}

function applyStageBoost(stageMap, key, boosts, logs, name, mon = null, options = {}) {
  const effectiveBoosts = mon ? modifyBoostsByAbility(mon, boosts, options) : boosts
  if (!effectiveBoosts || !key) return
  const current = stageMap[key] ?? { ...STAGE_ZERO }
  const next = { ...current }
  const labels = { atk: '攻击', def: '防御', spa: '特攻', spd: '特防', spe: '速度', acc: '命中', eva: '闪避' }
  for (const [stat, delta] of Object.entries(effectiveBoosts)) {
    if (!(stat in next) || !delta) continue
    const before = next[stat]
    next[stat] = Math.max(-6, Math.min(6, before + delta))
    if (next[stat] !== before) logs.push(`${name}的${labels[stat] ?? stat}${stageLabel(delta)}！（${next[stat] > 0 ? '+' : ''}${next[stat]}）`)
  }
  stageMap[key] = next
}

function canAct(mon, logs) {
  if (mon.rechargeTurn) {
    delete mon.rechargeTurn
    logs.push(`${mon.name}需要休息以恢复体力！`)
    return false
  }
  if (mon.flinched) {
    delete mon.flinched
    logs.push(`${mon.name}畏缩了，无法行动！`)
    return false
  }
  if ((mon.confusedTurns ?? 0) > 0) {
    mon.confusedTurns -= 1
    if (mon.confusedTurns <= 0) {
      delete mon.confusedTurns
      logs.push(`${mon.name}摆脱了混乱！`)
    } else if (Math.random() < 1 / 3) {
      const selfHit = Math.max(1, Math.round(((2 * (mon.level ?? 1) / 5 + 2) * 40 * ((mon.stats?.atk ?? 30) / Math.max(1, mon.stats?.def ?? 30))) / 50 + 2))
      mon.hp = Math.max(0, mon.hp - selfHit)
      logs.push(`${mon.name}因混乱击中了自己，损失${selfHit} HP！`)
      return false
    } else logs.push(`${mon.name}虽然混乱，仍能行动。`)
  }
  if (mon.status === 'slp') {
    const left = (mon.sleepTurns ?? 1) - 1
    if (left > 0) {
      mon.sleepTurns = left
      logs.push(`${mon.name}正在熟睡，无法行动。`)
      return false
    }
    mon.status = null
    delete mon.sleepTurns
    logs.push(`${mon.name}醒了！`)
  }
  if (mon.status === 'frz') {
    if (Math.random() < 0.2) {
      mon.status = null
      logs.push(`${mon.name}解冻了！`)
    } else {
      logs.push(`${mon.name}被冻住了，无法行动！`)
      return false
    }
  }
  if (mon.status === 'par' && Math.random() < 0.25) {
    logs.push(`${mon.name}因麻痹无法动弹！`)
    return false
  }
  return true
}

function isSpreadMove(move) {
  return ['allAdjacentFoes', 'allAdjacent', 'all'].includes(move?.target)
}

function moveWeatherKey(move) {
  const key = String(move?.weather ?? '').toLowerCase().replace(/[^a-z]/g, '')
  if (key.includes('rain')) return 'rain'
  if (key.includes('sun')) return 'sun'
  if (key.includes('sand')) return 'sandstorm'
  if (key.includes('snow') || key.includes('hail')) return 'snow'
  return null
}

function BattleCard({ mon, label, active, onClick, stages }) {
  if (!mon) return (
    <div className="panel" style={{ padding: 9, opacity: 0.45, minHeight: 112, display: 'grid', placeItems: 'center' }}>空</div>
  )
  return (
    <button className="tv-pair" data-active={Boolean(active)}
      type="button"
      onClick={onClick}
      style={{
        display: 'grid', gridTemplateColumns: '72px minmax(0,1fr)', gap: 8, alignItems: 'center',
        width: '100%', textAlign: 'left', padding: 8, borderRadius: 10,
        border: `1px solid ${active ? 'var(--mint)' : 'var(--line)'}`,
        background: active ? 'rgba(120,200,170,.075)' : 'var(--bg-panel)', color: 'inherit',
        cursor: onClick ? 'pointer' : 'default', opacity: mon.hp <= 0 ? 0.52 : 1,
      }}
    >
      <div style={{ display: 'grid', placeItems: 'center', transform: 'scale(.82)' }}><MonAvatar mon={mon} side={label === '敌方' ? 'enemy' : 'player'} /></div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 8.5, color: label === '敌方' ? 'var(--coral)' : 'var(--mint)', fontWeight: 800, letterSpacing: '.1em' }}>{label}</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, margin: '2px 0 4px' }}>
          <strong style={{ fontSize: 12 }}>{mon.shiny ? '✨ ' : ''}{pokemonDisplayName(mon)}</strong>
          <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-dim)', fontSize: 10 }}>Lv.{mon.level}</span>
        </div>
        <div style={{ display: 'flex', gap: 3, marginBottom: 5, flexWrap: 'wrap' }}>
          {(mon.types ?? []).map((type) => <TypeBadge key={type} type={type} />)}
          {mon.status && <span style={{ fontSize: 9, color: 'var(--amber)' }}>{STATUS_INFO[mon.status]?.short ?? mon.status}</span>}
        </div>
        <div style={{ fontSize: 8.5, color: 'var(--text-dim)', marginBottom: 4 }}>◇ {abilityLabel(mon)} · ◆ {heldItemLabel(mon)}</div>
        <HealthBar hp={mon.hp} maxHp={mon.maxHp} bars={mon.bossBars ?? 1} />
        {Object.entries(stages ?? {}).some(([, value]) => value) && (
          <div style={{ fontSize: 8.5, color: 'var(--text-dim)', marginTop: 3, fontFamily: 'var(--font-mono)' }}>
            {Object.entries(stages).filter(([, value]) => value).map(([key, value]) => `${key.toUpperCase()}${value > 0 ? '+' : ''}${value}`).join(' · ')}
          </div>
        )}
      </div>
    </button>
  )
}

function actionText(action, team, enemies, getMoveDisplayName = (move) => move?.name ?? '') {
  if (!action) return '尚未选择'
  if (action.type === 'ball') return action.item.name + ' → ' + enemies[action.targetIndex].name
  if (action.type === 'switch') return `替换 →${team.find((mon) => monKey(mon) === action.targetUid)?.name ?? '?'}`
  if (action.type === 'item') return `${action.item.name} → ${action.targetUid ? (team.find((mon) => monKey(mon) === action.targetUid)?.name ?? '?') : `位置${action.targetSlot + 1}`}`
  const target = action.move.target === 'self' ? '自己' : isSpreadMove(action.move) ? '敌方全体' : enemies[action.targetIndex]?.name ?? '?'
  return `${getMoveDisplayName(action.move)} → ${target}`
}

function initialDoubleBattleLog(uiLanguage, names) {
  const joined = names.filter(Boolean).join(' + ')
  if (uiLanguage === 'zh') return `双打 2v2 开始：${joined || '两只对手宝可梦'} 出战！`
  if (uiLanguage === 'en') return `2v2 double battle begins: ${joined || 'two opposing Pokémon'} enter the field!`
  return `双打 2v2 对战开始，${joined || '两名对手'}出战！`
}

export default function DoubleBattleModal({ onGameplay, isWild = false, initialEnemies, requestedLeads, environment = null, onClose, onSnapshot, onBattleEnd, initialBattleState = null }) {
  const { playerMon, setPlayerMon, party, setParty, inventory, pcBox, movesDb, pokedexSpecies, markPokedexSeen, markPokedexCaught, playerTraits, trainerId, playerLocation, storyDate, uiLanguage, getMoveDisplayName } = useGame()
  const fallbackTeam = buildInitialTeam(party, playerMon)
  const restoredTeam = initialBattleState?.team?.length
    ? initialBattleState.team.map(cloneMon)
    : fallbackTeam
  const restoredEnemies = (initialBattleState?.enemies?.length ? initialBattleState.enemies : initialEnemies ?? [])
    .slice(0, 2).map(mon => ({ ...cloneMon(mon), isTrainerMon: !isWild }))
  const label = (zh, en, vi) => uiLanguage === 'zh' ? zh : uiLanguage === 'en' ? en : vi
  const restoredEnv = initialBattleState?.battleEnvKey
    ? getBattleEnv(initialBattleState.battleEnvKey)
    : (environment ?? getBattleEnv('none'))
  const [team, setTeam] = useState(() => restoredTeam)
  const [enemies, setEnemies] = useState(() => restoredEnemies)
  const [activeIds, setActiveIds] = useState(() => {
    if (initialBattleState?.activeIds?.length) return [...initialBattleState.activeIds]
    const initial = restoredTeam
    const requested = requestedLeads?.map(key => initial.find(mon => mon.hp > 0 && (mon.uid === key || mon.name === key)))
    if (requested?.length === 2 && requested.every(Boolean) && requested[0] !== requested[1]) {
      return requested.map(mon => monKey(mon))
    }
    const lead = initial.find((mon) => playerMon && isSameMon(mon, playerMon)) ?? initial.find((mon) => mon.hp > 0)
    const second = initial.find((mon) => mon.hp > 0 && !isSameMon(mon, lead))
    return [monKey(lead, 'lead'), monKey(second, 'second')]
  })
  const [stages, setStages] = useState(() => initialBattleState?.stages
    ? Object.fromEntries(Object.entries(initialBattleState.stages).map(([key, value]) => [key, { ...STAGE_ZERO, ...value }]))
    : zeroStagesFor([...restoredTeam, ...restoredEnemies]))
  const [actions, setActions] = useState({})
  const [preferredSlot, setSelectedSlot] = useState(0)
  const [targeting, setTargeting] = useState(null)
  const [panel, setPanel] = useState('fight')
  const [busy, setBusy] = useState(false)
  const [finished, setFinished] = useState(false)
  const [outcome, setOutcome] = useState(null)
  const [battleEnv, setBattleEnv] = useState(restoredEnv)
  const [weatherTurns, setWeatherTurns] = useState(initialBattleState?.weatherTurns ?? null)
  const seenSlots = useRef(new Set(initialBattleState?.seenSlots ?? []))
  useEffect(() => {
    for (const [index, enemy] of enemies.entries()) {
      if (enemy.captured || seenSlots.current.has(index)) continue
      seenSlots.current.add(index)
      markPokedexSeen(enemy, { source: isWild ? 'double-wild-battle' : 'double-trainer-battle', location: playerLocation, date: storyDate })
    }
  }, [isWild, enemies, markPokedexSeen, playerLocation, storyDate])
  const entryAbilitiesAppliedRef = useRef(Boolean(initialBattleState?.entryAbilitiesApplied))
  const [log, setLog] = useState(() => Array.isArray(initialBattleState?.log) && initialBattleState.log.length
    ? [...initialBattleState.log]
    : [initialDoubleBattleLog(uiLanguage, restoredEnemies.map((mon) => mon.name))])
  const participantsRef = useRef(new Set(
    initialBattleState?.participantUids?.length
      ? initialBattleState.participantUids
      : activeIds.filter(Boolean),
  ))
  const consumedItemsRef = useRef([...(initialBattleState?.consumedItems ?? [])])
  const resolvingRef = useRef(false)
  const continuingRef = useRef(false)
  const snapshotRef = useRef(onSnapshot)

  const activeMons = activeIds.map((id) => team.find((mon) => monKey(mon) === id) ?? null)
  const healthyReserve = team.filter((mon) => mon.hp > 0 && !activeIds.includes(monKey(mon)))
  const requiredSlots = activeMons.map((mon, index) => ({ mon, index })).filter(({ mon }) => mon?.hp > 0).map(({ index }) => index)
  const selectedSlot = requiredSlots.includes(preferredSlot) ? preferredSlot : requiredSlots[0] ?? 0
  const missingReplacementSlots = activeMons.map((mon, index) => ({ mon, index })).filter(({ mon }) => (!mon || mon.hp <= 0) && healthyReserve.length > 0).map(({ index }) => index)
  const ready = requiredSlots.length > 0 && requiredSlots.every((slot) => actions[slot]) && missingReplacementSlots.length === 0

  useEffect(() => {
    setParty(team.map((mon) => clearHeldItemVolatile(clearBattleVolatile(mon))))
    const lead = activeMons.find((mon) => mon?.hp > 0) ?? team.find((mon) => mon.hp > 0) ?? activeMons[0]
    if (lead) setPlayerMon(clearHeldItemVolatile(clearBattleVolatile(lead)))
  }, [team, activeIds]) // eslint-disable-line react-hooks/exhaustive-deps

  // 父组件经常以内联方式创建回调。用 ref 保存，只在对手实际变化时写入快照，避免无限渲染。
  useEffect(() => { snapshotRef.current = onSnapshot }, [onSnapshot])
  useEffect(() => { snapshotRef.current?.(enemies, buildBattleRuntime()) }, [enemies])

  // 若学习表尚未载入就打开双打界面，本地状态无法自动接收上下文修复后的 enemyMon。直接修复两个对手，保留 HP、异常状态和能力等级，再将快照写回消息。
  useEffect(() => {
    if (!movesDb?.allMoves || !movesDb?.learnsets || !pokedexSpecies?.length) return
    const id = (value) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
    setEnemies((cur) => {
      let changed = false
      const next = cur.map((mon) => {
        if (mon.captured) return mon
        const key = id(mon?.species ?? mon?.name)
        const entry = pokedexSpecies.find((species) => id(species.species) === key || id(species.name) === key)
        const repaired = entry ? repairEncounterMonMoves(mon, entry, movesDb, playerMon?.types ?? null) : mon
        if (repaired !== mon) changed = true
        return repaired
      })
      return changed ? next : cur
    })
  }, [movesDb, playerMon?.types, pokedexSpecies])

  // 四个位置的入场特性只在开场时结算一次。天气按速度顺序触发，威吓影响两名对手。
  useEffect(() => {
    if (entryAbilitiesAppliedRef.current) return
    entryAbilitiesAppliedRef.current = true
    const playerEntries = activeMons.filter(Boolean)
    const entrants = [
      ...playerEntries.map((mon) => ({ mon, side: 'player' })),
      ...enemies.filter(Boolean).map((mon) => ({ mon, side: 'enemy' })),
    ].sort((a, b) => (effectiveSpeed(b.mon) * heldItemSpeedMultiplier(b.mon)) - (effectiveSpeed(a.mon) * heldItemSpeedMultiplier(a.mon)))
    const lines = []
    for (const { mon } of entrants) {
      const weather = weatherFromAbility(mon)
      if (weather) {
        setBattleEnv(getBattleEnv(weather))
        setWeatherTurns(weatherTurnsFromHeldItem(mon, weather, 5))
        lines.push(`${mon.name}的${abilityLabel(mon)}改变了天气！`)
      }
    }
    setStages((cur) => {
      const next = Object.fromEntries(Object.entries(cur).map(([key, value]) => [key, { ...value }]))
      for (const { mon, side } of entrants) {
        const targets = (side === 'player' ? enemies : playerEntries).filter((target) => target?.hp > 0)
        if (hasAbility(mon, 'Intimidate')) {
          for (const target of targets) {
            applyStageBoost(next, monKey(target), { atk: -1 }, lines, target.name, target, { fromOpponent: true, intimidate: true })
          }
        }
        if (hasAbility(mon, 'Download') && targets.length) {
          const def = targets.reduce((sum, target) => sum + (target.stats?.def ?? 0), 0)
          const spd = targets.reduce((sum, target) => sum + (target.stats?.spd ?? 0), 0)
          applyStageBoost(next, monKey(mon), def < spd ? { atk: 1 } : { spa: 1 }, lines, mon.name, mon)
        }
      }
      return next
    })
    if (lines.length) setLog((cur) => [...cur, ...lines])
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (finished) return
    if (enemies.length > 0 && !enemies.some(enemyActive)) {
      setOutcome('win')
      setFinished(true)
      setLog((cur) => [...cur, label('敌方已无可战斗的宝可梦，双打获胜！', 'No opponents remain. You won!', '双打对战获胜！')])
    } else if (team.length > 0 && team.every((mon) => mon.hp <= 0)) {
      setOutcome('lose')
      setFinished(true)
      setLog((cur) => [...cur, '全队都倒下了，你输掉了双打对战。'])
    }
  }, [team, enemies, finished])

  function chooseMove(slot, move) {
    if (!move?.isStruggle && Number(move?.currentPp ?? move?.pp ?? 35) <= 0) return
    if (move.target === 'self') {
      setActions((cur) => ({ ...cur, [slot]: { type: 'move', move, targetIndex: null } }))
      setTargeting(null)
      return
    }
    if (isSpreadMove(move)) {
      setActions((cur) => ({ ...cur, [slot]: { type: 'move', move, targetIndex: null } }))
      setTargeting(null)
      return
    }
    setTargeting({ slot, move })
  }

  function chooseTarget(targetIndex) {
    if (!targeting || enemies[targetIndex]?.hp <= 0) return
    setActions((cur) => ({ ...cur, [targeting.slot]: { type: 'move', move: targeting.move, targetIndex } }))
    setTargeting(null)
  }

  function chooseSwitch(slot, mon, forced = false) {
    if (!mon || mon.hp <= 0 || activeIds.includes(monKey(mon))) return
    if (forced) {
      const nextIds = [...activeIds]
      nextIds[slot] = monKey(mon)
      participantsRef.current.add(monKey(mon))
      setActiveIds(nextIds)
      setActions((cur) => { const next = { ...cur }; delete next[slot]; return next })
      const entryLines = [`${mon.name}上场，接替位置${slot + 1}！`]
      const weather = weatherFromAbility(mon)
      if (weather) {
        setBattleEnv(getBattleEnv(weather))
        setWeatherTurns(weatherTurnsFromHeldItem(mon, weather, 5))
        entryLines.push(`${mon.name}的${abilityLabel(mon)}改变了天气！`)
      }
      setStages((cur) => {
        const next = Object.fromEntries(Object.entries(cur).map(([key, value]) => [key, { ...value }]))
        if (hasAbility(mon, 'Intimidate')) {
          for (const target of enemies.filter((entry) => entry?.hp > 0)) {
            applyStageBoost(next, monKey(target), { atk: -1 }, entryLines, target.name, target, { fromOpponent: true, intimidate: true })
          }
        }
        if (hasAbility(mon, 'Download')) {
          const targets = enemies.filter((entry) => entry?.hp > 0)
          const def = targets.reduce((sum, target) => sum + (target.stats?.def ?? 0), 0)
          const spd = targets.reduce((sum, target) => sum + (target.stats?.spd ?? 0), 0)
          if (targets.length) applyStageBoost(next, monKey(mon), def < spd ? { atk: 1 } : { spa: 1 }, entryLines, mon.name, mon)
        }
        return next
      })
      setLog((cur) => [...cur, ...entryLines])
      return
    }
    setActions((cur) => {
      const next = { ...cur }
      for (const [otherSlot, action] of Object.entries(next)) {
        if (Number(otherSlot) !== slot && action?.type === 'switch' && action.targetUid === monKey(mon)) delete next[otherSlot]
      }
      next[slot] = { type: 'switch', targetUid: monKey(mon) }
      return next
    })
    setPanel('fight')
  }

  function canThrow(item, index) {
    if (!isWild || busy || finished || !(activeMons[selectedSlot]?.hp > 0) || !enemyActive(enemies[index])) return false
    const other = actions[1 - selectedSlot]
    if (other?.type !== 'ball') return true
    return other.targetIndex !== index && (other.item.id !== item.id || item.infinite || item.qty > 1)
  }

  function chooseBall(item, targetIndex) {
    if (!canThrow(item, targetIndex)) return
    setActions(cur => ({ ...cur, [selectedSlot]: { type: 'ball', item, targetIndex } }))
    setPanel('fight')
    setTargeting(null)
    if (!actions[1 - selectedSlot] && activeMons[1 - selectedSlot]?.hp > 0) setSelectedSlot(1 - selectedSlot)
  }

  function escapeWildBattle() {
    if (!isWild || finished || busy || resolvingRef.current) return
    setOutcome('escaped')
    setFinished(true)
    setLog(cur => [...cur, label('成功逃跑！', 'Got away safely!', '你成功逃跑了！')])
  }

  function chooseItem(slot, item, targetUid = null) {
    if (HEAL_AMOUNT[item.id] === undefined && !STATUS_CURE[item.id] && item.id !== 'revive') return
    setActions((cur) => ({ ...cur, [slot]: { type: 'item', item, targetSlot: slot, targetUid } }))
    setPanel('fight')
  }

  async function resolveRound() {
    if (!ready || busy || finished || resolvingRef.current) return
    resolvingRef.current = true
    let roundInventory = inventory
    const events = []
    const caughtThisRound = []
    const toBox = []
    setBusy(true)
    const nextTeam = team.map(cloneMon)
    const nextEnemies = enemies.map(cloneMon)
    const nextIds = [...activeIds]
    const nextStages = Object.fromEntries(Object.entries(stages).map(([key, value]) => [key, { ...value }]))
    const roundLog = []
    let roundEnv = battleEnv
    let roundWeatherTurns = weatherTurns

    const activePlayers = () => nextIds.map((id) => nextTeam.find((entry) => monKey(entry) === id)).filter(Boolean)
    const weatherKey = () => weatherIsSuppressed([...activePlayers(), ...nextEnemies]) ? null : roundEnv?.key

    function applyEntryLocal(mon, side) {
      const weather = weatherFromAbility(mon)
      if (weather) {
        roundEnv = getBattleEnv(weather)
        roundWeatherTurns = weatherTurnsFromHeldItem(mon, weather, 5)
        roundLog.push(`${mon.name}的${abilityLabel(mon)}改变了天气！`)
      }
      if (hasAbility(mon, 'Intimidate')) {
        const targets = side === 'player' ? nextEnemies : activePlayers()
        for (const target of targets.filter((entry) => entry?.hp > 0)) {
          applyStageBoost(nextStages, monKey(target), { atk: -1 }, roundLog, target.name, target, { fromOpponent: true, intimidate: true })
        }
      }
      if (hasAbility(mon, 'Download')) {
        const targets = (side === 'player' ? nextEnemies : activePlayers()).filter((entry) => entry?.hp > 0)
        if (targets.length) {
          const def = targets.reduce((sum, target) => sum + (target.stats?.def ?? 0), 0)
          const spd = targets.reduce((sum, target) => sum + (target.stats?.spd ?? 0), 0)
          applyStageBoost(nextStages, monKey(mon), def < spd ? { atk: 1 } : { spa: 1 }, roundLog, mon.name, mon)
        }
      }
    }

    function ratioValue(pair, base) {
      if (!Array.isArray(pair) || pair.length < 2 || !pair[1]) return 0
      return Math.max(1, Math.round(base * Number(pair[0]) / Number(pair[1])))
    }

    function spendMovePp(mon, move) {
      if (move?.isStruggle) return true
      const at = (mon.moves ?? []).findIndex((candidate) => candidate.id === move?.id || candidate.name === move?.name)
      if (at < 0) return true
      const current = Number(mon.moves[at].currentPp ?? mon.moves[at].pp ?? 35)
      if (current <= 0) {
        roundLog.push(`${getMoveDisplayName(mon.moves[at])}的 PP 用完了！`)
        return false
      }
      mon.moves = mon.moves.map((candidate, index) => index === at ? { ...candidate, currentPp: current - 1 } : candidate)
      return true
    }

    function damageTarget(actor, target, move, spreadPenalty) {
      const currentWeather = weatherKey()
      const actorStage = nextStages[monKey(actor)] ?? STAGE_ZERO
      const targetStage = nextStages[monKey(target)] ?? STAGE_ZERO
      if (target.protected) {
        roundLog.push(`${target.name}挡下了${getMoveDisplayName(move)}！`)
        return 0
      }
      if (!moveHitsWithAbilities(move, actor, target, currentWeather, actorStage, targetStage)) {
        roundLog.push(`${actor.name}使用了${getMoveDisplayName(move)}，目标是${target.name}，但没有命中！`)
        return 0
      }
      const effectiveness = getEffectivenessMulti(move.type, defenderTypesWithHeldItem(target, move.type))
      const targetIsEnemy = nextEnemies.some((mon) => monKey(mon) === monKey(target))
      const berryBlocked = (targetIsEnemy ? activePlayers() : nextEnemies).some((mon) => mon?.hp > 0 && hasAbility(mon, 'Unnerve'))
      const allies = targetIsEnemy ? nextEnemies : activePlayers()
      const hits = Array.isArray(move.multihit)
        ? move.multihit[0] + Math.floor(Math.random() * (move.multihit[1] - move.multihit[0] + 1))
        : Number.isFinite(move.multihit) ? move.multihit : 1
      let totalDealt = 0
      let actualHits = 0
      let suppressSecondary = false
      let moveImmune = false

      for (let hit = 0; hit < hits && target.hp > 0 && actor.hp > 0; hit++) {
        const critStage = Math.max(0, Number(move.critRatio) || 0)
        const critical = !move.damage && (Boolean(move.willCrit) || Math.random() < ([1 / 24, 1 / 8, 1 / 2, 1][Math.min(3, critStage)] ?? 1 / 24))
        let damage = (move.power > 0 || move.damage != null)
          ? computeDamage(move, actor, target, nextStages[monKey(actor)], nextStages[monKey(target)], currentWeather, { critical })
          : 0
        if (critical && damage > 0) roundLog.push('击中要害！')
        if (currentWeather && damage > 0) damage = applyEnvToDamage(damage, move, roundEnv)
        damage = Math.max(0, Math.round(damage * spreadPenalty * allyGuardMultiplier(target, allies)))
        const ability = modifyDamageByAbilities({ damage, move, attacker: actor, defender: target, weatherKey: currentWeather, effectiveness })
        roundLog.push(...ability.logs)
        suppressSecondary ||= ability.suppressSecondary
        moveImmune ||= ability.immune
        if (ability.healDefender) {
          const before = target.hp
          target.hp = Math.min(target.maxHp, target.hp + ability.healDefender)
          if (target.hp > before) roundLog.push(`${target.name}恢复了${target.hp - before} HP，得益于${abilityLabel(target)}。`)
        }
        if (ability.defenderBoost) {
          if (ability.defenderBoost.flashFire) target.flashFireBoost = true
          else applyStageBoost(nextStages, monKey(target), ability.defenderBoost, roundLog, target.name, target)
        }
        if (ability.attackerBoost) applyStageBoost(nextStages, monKey(actor), ability.attackerBoost, roundLog, actor.name, actor)
        if (ability.immune) break

        const itemBefore = beforeDamageHeldItem({ attacker: actor, defender: target, move, damage: ability.damage, effectiveness, berryBlocked })
        Object.assign(target, itemBefore.defender)
        roundLog.push(...itemBefore.logs)
        if (itemBefore.immune) { moveImmune = true; break }
        const dealt = Math.min(target.hp, itemBefore.damage)
        target.hp = Math.max(0, target.hp - itemBefore.damage)
        totalDealt += dealt
        actualHits += 1
        const itemAfter = afterDamageHeldItem({ attacker: actor, defender: target, move, damage: dealt, effectiveness, berryBlocked })
        Object.assign(actor, itemAfter.attacker)
        Object.assign(target, itemAfter.defender)
        if (itemAfter.attackerBoosts?.target === 'defender') applyStageBoost(nextStages, monKey(target), { atk: 2, spa: 2 }, roundLog, target.name, target)
        roundLog.push(...itemAfter.logs)

        // 每次接触都触发粗糙皮肤、静电、火焰之躯等，避免多段攻击结算错误或因反伤倒下后继续攻击。
        const contact = contactAbilityEffect(actor, target, move, dealt)
        if (contact) {
          if (contact.recoil && !hasAbility(actor, 'Magic Guard')) actor.hp = Math.max(0, actor.hp - contact.recoil)
          if (contact.status && !statusIsBlocked(actor, contact.status, currentWeather)) {
            actor.status = contact.status
            const itemCure = afterStatusHeldItem(actor, (targetIsEnemy ? nextEnemies : activePlayers()).some((mon) => mon?.hp > 0 && hasAbility(mon, 'Unnerve')))
            Object.assign(actor, itemCure.mon)
            roundLog.push(...itemCure.logs)
          }
          roundLog.push(contact.log)
        }
      }

      roundLog.push(totalDealt > 0
        ? `${actor.name}使用了${getMoveDisplayName(move)}，目标是${target.name}，造成${totalDealt}点伤害。${actualHits > 1 ? `共命中${actualHits}次。` : ''}`
        : `${actor.name}使用了${getMoveDisplayName(move)}，目标是${target.name}。`)
      if (totalDealt > 0 && effectiveness > 1) roundLog.push('效果拔群！')
      else if (totalDealt > 0 && effectiveness > 0 && effectiveness < 1) roundLog.push('效果不理想……')
      else if (effectiveness === 0) roundLog.push('没有效果。')

      if (target.hp > 0) {
        if (!moveImmune) {
          if (move.boosts && move.target !== 'self') applyStageBoost(nextStages, monKey(target), move.boosts, roundLog, target.name, target, { fromOpponent: true })
          const secondaryEffects = Array.isArray(move.secondaries) && move.secondaries.length
            ? move.secondaries
            : (move.secondary ? [move.secondary] : [])
          const triggeredEffects = suppressSecondary ? [] : secondaryEffects.filter((effect) => Math.random() * 100 < (effect.chance ?? 100))
          for (const effect of triggeredEffects) {
            if (effect?.boosts) applyStageBoost(nextStages, monKey(target), effect.boosts, roundLog, target.name, target, { fromOpponent: true })
            if (effect?.volatileStatus === 'confusion') target.confusedTurns = 2 + Math.floor(Math.random() * 4)
            if (effect?.volatileStatus === 'flinch') target.flinched = true
          }
          const status = move.status ?? triggeredEffects.find((effect) => effect?.status)?.status ?? null
          if (status && STATUS_INFO[status] && !moveStatusIsBlocked(move, target, status, currentWeather)) {
            target.status = status
            if (status === 'slp') target.sleepTurns = 1 + Math.floor(Math.random() * 3)
            roundLog.push(`${target.name}陷入了${STATUS_INFO[status].label.toLowerCase()}！`)
            const itemCure = afterStatusHeldItem(target, berryBlocked)
            Object.assign(target, itemCure.mon)
            roundLog.push(...itemCure.logs)
          }
        }
      } else {
        roundLog.push(`${target.name}倒下了！`)
        const knockout = knockoutAbilityEffect(actor)
        if (knockout && actor.hp > 0) {
          applyStageBoost(nextStages, monKey(actor), knockout.boosts, roundLog, actor.name, actor)
          roundLog.push(knockout.log)
        }
      }

      if (totalDealt > 0 && move.drain && actor.hp > 0) {
        const heal = ratioValue(move.drain, totalDealt)
        const before = actor.hp
        actor.hp = Math.min(actor.maxHp, actor.hp + heal)
        if (actor.hp > before) roundLog.push(`${actor.name}吸取了${actor.hp - before} HP。`)
      }
      if (totalDealt > 0 && move.recoil && actor.hp > 0 && !hasAbility(actor, 'Rock Head', 'Magic Guard')) {
        const recoil = ratioValue(move.recoil, totalDealt)
        actor.hp = Math.max(0, actor.hp - recoil)
        roundLog.push(`${actor.name}受到了${recoil}点反作用力伤害。`)
      }
      return totalDealt
    }

    const enemyActions = nextEnemies.map((enemy, enemyIndex) => {
      if (!enemy || enemy.hp <= 0) return null
      const livingSlots = nextIds.map((id, slot) => ({ slot, mon: nextTeam.find((entry) => monKey(entry) === id) })).filter(({ mon }) => mon?.hp > 0)
      if (!livingSlots.length) return null
      const targetSlot = livingSlots[Math.floor(Math.random() * livingSlots.length)].slot
      const usableMoves = (enemy.moves ?? []).filter((move) => move && Number(move.currentPp ?? move.pp ?? 35) > 0 && heldItemMoveAllowed(enemy, move).allowed)
      const move = usableMoves.length
        ? usableMoves[Math.floor(Math.random() * usableMoves.length)]
        : { id: 'struggle', name: 'Struggle', type: 'normal', category: 'Physical', power: 50, recoil: [1, 4], target: 'normal', isStruggle: true }
      return {
        side: 'enemy', actorIndex: enemyIndex, targetSlot, move,
        priority: movePriorityWithAbility(move, enemy) + heldItemPriorityPenalty(enemy),
        speed: effectiveSpeed(enemy, nextStages[monKey(enemy)], weatherKey()) * heldItemSpeedMultiplier(enemy),
      }
    }).filter(Boolean)

    const playerActions = requiredSlots.map((slot) => {
      const action = actions[slot]
      const actor = nextTeam.find((mon) => monKey(mon) === nextIds[slot])
      if (!action || !actor) return null
      const priority = action.type === 'switch' ? 7 : ['item', 'ball'].includes(action.type) ? 6 : movePriorityWithAbility(action.move, actor) + heldItemPriorityPenalty(actor)
      return {
        ...action, side: 'player', actorSlot: slot, actorUid: monKey(actor), priority,
        speed: effectiveSpeed(actor, nextStages[monKey(actor)], weatherKey()) * heldItemSpeedMultiplier(actor),
      }
    }).filter(Boolean)

    const queue = [...playerActions, ...enemyActions].sort((a, b) => b.priority - a.priority || b.speed - a.speed || Math.random() - 0.5)
    const consumedThisRound = new Map()

    for (const action of doubleTurnActions(queue, nextEnemies)) {
      if (action.side === 'player') {
        let actor = nextTeam.find((mon) => monKey(mon) === nextIds[action.actorSlot])
        if (!actor || actor.hp <= 0) continue
        if (action.type === 'switch') {
          const target = nextTeam.find((mon) => monKey(mon) === action.targetUid)
          if (!target || target.hp <= 0 || nextIds.includes(monKey(target))) continue
          const withdrawn = clearHeldItemVolatile(switchOutAbility(actor))
          const at = nextTeam.findIndex((mon) => monKey(mon) === monKey(actor))
          if (at >= 0) nextTeam[at] = withdrawn
          roundLog.push(`你收回了${actor.name}，派出${target.name}到位置${action.actorSlot + 1}！`)
          nextIds[action.actorSlot] = monKey(target)
          participantsRef.current.add(monKey(target))
          applyEntryLocal(target, 'player')
          continue
        }
        if (action.type === 'ball') {
          const result = resolveDoubleThrow({
            isWild, enemies: nextEnemies, team: nextTeam, targetIndex: action.targetIndex,
            inventory: roundInventory, id: action.item.id, playerTraits, trainerId,
          })
          if (!result) continue
          roundInventory = result.inventory
          events.push(itemUseEvent(action.item))
          const name = nextEnemies[action.targetIndex].name
          roundLog.push(action.item.name + ' → ' + name + ' (' + result.chance + '%)')
          if (!result.caught) {
            roundLog.push(name + label('挣脱了！', ' broke free!', '挣脱了精灵球！'))
            continue
          }
          if (result.destination === 'PC') toBox.push(result.caught)
          else nextStages[monKey(result.caught)] = { ...STAGE_ZERO }
          events.push(captureEvent(result.caught, result.destination))
          caughtThisRound.push(result.caught)
          roundLog.push(label('捕获成功！', 'Caught! ', '成功捕获！') + name + ' → ' + result.destination)
          continue
        }
        if (action.type === 'item') {
          const target = action.targetUid
            ? nextTeam.find((mon) => monKey(mon) === action.targetUid)
            : nextTeam.find((mon) => monKey(mon) === nextIds[action.targetSlot])
          const isRevive = action.item.id === 'revive'
          if (!target || (isRevive ? target.hp > 0 : target.hp <= 0)) continue
          const heal = HEAL_AMOUNT[action.item.id]
          const cures = STATUS_CURE[action.item.id]
          const canHeal = isRevive || (heal !== undefined && target.hp < target.maxHp)
          const canCure = Boolean(cures?.includes(target.status))
          // 对当前目标完全无效的道具不消耗数量或回合。
          if (!canHeal && !canCure) {
            roundLog.push(`${action.item.name}对${target.name}无效。未消耗道具。`)
            continue
          }
          const reserved = consumedThisRound.get(action.item.id) ?? 0
          const available = action.item.infinite ? Infinity : Number(action.item.qty ?? 1)
          if (reserved >= available) {
            roundLog.push(`${action.item.name}数量不足，无法在本回合第${reserved + 1}次使用。`)
            continue
          }
          consumedThisRound.set(action.item.id, reserved + 1)
          if (isRevive) {
            target.hp = Math.max(1, Math.floor(target.maxHp / 2))
            roundLog.push(`使用${action.item.name}，${target.name}复活了，当前有${target.hp} HP。`)
          } else if (canHeal) {
            const before = target.hp
            target.hp = Math.min(target.maxHp, target.hp + heal)
            roundLog.push(`对${target.name}使用了${action.item.name}，恢复了${target.hp - before} HP。`)
          }
          if (canCure) {
            target.status = null
            delete target.sleepTurns
            delete target.toxicCounter
            roundLog.push(`${target.name}解除了异常状态。`)
          }
          events.push(itemUseEvent(action.item))
          if (!action.item.infinite) roundInventory = roundInventory.flatMap(row => row.id !== action.item.id ? [row]
            : Number(row.qty ?? 1) === 1 ? [] : [{ ...row, qty: row.qty - 1 }])
          continue
        }
        const movePermission = heldItemMoveAllowed(actor, action.move)
        if (!movePermission.allowed) { roundLog.push(`${actor.name}无法行动：${movePermission.reason}`); continue }
        Object.assign(actor, lockChoiceMove(actor, action.move))
        if (!canAct(actor, roundLog)) continue
        const move = action.move
        if (!spendMovePp(actor, move)) continue
        const playerWeather = moveWeatherKey(move)
        if (playerWeather) {
          roundEnv = getBattleEnv(playerWeather)
          roundWeatherTurns = weatherTurnsFromHeldItem(actor, playerWeather, 5)
          roundLog.push(`${actor.name}使用了${getMoveDisplayName(move)}，改变了天气！`)
        }
        if (move.target === 'self') {
          roundLog.push(`${actor.name}使用了${getMoveDisplayName(move)}。`)
          if (move.volatileStatus === 'protect') actor.protected = true
          if (move.heal) {
            const before = actor.hp
            actor.hp = Math.min(actor.maxHp, actor.hp + ratioValue(move.heal, actor.maxHp))
            if (actor.hp > before) roundLog.push(`${actor.name}恢复了${actor.hp - before} HP。`)
          }
          applyStageBoost(nextStages, monKey(actor), move.boosts, roundLog, actor.name, actor)
          if (move.self?.boosts && Math.random() * 100 < (move.self.chance ?? 100)) {
            applyStageBoost(nextStages, monKey(actor), move.self.boosts, roundLog, actor.name, actor)
          }
          const selfStatus = move.status ?? move.self?.status
          if (selfStatus && !moveStatusIsBlocked(move, actor, selfStatus, weatherKey())) {
            actor.status = selfStatus
            if (selfStatus === 'slp') actor.sleepTurns = 1 + Math.floor(Math.random() * 3)
            roundLog.push(`${actor.name}陷入了${STATUS_INFO[selfStatus]?.label?.toLowerCase() ?? selfStatus}。`)
            const itemCure = afterStatusHeldItem(actor, nextEnemies.some((mon) => mon?.hp > 0 && hasAbility(mon, 'Unnerve')))
            Object.assign(actor, itemCure.mon)
            roundLog.push(...itemCure.logs)
          }
          continue
        }
        const originalTarget = nextEnemies[action.targetIndex]?.hp > 0
          ? nextEnemies[action.targetIndex] : nextEnemies.find((enemy) => enemy.hp > 0)
        const redirectedTarget = redirectTargetByAbility(move, nextEnemies, originalTarget)
        const targetIndexes = isSpreadMove(move)
          ? nextEnemies.map((enemy, index) => enemy.hp > 0 ? index : -1).filter((index) => index >= 0)
          : [nextEnemies.findIndex((enemy) => enemy === redirectedTarget)].filter((index) => index >= 0)
        const spreadPenalty = targetIndexes.length > 1 ? 0.75 : 1
        let moveTotalDamage = 0
        for (const targetIndex of targetIndexes) {
          const target = nextEnemies[targetIndex]
          if (target?.hp > 0) moveTotalDamage += damageTarget(actor, target, move, spreadPenalty)
        }
        const attackerItemAfter = afterMoveHeldItem({ attacker: actor, move, totalDamage: moveTotalDamage })
        Object.assign(actor, attackerItemAfter.attacker)
        roundLog.push(...attackerItemAfter.logs)
        if (actor.hp > 0 && move.self?.boosts && Math.random() * 100 < (move.self.chance ?? 100)) {
          applyStageBoost(nextStages, monKey(actor), move.self.boosts, roundLog, actor.name, actor)
        }
        if (actor.hp > 0 && (move.flags?.recharge || move.self?.volatileStatus === 'mustrecharge')) actor.rechargeTurn = true
      } else {
        const actor = nextEnemies[action.actorIndex]
        const movePermission = heldItemMoveAllowed(actor, action.move)
        if (!movePermission.allowed) { roundLog.push(`${actor.name}无法行动：${movePermission.reason}`); continue }
        Object.assign(actor, lockChoiceMove(actor, action.move))
        if (!canAct(actor, roundLog)) continue
        const move = action.move
        if (!spendMovePp(actor, move)) continue
        const enemyWeather = moveWeatherKey(move)
        if (enemyWeather) {
          roundEnv = getBattleEnv(enemyWeather)
          roundWeatherTurns = weatherTurnsFromHeldItem(actor, enemyWeather, 5)
          roundLog.push(`${actor.name}使用了${getMoveDisplayName(move)}，改变了天气！`)
        }
        if (move.target === 'self') {
          roundLog.push(`${actor.name}使用了${getMoveDisplayName(move)}。`)
          if (move.volatileStatus === 'protect') actor.protected = true
          if (move.heal) {
            const before = actor.hp
            actor.hp = Math.min(actor.maxHp, actor.hp + ratioValue(move.heal, actor.maxHp))
            if (actor.hp > before) roundLog.push(`${actor.name}恢复了${actor.hp - before} HP。`)
          }
          applyStageBoost(nextStages, monKey(actor), move.boosts, roundLog, actor.name, actor)
          if (move.self?.boosts && Math.random() * 100 < (move.self.chance ?? 100)) {
            applyStageBoost(nextStages, monKey(actor), move.self.boosts, roundLog, actor.name, actor)
          }
          const selfStatus = move.status ?? move.self?.status
          if (selfStatus && !moveStatusIsBlocked(move, actor, selfStatus, weatherKey())) {
            actor.status = selfStatus
            if (selfStatus === 'slp') actor.sleepTurns = 1 + Math.floor(Math.random() * 3)
            roundLog.push(`${actor.name}陷入了${STATUS_INFO[selfStatus]?.label?.toLowerCase() ?? selfStatus}。`)
            const itemCure = afterStatusHeldItem(actor, activePlayers().some((mon) => mon?.hp > 0 && hasAbility(mon, 'Unnerve')))
            Object.assign(actor, itemCure.mon)
            roundLog.push(...itemCure.logs)
          }
          continue
        }
        const originalTarget = nextTeam.find((mon) => monKey(mon) === nextIds[action.targetSlot])
        if (!originalTarget || originalTarget.hp <= 0) continue
        const activeTargets = nextIds.map((id) => nextTeam.find((mon) => monKey(mon) === id)).filter((mon) => mon?.hp > 0)
        const target = redirectTargetByAbility(move, activeTargets, originalTarget)
        const targets = isSpreadMove(move) ? activeTargets : [target]
        const spreadPenalty = targets.length > 1 ? 0.75 : 1
        let moveTotalDamage = 0
        for (const playerTarget of targets) moveTotalDamage += damageTarget(actor, playerTarget, move, spreadPenalty)
        const attackerItemAfter = afterMoveHeldItem({ attacker: actor, move, totalDamage: moveTotalDamage })
        Object.assign(actor, attackerItemAfter.attacker)
        roundLog.push(...attackerItemAfter.logs)
        if (actor.hp > 0 && move.self?.boosts && Math.random() * 100 < (move.self.chance ?? 100)) {
          applyStageBoost(nextStages, monKey(actor), move.self.boosts, roundLog, actor.name, actor)
        }
        if (actor.hp > 0 && (move.flags?.recharge || move.self?.volatileStatus === 'mustrecharge')) actor.rechargeTurn = true
      }
    }

    const capturedAllRemaining = nextEnemies.some(mon => mon.captured) && !nextEnemies.some(enemyActive)
    const activeEndMons = capturedAllRemaining ? [] : [...activePlayers(), ...nextEnemies.filter(mon => !mon.captured)]
    for (const mon of activeEndMons) {
      const statusEnd = endTurnStatusEffect(mon)
      Object.assign(mon, statusEnd.mon)
      roundLog.push(...statusEnd.logs)
    }
    const effectiveEndWeather = weatherIsSuppressed(activeEndMons) ? null : roundEnv?.key
    for (const mon of activeEndMons) {
      const result = endTurnAbilityEffect(mon, effectiveEndWeather)
      Object.assign(mon, result.mon)
      if (result.boosts) applyStageBoost(nextStages, monKey(mon), result.boosts, roundLog, mon.name, mon)
      roundLog.push(...result.logs)
    }
    for (const mon of activeEndMons) {
      delete mon.protected
      delete mon.flinched
    }
    for (const mon of activeEndMons) {
      const isEnemyMon = nextEnemies.some((entry) => monKey(entry) === monKey(mon))
      const opponents = isEnemyMon ? activePlayers() : nextEnemies
      const result = endTurnHeldItemEffect(mon, opponents.some((entry) => entry?.hp > 0 && hasAbility(entry, 'Unnerve')))
      Object.assign(mon, result.mon)
      roundLog.push(...result.logs)
    }

    if (roundWeatherTurns !== null) {
      roundWeatherTurns -= 1
      if (roundWeatherTurns <= 0) {
        roundEnv = environment ?? getBattleEnv('none')
        roundWeatherTurns = null
        roundLog.push('天气效果已经消失。')
      }
    }

    if (events.length) {
      const changes = {
        inventory: roundInventory,
        party: nextTeam.map(mon => clearHeldItemVolatile(clearBattleVolatile(mon))),
        ...(toBox.length ? { pcBox: [...(pcBox ?? []), ...toBox] } : {}),
      }
      if (!onGameplay({ events, changes })) {
        resolvingRef.current = false
        setBusy(false)
        return
      }
      for (const e of events) if (e.type === 'item_delta') consumedItemsRef.current.push(e.itemId)
      for (const mon of caughtThisRound) markPokedexCaught(mon, { source: 'double-wild-battle', location: playerLocation, date: storyDate })
    }
    setTeam(nextTeam)
    setEnemies(nextEnemies)
    setActiveIds(nextIds)
    setStages(nextStages)
    setBattleEnv(roundEnv)
    setWeatherTurns(roundWeatherTurns)
    setActions({})
    setTargeting(null)
    setLog((cur) => [...cur, ...roundLog])
    await new Promise((resolve) => setTimeout(resolve, 250))
    resolvingRef.current = false
    setBusy(false)
  }

  function finishAndContinue() {
    if (continuingRef.current) return
    continuingRef.current = true
    const lead = activeIds.find((id) => team.find((mon) => monKey(mon) === id)?.hp > 0) ?? activeIds[0]
    onBattleEnd(outcome ?? 'lose', {
      mode: 'double',
      enemies: enemies.map((mon) => restoreTransientHeldItem(clearHeldItemVolatile(clearBattleVolatile(mon)))),
      team: team.map((mon) => restoreTransientHeldItem(clearHeldItemVolatile(clearBattleVolatile(mon)))),
      participantUids: [...participantsRef.current], leadUid: lead,
      consumedItems: [...consumedItemsRef.current],
    })
  }

  function buildBattleRuntime() {
    return {
      seenSlots: [...seenSlots.current],
      enemies: enemies.map(cloneMon),
      team: team.map(cloneMon),
      activeIds: [...activeIds],
      stages: Object.fromEntries(Object.entries(stages).map(([key, value]) => [key, { ...value }])),
      log: [...log],
      battleEnvKey: battleEnv?.key ?? 'none',
      weatherTurns,
      entryAbilitiesApplied: entryAbilitiesAppliedRef.current,
      participantUids: [...participantsRef.current],
      consumedItems: [...consumedItemsRef.current],
    }
  }

  const selectedMon = activeMons[selectedSlot]

  return (
    <div className="tv-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.7)', zIndex: 110, display: 'grid', placeItems: 'center', padding: 16 }}>
      <div className="panel tv-battle tv-double" style={{ width: 'min(900px, 100%)', maxHeight: '94vh', overflowY: 'auto', background: 'var(--bg-panel-raised)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <div>
            <h2 className="page-title" style={{ margin: 0 }}>双打 2v2 <span style={{ color: 'var(--amber)', fontSize: 11 }}>测试版</span></h2>
            <div style={{ color: 'var(--text-dim)', fontSize: 10.5, marginTop: 3 }}>{isWild ? label('野生双打', 'Wild double battle', '野生双打') : '对战俱乐部 / 道馆'}</div>
          </div>
          {isWild && !finished && <button className="btn" disabled={busy} onClick={escapeWildBattle}>{label('逃跑', 'Run', '逃跑')}</button>}
          {!finished && <button className="btn" disabled={busy} onClick={() => onClose?.(buildBattleRuntime())}>{label('暂离战斗', 'Hide battle', '✕ 隐藏（对战仍继续）')}</button>}
        </div>

        {battleEnv && battleEnv.key !== 'none' && <div style={{ fontSize: 10.5, color: 'var(--text-mid)', border: '1px dashed var(--line)', borderRadius: 8, padding: '5px 9px', marginBottom: 9 }}>{battleEnv.label} — {battleEnv.desc}{weatherTurns !== null ? ` · 剩余${weatherTurns}回合` : ''}</div>}

        <div className="tv-pairs" style={{ padding: 10, borderRadius: 12, border: '1px solid var(--line)', background: 'linear-gradient(180deg,#182532 0 49%,#24372b 49% 100%)' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 8, marginBottom: 14 }}>
            {enemies.map((mon, index) => mon.captured ? <div key={index}>✓ {mon.name} → {mon.captured}</div> : <BattleCard key={monKey(mon, index)} mon={mon} label="敌方" stages={stages[monKey(mon)]} active={targeting && mon.hp > 0} onClick={targeting && mon.hp > 0 ? () => chooseTarget(index) : undefined} />)}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 8 }}>
            {[0, 1].map((slot) => <BattleCard key={slot} mon={activeMons[slot]} label={`我方 · 位置${slot + 1}`} stages={stages[monKey(activeMons[slot])]} active={selectedSlot === slot} onClick={() => { setSelectedSlot(slot); setTargeting(null) }} />)}
          </div>
        </div>

        <BattleFeed lines={log} />

        {finished ? (
          <button className="btn btn--primary" style={{ width: '100%' }} onClick={finishAndContinue}>{label('继续剧情', 'Continue story', '继续故事')}</button>
        ) : missingReplacementSlots.length > 0 ? (
          <div className="panel" style={{ padding: 10 }}>
            <div style={{ color: 'var(--coral)', fontWeight: 750, marginBottom: 8 }}>需要派出替补宝可梦</div>
            {missingReplacementSlots.map((slot) => (
              <div key={slot} style={{ marginBottom: 9 }}>
                <div style={{ fontSize: 10.5, color: 'var(--text-dim)', marginBottom: 5 }}>位置 {slot + 1}</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {healthyReserve.map((mon) => <button key={monKey(mon)} className="btn" onClick={() => chooseSwitch(slot, mon, true)}>{mon.name} · Lv.{mon.level} · {mon.hp}/{mon.maxHp}</button>)}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div>
            <div className="tv-orders" style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 8, marginBottom: 8 }}>
              {[0, 1].map((slot) => (
                <button key={slot} className="btn" onClick={() => { setSelectedSlot(slot); setTargeting(null) }} disabled={!activeMons[slot] || activeMons[slot].hp <= 0} style={{ borderColor: selectedSlot === slot ? 'var(--mint)' : undefined }}>
                  位置 {slot + 1}: {activeMons[slot]?.name ?? '空'} · <span style={{ color: actions[slot] ? 'var(--mint)' : 'var(--text-dim)' }}>{actionText(actions[slot], team, enemies, getMoveDisplayName)}</span>
                </button>
              ))}
            </div>

            {targeting ? (
              <div className="panel" style={{ padding: 10, marginBottom: 8 }}>
                <div style={{ fontSize: 11.5, marginBottom: 7 }}>选择招式目标： <strong title={getMoveDisplayName(targeting.move) !== targeting.move.name ? targeting.move.name : undefined}>{getMoveDisplayName(targeting.move)}</strong></div>
                <div style={{ display: 'flex', gap: 7 }}>
                  {enemies.map((mon, index) => !mon.captured && <button key={monKey(mon, index)} className="btn" disabled={mon.hp <= 0} onClick={() => chooseTarget(index)} style={{ flex: 1 }}>{mon.name} · {mon.hp}/{mon.maxHp}</button>)}
                  <button className="btn" onClick={() => setTargeting(null)}>取消</button>
                </div>
              </div>
            ) : panel === 'switch' ? (
              <div className="panel" style={{ padding: 10, marginBottom: 8 }}>
                <div style={{ fontSize: 11.5, marginBottom: 7 }}>替换宝可梦 · 位置 {selectedSlot + 1} — 消耗该位置的行动机会</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {healthyReserve.length ? healthyReserve.map((mon) => <button key={monKey(mon)} className="btn" onClick={() => chooseSwitch(selectedSlot, mon)}>{mon.name} · Lv.{mon.level} · {mon.hp}/{mon.maxHp}</button>) : <span style={{ color: 'var(--text-dim)', fontSize: 11 }}>没有健康的后备宝可梦。</span>}
                </div>
                <button className="btn" onClick={() => setPanel('fight')} style={{ marginTop: 8 }}>← 返回</button>
              </div>
            ) : panel === 'bag' ? (
              <div className="panel" style={{ padding: 10, marginBottom: 8 }}>
                <div style={{ fontSize: 11.5, marginBottom: 7 }}>使用道具 · 目标： {selectedMon?.name} — 消耗行动机会的位置： {selectedSlot + 1}</div>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {isWild && (inventory ?? []).filter(item => availableBall(inventory, item.id) === item).map(item => (
                    <div key={item.id} style={{ width: '100%' }}>
                      {item.name} ×{item.infinite ? '∞' : item.qty}
                      {enemies.map((mon, index) => !mon.captured && (
                        <button key={index} className="btn" disabled={!canThrow(item, index)} onClick={() => chooseBall(item, index)}>
                          {label('投向', 'Throw at', '投向')} {mon.name} · {mon.hp}/{mon.maxHp}
                        </button>
                      ))}
                    </div>
                  ))}
                  {(inventory ?? []).filter((item) => HEAL_AMOUNT[item.id] !== undefined || STATUS_CURE[item.id] || item.id === 'revive').map((item) => item.id === 'revive'
                    ? team.filter((mon) => mon.hp <= 0).map((mon) => <button key={`${item.id}-${monKey(mon)}`} className="btn" onClick={() => chooseItem(selectedSlot, item, monKey(mon))}>{item.name} → {mon.name} ×{item.infinite ? '∞' : item.qty}</button>)
                    : <button key={item.id} className="btn" onClick={() => chooseItem(selectedSlot, item)}>{item.name} ×{item.infinite ? '∞' : item.qty}</button>)}
                </div>
                <button className="btn" onClick={() => setPanel('fight')} style={{ marginTop: 8 }}>← 返回</button>
              </div>
            ) : (
              <div className="panel" style={{ padding: 10, marginBottom: 8 }}>
                <div style={{ fontSize: 11.5, marginBottom: 7 }}>为以下宝可梦选择行动： <strong>{selectedMon?.name}</strong></div>
                <div className="tv-moves" style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 7, maxHeight: '36vh', overflowY: 'auto', paddingRight: 3 }}>
                  {sortMovesForDisplay(selectedMon?.moves).map((move) => (
                    <button data-type={move.type} key={move.name} className="btn" disabled={busy || selectedMon.hp <= 0 || Number(move.currentPp ?? move.pp ?? 35) <= 0 || !heldItemMoveAllowed(selectedMon, move).allowed} title={heldItemMoveAllowed(selectedMon, move).reason} onClick={() => chooseMove(selectedSlot, move)} style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                      <span>{move.starred ? '★ ' : ''}{getMoveDisplayName(move)} · PP {move.currentPp ?? move.pp ?? 35}/{move.pp ?? 35}</span><TypeBadge type={move.type} />
                    </button>
                  ))}
                  {(selectedMon?.moves ?? []).length > 0 && (selectedMon.moves ?? []).every((move) => Number(move.currentPp ?? move.pp ?? 35) <= 0) && (
                    <button className="btn" disabled={busy || selectedMon.hp <= 0} onClick={() => chooseMove(selectedSlot, { id: 'struggle', name: 'Struggle', type: 'normal', category: 'Physical', power: 50, recoil: [1, 4], target: 'normal', isStruggle: true })} style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                      <span>{getMoveDisplayName({ id: 'struggle', name: 'Struggle' })} · PP ∞</span><TypeBadge type="normal" />
                    </button>
                  )}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7, marginTop: 8 }}>
                  <button className="btn" onClick={() => setPanel('switch')}>替换宝可梦 · 位置 {selectedSlot + 1}</button>
                  <button className="btn" onClick={() => setPanel('bag')}>{label('背包', 'Bag', '背包 · 使用道具')}</button>
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn" style={{ flex: 1 }} onClick={() => { setActions({}); setTargeting(null) }} disabled={busy}>清除选择</button>
              <button className="btn btn--primary" style={{ flex: 2 }} onClick={resolveRound} disabled={!ready || busy}>{busy ? '正在处理回合……' : label('开始回合', 'Start turn', '开始 2v2 回合')}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
