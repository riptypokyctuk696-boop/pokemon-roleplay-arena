import { captureEvent, itemUseEvent } from '../services/gameplayLedger.js'
import BattleFeed from './BattleFeed.jsx'
import React, { useState, useRef, useMemo, useEffect } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { chatCompletion } from '../services/aiClient.js'
import { buildStoryLanguageInstruction, resolveStoryLanguage } from '../i18n/storyLanguage.js'
import { cleanAiOutput } from '../utils/outputCleanup.js'
import { ALL_TYPES, getEffectivenessMulti, TYPE_COLORS, TYPE_ICONS, TYPE_LABELS } from '../data/pokemonTypes.js'
import { getLegendLore, GENERIC_LEGEND_PERSUASION } from '../data/legendLore.js'
import { pokemonDisplayName, buildWildMon, describeNatureBehavior, isSameMon, normalizeAcquiredMon, recomputeMonStats, sortMovesForDisplay, syncMonInParty } from '../data/pokemonSpecies.js'
import { genderLabel, genderSymbol } from '../data/pokemonGender.js'
import { isBall, throwBall } from '../data/battleCapture.js'
import { applyPerksToMon } from '../data/playerPerks.js'
import { musicManager } from '../utils/musicManager.js'
import { resolveBattleTrackKeys, resolveLowHpTrackKeys, LOW_HP_RATIO } from '../data/musicTracks.js'
import { applyEnvToDamage, getBattleEnv } from '../data/battleEnvironments.js'
import HealthBar from './HealthBar.jsx'
import TypeBadge from './TypeBadge.jsx'
import MonAvatar from './MonAvatar.jsx'
import BagPanel from './BagPanel.jsx'
import {
  abilityId, abilityLabel, clearBattleVolatile, contactAbilityEffect, effectiveSpeed, endTurnAbilityEffect,
  endTurnStatusEffect, hasAbility, knockoutAbilityEffect, modifyBoostsByAbility, modifyDamageByAbilities,
  moveHitsWithAbilities, movePriorityWithAbility, resolveAbilityForEntry, statusIsBlocked, switchOutAbility,
  moveStatusIsBlocked, weatherDefenseMultiplier, weatherFromAbility, weatherIsSuppressed,
} from '../data/pokemonAbilities.js'
import {
  afterDamageHeldItem, afterMoveHeldItem, afterStatusHeldItem, beforeDamageHeldItem, canUseMegaWithItems,
  canUseZMoveWithItems, clearHeldItemVolatile, endTurnHeldItemEffect, heldItemDamageMultiplier,
  heldItemLabel, heldItemMoveAllowed, heldItemPriorityPenalty, heldItemSpeedMultiplier,
  heldItemStatMultiplier, defenderTypesWithHeldItem, lockChoiceMove, restoreTransientHeldItem, trainerHasGear,
  weatherTurnsFromHeldItem, zCrystalMatchesMove,
} from '../data/pokemonHeldItems.js'
import { ensurePokemonIdentity } from '../data/persistentIdentity.js'

// 主要异常状态包括灼伤、麻痹、睡眠、中毒、剧毒和冰冻。
const STATUS_INFO = {
  brn: { label: '灼伤', short: '灼伤', color: 'var(--coral)' },
  par: { label: '麻痹', short: '麻痹', color: 'var(--amber)' },
  slp: { label: '睡眠', short: '睡眠', color: 'var(--text-dim)' },
  psn: { label: '中毒', short: '中毒', color: '#a86de0' },
  tox: { label: '剧毒', short: '剧毒', color: '#8f45ca' },
  frz: { label: '冰冻', short: '冰冻', color: '#79d8ef' },
}

function moveWeatherKey(move) {
  const key = String(move?.weather ?? '').toLowerCase().replace(/[^a-z]/g, '')
  if (key.includes('rain')) return 'rain'
  if (key.includes('sun')) return 'sun'
  if (key.includes('sand')) return 'sandstorm'
  if (key.includes('snow') || key.includes('hail')) return 'snow'
  return null
}

// 伤害按物理或特殊分类分别取攻击与防御或特攻与特防，使用 Showdown 的种族值数据和 0.85 到 1 的随机修正。结算还要考虑速度、优先度、命中、特性、天气、吸取、反作用力、多次命中和异常状态。能力等级为 −6 到 +6，正值倍率为 (2+等级)/2，负值为 2/(2−等级)。secondary.boosts 作用于对手，self.boosts 作用于自身。
export const STAGE_ZERO = { atk: 0, def: 0, spa: 0, spd: 0, spe: 0, acc: 0, eva: 0 }
const STAGE_STAT_LABELS = { atk: '攻击', def: '防御', spa: '特攻', spd: '特防', spe: '速度', acc: '命中', eva: '闪避' }

export function stageMult(stage) {
  return stage >= 0 ? (2 + stage) / 2 : 2 / (2 - stage)
}

export function computeDamage(move, attacker, defender, atkStages = STAGE_ZERO, defStages = STAGE_ZERO, weatherKey = null, options = {}) {
  const defenderTypes = defenderTypesWithHeldItem(defender, move.type)
  const eff = getEffectivenessMulti(move.type, defenderTypes?.length ? defenderTypes : ['normal'])
  // 属性免疫时伤害必须为 0，不能被 Math.max(1, ...) 抬到 1。
  if (eff === 0) return 0
  // 龙之怒、音爆、黑夜魔影和地球上投采用固定伤害，跳过能力值、属性一致加成和要害修正，但保留属性免疫。Showdown 用数字或 'level' 表示 damage。
  if (Number.isFinite(move.damage)) return Math.max(0, Number(move.damage))
  if (String(move.damage).toLowerCase() === 'level') return Math.max(1, Number(attacker.level) || 1)
  if (move.power <= 0) return 0
  // 第九世代的太晶化规则。太晶属性与原属性相同时，该属性的加成升至 2 倍，另一原属性仍保留 1.5 倍加成。
  let stab = 1
  if (attacker.tera) {
    if (move.type === attacker.tera) {
      stab = (attacker.origTypes ?? []).includes(move.type) ? 2 : 1.5
    } else if ((attacker.origTypes ?? []).includes(move.type)) {
      stab = 1.5
    }
  } else if (attacker.types.includes(move.type)) {
    stab = 1.5
  }
  const randomFactor = (85 + Math.floor(Math.random() * 16)) / 100
  const levelFactor = (2 * attacker.level) / 5 + 2
  // 灼伤时物理招式造成的伤害减半。
  const burnPenalty = attacker.status === 'brn' && move.category !== 'Special' && !hasAbility(attacker, 'Guts') ? 0.5 : 1
  const isSpecial = move.category === 'Special'
  // 纯朴在防守时忽略对手的攻击等级，进攻时忽略对手的防御等级。
  const rawAtkStage = hasAbility(defender, 'Unaware') ? 0 : (atkStages[isSpecial ? 'spa' : 'atk'] ?? 0)
  const rawDefStage = hasAbility(attacker, 'Unaware') ? 0 : (defStages[isSpecial ? 'spd' : 'def'] ?? 0)
  const atkStage = options.critical ? Math.max(0, rawAtkStage) : rawAtkStage
  const defStage = options.critical ? Math.min(0, rawDefStage) : rawDefStage
  const atkStageMult = stageMult(atkStage)
  const defStageMult = stageMult(defStage)

  if (attacker.stats && defender.stats) {
    const atkKey = isSpecial ? 'spa' : 'atk'
    const defKey = isSpecial ? 'spd' : 'def'
    const atkStat = (isSpecial ? attacker.stats.spa : attacker.stats.atk) * burnPenalty * atkStageMult * heldItemStatMultiplier(attacker, atkKey)
    const defStat = (isSpecial ? defender.stats.spd : defender.stats.def) * defStageMult * heldItemStatMultiplier(defender, defKey) * weatherDefenseMultiplier(defender, move, weatherKey)
    const base = (levelFactor * move.power * (atkStat / defStat)) / 50 + 2
    return Math.max(1, Math.round(base * stab * eff * randomFactor * (options.critical ? 1.5 : 1) * heldItemDamageMultiplier(attacker, move, eff, defender)))
  }

  // 一方缺少种族值时（例如静态备用图鉴），用双方等级比代替攻防比。
  const base = (levelFactor * move.power * burnPenalty) / 50 + 2
  const levelRatio = (attacker.level / defender.level) * (atkStageMult / (defStageMult * weatherDefenseMultiplier(defender, move, weatherKey)))
  return Math.max(1, Math.round(base * levelRatio * stab * eff * randomFactor * (options.critical ? 1.5 : 1) * heldItemDamageMultiplier(attacker, move, eff, defender)))
}

function effLabel(mult) {
  if (mult > 1) return '效果拔群！'
  if (mult < 1 && mult > 0) return '效果不理想……'
  if (mult === 0) return '没有效果。'
  return null
}

// 名称、等级、属性和 HP 面板与图像分开摆放。非零能力等级才显示，正值绿色，负值红色。
function StageChips({ stages }) {
  const entries = Object.entries(stages ?? {}).filter(([, v]) => v !== 0)
  if (entries.length === 0) return null
  const short = STAGE_STAT_LABELS
  return (
    <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', marginTop: 3 }}>
      {entries.map(([k, v]) => (
        <span
          key={k}
          style={{
            fontSize: 9, fontFamily: 'var(--font-mono)', padding: '1px 6px', borderRadius: 999,
            border: `1px solid ${v > 0 ? 'var(--mint)' : '#d94f4f'}`,
            color: v > 0 ? 'var(--mint)' : '#d94f4f',
          }}
        >
          {short[k]} {v > 0 ? '+' : ''}{v}
        </span>
      ))}
    </div>
  )
}

function StatusCard({ mon, align, stages }) {
  return (
    <div
      className="panel tv-score"
      style={{
        padding: '8px 12px',
        minWidth: 150,
        background: 'var(--bg-panel)',
        textAlign: align,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
        <strong style={{ fontSize: 13 }}>{mon.shiny ? '✨ ' : ''}{pokemonDisplayName(mon)}</strong>
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--text-mid)' }}>
          Lv.{mon.level}
        </span>
      </div>
      <div style={{ display: 'flex', gap: 4, margin: '4px 0 6px', justifyContent: align === 'right' ? 'flex-end' : 'flex-start' }}>
        {mon.types.map((t) => (
          <TypeBadge key={t} type={t} />
        ))}
        {mon.tera && (
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 9.5, fontWeight: 700, padding: '2px 6px', borderRadius: 999, color: '#0d1a16', background: TYPE_COLORS[mon.tera] ?? '#5fd7e8' }}>
            💎 太晶化 {TYPE_LABELS[mon.tera] ?? mon.tera.toUpperCase()}
          </span>
        )}
        {mon.dyna && (
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 9.5, fontWeight: 700, padding: '2px 6px', borderRadius: 999, color: '#fff', background: '#d93a3a' }}>
            极巨化
          </span>
        )}
        {mon.status && STATUS_INFO[mon.status] && (
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 9.5,
              fontWeight: 700,
              padding: '2px 6px',
              borderRadius: 999,
              color: '#0d1a16',
              background: STATUS_INFO[mon.status].color,
            }}
          >
            {STATUS_INFO[mon.status].short}
          </span>
        )}
        <span title="特性" style={{ fontFamily: 'var(--font-mono)', fontSize: 8.5, color: 'var(--text-dim)' }}>
          ◇ {abilityLabel(mon)}
        </span>
        <span title="宝可梦携带道具" style={{ fontFamily: 'var(--font-mono)', fontSize: 8.5, color: mon.heldItem ? 'var(--amber)' : 'var(--text-dim)' }}>
          ◆ {heldItemLabel(mon)}
        </span>
      </div>
      <HealthBar hp={mon.hp} maxHp={mon.maxHp} bars={mon.bossBars ?? 1} />
      <StageChips stages={stages} />
    </div>
  )
}

// 经典对战布局。敌方图像靠右上，信息在左上。我方图像靠左下，信息在右下。
function Battlefield({ playerMon, enemyMon, pStages, eStages }) {
  return (
    <div className="tv-field"
      style={{
        position: 'relative',
        height: 210,
        borderRadius: 8,
        marginBottom: 12,
        background: 'linear-gradient(to bottom, #1b2734 0%, #1b2734 58%, #26362a 58%, #26362a 100%)',
        border: '1px solid var(--line)',
        overflow: 'hidden',
      }}
    >
      <StatusCard mon={enemyMon} align="left" stages={eStages} />
      <div className="tv-fighter tv-away" data-max={Boolean(enemyMon.dyna)}>
        <MonAvatar mon={enemyMon} side="enemy" />
      </div>
      <div className="tv-fighter tv-home" data-max={Boolean(playerMon.dyna)}>
        <MonAvatar mon={playerMon} side="player" />
      </div>
      <StatusCard mon={playerMon} align="right" stages={pStages} />
    </div>
  )
}

// 招式区左上角的圆形按钮展开四个扇形排列的图标，依次为超级进化、Z 招式、极巨化和太晶化。每场只能使用一种。太晶图标按 options.tera.color 着色，Z 招式标签随招式属性变色。缩小扇面并增加左侧内边距，避免最左的按钮被裁切。
const GIMMICK_META = {
  mega:    { icon: '🧬', label: '超级进化', color: '#c96ee8' },
  zmove:   { icon: '⚡', label: 'Z 招式',         color: '#e8b84a' },
  dynamax: { icon: '🌀', label: '极巨化',        color: '#e05252' },
  tera:    { icon: '💎', label: '太晶化',       color: '#5fd7e8' },
}
const GIMMICK_ORDER = ['mega', 'zmove', 'dynamax', 'tera']

function GimmickFan({ open, onToggle, options, used, busy }) {
  // 扇形角度从左侧 150° 到右侧 15°，半径 48 像素，让四个按钮都在面板内。
  const R = 48
  const angles = [150, 105, 60, 15]
  return (
    <div style={{ position: 'relative', width: 36, height: 36 }}>
      {GIMMICK_ORDER.map((key, i) => {
        const meta = GIMMICK_META[key]
        const opt = options[key]
        const rad = (angles[i] * Math.PI) / 180
        const x = Math.cos(rad) * R
        const y = -Math.sin(rad) * R
        const isUsed = used === key
        const color = opt.color ?? meta.color
        const disabled = busy || Boolean(used) || !opt.available
        return (
          <button
            key={key}
            onClick={() => !disabled && opt.onPick()}
            title={isUsed ? `${meta.label} — 本场已使用` : opt.available ? meta.label : `${meta.label} — ${opt.reason}`}
            disabled={disabled}
            style={{
              position: 'absolute',
              left: '50%', top: '50%',
              width: 32, height: 32, borderRadius: '50%',
              border: `2px solid ${color}`,
              background: isUsed ? color : 'var(--bg-deep)',
              boxShadow: disabled ? 'none' : `0 0 6px ${color}66`,
              fontSize: 14, lineHeight: 1,
              cursor: disabled ? 'not-allowed' : 'pointer',
              opacity: open ? (disabled && !isUsed ? 0.35 : 1) : 0,
              transform: open
                ? `translate(calc(-50% + ${x}px), calc(-50% + ${y}px)) scale(1)`
                : 'translate(-50%, -50%) scale(0.2)',
              transition: `all 0.25s ease ${i * 0.04}s`,
              pointerEvents: open ? 'auto' : 'none',
              zIndex: 3,
            }}
          >
            {meta.icon}
          </button>
        )
      })}
      {/* 圆形主按钮 */}
      <button
        onClick={onToggle}
        title="特殊机制（每场限用一次）：超级进化 / Z 招式 / 极巨化 / 太晶化"
        style={{
          position: 'relative', zIndex: 4,
          width: 36, height: 36, borderRadius: '50%',
          border: '2px solid transparent',
          background:
            'linear-gradient(var(--bg-deep), var(--bg-deep)) padding-box, ' +
            'conic-gradient(#c96ee8, #e8b84a, #e05252, #5fd7e8, #c96ee8) border-box',
          color: 'var(--text-hi)', fontSize: 15, cursor: 'pointer',
          transform: open ? 'rotate(45deg)' : 'none',
          transition: 'transform 0.25s ease',
        }}
      >
        {used ? '✦' : '＋'}
      </button>
    </div>
  )
}

// 经典对战菜单的方形按钮，包括战斗、背包、宝可梦和逃跑。
function MenuButton({ label, sub, color, onClick, disabled }) {
  return (
    <button className="tv-command" data-action={label}
      onClick={onClick}
      disabled={disabled}
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'flex-start',
        justifyContent: 'center',
        gap: 2,
        padding: '12px 16px',
        borderRadius: 8,
        border: `1px solid ${color}`,
        background: 'var(--bg-deep)',
        color: disabled ? 'var(--text-dim)' : 'var(--text-hi)',
        opacity: disabled ? 0.5 : 1,
        cursor: disabled ? 'not-allowed' : 'pointer',
      }}
    >
      <span style={{ fontFamily: 'var(--font-display)', fontSize: 13, color }}>{label}</span>
      {sub && <span style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>{sub}</span>}
    </button>
  )
}

/** 点击正文中的精灵球打开对战弹窗。通过 onBattleEnd(outcome) 将胜负或逃跑结果交给 RoleplayChat，让 AI 续写剧情。野生对战允许逃跑，训练家对战传入 isWild=false。 */
// 特殊机制的使用条件统一由 pokemonHeldItems.js 校验。

function initialBattleLog(uiLanguage, enemyName, isWild) {
  if (uiLanguage === 'zh') return isWild
    ? `野生的 ${enemyName} 出现了！`
    : `对方训练家的 ${enemyName} 出战了！`
  if (uiLanguage === 'en') return isWild
    ? `A wild ${enemyName} appeared!`
    : `The opposing Trainer sent out ${enemyName}!`
  return isWild
    ? `野生的${enemyName}出现了！`
    : `${enemyName}由对方训练家派出！`
}


export default function BattleModal({ onGameplay, onSnapshot, onClose, onBattleEnd, isWild = true, environment = null, devUnlockGimmicks = false, initialBattleState = null, initialEnemyTeam = null }) {
  const { playerMon, setPlayerMon, enemyMon, setEnemyMon, resetBattle, apiConfig, animeApiConfig, party, setParty, inventory, setInventory, pokedexSpecies, movesDb, playerTraits, pcBox, setPcBox, markPokedexSeen, markPokedexCaught, playerLocation, storyDate, trainerId, uiLanguage, mainPreset, stylePreset, getMoveDisplayName } = useGame()
  const storyLanguage = resolveStoryLanguage(uiLanguage, mainPreset, stylePreset)
  const restoredEnv = initialBattleState?.battleEnvKey
    ? getBattleEnv(initialBattleState.battleEnvKey)
    : (environment ?? getBattleEnv('none'))
  const [log, setLog] = useState(() => Array.isArray(initialBattleState?.log) && initialBattleState.log.length
    ? [...initialBattleState.log]
    : [initialBattleLog(uiLanguage, enemyMon.name, isWild)])
  const [busy, setBusy] = useState(false)
  const [finished, setFinished] = useState(Boolean(initialBattleState?.finished))
  // 训练家持久队伍在同一场对战中依次出战，enemyMon 是当前个体，reserves 保存尚未上场的队员。
  const [enemyReserves, setEnemyReserves] = useState(() => Array.isArray(initialBattleState?.enemyReserves)
    ? initialBattleState.enemyReserves.map((mon) => ({ ...mon }))
    : (Array.isArray(initialEnemyTeam) ? initialEnemyTeam.slice(1).map((mon) => ({ ...mon })) : []))
  const consumedItemsRef = useRef([...(initialBattleState?.consumedItems ?? [])])
  const snapshotDirty = useRef(false)
  const capturedMonRef = useRef(initialBattleState?.capturedMon ?? null)
  const defeatedEnemiesRef = useRef(Array.isArray(initialBattleState?.defeatedEnemies)
    ? initialBattleState.defeatedEnemies.map((mon) => ({ ...mon }))
    : [])
  // 'main' | 'fight' | 'bag' | 'revive' | 'party' | 'talk'
  const [menu, setMenu] = useState('main')
  const [pendingReviveItem, setPendingReviveItem] = useState(null)
  // 交谈结果中 calm 为和解，join 为野生宝可梦加入，flee 为对手逃走。普通胜负或主动逃跑时此处为 null。
  const [endReason, setEndReason] = useState(initialBattleState?.endReason ?? null)
  // 通过实际游戏事件记录图鉴中的已见状态，无需依赖 AI 标签。
  useEffect(() => {
    if (!enemyMon) return
    markPokedexSeen(enemyMon, { source: isWild ? 'wild-battle' : 'trainer-battle', location: playerLocation, date: storyDate })
  }, [enemyMon, isWild, markPokedexSeen, playerLocation, storyDate])
  const [talkInput, setTalkInput] = useState('')
  // 能力等级和天气属于本场对战。面板隐藏后再次打开时从消息恢复，不能重置。
  const [pStages, setPStages] = useState(() => ({ ...STAGE_ZERO, ...(initialBattleState?.pStages ?? {}) }))
  const [eStages, setEStages] = useState(() => ({ ...STAGE_ZERO, ...(initialBattleState?.eStages ?? {}) }))
  const [battleEnv, setBattleEnv] = useState(restoredEnv)
  // null 表示剧情天气持续整场，数字表示特性引起的天气剩余回合数。
  const [weatherTurns, setWeatherTurns] = useState(initialBattleState?.weatherTurns ?? null)
  const battleEnvRef = useRef(restoredEnv)
  const entryAbilitiesAppliedRef = useRef(Boolean(initialBattleState?.entryAbilitiesApplied))
  const participantKey = (mon) => mon?.uid ?? `${mon?.name ?? ''}-${mon?.level ?? ''}`
  const participantsRef = useRef(new Set(
    initialBattleState?.participantUids?.length
      ? initialBattleState.participantUids
      : (playerMon ? [participantKey(playerMon)] : []),
  ))
  useEffect(() => { battleEnvRef.current = battleEnv }, [battleEnv])

  // 特殊机制，包括超级进化、Z 招式、极巨化和太晶化。
  const [gimmickOpen, setGimmickOpen] = useState(false)
  const [gimmickUsed, setGimmickUsed] = useState(initialBattleState?.gimmickUsed ?? null) // 每场限一种机制，可取 mega、zmove、dynamax 或 tera。
  const [zArmed, setZArmed] = useState(false) // 按下 Z 后选择一个招式发动其 Z 版本。
  const [dynaTurnsLeft, setDynaTurnsLeft] = useState(initialBattleState?.dynaTurnsLeft ?? 0)
  const [megaPickOpen, setMegaPickOpen] = useState(false) // 有 X 和 Y 两种超级进化形态时让玩家选择。
  // 太晶珠只授予太晶化资格，发动时由玩家选择属性，不自动采用 Showdown 默认值或 teraType。
  const [teraPickOpen, setTeraPickOpen] = useState(false)
  const preGimmickRef = useRef(initialBattleState?.preGimmick ? { ...initialBattleState.preGimmick } : null) // 保存变身前的 playerMon 供对战结束后恢复。

  // 隐藏时上下文恢复原形以保证状态栏正确。重开面板时恢复之前的战斗形态。
  useEffect(() => {
    if (initialBattleState?.playerBattleMon) setPlayerMon({ ...initialBattleState.playerBattleMon })
    if (initialBattleState?.enemy) setEnemyMon({ ...initialBattleState.enemy })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // 出战宝可梦 HP 低于 20% 时播放 low hp.mp3，恢复或对战结束后关闭。后加入的覆盖项优先，保留战斗曲目列表作为文件缺失时的后备。
  const hpRatio = (playerMon?.hp ?? 0) / Math.max(1, playerMon?.maxHp ?? 1)
  const lowHp = Boolean(playerMon) && playerMon.hp > 0 && hpRatio <= LOW_HP_RATIO
  useEffect(() => {
    if (lowHp && !finished) {
      musicManager.pushOverride('low-hp', resolveLowHpTrackKeys(resolveBattleTrackKeys(enemyMon)))
    } else {
      musicManager.popOverride('low-hp')
    }
  }, [lowHp, finished, enemyMon])
  // 隐藏或卸载时移除音乐覆盖。
  useEffect(() => () => musicManager.popOverride('low-hp'), [])
  // 卸载时恢复原形，避免中途隐藏让临时形态及错误的 maxHp 留在剧情中。revertGimmicks 用函数式更新。若 handleContinue 已清空 preGimmickRef，重复调用无效。
  useEffect(() => () => revertGimmicks(), [])

  // 通过图鉴的 baseSpeciesId 和名称中的 -Mega 查找超级进化形态。喷火龙和超梦各有 X、Y 两种。
  const megaFormes = useMemo(() => {
    if (!pokedexSpecies || playerMon.name.includes('-Mega')) return []
    return pokedexSpecies.filter(
      (e) => e.baseSpeciesId === playerMon.species && /-Mega/.test(e.name),
    )
  }, [pokedexSpecies, playerMon.species, playerMon.name])
  // 极巨化时优先使用超极巨化形态的图像。
  const gmaxForme = useMemo(() => {
    if (!pokedexSpecies) return null
    return pokedexSpecies.find((e) => e.baseSpeciesId === playerMon.species && /-Gmax/.test(e.name)) ?? null
  }, [pokedexSpecies, playerMon.species])

  function backupOnce() {
    if (!preGimmickRef.current) preGimmickRef.current = { ...playerMon }
  }

  function restoreGimmickMon(mon, base = preGimmickRef.current) {
    if (!mon || !base || !isSameMon(mon, base)) return mon
    const hpScale = mon.dynaHpMultiplier || 1
    return {
      ...base,
      hp: Math.min(base.maxHp, Math.max(mon.hp > 0 ? 1 : 0, Math.round(mon.hp / hpScale))),
      status: mon.status,
      sleepTurns: mon.status === 'slp' ? mon.sleepTurns : undefined,
      heldItem: mon.heldItem ?? null,
      consumedHeldItem: mon.consumedHeldItem,
      knockedOffHeldItem: mon.knockedOffHeldItem,
      moves: mon.moves ?? base.moves,
    }
  }

  // 超级进化采用同等级新形态的能力值、属性和图像，保留现有 HP、招式和异常状态，持续至对战结束。
  function doMega(megaEntry) {
    const permission = canUseMegaWithItems(playerMon, megaEntry, inventory, devUnlockGimmicks)
    if (!permission.ok) {
      pushLog(`无法超级进化：${permission.reason}`)
      return
    }
    backupOnce()
    // 超级进化保留同一个体的 uid、个体值、努力值、性格、经验和亲密度，按新形态种族值重算能力。直接调用 buildWildMon 会重新随机生成个体。
    const megaAbility = resolveAbilityForEntry(megaEntry, playerMon.abilitySlot, playerMon.uid)
    const transformed = recomputeMonStats({
      ...playerMon,
      name: megaEntry.name,
      species: megaEntry.species,
      spriteId: megaEntry.spriteId ?? megaEntry.species,
      types: [...(megaEntry.types ?? playerMon.types)],
      baseStats: megaEntry.baseStats ?? playerMon.baseStats,
      ability: megaAbility.name,
      abilitySlot: megaAbility.slot,
      abilityHidden: megaAbility.hidden,
      maxHp: playerMon.maxHp,
      hp: playerMon.hp,
    })
    setPlayerMon(transformed)
    applyEntryAbility(transformed, 'player')
    setGimmickUsed('mega')
    setGimmickOpen(false)
    setMegaPickOpen(false)
    pushLog(`✦ ${playerMon.name}超级进化成了${megaEntry.name}！`)
  }

  // 按 Z 后选择攻击招式，仅可发动一次。威力按近似原作的表格换算，低于 60 变为 100，达到 140 变为 200。
  function zPower(p) {
    if (p >= 140) return 200
    if (p >= 130) return 195
    if (p >= 120) return 190
    if (p >= 110) return 185
    if (p >= 100) return 180
    if (p >= 90) return 175
    if (p >= 80) return 160
    if (p >= 70) return 140
    if (p >= 60) return 120
    return 100
  }

  function maxPower(p) {
    if (p >= 150) return 150
    if (p >= 110) return 140
    if (p >= 75) return 130
    if (p >= 65) return 120
    if (p >= 55) return 110
    if (p >= 45) return 100
    return 90
  }

  function asMaxMove(move) {
    if (!move || move.isMaxMove) return move
    if (move.power <= 0) return {
      ...move, baseMoveName: move.name, name: 'Max Guard', type: 'normal', power: 0,
      target: 'self', volatileStatus: 'protect', boosts: null, self: null, secondary: null,
      secondaries: [], status: null, heal: null, drain: null, recoil: null, multihit: null,
      weather: null, isMaxMove: true,
    }
    const typeNames = { fire: 'Max Flare', water: 'Max Geyser', ice: 'Max Hailstorm', rock: 'Max Rockfall', fighting: 'Max Knuckle', poison: 'Max Ooze', flying: 'Max Airstream', ghost: 'Max Phantasm', dark: 'Max Darkness', grass: 'Max Overgrowth', electric: 'Max Lightning', psychic: 'Max Mindstorm', fairy: 'Max Starfall', steel: 'Max Steelspike', ground: 'Max Quake', bug: 'Max Flutterby', dragon: 'Max Wyrmwind', normal: 'Max Strike' }
    const weather = { fire: 'sunnyday', water: 'raindance', ice: 'snow', rock: 'sandstorm' }[move.type] ?? null
    const selfBoost = { fighting: { atk: 1 }, poison: { spa: 1 }, flying: { spe: 1 }, steel: { def: 1 }, ground: { spd: 1 } }[move.type] ?? null
    const foeBoost = { ghost: { def: -1 }, dark: { spd: -1 }, bug: { spa: -1 }, dragon: { atk: -1 }, normal: { spe: -1 } }[move.type] ?? null
    return {
      ...move, baseMoveName: move.name, name: typeNames[move.type] ?? `Max ${move.name}`,
      power: maxPower(move.power), isMaxMove: true, multihit: null, drain: null, recoil: null,
      status: null, secondary: foeBoost ? { chance: 100, boosts: foeBoost } : null,
      secondaries: [], boosts: null, self: selfBoost ? { chance: 100, boosts: selfBoost } : null,
      volatileStatus: null, sideCondition: null, forceSwitch: false, selfSwitch: null,
      weather, flags: {},
    }
  }

  // 极巨化持续三回合，当前和最大 HP 翻倍，放大图像并优先采用超极巨化形态。结束时按比例减半。
  function doDynamax() {
    backupOnce()
    const dynaLevel = Math.max(0, Math.min(10, Number(playerMon.dynamaxLevel) || 0))
    const hpMultiplier = 1.5 + dynaLevel * 0.05
    const canGmax = Boolean(gmaxForme && playerMon.gmaxFactor)
    setPlayerMon((m) => ({
      ...m,
      dyna: true,
      dynaHpMultiplier: hpMultiplier,
      ...(canGmax ? { name: gmaxForme.name, spriteId: gmaxForme.spriteId } : {}),
      maxHp: Math.round(m.maxHp * hpMultiplier),
      hp: Math.round(m.hp * hpMultiplier),
    }))
    setDynaTurnsLeft(3)
    setGimmickUsed('dynamax')
    setGimmickOpen(false)
    pushLog(`✦ ${playerMon.name}极巨化了，持续 3 回合${canGmax ? `（形态：${gmaxForme.name}）` : ''}！`)
  }

  function endDynamax() {
    setPlayerMon((m) => ({
      ...m,
      dyna: false,
      name: preGimmickRef.current?.name ?? m.name,
      spriteId: preGimmickRef.current?.spriteId ?? m.spriteId,
      maxHp: Math.max(1, Math.round(m.maxHp / (m.dynaHpMultiplier || 1))),
      hp: Math.max(m.hp > 0 ? 1 : 0, Math.round(m.hp / (m.dynaHpMultiplier || 1))),
      dynaHpMultiplier: undefined,
    }))
    pushLog(`${preGimmickRef.current?.name ?? playerMon.name}恢复了正常大小。`)
  }

  // 极巨化按实际行动计时。使用道具或未成功的交谈也消耗一回合，换人时 handleSwitchMon 直接终止极巨化。
  function consumeDynamaxAction() {
    if (!playerMon.dyna || gimmickUsed !== 'dynamax') return
    const left = dynaTurnsLeft - 1
    setDynaTurnsLeft(Math.max(0, left))
    if (left <= 0) endDynamax()
  }

  // 玩家发动时从 18 种属性中任选其一。playerMon.teraType 作为个体原始属性供场外展示，不限制本场选择。
  function doTera(chosenType) {
    const teraType = String(chosenType ?? '').toLowerCase()
    if (!ALL_TYPES.includes(teraType)) return
    backupOnce()
    setPlayerMon((m) => ({ ...m, tera: teraType, origTypes: m.types, types: [teraType] }))
    setGimmickUsed('tera')
    setTeraPickOpen(false)
    setGimmickOpen(false)
    pushLog(`✦ ${playerMon.name}太晶化了！你选择的属性为${TYPE_LABELS[teraType] ?? teraType.toUpperCase()}！`)
  }

  // 离场后解除临时变身，将当前 HP 限制在原形的上限内。
  function revertGimmicks() {
    const base = preGimmickRef.current
    if (!base) return
    setPlayerMon((cur) => restoreGimmickMon(cur, base))
    setParty((cur) => (cur ?? []).map((mon) => restoreGimmickMon(mon, base)))
    preGimmickRef.current = null
  }

  // 防止连续点击继续剧情而重复发送结果。
  const continuingRef = useRef(false)

  // 只有全队失去战斗能力才判负，避免仅出战个体倒下就锁住菜单。
  const healthyBackups = (party ?? []).filter(
    (pm) => pm && !isSameMon(pm, playerMon) && (pm.hp ?? 0) > 0,
  )
  const mustSwitch = playerMon.hp <= 0 && healthyBackups.length > 0
  const battleOver = (enemyMon.hp <= 0 && enemyReserves.length === 0) || (playerMon.hp <= 0 && healthyBackups.length === 0)

  // 还有后备时自动打开队伍面板，让玩家选择替补。
  useEffect(() => {
    if (mustSwitch && !finished) setMenu('party')
  }, [mustSwitch, finished])

  function pushLog(line) {
    setLog((l) => [...l, line])
  }

  /** 派出对方训练家的下一只宝可梦。返回 true 表示对战继续。 */
  function sendNextEnemy(faintedMon) {
    if (isWild || enemyReserves.length === 0) return false
    const [nextEnemy, ...remaining] = enemyReserves
    defeatedEnemiesRef.current = [...defeatedEnemiesRef.current, restoreTransientHeldItem(clearHeldItemVolatile(clearBattleVolatile(faintedMon)))]
    setEnemyReserves(remaining)
    setEnemyMon({ ...nextEnemy })
    setEStages({ ...STAGE_ZERO })
    pushLog(`对方训练家收回了${faintedMon.name}，派出${nextEnemy.name}！还剩${remaining.length}只后备宝可梦。`)
    applyEntryAbility(nextEnemy, 'enemy')
    return true
  }

  // 第 72 版统一处理我方倒下事件。只修正 battleOver 不足以解决提前判负，若其他入口直接调用 setFinished(true)，仍会锁住 handleSwitchMon、阻止替补面板打开并提前进入结算。所有倒下事件都必须经此函数处理。
  /** @returns {boolean} 仅在全队倒下、确实落败时返回 true。 */
  function reportActiveFainted(monName, faintedMon = playerMon) {
    // 替换后立即遭到反击时，闭包中的 playerMon 可能仍是刚撤下的个体。按 uid 排除刚倒下的宝可梦，避免把旧队伍中的副本误认为健康替补。
    const backups = (party ?? []).filter(
      (pm) => pm && !isSameMon(pm, faintedMon) && (pm.hp ?? 0) > 0,
    )
    if (backups.length === 0) {
      pushLog(`${monName}倒下了！我方全队失去战斗能力，你输了……`)
      setFinished(true)
      return true
    }
    pushLog(`${monName}倒下了！还有${backups.length}只宝可梦能战斗，请选择替补上场。`)
    return false
  }

  function boostLocal(stageMap, boosts, targetName, lines, targetMon = null, options = {}) {
    const effectiveBoosts = targetMon ? modifyBoostsByAbility(targetMon, boosts, options) : boosts
    if (!effectiveBoosts) return
    for (const [stat, delta] of Object.entries(effectiveBoosts)) {
      if (!(stat in stageMap) || !delta) continue
      const before = stageMap[stat]
      stageMap[stat] = Math.max(-6, Math.min(6, before + delta))
      const label = STAGE_STAT_LABELS[stat] ?? stat
      if (stageMap[stat] === before) {
        lines.push(`${targetName}的${label}无法再${delta > 0 ? '上升' : '下降'}了！`)
      } else {
        const word = delta >= 2 ? '大幅上升' : delta === 1 ? '上升' : delta === -1 ? '下降' : '大幅下降'
        lines.push(`${targetName}的${label}${word}！（等级${stageMap[stat] > 0 ? '+' : ''}${stageMap[stat]}）`)
      }
    }
  }

  function statusBlocked(mon, status, weatherKey, move = null) {
    return move ? moveStatusIsBlocked(move, mon, status, weatherKey) : statusIsBlocked(mon, status, weatherKey)
  }

  function applyStatusLocal(mon, status, weatherKey, lines, move = null) {
    if (!STATUS_INFO[status] || statusBlocked(mon, status, weatherKey, move)) return false
    mon.status = status
    if (status === 'slp') mon.sleepTurns = 1 + Math.floor(Math.random() * 3)
    lines.push(`${mon.name}陷入了${STATUS_INFO[status].label.toLowerCase()}！`)
    return true
  }

  function canActLocal(mon, lines) {
    if (mon.rechargeTurn) {
      delete mon.rechargeTurn
      lines.push(`${mon.name}需要休息以恢复体力！`)
      return false
    }
    if (mon.flinched) {
      delete mon.flinched
      lines.push(`${mon.name}畏缩了，无法行动！`)
      return false
    }
    if ((mon.confusedTurns ?? 0) > 0) {
      mon.confusedTurns -= 1
      if (mon.confusedTurns <= 0) {
        delete mon.confusedTurns
        lines.push(`${mon.name}摆脱了混乱！`)
      } else if (Math.random() < 1 / 3) {
        const selfHit = Math.max(1, Math.round(((2 * (mon.level ?? 1) / 5 + 2) * 40 * ((mon.stats?.atk ?? 30) / Math.max(1, mon.stats?.def ?? 30))) / 50 + 2))
        mon.hp = Math.max(0, mon.hp - selfHit)
        lines.push(`${mon.name}因混乱击中了自己，损失${selfHit} HP！`)
        return false
      } else lines.push(`${mon.name}虽然混乱，仍能行动。`)
    }
    if (mon.status === 'slp') {
      const turnsLeft = (mon.sleepTurns ?? 1) - 1
      if (turnsLeft > 0) {
        mon.sleepTurns = turnsLeft
        lines.push(`${mon.name}正在熟睡，无法行动。`)
        return false
      }
      mon.status = null
      delete mon.sleepTurns
      lines.push(`${mon.name}醒了！`)
    }
    if (mon.status === 'frz') {
      if (Math.random() < 0.2) {
        mon.status = null
        lines.push(`${mon.name}解冻了！`)
      } else {
        lines.push(`${mon.name}被冻住了，无法行动！`)
        return false
      }
    }
    if (mon.status === 'par' && Math.random() < 0.25) {
      lines.push(`${mon.name}因麻痹无法动弹！`)
      return false
    }
    return true
  }

  function ratioValue(pair, base) {
    if (!Array.isArray(pair) || pair.length < 2 || !pair[1]) return 0
    return Math.max(1, Math.round(base * Number(pair[0]) / Number(pair[1])))
  }

  function applyEntryAbility(mon, side) {
    if (!mon) return
    const weather = weatherFromAbility(mon)
    if (weather) {
      const weatherEnv = getBattleEnv(weather)
      battleEnvRef.current = weatherEnv
      setBattleEnv(weatherEnv)
      setWeatherTurns(weatherTurnsFromHeldItem(mon, weather, 5))
      pushLog(`${mon.name}的${abilityLabel(mon)}改变了天气！`)
    }
    if (hasAbility(mon, 'Intimidate')) {
      const setter = side === 'player' ? setEStages : setPStages
      const target = side === 'player' ? enemyMon : playerMon
      const boosts = modifyBoostsByAbility(target, { atk: -1 }, { fromOpponent: true, intimidate: true })
      if (boosts?.atk) {
        setter((cur) => ({ ...cur, atk: Math.max(-6, Math.min(6, (cur.atk ?? 0) + boosts.atk)) }))
        pushLog(`${mon.name}发动了威吓，${target.name}的攻击下降了！`)
      } else pushLog(`${abilityLabel(target)}让${target.name}免受威吓影响。`)
    }
    if (hasAbility(mon, 'Download')) {
      const target = side === 'player' ? enemyMon : playerMon
      const setter = side === 'player' ? setPStages : setEStages
      // 下载特性在对方防御低于特防时提高攻击，其他情况提高特攻。
      const stat = (target.stats?.def ?? 0) < (target.stats?.spd ?? 0) ? 'atk' : 'spa'
      const boosts = modifyBoostsByAbility(mon, { [stat]: 1 })
      setter((cur) => ({ ...cur, [stat]: Math.max(-6, Math.min(6, (cur[stat] ?? 0) + (boosts?.[stat] ?? 0))) }))
      pushLog(`下载发动！${mon.name}提升了${stat === 'atk' ? '攻击' : '特攻'}！`)
    }
  }

  // 开场时入场特性只触发一次。双方都改变天气时，速度快的先发动，慢的决定最终天气。
  useEffect(() => {
    if (entryAbilitiesAppliedRef.current || !playerMon || !enemyMon) return
    entryAbilitiesAppliedRef.current = true
    const entrants = [
      { mon: playerMon, side: 'player' },
      { mon: enemyMon, side: 'enemy' },
    ].sort((a, b) => (effectiveSpeed(b.mon) * heldItemSpeedMultiplier(b.mon)) - (effectiveSpeed(a.mon) * heldItemSpeedMultiplier(a.mon)))
    for (const entrant of entrants) applyEntryAbility(entrant.mon, entrant.side)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function handleMove(move) {
    if (busy || battleOver || finished) return
    if (playerMon.dyna) move = asMaxMove(move)
    const ppMoveName = move.baseMoveName ?? move.name
    const storedMove = (playerMon.moves ?? []).find((candidate) => candidate.name === ppMoveName || candidate.id === move.id)
    if (!move.isStruggle && storedMove && Number(storedMove.currentPp ?? storedMove.pp ?? 35) <= 0) {
      pushLog(`${getMoveDisplayName(storedMove)}的 PP 用完了！`)
      return
    }
    setBusy(true)
    setMenu('main')

    let dynaEnds = false
    if (playerMon.dyna && gimmickUsed === 'dynamax') {
      const left = dynaTurnsLeft - 1
      setDynaTurnsLeft(left)
      if (left <= 0) dynaEnds = true
    }

    const p = { ...playerMon, stats: playerMon.stats ? { ...playerMon.stats } : playerMon.stats }
    const e = { ...enemyMon, stats: enemyMon.stats ? { ...enemyMon.stats } : enemyMon.stats }
    const pStageNow = { ...pStages }
    const eStageNow = { ...eStages }
    const lines = []
    let turnEnv = battleEnv
    let turnWeatherTurns = weatherTurns
    const enemyMovePool = (e.moves ?? []).filter((candidate) => heldItemMoveAllowed(e, candidate).allowed && Number(candidate.currentPp ?? candidate.pp ?? 35) > 0)
    const enemyMove = enemyMovePool.length
      ? enemyMovePool[Math.floor(Math.random() * enemyMovePool.length)]
      : { id: 'struggle', name: 'Struggle', type: 'normal', category: 'Physical', power: 50, recoil: [1, 4], isStruggle: true }
    const weatherKey = () => weatherIsSuppressed([p, e]) ? null : turnEnv?.key

    function executeMove(actor, defender, chosenMove, actorStages, defenderStages, actorSide) {
      if (!chosenMove || actor.hp <= 0 || defender.hp <= 0) return
      if (actor.tera && /^(?:terablast|tera blast)$/i.test(String(chosenMove.id ?? chosenMove.name).replace(/\s+/g, ''))) {
        chosenMove = { ...chosenMove, type: actor.tera === 'stellar' ? 'stellar' : actor.tera, power: 80, category: (actor.stats?.atk ?? 0) > (actor.stats?.spa ?? 0) ? 'Physical' : 'Special' }
      }
      const itemPermission = heldItemMoveAllowed(actor, chosenMove)
      if (!itemPermission.allowed) {
        lines.push(`${actor.name}无法使用${getMoveDisplayName(chosenMove)}: ${itemPermission.reason}`)
        return
      }
      if (!canActLocal(actor, lines)) return
      const ppName = chosenMove.baseMoveName ?? chosenMove.name
      if (!chosenMove.isStruggle) actor.moves = (actor.moves ?? []).map((known) => {
        if (known.name !== ppName && known.id !== chosenMove.id) return known
        const maxPp = Math.max(1, Number(known.maxPp ?? known.pp) || 35)
        return { ...known, maxPp, currentPp: Math.max(0, Number(known.currentPp ?? maxPp) - 1) }
      })
      Object.assign(actor, lockChoiceMove(actor, chosenMove))
      const currentWeather = weatherKey()
      if (!moveHitsWithAbilities(chosenMove, actor, defender, currentWeather, actorStages, defenderStages)) {
        lines.push(`${actor.name}使用了${getMoveDisplayName(chosenMove)}，但没有命中！`)
        return
      }

      const moveWeather = moveWeatherKey(chosenMove)
      if (moveWeather) {
        turnEnv = getBattleEnv(moveWeather)
        turnWeatherTurns = weatherTurnsFromHeldItem(actor, moveWeather, 5)
        lines.push(`${actor.name}使用了${getMoveDisplayName(chosenMove)}，改变了天气！`)
      }

      const selfTarget = chosenMove.target === 'self'
      if (selfTarget) {
        lines.push(`${actor.name}使用了${getMoveDisplayName(chosenMove)}。`)
        if (chosenMove.volatileStatus === 'protect') {
          actor.protected = true
          lines.push(`${actor.name}展开护盾保护自己！`)
        }
        if (chosenMove.heal) {
          const healed = ratioValue(chosenMove.heal, actor.maxHp)
          const before = actor.hp
          actor.hp = Math.min(actor.maxHp, actor.hp + healed)
          if (actor.hp > before) lines.push(`${actor.name}恢复了${actor.hp - before} HP。`)
        }
        boostLocal(actorStages, chosenMove.boosts, actor.name, lines, actor)
        if (chosenMove.self?.boosts && Math.random() * 100 < (chosenMove.self.chance ?? 100)) {
          boostLocal(actorStages, chosenMove.self.boosts, actor.name, lines, actor)
        }
        if (chosenMove.status ?? chosenMove.self?.status) {
          applyStatusLocal(actor, chosenMove.status ?? chosenMove.self?.status, currentWeather, lines, chosenMove)
          const itemCure = afterStatusHeldItem(actor, hasAbility(defender, 'Unnerve'))
          Object.assign(actor, itemCure.mon)
          lines.push(...itemCure.logs)
        }
        return
      }

      const hits = Array.isArray(chosenMove.multihit)
        ? chosenMove.multihit[0] + Math.floor(Math.random() * (chosenMove.multihit[1] - chosenMove.multihit[0] + 1))
        : Number.isFinite(chosenMove.multihit) ? chosenMove.multihit : 1
      let totalDamage = 0
      let suppressSecondary = false
      let moveImmune = false
      let actualHits = 0
      const effectiveness = getEffectivenessMulti(chosenMove.type, defenderTypesWithHeldItem(defender, chosenMove.type))

      for (let hit = 0; hit < hits && defender.hp > 0; hit++) {
        if (defender.protected) {
          lines.push(`${defender.name}挡下了${getMoveDisplayName(chosenMove)}！`)
          break
        }
        const critStage = Math.max(0, Number(chosenMove.critRatio) || 0)
        const critical = Boolean(chosenMove.willCrit) || Math.random() < ([1 / 24, 1 / 8, 1 / 2, 1][Math.min(3, critStage)] ?? 1 / 24)
        let damage = computeDamage(chosenMove, actor, defender, actorStages, defenderStages, currentWeather, { critical })
        if (critical && damage > 0) lines.push('击中要害！')
        if (currentWeather) damage = applyEnvToDamage(damage, chosenMove, turnEnv)
        const abilityResult = modifyDamageByAbilities({
          damage, move: chosenMove, attacker: actor, defender,
          weatherKey: currentWeather, effectiveness,
        })
        lines.push(...abilityResult.logs)
        suppressSecondary ||= abilityResult.suppressSecondary
        moveImmune ||= abilityResult.immune
        if (abilityResult.healDefender) {
          const before = defender.hp
          defender.hp = Math.min(defender.maxHp, defender.hp + abilityResult.healDefender)
          if (defender.hp > before) lines.push(`${defender.name}恢复了${defender.hp - before} HP，得益于${abilityLabel(defender)}。`)
        }
        if (abilityResult.defenderBoost) {
          if (abilityResult.defenderBoost.flashFire) defender.flashFireBoost = true
          else boostLocal(defenderStages, abilityResult.defenderBoost, defender.name, lines, defender, { fromOpponent: false })
        }
        if (abilityResult.attackerBoost) boostLocal(actorStages, abilityResult.attackerBoost, actor.name, lines, actor)
        const itemBefore = beforeDamageHeldItem({
          attacker: actor, defender, move: chosenMove, damage: abilityResult.damage, effectiveness, berryBlocked: hasAbility(actor, 'Unnerve'),
        })
        Object.assign(defender, itemBefore.defender)
        lines.push(...itemBefore.logs)
        moveImmune ||= Boolean(itemBefore.immune)
        const finalDamage = itemBefore.damage
        const dealt = Math.min(defender.hp, finalDamage)
        defender.hp = Math.max(0, defender.hp - finalDamage)
        totalDamage += dealt
        if (!abilityResult.immune && !itemBefore.immune) actualHits += 1
        const itemAfter = afterDamageHeldItem({ attacker: actor, defender, move: chosenMove, damage: dealt, effectiveness, berryBlocked: hasAbility(actor, 'Unnerve') })
        Object.assign(actor, itemAfter.attacker)
        Object.assign(defender, itemAfter.defender)
        if (itemAfter.attackerBoosts?.target === 'defender') {
          boostLocal(defenderStages, { atk: 2, spa: 2 }, defender.name, lines, defender)
        }
        lines.push(...itemAfter.logs)
        // 粗糙皮肤、铁刺、静电等应在每次接触时触发，避免多段攻击少算反伤或攻击者倒下后仍继续出招。
        const contact = contactAbilityEffect(actor, defender, chosenMove, dealt)
        if (contact) {
          if (contact.recoil && !hasAbility(actor, 'Magic Guard')) actor.hp = Math.max(0, actor.hp - contact.recoil)
          if (contact.status && !statusBlocked(actor, contact.status, currentWeather)) {
            actor.status = contact.status
            const itemCure = afterStatusHeldItem(actor, hasAbility(defender, 'Unnerve'))
            Object.assign(actor, itemCure.mon)
            lines.push(...itemCure.logs)
          }
          lines.push(contact.log)
        }
        if (abilityResult.immune || actor.hp <= 0) break
      }

      const attackerItemAfter = afterMoveHeldItem({ attacker: actor, move: chosenMove, totalDamage })
      Object.assign(actor, attackerItemAfter.attacker)
      lines.push(...attackerItemAfter.logs)

      if (chosenMove.power > 0 || chosenMove.damage != null) {
        lines.push(`${actor.name}使用了${getMoveDisplayName(chosenMove)}！造成${totalDamage}点伤害。${actualHits > 1 ? `共命中${actualHits}次。` : ''}`)
        const label = effLabel(effectiveness)
        if (label) lines.push(label)
      } else {
        lines.push(`${actor.name}使用了${getMoveDisplayName(chosenMove)}。`)
      }

      if (chosenMove.boosts && !moveImmune) boostLocal(chosenMove.target === 'self' ? actorStages : defenderStages, chosenMove.boosts, chosenMove.target === 'self' ? actor.name : defender.name, lines, chosenMove.target === 'self' ? actor : defender, { fromOpponent: chosenMove.target !== 'self' })
      if (actor.hp > 0 && chosenMove.self?.boosts && Math.random() * 100 < (chosenMove.self.chance ?? 100)) {
        boostLocal(actorStages, chosenMove.self.boosts, actor.name, lines, actor)
      }
      const secondaryTriggered = defender.hp > 0 && !moveImmune && !suppressSecondary && chosenMove.secondary
        && Math.random() * 100 < (chosenMove.secondary.chance ?? 100)
      if (secondaryTriggered && chosenMove.secondary?.boosts) {
        boostLocal(defenderStages, chosenMove.secondary.boosts, defender.name, lines, defender, { fromOpponent: true })
      }

      if (defender.hp > 0 && !moveImmune) {
        applyStatusLocal(defender, chosenMove.status ?? (secondaryTriggered ? chosenMove.secondary?.status : null), currentWeather, lines, chosenMove)
        const volatile = chosenMove.volatileStatus ?? (secondaryTriggered ? chosenMove.secondary?.volatileStatus : null)
        if (volatile === 'confusion' && !(defender.confusedTurns > 0)) {
          defender.confusedTurns = 2 + Math.floor(Math.random() * 4)
          lines.push(`${defender.name}陷入了混乱！`)
        } else if (volatile === 'flinch') defender.flinched = true
        const itemCure = afterStatusHeldItem(defender, hasAbility(actor, 'Unnerve'))
        Object.assign(defender, itemCure.mon)
        lines.push(...itemCure.logs)
      }

      if (totalDamage > 0 && chosenMove.drain) {
        const healed = ratioValue(chosenMove.drain, totalDamage)
        const before = actor.hp
        actor.hp = Math.min(actor.maxHp, actor.hp + healed)
        if (actor.hp > before) lines.push(`${actor.name}吸取了${actor.hp - before} HP。`)
      }
      if (totalDamage > 0 && chosenMove.recoil && !hasAbility(actor, 'Rock Head', 'Magic Guard')) {
        const recoil = ratioValue(chosenMove.recoil, totalDamage)
        actor.hp = Math.max(0, actor.hp - recoil)
        lines.push(`${actor.name}受到了${recoil}点反作用力伤害。`)
      }
      if (chosenMove.flags?.recharge && actor.hp > 0) actor.rechargeTurn = true
      if (defender.hp <= 0) {
        lines.push(`${defender.name}倒下了！`)
        const knockout = knockoutAbilityEffect(actor)
        if (knockout && actor.hp > 0) {
          boostLocal(actorStages, knockout.boosts, actor.name, lines, actor)
          lines.push(knockout.log)
        }
      }
      if (actor.hp <= 0) lines.push(`${actor.name}因反作用力倒下了！`)
      void actorSide
    }

    const pAction = { side: 'player', move, priority: movePriorityWithAbility(move, p) + heldItemPriorityPenalty(p), speed: effectiveSpeed(p, pStageNow, weatherKey()) * heldItemSpeedMultiplier(p) }
    const eAction = { side: 'enemy', move: enemyMove, priority: movePriorityWithAbility(enemyMove, e) + heldItemPriorityPenalty(e), speed: effectiveSpeed(e, eStageNow, weatherKey()) * heldItemSpeedMultiplier(e) }
    const queue = [pAction, eAction].sort((a, b) => b.priority - a.priority || b.speed - a.speed || Math.random() - 0.5)

    for (const action of queue) {
      if (action.side === 'player') executeMove(p, e, action.move, pStageNow, eStageNow, 'player')
      else executeMove(e, p, action.move, eStageNow, pStageNow, 'enemy')
      if (p.hp <= 0 || e.hp <= 0) break
    }

    // 回合结束时毒疗直接替代中毒伤害。无关天气和气闸只抑制天气，不能影响加速、蜕皮和毒疗。
    for (const mon of [p, e]) {
      const statusEnd = endTurnStatusEffect(mon)
      Object.assign(mon, statusEnd.mon)
      lines.push(...statusEnd.logs)
    }
    delete p.protected
    delete e.protected
    const effectiveEndWeather = weatherIsSuppressed([p, e]) ? null : turnEnv?.key
    for (const [mon, stages] of [[p, pStageNow], [e, eStageNow]]) {
      const result = endTurnAbilityEffect(mon, effectiveEndWeather)
      Object.assign(mon, result.mon)
      if (result.boosts) boostLocal(stages, result.boosts, mon.name, lines, mon)
      lines.push(...result.logs)
    }
    for (const mon of [p, e]) {
      const result = endTurnHeldItemEffect(mon, hasAbility(mon === p ? e : p, 'Unnerve'))
      Object.assign(mon, result.mon)
      lines.push(...result.logs)
    }

    if (dynaEnds && p.hp > 0) {
      const factor = p.dynaHpMultiplier || 1
      p.dyna = false
      p.name = preGimmickRef.current?.name ?? p.name
      p.spriteId = preGimmickRef.current?.spriteId ?? p.spriteId
      p.maxHp = Math.max(1, Math.round(p.maxHp / factor))
      p.hp = Math.max(1, Math.min(p.maxHp, Math.round(p.hp / factor)))
      delete p.dynaHpMultiplier
      lines.push(`${p.name}在极巨化的第三回合结束后恢复了正常大小。`)
      setDynaTurnsLeft(0)
    }
    setPlayerMon(p)
    setEnemyMon(e)
    setPStages(pStageNow)
    setEStages(eStageNow)
    for (const line of lines) pushLog(line)

    if (turnWeatherTurns !== null) {
      turnWeatherTurns -= 1
      if (turnWeatherTurns <= 0) {
        turnWeatherTurns = null
        turnEnv = environment ?? getBattleEnv('none')
        pushLog('临时天气效果已经消失。')
      }
    }
    battleEnvRef.current = turnEnv
    setBattleEnv(turnEnv)
    setWeatherTurns(turnWeatherTurns)

    if (e.hp <= 0) {
      if (!sendNextEnemy(e)) {
        pushLog(`${enemyMon.name}失去了战斗能力，对方已经没有能战斗的宝可梦了！`)
        setFinished(true)
      }
    } else if (p.hp <= 0) {
      reportActiveFainted(playerMon.name, p)
    }

    await new Promise((resolve) => setTimeout(resolve, 250))
    setBusy(false)
  }

  // 战斗中允许交谈、劝停、邀请野生宝可梦同行或恐吓对手。AI 扮演对手兼裁判，用 [[TALK result=continue|calm|join|flee]] 判定。continue 消耗回合并允许反击，calm 和平结束，join 尝试加入队伍，flee 表示对方逃走。优先用动画对战 API，否则用主 API。
  async function handleTalk() {
    const text = talkInput.trim()
    if (!text || busy || battleOver || finished) return
    setBusy(true)
    setTalkInput('')
    pushLog(`你：“${text}”`)

    const isBoss = (enemyMon.bossBars ?? 1) > 1
    const hpPct = Math.round((enemyMon.hp / enemyMon.maxHp) * 100)
    const talkApi = animeApiConfig?.baseUrl && animeApiConfig?.model ? { ...apiConfig, ...animeApiConfig } : apiConfig

    try {
      const raw = await chatCompletion(talkApi, [
        {
          role: 'system',
          content: [
            `你扮演一只${isBoss ? '传说级（首领）' : isWild ? '野生' : '属于其他训练家的'}宝可梦，正在与玩家对战，同时兼任裁判。`,
            buildStoryLanguageInstruction(storyLanguage),
            // 提示模型这只宝可梦已有主人，使叙述与下方的强制判定一致。
            isWild ? '' : '重要提示：你已有主人，忠于自己的训练家。绝不允许返回 "join"。你不会抛下主人跟陌生人走，最多返回 "calm"（平静下来，停止战斗）。',
            `对手（你扮演的角色）：${enemyMon.name} ${genderSymbol(enemyMon.gender)} ${genderLabel(enemyMon.gender)}, Lv${enemyMon.level}，属性${enemyMon.types.map((type) => TYPE_LABELS[type] ?? type).join('/')}，剩余 HP ${hpPct}%${isBoss ? '，是一位高傲的传说首领' : ''}。性格与气质：${describeNatureBehavior(enemyMon)}。`,
            `玩家方的宝可梦：${playerMon.name} ${genderSymbol(playerMon.gender)} ${genderLabel(playerMon.gender)}, Lv${playerMon.level}，剩余 HP ${Math.round((playerMon.hp / playerMon.maxHp) * 100)}%。性格与气质：${describeNatureBehavior(playerMon)}。`,
            `玩家刚刚对你说了话，可能是在劝你停战、邀请你同行、恐吓你或与你聊天。请用 1 到 3 句简短的文字，结合物种本性与当前性格，用举动、叫声、眼神和姿态作出回应。不要说人话。以性格为基础，按 HP 和处境自然调整反应，避免机械重复同一个动作。`,
            `最后单独一行输出 [[TALK result=continue|calm|join|flee]]，按以下规则选择一个结果。`,
            `- continue：仍未动摇。话语缺乏说服力时默认选择此项。`,
            `- calm：对方真诚或在理的话让你平静下来，无意再战。`,
            `- join：你被打动，决定跟随玩家。此结果应当罕见，不能轻易给出。普通野生宝可梦在 HP 低于 50% 时更容易被说服。`,
            `- flee：你因害怕或体力不支而逃跑。`,
            // 传说宝可梦的说服条件取决于设定和战况。高傲者可能需要先削弱，三圣兽不愿违背凤王，阿尔宙斯会审判玩家。
            isBoss ? `关于你的提示（传说宝可梦）：${getLegendLore(enemyMon)?.persuasion ?? GENERIC_LEGEND_PERSUASION}` : '',
          ].filter(Boolean).join('\n'),
        },
        { role: 'user', content: text },
      ])

      const tagMatch = raw.match(/\[\[\s*TALK\s+result\s*=\s*(continue|calm|join|flee)\s*\]\]/i)
      const result = tagMatch ? tagMatch[1].toLowerCase() : 'continue'
      const reaction = cleanAiOutput(raw.replace(/\[\[\s*TALK[^\]]*\]\]/gi, '')).trim()
      if (reaction) pushLog(`${enemyMon.name}: ${reaction}`)

      if (result === 'calm') {
        pushLog(`${enemyMon.name}平静下来了，对战和平结束。`)
        setEndReason('calm')
        setFinished(true)
      } else if (result === 'join') {
        // 训练家的宝可梦不能离开主人加入玩家。即使模型返回 join，客户端也强制改为和解。
        if (!isWild) {
          pushLog(`${enemyMon.name}平静下来，回到了自己的训练家身边。`)
          setEndReason('calm')
          setFinished(true)
          return
        }
        const lured = ensurePokemonIdentity(applyPerksToMon(normalizeAcquiredMon(enemyMon), playerTraits), trainerId)
        if (!settleItem(null, lured)) return
        markPokedexCaught(lured, { source: 'befriended-in-battle', location: playerLocation, date: storyDate })
        pushLog(enemyMon.name + ' → ' + capturedMonRef.current.destination)
        setEndReason('join')
        setFinished(true)
      } else if (result === 'flee') {
        pushLog(`${enemyMon.name}受惊逃走了！`)
        setEndReason('flee')
        setFinished(true)
      } else {
        // 交谈消耗一回合，允许对手反击。
        enemyFreeHit(playerMon, setPlayerMon, '没等你说完，便')
        consumeDynamaxAction()
      }
    } catch (err) {
      pushLog(`（交谈时调用 AI 失败：${err.message}，本次不消耗回合。）`)
    } finally {
      setBusy(false)
    }
  }

  // 使用道具和主动换人各消耗一回合，共用此反击流程。
  function enemyFreeHit(targetMon, setTarget, prefix = '') {
    const attacker = { ...enemyMon, stats: enemyMon.stats ? { ...enemyMon.stats } : enemyMon.stats }
    const defender = { ...targetMon, stats: targetMon.stats ? { ...targetMon.stats } : targetMon.stats }
    const lines = []
    const eStageNow = { ...eStages }
    const pStageNow = { ...pStages }
    let activeEnv = battleEnvRef.current ?? battleEnv
    let nextWeatherTurns = weatherTurns
    const effectiveWeather = () => weatherIsSuppressed([attacker, defender]) ? null : activeEnv?.key

    const finishFreeTurn = () => {
      // 使用道具、换人、交谈均须结算灼伤、中毒、沙暴、雨盘、加速等回合末效果。
      for (const mon of [defender, attacker]) {
        const statusEnd = endTurnStatusEffect(mon)
        Object.assign(mon, statusEnd.mon)
        lines.push(...statusEnd.logs)
      }
      const weatherKey = effectiveWeather()
      for (const [mon, stageMap] of [[defender, pStageNow], [attacker, eStageNow]]) {
        const result = endTurnAbilityEffect(mon, weatherKey)
        Object.assign(mon, result.mon)
        if (result.boosts) boostLocal(stageMap, result.boosts, mon.name, lines, mon)
        lines.push(...result.logs)
      }
      for (const mon of [defender, attacker]) {
        const opponent = mon === defender ? attacker : defender
        const result = endTurnHeldItemEffect(mon, hasAbility(opponent, 'Unnerve'))
        Object.assign(mon, result.mon)
        lines.push(...result.logs)
      }
      if (nextWeatherTurns !== null) {
        nextWeatherTurns -= 1
        if (nextWeatherTurns <= 0) {
          nextWeatherTurns = null
          activeEnv = environment ?? getBattleEnv('none')
          lines.push('天气效果已经消失。')
        }
      }
      battleEnvRef.current = activeEnv
      setBattleEnv(activeEnv)
      setWeatherTurns(nextWeatherTurns)
      setEnemyMon(attacker)
      setTarget(defender)
      setEStages(eStageNow)
      setPStages(pStageNow)
      for (const line of lines) pushLog(line)
      if (attacker.hp <= 0) {
        if (!sendNextEnemy(attacker)) {
          pushLog(`${attacker.name}失去了战斗能力，对方已经没有能战斗的宝可梦了！`)
          setFinished(true)
        }
      } else if (defender.hp <= 0) {
        reportActiveFainted(targetMon.name, defender)
      }
      return defender.hp
    }

    if (!canActLocal(attacker, lines)) return finishFreeTurn()
    const enemyMovePool = (attacker.moves ?? []).filter((candidate) => heldItemMoveAllowed(attacker, candidate).allowed && Number(candidate.currentPp ?? candidate.pp ?? 35) > 0)
    const enemyMove = enemyMovePool.length
      ? enemyMovePool[Math.floor(Math.random() * enemyMovePool.length)]
      : { id: 'struggle', name: 'Struggle', type: 'normal', category: 'Physical', power: 50, recoil: [1, 4], isStruggle: true }
    if (!enemyMove.isStruggle) attacker.moves = (attacker.moves ?? []).map((known) => {
      if (known.id !== enemyMove.id && known.name !== enemyMove.name) return known
      const maxPp = Math.max(1, Number(known.maxPp ?? known.pp) || 35)
      return { ...known, maxPp, currentPp: Math.max(0, Number(known.currentPp ?? maxPp) - 1) }
    })
    Object.assign(attacker, lockChoiceMove(attacker, enemyMove))

    const moveWeather = moveWeatherKey(enemyMove)
    if (moveWeather) {
      activeEnv = getBattleEnv(moveWeather)
      nextWeatherTurns = weatherTurnsFromHeldItem(attacker, moveWeather, 5)
      lines.push(`${attacker.name}使用了${getMoveDisplayName(enemyMove)}，改变了天气！`)
    }
    const weatherKey = effectiveWeather()

    if (enemyMove.target === 'self') {
      lines.push(`${attacker.name}${prefix}使用了${getMoveDisplayName(enemyMove)}。`)
      if (enemyMove.heal) {
        const before = attacker.hp
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + ratioValue(enemyMove.heal, attacker.maxHp))
        if (attacker.hp > before) lines.push(`${attacker.name}恢复了${attacker.hp - before} HP。`)
      }
      boostLocal(eStageNow, enemyMove.boosts, attacker.name, lines, attacker)
      if (enemyMove.self?.boosts && Math.random() * 100 < (enemyMove.self.chance ?? 100)) {
        boostLocal(eStageNow, enemyMove.self.boosts, attacker.name, lines, attacker)
      }
      applyStatusLocal(attacker, enemyMove.status ?? enemyMove.self?.status, weatherKey, lines)
      const itemCure = afterStatusHeldItem(attacker, hasAbility(defender, 'Unnerve'))
      Object.assign(attacker, itemCure.mon)
      lines.push(...itemCure.logs)
      return finishFreeTurn()
    }

    if (!moveHitsWithAbilities(enemyMove, attacker, defender, weatherKey, eStageNow, pStageNow)) {
      lines.push(`${attacker.name}${prefix}使用了${getMoveDisplayName(enemyMove)}，但没有命中！`)
      return finishFreeTurn()
    }

    const hits = Array.isArray(enemyMove.multihit)
      ? enemyMove.multihit[0] + Math.floor(Math.random() * (enemyMove.multihit[1] - enemyMove.multihit[0] + 1))
      : Number.isFinite(enemyMove.multihit) ? enemyMove.multihit : 1
    const effectiveness = getEffectivenessMulti(enemyMove.type, defenderTypesWithHeldItem(defender, enemyMove.type))
    let totalDealt = 0
    let actualHits = 0
    let suppressSecondary = false
    let moveImmune = false

    for (let hit = 0; hit < hits && defender.hp > 0 && attacker.hp > 0; hit++) {
      const critStage = Math.max(0, Number(enemyMove.critRatio) || 0)
      const critical = !enemyMove.damage && (Boolean(enemyMove.willCrit) || Math.random() < ([1 / 24, 1 / 8, 1 / 2, 1][Math.min(3, critStage)] ?? 1 / 24))
      let dmg = computeDamage(enemyMove, attacker, defender, eStageNow, pStageNow, weatherKey, { critical })
      if (critical && dmg > 0) lines.push('击中要害！')
      if (weatherKey) dmg = applyEnvToDamage(dmg, enemyMove, activeEnv)
      const abilityResult = modifyDamageByAbilities({
        damage: dmg, move: enemyMove, attacker, defender, weatherKey, effectiveness,
      })
      lines.push(...abilityResult.logs)
      suppressSecondary ||= abilityResult.suppressSecondary
      moveImmune ||= abilityResult.immune
      if (abilityResult.healDefender) {
        const before = defender.hp
        defender.hp = Math.min(defender.maxHp, defender.hp + abilityResult.healDefender)
        if (defender.hp > before) lines.push(`${defender.name}恢复了${defender.hp - before} HP，得益于${abilityLabel(defender)}。`)
      }
      if (abilityResult.defenderBoost) {
        if (abilityResult.defenderBoost.flashFire) defender.flashFireBoost = true
        else boostLocal(pStageNow, abilityResult.defenderBoost, defender.name, lines, defender)
      }
      if (abilityResult.attackerBoost) boostLocal(eStageNow, abilityResult.attackerBoost, attacker.name, lines, attacker)
      if (abilityResult.immune) break
      const itemBefore = beforeDamageHeldItem({ attacker, defender, move: enemyMove, damage: abilityResult.damage, effectiveness, berryBlocked: hasAbility(attacker, 'Unnerve') })
      Object.assign(defender, itemBefore.defender)
      lines.push(...itemBefore.logs)
      if (itemBefore.immune) { moveImmune = true; break }
      const dealt = Math.min(defender.hp, itemBefore.damage)
      defender.hp = Math.max(0, defender.hp - itemBefore.damage)
      totalDealt += dealt
      actualHits += 1
      const itemAfter = afterDamageHeldItem({ attacker, defender, move: enemyMove, damage: dealt, effectiveness, berryBlocked: hasAbility(attacker, 'Unnerve') })
      Object.assign(attacker, itemAfter.attacker)
      Object.assign(defender, itemAfter.defender)
      if (itemAfter.attackerBoosts?.target === 'defender') boostLocal(pStageNow, { atk: 2, spa: 2 }, defender.name, lines, defender)
      lines.push(...itemAfter.logs)
      const contact = contactAbilityEffect(attacker, defender, enemyMove, dealt)
      if (contact) {
        if (contact.recoil && !hasAbility(attacker, 'Magic Guard')) attacker.hp = Math.max(0, attacker.hp - contact.recoil)
        if (contact.status && !statusIsBlocked(attacker, contact.status, weatherKey)) {
          attacker.status = contact.status
          const itemCure = afterStatusHeldItem(attacker, hasAbility(defender, 'Unnerve'))
          Object.assign(attacker, itemCure.mon)
          lines.push(...itemCure.logs)
        }
        lines.push(contact.log)
      }
    }

    const attackerItemAfter = afterMoveHeldItem({ attacker, move: enemyMove, totalDamage: totalDealt })
    Object.assign(attacker, attackerItemAfter.attacker)
    lines.push(...attackerItemAfter.logs)

    lines.push(`${attacker.name}${prefix}使用了${getMoveDisplayName(enemyMove)}！造成${totalDealt}点伤害。${actualHits > 1 ? `共命中${actualHits}次。` : ''}`)
    if (defender.hp > 0 && !moveImmune) {
      if (enemyMove.boosts) boostLocal(pStageNow, enemyMove.boosts, defender.name, lines, defender, { fromOpponent: true })
      const secondaryTriggered = !suppressSecondary && enemyMove.secondary
        && Math.random() * 100 < (enemyMove.secondary.chance ?? 100)
      if (secondaryTriggered && enemyMove.secondary?.boosts) {
        boostLocal(pStageNow, enemyMove.secondary.boosts, defender.name, lines, defender, { fromOpponent: true })
      }
        applyStatusLocal(defender, enemyMove.status ?? (secondaryTriggered ? enemyMove.secondary?.status : null), weatherKey, lines, enemyMove)
        const volatile = enemyMove.volatileStatus ?? (secondaryTriggered ? enemyMove.secondary?.volatileStatus : null)
        if (volatile === 'confusion' && !(defender.confusedTurns > 0)) defender.confusedTurns = 2 + Math.floor(Math.random() * 4)
        else if (volatile === 'flinch') defender.flinched = true
        const itemCure = afterStatusHeldItem(defender, hasAbility(attacker, 'Unnerve'))
        Object.assign(defender, itemCure.mon)
        lines.push(...itemCure.logs)
    } else if (defender.hp <= 0) {
      const knockout = knockoutAbilityEffect(attacker)
      if (knockout && attacker.hp > 0) {
        boostLocal(eStageNow, knockout.boosts, attacker.name, lines, attacker)
        lines.push(knockout.log)
      }
    }
    if (attacker.hp > 0 && enemyMove.self?.boosts && Math.random() * 100 < (enemyMove.self.chance ?? 100)) {
      boostLocal(eStageNow, enemyMove.self.boosts, attacker.name, lines, attacker)
    }
    if (attacker.hp > 0 && (enemyMove.flags?.recharge || enemyMove.self?.volatileStatus === 'mustrecharge')) attacker.rechargeTurn = true
    if (totalDealt > 0 && enemyMove.drain && attacker.hp > 0) {
      const before = attacker.hp
      attacker.hp = Math.min(attacker.maxHp, attacker.hp + ratioValue(enemyMove.drain, totalDealt))
      if (attacker.hp > before) lines.push(`${attacker.name}吸取了${attacker.hp - before} HP。`)
    }
    if (totalDealt > 0 && enemyMove.recoil && attacker.hp > 0 && !hasAbility(attacker, 'Rock Head', 'Magic Guard')) {
      const recoil = ratioValue(enemyMove.recoil, totalDealt)
      attacker.hp = Math.max(0, attacker.hp - recoil)
      lines.push(`${attacker.name}受到了${recoil}点反作用力伤害。`)
    }
    return finishFreeTurn()
  }


  /** 从背包扣除一件道具。 */
  function settleItem(item, caught = null) {
    const events = []
    const changes = {}
    if (item) {
      const stock = inventory.find(row => row.id === item.id)
      if (!stock || (!stock.infinite && Number(stock.qty ?? 1) < 1)) return false
      events.push(itemUseEvent(stock))
      if (!stock.infinite) changes.inventory = inventory.flatMap(row => row !== stock ? [row]
        : Number(row.qty ?? 1) === 1 ? [] : [{ ...row, qty: row.qty - 1 }])
    }
    const destination = (party ?? []).length < 6 ? 'party' : 'PC'
    if (caught) {
      events.push(captureEvent(caught, destination))
      if (destination === 'party') changes.party = [...(party ?? []), caught]
      else changes.pcBox = [...(pcBox ?? []), caught]
    }
    if (onGameplay) {
      if (!onGameplay({ events, changes })) return false
    } else {
      // 开发页沙盒没有剧情场景。
      if (changes.inventory) setInventory(changes.inventory)
      if (changes.party) setParty(changes.party)
      if (changes.pcBox) setPcBox(changes.pcBox)
    }
    snapshotDirty.current = true
    if (changes.inventory) consumedItemsRef.current.push(item.id)
    if (caught) capturedMonRef.current = { ...captureEvent(caught, destination), name: caught.name }
    return true
  }

  const HEAL_AMOUNT = {
    potion: 20, superpotion: 60, hyperpotion: 120, freshwater: 30, fullrestore: 9999,
  }
  const STATUS_CURE = {
    antidote: ['psn', 'tox'], paralyzeheal: ['par'], awakening: ['slp'], burnheal: ['brn'],
    iceheal: ['frz'], fullheal: ['psn', 'tox', 'par', 'slp', 'brn', 'frz'],
    fullrestore: ['psn', 'tox', 'par', 'slp', 'brn', 'frz'],
  }
  /** 在对战中使用一件道具。 */
  function handleUseItem(item) {
    if (busy || battleOver || finished) return
    const id = item.id
    // 投球捕获宝可梦
    if (isBall(id)) {
      if (!isWild) {
        pushLog('不能捕捉其他训练家的宝可梦！')
        return
      }
      const attempt = throwBall({ isWild, target: enemyMon, inventory, id, playerTraits, trainerId })
      if (!attempt) return
      const { caught, chance } = attempt
      if (!settleItem(item, caught)) return
      setBusy(true)
      setMenu('main')
      pushLog(`你投出了${item.name}！（捕获率约为${chance}%）`)
      if (caught) {
        markPokedexCaught(caught, { source: 'wild-battle', location: playerLocation, date: storyDate })
        if ((party ?? []).length < 6) {
          pushLog(`太好了！${enemyMon.name}已被捕获并加入队伍！`)
        } else {
          // 队伍已满时送入电脑盒子，之后可以在宝可梦中心取出。
          pushLog(`成功捕获${enemyMon.name}！队伍已满 6 只，已送入电脑盒子（共${(pcBox ?? []).length + 1}只）。`)
        }
        setEndReason('caught')
        setFinished(true)
        setBusy(false)
        return
      }
      pushLog(`${enemyMon.name}挣脱了精灵球！`)
      enemyFreeHit(playerMon, setPlayerMon)
      consumeDynamaxAction()
      setBusy(false)
      return
    }

    // 恢复 HP 或治疗异常状态
    const heal = HEAL_AMOUNT[id]
    const cures = STATUS_CURE[id]
    const isRevive = id === 'revive'
    if (heal === undefined && !cures && !isRevive) {
      pushLog(`${item.name}无法在对战中使用。`)
      return
    }
    if (isRevive) {
      const fainted = (party ?? []).filter((mon) => mon && !isSameMon(mon, playerMon) && (mon.hp ?? 0) <= 0)
      if (fainted.length === 0) {
        pushLog('没有倒下的后备宝可梦可以复活。')
        return
      }
      setPendingReviveItem(item)
      setMenu('revive')
      return
    }
    const canHeal = heal !== undefined && playerMon.hp < playerMon.maxHp
    const canCure = Boolean(cures && playerMon.status && cures.includes(playerMon.status))
    if (!canHeal && !canCure) {
      const reason = playerMon.status && cures
        ? `${item.name}无法治疗当前处于异常状态的${playerMon.name}。`
        : `${playerMon.name}状态良好，无需使用${item.name}。`
      pushLog(reason)
      return
    }
    if (!settleItem(item)) return
    setBusy(true)
    setMenu('main')
    // 先构建用药后的完整快照，再让对方反击。若分别更新 HP 和状态后仍把旧快照交给 enemyFreeHit，已治好的异常状态会被写回。
    const itemTarget = { ...playerMon }
    if (canHeal) {
      const before = itemTarget.hp
      itemTarget.hp = Math.min(itemTarget.maxHp, itemTarget.hp + heal)
      pushLog(`你使用了${item.name} — ${playerMon.name}恢复了${itemTarget.hp - before} HP。`)
    }
    if (canCure) {
      const oldStatus = itemTarget.status
      itemTarget.status = null
      delete itemTarget.sleepTurns
      delete itemTarget.toxicCounter
      pushLog(`${playerMon.name}解除了${STATUS_INFO[oldStatus]?.label?.toLowerCase() ?? '异常状态'}！`)
    }
    setPlayerMon(itemTarget)
    // 使用道具消耗一回合。
    enemyFreeHit(itemTarget, setPlayerMon)
    consumeDynamaxAction()
    setBusy(false)
  }

  function handleReviveTarget(target) {
    if (!pendingReviveItem || busy || finished || battleOver || !target || (target.hp ?? 0) > 0) return
    if (!settleItem(pendingReviveItem)) return
    setBusy(true)
    const revived = { ...target, hp: Math.max(1, Math.floor((target.maxHp ?? 1) / 2)) }
    setParty((cur) => (cur ?? []).map((mon) => (isSameMon(mon, target) ? revived : mon)))
    pushLog(`你使用了${pendingReviveItem.name} — ${target.name}复活了，当前有${revived.hp} HP。`)
    setPendingReviveItem(null)
    setMenu('main')
    enemyFreeHit(playerMon, setPlayerMon)
    consumeDynamaxAction()
    setBusy(false)
  }

  /** 切换至其他队员通常消耗一回合。原出战个体刚倒下时，强制替补免费。 */
  function handleSwitchMon(target) {
    // finished 只在全队倒下、获胜、逃跑或捕获等真正结束时设置，避免锁住换人操作。
    if (busy || finished || battleOver) return
    if (!target || isSameMon(target, playerMon)) return
    if ((target.hp ?? 0) <= 0) {
      pushLog(`${target.name}已倒下，无法出战。`)
      return
    }
    const wasFainted = (playerMon.hp ?? 0) <= 0
    setBusy(true)
    setMenu('main')
    pushLog(wasFainted
      ? `${playerMon.name}无法再战！你派出了${target.name}！`
      : `你收回了${playerMon.name}，派出了${target.name}！`)
    // 撤下时触发再生力或自然回复，并将结果保存到队伍。
    let withdrawn = clearHeldItemVolatile(switchOutAbility(playerMon))
    // 撤下时极巨化立即结束。超级进化和太晶化留在对应个体的战斗状态中，以便重新上场时恢复。对战结束后按 uid 逐一还原，避免错配 HP。
    if (withdrawn.dyna && preGimmickRef.current && isSameMon(withdrawn, preGimmickRef.current)) {
      withdrawn = restoreGimmickMon(withdrawn)
      preGimmickRef.current = null
      setDynaTurnsLeft(0)
      pushLog(`${withdrawn.name}被收回时恢复了正常大小。`)
    }
    setParty((cur) => syncMonInParty(cur, withdrawn))
    participantsRef.current.add(participantKey(target))
    setPlayerMon(clearHeldItemVolatile({ ...target }))
    // 换人时重置能力等级。
    setPStages({ ...STAGE_ZERO })
    applyEntryAbility(target, 'player')
    // 倒下后的被动替补不会遭到反击。
    if (!wasFainted) enemyFreeHit(target, setPlayerMon)
    setBusy(false)
  }

  function handleRun() {
    if (busy || finished) return
    if (!isWild) {
      pushLog('无法从训练家对战中逃跑！')
      return
    }
    pushLog(`你成功逃离了对战。`)
    setEndReason('escaped')
    setFinished(true)
    setMenu('main')
  }

  // 玩家切换标签页前保存已结算的行动，包括投球失败的情况。父组件更新时避免重复保存。
  useEffect(() => {
    if (busy || !snapshotDirty.current) return
    snapshotDirty.current = false
    onSnapshot?.(buildBattleRuntime())
  })

  function buildBattleRuntime() {
    return {
      log: [...log],
      pStages: { ...pStages },
      eStages: { ...eStages },
      battleEnvKey: battleEnv?.key ?? 'none',
      weatherTurns,
      entryAbilitiesApplied: entryAbilitiesAppliedRef.current,
      participantUids: [...participantsRef.current],
      gimmickUsed,
      dynaTurnsLeft,
      preGimmick: preGimmickRef.current ? { ...preGimmickRef.current } : null,
      // 始终保存双方当前出战个体，避免隐藏时从旧闭包取出对手而错误恢复 HP、异常状态或整场对战。
      playerBattleMon: { ...playerMon },
      enemy: { ...enemyMon },
      enemyReserves: enemyReserves.map((mon) => ({ ...mon })),
      defeatedEnemies: defeatedEnemiesRef.current.map((mon) => ({ ...mon })),
      consumedItems: [...consumedItemsRef.current],
      capturedMon: capturedMonRef.current, finished, endReason,
    }
  }

  function handleContinue() {
    if (continuingRef.current) return
    continuingRef.current = true
    const outcome = endReason ?? (enemyMon.hp <= 0 ? 'win' : playerMon.hp <= 0 ? 'lose' : 'escaped')
    // 结束对战时不自动回血。先算出场上个体的最终状态再一次写入，避免 revertGimmicks 和 resetBattle 互相覆盖。解除所有临时形态，保留当前 HP 和异常状态。
    const base = preGimmickRef.current
    const finalMon = restoreGimmickMon({
      ...playerMon,
      ...(playerMon.status === 'slp' ? { sleepTurns: playerMon.sleepTurns } : { sleepTurns: undefined }),
    }, base)
    const persistedMon = restoreTransientHeldItem(clearHeldItemVolatile(clearBattleVolatile(finalMon)))
    const restoredParty = (party ?? []).map((mon) => restoreTransientHeldItem(clearHeldItemVolatile(clearBattleVolatile(restoreGimmickMon(mon, base)))))
    const finalParty = syncMonInParty(restoredParty, persistedMon)
    const finalEnemy = restoreTransientHeldItem(clearHeldItemVolatile(clearBattleVolatile(enemyMon)))
    const allEnemies = [...defeatedEnemiesRef.current, finalEnemy]
    preGimmickRef.current = null
    if (!onGameplay) {
      setPlayerMon(persistedMon)
      setParty(finalParty)
      resetBattle()
    }
    onBattleEnd(outcome, {
      mode: 'single', lead: persistedMon, team: finalParty, enemies: allEnemies,
      participantUids: [...participantsRef.current],
      leadUid: participantKey(persistedMon),
      consumedItems: [...consumedItemsRef.current],
      ...(capturedMonRef.current ? { captures: [capturedMonRef.current] } : {}),
    })
  }

  return (
    <div className="tv-overlay"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 100,
        padding: 20,
      }}
    >
      <div
        className="panel tv-battle tv-single"
        style={{
          width: 'min(480px, 100%)',
          maxHeight: '92vh',
          overflowY: 'auto',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--bg-panel-raised)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <span className="page-title" style={{ margin: 0 }}>
            对战
          </span>
          {/* 明确告知玩家隐藏只收起面板，对战继续并保留对方 HP 和状态。 */}
          {!finished && (
            <button
              className="btn"
              onClick={() => onClose?.(buildBattleRuntime())}
              style={{ padding: '4px 10px' }}
              title="收起对战面板——对战仍会继续，对手的 HP 与状态会保留；再次点击精灵球即可返回。"
            >
              ✕ 隐藏（对战仍继续）
            </button>
          )}
        </div>

        {/* 场地横幅与按属性计算的伤害修正 */}
        {battleEnv && battleEnv.key !== 'none' && (
          <div
            style={{
              fontSize: 11, color: 'var(--text-mid)', border: '1px dashed var(--line)',
              borderRadius: 8, padding: '5px 10px', marginBottom: 8,
            }}
            title={battleEnv.desc}
          >
            {battleEnv.label} — {battleEnv.desc}{weatherTurns !== null ? ` · 剩余${weatherTurns}回合` : ''}
          </div>
        )}
        <Battlefield playerMon={playerMon} enemyMon={enemyMon} pStages={pStages} eStages={eStages} />

        <BattleFeed lines={log} />

        {finished ? (
          <button className="btn btn--primary" onClick={handleContinue}>
            继续故事
          </button>
        ) : menu === 'fight' ? (
          <div style={{ position: 'relative' }}>
            {/* 左上角扇形按钮，从左到右为超级进化、Z 招式、极巨化、太晶化。 */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8, minHeight: 38, paddingLeft: 46 }}>
              <GimmickFan
                open={gimmickOpen}
                onToggle={() => { setGimmickOpen((o) => !o); setMegaPickOpen(false); setTeraPickOpen(false) }}
                used={gimmickUsed}
                busy={busy || battleOver}
                options={{
                  mega: {
                    available: megaFormes.some((form) => canUseMegaWithItems(playerMon, form, inventory, devUnlockGimmicks).ok),
                    reason: megaFormes.length === 0
                      ? '该宝可梦没有超级进化形态'
                      : (canUseMegaWithItems(playerMon, megaFormes[0], inventory, devUnlockGimmicks).reason || '未携带对应的超级石'),
                    onPick: () => {
                      const usable = megaFormes.filter((form) => canUseMegaWithItems(playerMon, form, inventory, devUnlockGimmicks).ok)
                      if (usable.length === 1) doMega(usable[0])
                      else setMegaPickOpen(true)
                    },
                  },
                  zmove: {
                    available: canUseZMoveWithItems(playerMon, inventory, devUnlockGimmicks).ok,
                    reason: canUseZMoveWithItems(playerMon, inventory, devUnlockGimmicks).reason,
                    onPick: () => {
                      setZArmed(true)
                      setGimmickOpen(false)
                      pushLog('✦ Z 能量正在聚集——请选择一个攻击招式发动 Z 招式！')
                    },
                  },
                  dynamax: {
                    available: devUnlockGimmicks || (trainerHasGear(inventory, 'dynamax') && playerLocation?.regionKey === 'galar'),
                    reason: !trainerHasGear(inventory, 'dynamax') ? '需要极巨腕带' : '极巨化只能在伽勒尔的能量点使用',
                    onPick: doDynamax,
                  },
                  tera: {
                    available: devUnlockGimmicks || trainerHasGear(inventory, 'tera'),
                    reason: '需要太晶珠——背包中尚未拥有',
                    color: '#5fd7e8',
                    onPick: () => {
                      setTeraPickOpen(true)
                      setMegaPickOpen(false)
                      setGimmickOpen(false)
                    },
                  },
                }}
              />
              {zArmed && (
                <span style={{ fontSize: 11, color: '#e8b84a' }}>
                  请选择要转化为 Z 招式的招式……{' '}
                  <button className="btn" style={{ padding: '1px 8px', fontSize: 10 }} onClick={() => setZArmed(false)}>
                    取消
                  </button>
                </span>
              )}
              {gimmickUsed === 'dynamax' && playerMon.dyna && (
                <span style={{ fontSize: 11, color: '#e05252' }}>极巨化剩余 {dynaTurnsLeft} 回合</span>
              )}
            </div>
            {/* 选择超级进化的 X 或 Y 形态 */}
            {megaPickOpen && (
              <div className="panel" style={{ position: 'absolute', top: 40, left: 0, zIndex: 5, padding: 8, display: 'flex', gap: 6 }}>
                {megaFormes.map((f) => {
                  const permission = canUseMegaWithItems(playerMon, f, inventory, devUnlockGimmicks)
                  return (
                    <button key={f.name} className="btn" disabled={!permission.ok} title={permission.reason} style={{ fontSize: 11 }} onClick={() => doMega(f)}>
                      {f.name} · {f.requiredItem ?? '超级石'}
                    </button>
                  )
                })}
                <button className="btn" style={{ fontSize: 11 }} onClick={() => setMegaPickOpen(false)}>✕</button>
              </div>
            )}
            {teraPickOpen && !gimmickUsed && (
              <div
                className="panel"
                style={{
                  position: 'absolute', top: 40, left: 0, zIndex: 8, padding: 10,
                  width: 'min(430px, calc(100vw - 42px))', maxHeight: '55vh', overflowY: 'auto',
                  boxShadow: '0 12px 36px rgba(0,0,0,.55)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8 }}>
                  <div>
                    <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 800, fontSize: 11, color: 'var(--mint)' }}>💎 选择太晶属性</div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-dim)', marginTop: 2 }}>太晶珠允许你在本次太晶化时从 18 种属性中自行选择一种。</div>
                  </div>
                  <button className="btn" style={{ fontSize: 11, padding: '4px 8px' }} onClick={() => setTeraPickOpen(false)}>✕</button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(88px, 1fr))', gap: 6 }}>
                  {ALL_TYPES.map((type) => {
                    const color = TYPE_COLORS[type] ?? '#888'
                    return (
                      <button
                        key={type}
                        className="btn"
                        onClick={() => doTera(type)}
                        title={`太晶化为以下属性：${TYPE_LABELS[type] ?? type}`}
                        style={{
                          minHeight: 44, padding: '6px 8px', borderColor: color,
                          boxShadow: `inset 0 0 0 1px ${color}44`,
                          display: 'flex', alignItems: 'center', gap: 7, justifyContent: 'flex-start',
                        }}
                      >
                        <span
                          aria-hidden="true"
                          style={{
                            width: 25, height: 25, borderRadius: '50%', background: color, color: '#fff',
                            display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flex: '0 0 auto',
                            fontSize: 13, textShadow: '0 1px 2px rgba(0,0,0,.45)',
                          }}
                        >
                          {TYPE_ICONS[type] ?? '◆'}
                        </span>
                        <span style={{ fontSize: 10.5, fontWeight: 700 }}>{TYPE_LABELS[type] ?? type}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
            <div className="tv-moves" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8, maxHeight: '38vh', overflowY: 'auto', paddingRight: 3 }}>
              {sortMovesForDisplay(playerMon.moves).map((move) => {
                const zTarget = zArmed && (devUnlockGimmicks ? move.power > 0 : zCrystalMatchesMove(playerMon, move))
                const ppLeft = Number(move.currentPp ?? move.pp ?? 35)
                const zDisabled = ppLeft <= 0 || (zArmed && !zTarget) || !heldItemMoveAllowed(playerMon, move).allowed
                return (
                  <button data-type={move.type}
                    key={move.name}
                    className="btn"
                    disabled={busy || battleOver || zDisabled}
                    title={!heldItemMoveAllowed(playerMon, move).allowed ? heldItemMoveAllowed(playerMon, move).reason : (zArmed && !zTarget ? '该招式的属性与当前携带的 Z 纯晶不一致。' : '')}
                    onClick={() => {
                      if (zTarget) {
                        // 按表换算 Z 招式威力，每场仅一次。
                        setZArmed(false)
                        setGimmickUsed('zmove')
                        pushLog(`✦ ${playerMon.name}使出了 Z 招式：Z-${getMoveDisplayName(move)}！`)
                        handleMove({
                          ...move, baseMoveName: move.name, isZMove: true, name: `Z-${move.name}`, power: zPower(move.power),
                          multihit: null, drain: null, recoil: null, status: null, boosts: null,
                          self: null, secondary: null, secondaries: [], volatileStatus: null,
                          sideCondition: null, weather: null, forceSwitch: false, selfSwitch: null, flags: {},
                        })
                      } else {
                        handleMove(move)
                      }
                    }}
                    style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 12px',
                      // 瞄准 Z 招式时，边框和文字使用属性色。
                      ...(zTarget
                        ? {
                            borderColor: TYPE_COLORS[move.type] ?? '#e8b84a',
                            boxShadow: `0 0 8px ${TYPE_COLORS[move.type] ?? '#e8b84a'}88`,
                          }
                        : {}),
                    }}
                  >
                    <span style={zTarget ? { color: TYPE_COLORS[move.type] ?? '#e8b84a', fontWeight: 700 } : undefined}>
                      {move.starred ? '★ ' : ''}{zTarget ? `⚡Z-${getMoveDisplayName(move)}` : getMoveDisplayName(move)}
                      {move.category && (
                        <span style={{ fontSize: 9, color: 'var(--text-dim)', marginLeft: 6 }}>
                          {move.category === 'Special' ? '特殊' : move.category === 'Status' ? '变化' : '物理'}
                        </span>
                      )}
                    </span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <small style={{ color: ppLeft <= 0 ? 'var(--coral)' : 'var(--text-dim)', fontFamily: 'var(--font-mono)' }}>PP {ppLeft}/{move.maxPp ?? move.pp ?? 35}</small>
                      <TypeBadge type={move.type} />
                    </span>
                  </button>
                )
              })}
              {(playerMon.moves ?? []).every((move) => Number(move.currentPp ?? move.pp ?? 35) <= 0) && (
                <button className="btn" disabled={busy || battleOver} onClick={() => handleMove({ id: 'struggle', name: 'Struggle', type: 'normal', category: 'Physical', power: 50, recoil: [1, 4], isStruggle: true })} style={{ gridColumn: '1 / -1', color: 'var(--coral)' }}>
                  挣扎 · 已无招式剩余 PP
                </button>
              )}
            </div>
            <button className="btn" style={{ width: '100%' }} onClick={() => setMenu('main')} disabled={busy}>
              ← 返回
            </button>
          </div>
        ) : menu === 'talk' ? (
          <div>
            <p style={{ fontSize: 11.5, color: 'var(--text-dim)', margin: '0 0 8px' }}>
              和 {enemyMon.name}交谈，劝它停战、邀请它同行，或吓跑它。交谈消耗 1 回合。如果它没有动摇，就会发起攻击。
            </p>
            <textarea
              value={talkInput}
              onChange={(e) => setTalkInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  handleTalk()
                }
              }}
              placeholder={`例如：“冷静点……我们不想伤害你。愿意和我们一起走吗？”`}
              style={{ width: '100%', minHeight: 56, marginBottom: 8 }}
              disabled={busy}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn--primary" style={{ flex: 1 }} onClick={handleTalk} disabled={busy || !talkInput.trim()}>
                {busy ? '正在等待回应……' : '交谈'}
              </button>
              <button className="btn" onClick={() => setMenu('main')} disabled={busy}>
                ← 返回
              </button>
            </div>
          </div>
        ) : menu === 'bag' ? (
          <BagPanel
            inventory={inventory}
            busy={busy}
            onBack={() => setMenu('main')}
            canUse={(it) =>
              isBall(it.id)
              || HEAL_AMOUNT[it.id] !== undefined
              || Boolean(STATUS_CURE[it.id])
              || it.id === 'revive'}
            onUse={handleUseItem}
          />
        ) : menu === 'revive' ? (
          <div>
            <p style={{ fontSize: 12.5, color: 'var(--text-mid)', margin: '4px 0 10px' }}>
              选择一只已倒下的后备宝可梦使用 {pendingReviveItem?.name ?? '活力碎片'}:
            </p>
            {(party ?? []).filter((mon) => mon && !isSameMon(mon, playerMon) && (mon.hp ?? 0) <= 0).map((mon) => (
              <button
                key={mon.uid ?? `${mon.name}-${mon.level}`}
                className="btn"
                style={{ width: '100%', marginBottom: 6, textAlign: 'left' }}
                onClick={() => handleReviveTarget(mon)}
                disabled={busy}
              >
                {mon.name} · Lv.{mon.level} · 已倒下
              </button>
            ))}
            <button className="btn" style={{ width: '100%' }} onClick={() => { setPendingReviveItem(null); setMenu('bag') }} disabled={busy}>
              ← 返回背包
            </button>
          </div>
        ) : menu === 'party' ? (
          <div>
            {mustSwitch && (
              <div className="status-pill status-pill--error" style={{ display: 'block', marginBottom: 8 }}>
                {pokemonDisplayName(playerMon)} 已经倒下——请选择另一只宝可梦上场（不消耗回合）。
              </div>
            )}
            {/* 切换实际出战的队员。 */}
            {(party ?? []).filter((pm) => !isSameMon(pm, playerMon)).length === 0 ? (
              <p style={{ fontSize: 12.5, color: 'var(--text-dim)', margin: '4px 0 12px' }}>
                {pokemonDisplayName(playerMon)} 是队伍中唯一的宝可梦——目前没有可以替换的对象。
              </p>
            ) : (
              <div style={{ margin: '4px 0 12px' }}>
                {(party ?? []).map((pm) => {
                  const isActive = isSameMon(pm, playerMon)
                  const fainted = (pm?.hp ?? 0) <= 0
                  return (
                    <button
                      key={pm?.uid ?? `${pm?.name}-${pm?.level}`}
                      onClick={() => handleSwitchMon(pm)}
                      disabled={busy || isActive || fainted}
                      style={{
                        display: 'flex', justifyContent: 'space-between', width: '100%',
                        alignItems: 'center', gap: 8, padding: '8px 10px', marginBottom: 4,
                        border: `1px solid ${isActive ? 'var(--mint)' : 'var(--line)'}`,
                        borderRadius: 8, background: 'transparent',
                        color: fainted ? 'var(--text-dim)' : 'var(--text-main)',
                        opacity: fainted ? 0.45 : 1,
                        cursor: busy || isActive || fainted ? 'default' : 'pointer',
                        fontSize: 12.5, textAlign: 'left',
                      }}
                    >
                      <span>
                        {pm?.name} <span style={{ color: 'var(--text-dim)' }}>Lv.{pm?.level}</span>
                        {isActive && <span style={{ color: 'var(--mint)' }}> · 正在出战</span>}
                        {fainted && <span style={{ color: '#d94f4f' }}> · 已倒下</span>}
                      </span>
                      <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-mid)' }}>
                        {pm?.hp}/{pm?.maxHp}
                      </span>
                    </button>
                  )
                })}
                <p style={{ fontSize: 10.5, color: 'var(--text-dim)', margin: '6px 0 0' }}>
                  替换宝可梦会消耗 1 回合——对手将获得反击机会。
                </p>
              </div>
            )}
            {!mustSwitch && (
              <button className="btn" style={{ width: '100%' }} onClick={() => setMenu('main')}>
                ← 返回
              </button>
            )}
          </div>
        ) : (
          <div className="tv-controls" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {/* 出战个体倒下且仍有后备时只能换人。 */}
            <MenuButton label="战斗" sub="选择招式" color="var(--coral)" onClick={() => setMenu('fight')} disabled={busy || battleOver || mustSwitch} />
            <MenuButton label="背包" sub="道具" color="var(--amber)" onClick={() => setMenu('bag')} disabled={busy || battleOver || mustSwitch} />
            <MenuButton
              label="宝可梦"
              sub={mustSwitch ? '必须替换！' : '替换宝可梦'}
              color="var(--mint)"
              onClick={() => setMenu('party')}
              disabled={busy || battleOver}
            />
            <MenuButton
              label="逃跑"
              sub={isWild ? '逃跑' : '无法逃跑'}
              color="var(--violet)"
              onClick={handleRun}
              disabled={busy || battleOver || !isWild}
            />
            <div style={{ gridColumn: '1 / -1' }}>
              <MenuButton
                label="交谈"
                sub="交谈 / 说服 / 邀请同行"
                color="var(--text-hi)"
                onClick={() => setMenu('talk')}
                disabled={busy || battleOver}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
