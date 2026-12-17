import { TYPE_LABELS } from '../data/pokemonTypes.js'
import React, { useState, useRef, useEffect, useMemo } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { chatCompletion } from '../services/aiClient.js'
import { buildStoryLanguageInstruction, resolveStoryLanguage } from '../i18n/storyLanguage.js'
import { cleanAiOutput } from '../utils/outputCleanup.js'
import { buildMonSmart, getMovePool } from '../data/pokemonSpecies.js'
import { getLegendLore, GENERIC_LEGEND_PERSUASION } from '../data/legendLore.js'
import { getArea, getRegion } from '../data/regions.js'
import SidePicker from './SidePicker.jsx'
import MonAvatar from './MonAvatar.jsx'
import TypeBadge from './TypeBadge.jsx'
import HealthBar from './HealthBar.jsx'
import { musicManager } from '../utils/musicManager.js'
import { resolveBattleTrackKeys, VICTORY_TRACK_KEYS, DEFEAT_TRACK_KEYS } from '../data/musicTracks.js'

// 第 26 版改为输入文字指挥的实时动画对战。场地坐标范围为 0 到 100，裁判依据双方位置判断命中，用 [[MOVE ...]] 更新坐标，CSS 负责移动和冲刺。完整招式池包括变化招式，输入时自动补全。绿色表示能学会，红色表示不能，系统会将判定告知裁判。连招可叠加伤害，也会暴露破绽。初始场景取自九大地区的当前位置，[[ENV ...]] 同步更新场景说明和背景色。

const DMG_TAG_REGEX = /\[\[\s*DMG([^\]]*)\]\]/i
const END_TAG_REGEX = /\[\[\s*END\s+result\s*=\s*(calm|join|flee)\s*\]\]/i
const MOVE_TAG_REGEX = /\[\[\s*MOVE([^\]]*)\]\]/i
const ENV_TAG_REGEX = /^\s*\[\[\s*ENV\s+([^\]]+?)\s*\]\]\s*$/im

function parseDamageTag(rawText) {
  const m = rawText.match(DMG_TAG_REGEX)
  if (!m) return { toPlayer: null, toEnemy: null }
  const inner = m[1]
  const playerMatch = inner.match(/player\s*=\s*(\d+)/i)
  const enemyMatch = inner.match(/enemy\s*=\s*(\d+)/i)
  return {
    toPlayer: playerMatch ? parseInt(playerMatch[1], 10) : 0,
    toEnemy: enemyMatch ? parseInt(enemyMatch[1], 10) : 0,
  }
}

// [[MOVE player=30,60 enemy=70,20]] 中双方坐标均可省略，超界值会被限制在场内。
function parseMoveTag(rawText) {
  const m = rawText.match(MOVE_TAG_REGEX)
  if (!m) return { player: null, enemy: null }
  const inner = m[1]
  const grab = (side) => {
    const mm = inner.match(new RegExp(`${side}\\s*=\\s*(\\d+)\\s*,\\s*(\\d+)`, 'i'))
    if (!mm) return null
    return {
      x: Math.max(5, Math.min(95, parseInt(mm[1], 10))),
      y: Math.max(8, Math.min(84, parseInt(mm[2], 10))),
    }
  }
  return { player: grab('player'), enemy: grab('enemy') }
}

function stripAllTags(rawText) {
  return rawText
    .replace(/\[\[\s*CATCH[^\]]*\]\]/gi, '')
    .replace(DMG_TAG_REGEX, '')
    .replace(END_TAG_REGEX, '')
    .replace(new RegExp(MOVE_TAG_REGEX.source, 'gi'), '')
    .replace(new RegExp(ENV_TAG_REGEX.source, 'gim'), '')
    .trim()
}

// 根据环境关键词选用背景色，例如雨天蓝色、火焰红色、冰雪浅蓝色。
function envTint(envText) {
  const t = (envText ?? '').toLowerCase()
  if (/(雨|海浪|水面|积水|洪水|mưa|nước|biển|ngập|lụt|sóng)/.test(t)) return 'rgba(64,130,220,0.14)'
  if (/(火|岩浆|灼热|燃烧|lửa|magma|cháy|hạn|nham thạch|thiêu)/.test(t)) return 'rgba(220,90,50,0.14)'
  if (/(冰|雪|霜|严寒|băng|tuyết|đóng băng|giá lạnh)/.test(t)) return 'rgba(120,200,240,0.14)'
  if (/(暴风|狂风|风暴|龙卷风|沙暴|bão|gió|lốc|giông)/.test(t)) return 'rgba(160,170,190,0.12)'
  if (/(扭曲|虚空|反物质|đảo ngược|distortion|hư không|phản vật chất)/.test(t)) return 'rgba(150,90,220,0.14)'
  if (/(电|雷|sét|điện|giông tố)/.test(t)) return 'rgba(230,210,80,0.10)'
  return null
}

function monBrief(mon, displayMove) {
  const poolNote = mon.movePool?.length
    ? `完整招式池共${mon.movePool.length}招（不限 4 招，池中所有招式均可使用）：${mon.movePool
        .slice(0, 40)
        .map(displayMove)
        .join(', ')}${mon.movePool.length > 40 ? '……' : '。'}`
    : `招式：${mon.moves.map(displayMove).join(', ')}。`
  return `${mon.name} Lv${mon.level}，属性${mon.types.map((type) => TYPE_LABELS[type] ?? type).join('/')}，HP 上限${mon.maxHp}。${poolNote}`
}

function buildRefereeSystemPrompt(pMon, eMon, arenaName, storyLanguage = 'zh', displayMove = (move) => move.name) {
  const eLore = getLegendLore(eMon)
  const pLore = getLegendLore(pMon)
  const isEnemyBoss = Boolean(eLore)
  return [
    `你担任宝可梦动画风格实时对战的裁判兼解说。`,
    buildStoryLanguageInstruction(storyLanguage),
    `对战场地：${arenaName}。坐标 (x,y) 范围为 0 到 100，x 从左向右增大，y 从上向下增大。每轮都会提供双方的当前位置。`,
    `玩家方：${monBrief(pMon, displayMove)}`,
    `敌方：${monBrief(eMon, displayMove)}`,
    `必须遵守以下规则。`,
    `1. 玩家输入移动、招式或连招指令。用 2 到 5 句紧张生动的解说描述交锋，包括敌方当场做出的机敏反应或反击。敌方会灵活选用招式池中的各种招式，主动走位。`,
    `2. 像动画里一样自主瞄准。玩家只需喊出招式，宝可梦就会凭战斗本能自行移动、瞄准、调整角度以击中目标，用 MOVE 标签记录这些移动。只有对手主动闪避或反制（须明确描写闪避过程）、地形或能力阻挡、指令不合理时才会落空。位置仍有战术价值，可用于侧击、埋伏、拉开距离、把对手逼到角落。玩家指定位置时优先遵从指令。每次移动都要报告新坐标，如 [[MOVE player=x,y enemy=x,y]]，未移动的一方可省略。`,
    `3. 伤害须与动作描写相符。单次快攻约扣目标最大 HP 的 4% 到 8%，连续攻击、连射或多段连招累计约 12% 到 25%，蓄力后的全力绝招约 20% 到 35%。属性克制或击中弱点可加成，闪避或落空为 0。每次交锋上限为 40%。连招越长，进攻方露出的破绽越大，对手在这次交锋中的反击也应越强。鼓励创意，巧用地形和位置的连招应比单纯喊出招式造成更高伤害。`,
    `3b. 等级差距决定实力。等级远超对手（达其 1.5 倍或 2 倍）的一方攻击威力应强得多，几乎能无视弱者的攻击。Lv200 对 Lv100 如同大象对蚂蚁。系统会按等级自动放大数值，解说也必须体现相应差距。`,
    `4. 系统会判断玩家提及的招式是否在招式池中。宝可梦无法正常施展池外招式，这次行动会失败或威力大减，请写出它的窘态。敌方也只能使用自身招式池中的招式。`,
    `5. 招式会切实改变环境。水炮能凿开岩壁，喷射火焰会点燃树林，暴风雪会冰封湖面，地震能撕裂场地。描写破坏情况并利用环境，例如扬尘遮眼、坑洞绊脚、水面导电。环境发生显著变化时，单独一行输出 [[ENV 简述当前场地]]。允许玩家自由利用环境，配合他们合理的创意。`,
    `6. 系统负责跟踪 HP。不得擅自结束对战或宣布胜负。每次都必须在结尾单独输出一行 [[DMG player=<玩家方损失的HP>, enemy=<敌方损失的HP>]]，数值为非负整数。若有 MOVE 或 ENV 标签，各自单独成行，紧挨在 DMG 行之前。`,
    `7. 系统提示玩家犹豫过久时，敌方会主动进攻或移动以取得优势。`,
    `8. 玩家也可以交谈或尝试说服对手。用动作和叫声描写对方的反应，不让它说人话，保留 DMG 行。仅在对方确实动摇时，在 DMG 行后再单独输出一行 [[END result=calm|join|flee]]。`,
    isEnemyBoss
      ? `9. 说服敌方传说宝可梦的规则：${eLore?.persuasion ?? GENERIC_LEGEND_PERSUASION}`
      : `9. 普通野生宝可梦在 HP 低于 50% 时更易被说服，但 join 仍应少见。`,
    eLore && `敌方的传说能力 — ${eLore.name}: ${eLore.ability}`,
    pLore &&
      `玩家方的传说能力 — ${pLore.name}: ${pLore.ability}（测试版仅对敌方强制执行 [APP] 机制。请在 DMG 标签允许的范围内合理裁定玩家方的能力。）`,
  ]
    .filter(Boolean)
    .join('\n')
}

function TypewriterText({ text, cps, onDone }) {
  const [shown, setShown] = useState(0)
  const doneRef = useRef(false)
  useEffect(() => {
    setShown(0)
    doneRef.current = false
    const interval = Math.max(8, 1000 / Math.max(1, cps))
    const timer = setInterval(() => {
      setShown((n) => {
        if (n >= text.length) {
          clearInterval(timer)
          if (!doneRef.current) {
            doneRef.current = true
            setTimeout(() => onDone?.(), 0)
          }
          return n
        }
        return n + 1
      })
    }, interval)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])
  return <span>{text.slice(0, shown)}{shown < text.length ? '▌' : ''}</span>
}

function SideCard({ mon, side }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexDirection: side === 'enemy' ? 'row-reverse' : 'row' }}>
      <div style={{ minWidth: 160 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', justifyContent: side === 'enemy' ? 'flex-end' : 'flex-start' }}>
          <strong style={{ fontSize: 13 }}>{mon.shiny ? '✨ ' : ''}{mon.name}</strong>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--text-mid)' }}>Lv.{mon.level}</span>
        </div>
        <div style={{ display: 'flex', gap: 4, margin: '4px 0 6px', justifyContent: side === 'enemy' ? 'flex-end' : 'flex-start' }}>
          {mon.types.map((t) => (
            <TypeBadge key={t} type={t} />
          ))}
        </div>
        <HealthBar hp={mon.hp} maxHp={mon.maxHp} bars={1} />
      </div>
    </div>
  )
}

// 开发测试地形。自定义描述用于模拟日后 AI 根据剧情生成场地的流程，可观察裁判如何利用地形。
const TERRAIN_PRESETS = [
  { id: 'grass', name: '开阔草原', env: '草原辽阔平坦，微风轻拂，散落着几块巨石。' },
  { id: 'forest', name: '密林', env: '树木茂密，枝叶遮蔽视野，树干既能阻挡去路，也可用来藏身。' },
  { id: 'cave', name: '洞穴', env: '岩洞昏暗，低矮的洞顶垂着钟乳石，回声震耳。大范围招式容易引发塌方。' },
  { id: 'beach', name: '海滨', env: '海浪拍打着沙滩，浅水占了半个场地，水属性占优，松软的沙子会拖慢脚步。' },
  { id: 'volcano', name: '火山口', env: '灼热的岩石间不时喷出岩浆，火属性宝可梦格外兴奋，碰到岩浆就会灼伤。' },
  { id: 'ice', name: '冰场', env: '冰面湿滑，移动时容易失去平衡，呼出的气息凝成霜雪。' },
  { id: 'city', name: '城市街道', env: '街上到处是车辆、电线杆和混凝土墙，打偏的招式可能造成连锁破坏。' },
  { id: 'desert', name: '沙暴荒漠', env: '漫天黄沙遮挡视线，沙丘高低起伏。' },
  { id: 'storm', name: '雷暴', env: '狂风暴雨中电闪雷鸣，湿透的地面能导电。' },
  { id: 'rift', name: '空间裂缝', env: '破碎扭曲的空间悬浮于虚空之中，重力时强时弱。' },
]

// 系统按等级差强制调整伤害。倍率为 (攻击方等级/防守方等级)^1.25，限制在 0.35 到 2.5 之间，等级翻倍时约为 2.4 倍。
function levelDamageMult(atkLv, defLv) {
  return Math.min(2.5, Math.max(0.35, Math.pow(atkLv / Math.max(1, defLv), 1.25)))
}

const P_START = { x: 16, y: 74 }
const E_START = { x: 80, y: 18 }
const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })

export default function AnimeBattleTester() {
  const { apiConfig, animeApiConfig, pokedexSpecies, movesDb, playerLocation, inventory, setInventory, uiLanguage, mainPreset, stylePreset, getMoveDisplayName } = useGame()
  const storyLanguage = resolveStoryLanguage(uiLanguage, mainPreset, stylePreset)
  const refereeApi = animeApiConfig?.baseUrl && animeApiConfig?.model
    ? { ...apiConfig, ...animeApiConfig }
    : apiConfig

  // 对战设置
  const [playerSpecies, setPlayerSpecies] = useState(null)
  const [enemySpecies, setEnemySpecies] = useState(null)
  const [playerLevel, setPlayerLevel] = useState(25)
  const [enemyLevel, setEnemyLevel] = useState(25)
  const [cps, setCps] = useState(45)
  const [idleSeconds, setIdleSeconds] = useState(25)
  // 地形可跟随地图（auto）、选择预设 ID 或手动输入描述（custom）。
  const [terrainMode, setTerrainMode] = useState('auto')
  const [customEnv, setCustomEnv] = useState('')

  // 对战状态
  const [pMon, setPMon] = useState(null)
  const [eMon, setEMon] = useState(null)
  const [pPos, setPPos] = useState(P_START)
  const [ePos, setEPos] = useState(E_START)
  const [env, setEnv] = useState('') // 当前场地描述
  const [arenaName, setArenaName] = useState('开阔草原')
  const [feed, setFeed] = useState([])
  const [refHistory, setRefHistory] = useState([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [finished, setFinished] = useState(null) // null|'win'|'lose'|'calm'|'join'|'flee'
  const [countdown, setCountdown] = useState(null)
  const [paused, setPaused] = useState(false) // 暂停计时，留出思考时间
  const [bench, setBench] = useState([]) // 后备宝可梦，替换时保留 HP
  const [switchOpen, setSwitchOpen] = useState(false)
  const [benchSpecies, setBenchSpecies] = useState(null)
  const [benchLevel, setBenchLevel] = useState(25)
  const [fx, setFx] = useState(null) // {phase:'playerAtk'|'enemyAtk', dash, dmgE, dmgP, key}
  const feedIdRef = useRef(0)
  const scrollRef = useRef(null)
  const busyRef = useRef(false)
  const legendFlagsRef = useRef({ hoohRebirth: false })

  const started = Boolean(pMon && eMon)
  const lastNarratorId = [...feed].reverse().find((f) => f.who === 'narrator')?.id ?? null

  // 按敌方强度覆盖对战音乐。对手名称不变时不会重复切歌，对战结束或离开标签页后恢复原曲。
  useEffect(() => {
    if (started && !finished) {
      musicManager.pushOverride('anime-battle', resolveBattleTrackKeys(eMon))
    } else {
      musicManager.popOverride('anime-battle')
    }
  }, [started, finished, eMon?.name])
  useEffect(() => () => musicManager.popOverride('anime-battle'), [])

  // 仅在 finished 从 null 变为结果时播放一次音效。新对战会重置为 null。
  useEffect(() => {
    if (!finished) return
    if (['win', 'join', 'calm', 'caught'].includes(finished)) {
      musicManager.playJingle(VICTORY_TRACK_KEYS)
    } else if (finished === 'lose') {
      musicManager.playJingle(DEFEAT_TRACK_KEYS)
    }
  }, [finished])

  // 保留招式的标准英文名，也接受当前界面显示的译名。仅用于指令识别，不修改招式数据。
  const poolNameSet = useMemo(
    () => new Set((pMon?.movePool ?? []).flatMap((mv) => [mv.name.toLowerCase(), getMoveDisplayName(mv).toLowerCase()])),
    [pMon, getMoveDisplayName],
  )
  const allMoveNames = useMemo(() => {
    if (!movesDb?.allMoves) return []
    return [...new Set(Object.values(movesDb.allMoves).flatMap((mv) => [mv.name, getMoveDisplayName(mv)]))]
      .sort((a, b) => b.length - a.length) // 长名称优先，例如 Thunderbolt 优先于 Thunder。
  }, [movesDb, getMoveDisplayName])

  // 实时识别指令中的招式，用绿、红标签提示。
  const mentionedMoves = useMemo(() => {
    const text = input.toLowerCase()
    if (!text.trim() || allMoveNames.length === 0) return []
    let scan = text
    const found = []
    for (const name of allMoveNames) {
      const ln = name.toLowerCase()
      if (scan.includes(ln)) {
        found.push({ name, inPool: poolNameSet.has(ln) })
        scan = scan.split(ln).join(' '.repeat(ln.length)) // 移除已匹配部分，避免重叠。
        if (found.length >= 8) break
      }
    }
    return found
  }, [input, allMoveNames, poolNameSet])

  // 用最后一个空格或逗号后的输入片段匹配招式池中的名称前缀。
  const suggestions = useMemo(() => {
    if (!pMon?.movePool?.length) return []
    const tail = input.split(/[\s，。！？、；：,.!;:"']+/).pop() ?? ''
    if (tail.length < 2 && !/\p{Script=Han}/u.test(tail)) return []
    const q = tail.toLowerCase()
    return pMon.movePool.filter((mv) => mv.name.toLowerCase().startsWith(q) || getMoveDisplayName(mv).toLowerCase().startsWith(q)).slice(0, 6)
  }, [input, pMon, getMoveDisplayName])

  function applySuggestion(name) {
    const idx = input.toLowerCase().lastIndexOf((input.split(/[\s，。！？、；：,.!;:"']+/).pop() ?? '').toLowerCase())
    setInput(idx >= 0 ? input.slice(0, idx) + name + ' ' : input + name + ' ')
  }

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' })
  }, [feed, loading])

  function pushFeed(who, text, typed = false) {
    feedIdRef.current += 1
    setFeed((f) => [...f, { id: feedIdRef.current, who, text, typed }])
  }

  function startBattle() {
    if (!playerSpecies || !enemySpecies) return
    const p = buildMonSmart(playerSpecies, playerLevel, movesDb, enemySpecies.types)
    const e = buildMonSmart(enemySpecies, enemyLevel, movesDb, playerSpecies.types)
    // 为动画对战构建完整招式池。
    p.movePool = getMovePool(playerSpecies, movesDb)
    e.movePool = getMovePool(enemySpecies, movesDb)
    // 按地图位置、地形预设或手动描述初始化环境，最后一种用于测试从正文生成地形的流程。
    let arena
    let initialEnv
    if (terrainMode === 'custom' && customEnv.trim()) {
      arena = '自定义地形'
      initialEnv = customEnv.trim()
    } else if (terrainMode !== 'auto' && terrainMode !== 'custom') {
      const preset = TERRAIN_PRESETS.find((t) => t.id === terrainMode)
      arena = preset?.name ?? '开阔草原'
      initialEnv = preset?.env ?? '空旷的场地。'
    } else {
      const area = playerLocation ? getArea(playerLocation.regionKey, playerLocation.areaKey) : null
      const region = playerLocation ? getRegion(playerLocation.regionKey) : null
      arena = area ? `${area.name} (${region?.name})` : '路旁的开阔草地'
      initialEnv = `对战场地位于${arena}，尚未受到破坏。`
    }
    setArenaName(arena)
    setEnv(initialEnv)
    setPaused(false)
    setBench([])
    setSwitchOpen(false)
    setPMon(p)
    setEMon(e)
    setPPos(P_START)
    setEPos(E_START)
    setFeed([])
    setRefHistory([])
    setFinished(null)
    setError(null)
    setCountdown(null)
    setFx(null)
    feedIdRef.current = 0
    legendFlagsRef.current = { hoohRebirth: false }
    pushFeed(
      'system',
      `对战地点：${arena}！${p.name} Lv${p.level}（招式数：${p.movePool.length}）对阵${e.name} Lv${e.level}。输入移动、招式或连招指令，也可尝试交谈说服对手。犹豫超过${idleSeconds}秒就会挨打！`,
    )
    const mUp = levelDamageMult(p.level, e.level)
    const mDown = levelDamageMult(e.level, p.level)
    if (mUp >= 1.35 || mDown >= 1.35) {
      pushFeed(
        'system',
        `等级差距带来的伤害倍率：${p.name} x${mUp.toFixed(1)}，${e.name} x${mDown.toFixed(1)}（系统按等级自动调整）。`,
      )
    }
    setCountdown(idleSeconds)
  }

  function runFxSequence(dmgE, dmgP) {
    const seq = Date.now()
    if (dmgE > 0) {
      setFx({ phase: 'playerAtk', dash: true, dmgE, dmgP, key: seq })
      setTimeout(() => setFx((f) => (f?.key === seq ? { ...f, dash: false } : f)), 420)
      if (dmgP > 0) {
        setTimeout(() => setFx((f) => (f?.key === seq ? { ...f, phase: 'enemyAtk', dash: true, key: seq + 1 } : f)), 950)
        setTimeout(() => setFx((f) => (f?.key === seq + 1 ? { ...f, dash: false } : f)), 1370)
        setTimeout(() => setFx((f) => (f?.key === seq + 1 ? null : f)), 1900)
      } else {
        setTimeout(() => setFx((f) => (f?.key === seq ? null : f)), 1000)
      }
    } else if (dmgP > 0) {
      setFx({ phase: 'enemyAtk', dash: true, dmgE, dmgP, key: seq })
      setTimeout(() => setFx((f) => (f?.key === seq ? { ...f, dash: false } : f)), 420)
      setTimeout(() => setFx((f) => (f?.key === seq ? null : f)), 1000)
    }
  }

  async function sendAction(actionText, opts = {}) {
    const { isIdlePenalty = false, pOverride = null, catchBall = null } = opts
    // 刚替换宝可梦时，闭包内的状态尚未更新，用 pOverride 指定新上场的个体。
    const activeP = pOverride ?? pMon
    if (busyRef.current || finished || !activeP || !eMon) return
    busyRef.current = true
    setLoading(true)
    setError(null)
    setCountdown(null)
    setPaused(false)

    if (!isIdlePenalty && actionText) pushFeed('player', actionText)

    // 由客户端核对提到的招式是否在我方招式池中，裁判无需记住九百多种招式。
    let moveVerdict = ''
    if (!isIdlePenalty && actionText) {
      const lower = actionText.toLowerCase()
      let scan = lower
      const found = []
      for (const name of allMoveNames) {
        const ln = name.toLowerCase()
        if (scan.includes(ln)) {
          found.push({ name })
          scan = scan.split(ln).join(' '.repeat(ln.length))
          if (found.length >= 8) break
        }
      }
      // 刚换人时缓存的 poolNameSet 仍属于旧个体，须使用新个体的招式池。
      const activePool = new Set((activeP.movePool ?? []).flatMap((mv) => [mv.name.toLowerCase(), getMoveDisplayName(mv).toLowerCase()]))
      if (found.length > 0) {
        moveVerdict =
          '[招式判定：' +
          found
            .map((f) => (activePool.has(f.name.toLowerCase()) ? `${f.name} ✓ 在招式池内` : `${f.name} ✗ 不在${activeP.name}的招式池内，本次使用会失败或威力大减`))
            .join('; ') +
          ']'
      }
    }

    const stateNote = `[HP — ${activeP.name}: ${activeP.hp}/${activeP.maxHp}, ${eMon.name}: ${eMon.hp}/${eMon.maxHp} | 坐标 (x,y) — ${activeP.name}: (${Math.round(pPos.x)},${Math.round(pPos.y)}), ${eMon.name}: (${Math.round(ePos.x)},${Math.round(ePos.y)}) | 环境：${env}]`
    let userContent
    if (isIdlePenalty) {
      userContent = `${stateNote}[玩家犹豫过久，敌方主动进攻或移动以取得优势。]`
    } else if (catchBall) {
      const hpPct = Math.round((eMon.hp / eMon.maxHp) * 100)
      userContent = `${stateNote}[玩家投出${catchBall.name}，目标是${eMon.name}！请裁定捕获结果。敌方剩余 HP 为${hpPct}%（越低越容易捕获），球种为${catchBall.name}（精灵球 < 超级球 < 高级球）。还须考虑物种稀有度，传说宝可梦极难捕获，通常只有在 HP 快耗尽并使用高级球时才有希望。描写宝可梦被吸入球中，以及球每次摇晃时的紧张气氛。保留 [[DMG ...]] 行，通常为 0,0，除非它挣脱后反击。在 DMG 行后单独输出一行 [[CATCH result=caught|escaped]]。]`
    } else {
      userContent = `${stateNote}${moveVerdict} ${actionText}`
    }

    const nextHistory = [...refHistory, { role: 'user', content: userContent }]

    try {
      const raw = await chatCompletion(refereeApi, [
        { role: 'system', content: buildRefereeSystemPrompt(activeP, eMon, arenaName, storyLanguage, getMoveDisplayName) },
        ...nextHistory,
      ])

      const { toPlayer, toEnemy } = parseDamageTag(raw)
      const moved = parseMoveTag(raw)
      const envMatch = raw.match(ENV_TAG_REGEX)
      const narration = cleanAiOutput(stripAllTags(raw)) || '（裁判没有解说）'

      setRefHistory([...nextHistory, { role: 'assistant', content: raw }])
      pushFeed('narrator', narration, true)

      // 同步位置和环境，图像会滑动到新坐标。
      if (moved.player) setPPos(moved.player)
      if (moved.enemy) setEPos(moved.enemy)
      if (envMatch) {
        setEnv(envMatch[1].trim())
        pushFeed('system', `环境：${envMatch[1].trim()}`)
      }

      if (toPlayer === null) {
        pushFeed('system', '模型未按协议返回 [[DMG ...]] 标签，本次交锋不计伤害。')
        return
      }

      // 先按等级比的 1.25 次方调整伤害，再限制上限。玩家攻击用 pLv/eLv，敌方攻击用 eLv/pLv。
      const scaledToEnemy = Math.round(Math.max(0, toEnemy ?? 0) * levelDamageMult(activeP.level, eMon.level))
      const scaledToPlayer = Math.round(Math.max(0, toPlayer) * levelDamageMult(eMon.level, activeP.level))
      const cappedToPlayer = Math.min(scaledToPlayer, Math.round(activeP.maxHp * 0.4))
      let cappedToEnemy = Math.min(scaledToEnemy, Math.round(eMon.maxHp * 0.4))

      // 敌方传说宝可梦的强制机制
      const eSlug = (eMon.spriteId ?? eMon.species ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
      if (eSlug.startsWith('giratina') && cappedToEnemy > 0) {
        const cap = Math.max(1, Math.round(eMon.maxHp * 0.03))
        if (cappedToEnemy > cap) {
          cappedToEnemy = cap
          pushFeed('system', `反物质屏障保护了${eMon.name}，挡下了几乎全部攻击，只损失${cap} HP。`)
        }
      }
      if (eSlug.startsWith('arceus') && cappedToEnemy > 0) {
        const cap = Math.max(1, Math.round(eMon.maxHp * 0.05))
        if (cappedToEnemy > cap) {
          cappedToEnemy = cap
          pushFeed('system', `创世神的躯体几乎免疫攻击，只损失${cap} HP。`)
        }
      }

      const playerHpAfter = Math.max(0, activeP.hp - cappedToPlayer)
      let enemyHpAfter = Math.max(0, eMon.hp - cappedToEnemy)
      let legendNote = null

      if (enemyHpAfter <= 0 && eSlug.startsWith('hooh') && !legendFlagsRef.current.hoohRebirth) {
        legendFlagsRef.current.hoohRebirth = true
        enemyHpAfter = eMon.maxHp
        legendNote = `${eMon.name}倒下了……随即在彩虹色的火焰中重生！神圣之火令 HP 恢复至 100%！（每场仅一次）`
      } else if (enemyHpAfter > 0 && cappedToEnemy > 0 && eSlug.startsWith('dialga')) {
        enemyHpAfter = eMon.maxHp
        legendNote = `${eMon.name}一声怒吼，周围的时间开始倒流，伤口瞬间愈合，HP 恢复至 100%。必须一击将它击倒！`
      }

      setPMon((m) => (m ? { ...m, hp: playerHpAfter } : m))
      setEMon((m) => (m ? { ...m, hp: enemyHpAfter } : m))
      runFxSequence(cappedToEnemy, cappedToPlayer)

      if (cappedToPlayer > 0 || cappedToEnemy > 0) {
        pushFeed('system', `本次伤害：${eMon.name} -${cappedToEnemy} HP · ${activeP.name} -${cappedToPlayer} HP`)
      }
      if (legendNote) pushFeed('system', legendNote)

      if (enemyHpAfter <= 0 && playerHpAfter > 0) {
        pushFeed('system', `${eMon.name}倒下了！你赢了！`)
        setFinished('win')
      } else if (playerHpAfter <= 0) {
        pushFeed('system', `${activeP.name}倒下了……你输了。`)
        setFinished('lose')
      } else {
        const catchMatch = raw.match(/\[\[\s*CATCH\s+result\s*=\s*(caught|escaped)\s*\]\]/i)
        if (catchMatch && catchMatch[1].toLowerCase() === 'caught') {
          pushFeed('system', `摇啊摇……咔嗒！成功捕获${eMon.name}！（测试版不会加入实际队伍）`)
          setFinished('caught')
        } else if (catchMatch) {
          pushFeed('system', `${eMon.name}挣脱了精灵球！捕获失败。`)
        }
        const endMatch = raw.match(END_TAG_REGEX)
        if (endMatch) {
          const r = endMatch[1].toLowerCase()
          if (r === 'calm') pushFeed('system', `${eMon.name}平静下来了，对战和平结束。`)
          if (r === 'join') pushFeed('system', `${eMon.name}被你说服，想跟你一起走！（测试版不会加入实际队伍）`)
          if (r === 'flee') pushFeed('system', `${eMon.name}受惊逃走了！`)
          setFinished(r)
        }
      }
    } catch (err) {
      setError(err.message)
      setCountdown(idleSeconds)
    } finally {
      setLoading(false)
      busyRef.current = false
    }
  }

  useEffect(() => {
    if (countdown === null || finished || loading || paused) return
    if (countdown <= 0) {
      sendAction('', { isIdlePenalty: true })
      return
    }
    const t = setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [countdown, finished, loading, paused])

  // 替换时保留原宝可梦的 HP，移入后备席。换人本身也是交给裁判的一次行动，对手可以趁机攻击。
  function performSwitch(newMon) {
    if (!newMon || loading || finished) return
    const old = pMon
    setBench([...bench.filter((b) => b !== newMon), old])
    setPMon(newMon)
    setSwitchOpen(false)
    sendAction(`（回来吧，${old.name}！${newMon.name}，上场吧！）`, { pOverride: newMon })
  }

  function switchInNew() {
    if (!benchSpecies) return
    const total = 1 + bench.length
    if (total >= 4) return
    const m = buildMonSmart(benchSpecies, benchLevel, movesDb, eMon?.types)
    m.movePool = getMovePool(benchSpecies, movesDb)
    performSwitch(m)
    setBenchSpecies(null)
  }

  // 投球捕获会消耗背包中实际持有的球，可从商店或测试商店购买。
  const balls = inventory.filter((it) => ['pokeball', 'greatball', 'ultraball'].includes(it.id))
  function throwBall(ball) {
    if (loading || finished) return
    setInventory(
      inventory.map((it) => (it.id === ball.id ? { ...it, qty: it.qty - 1 } : it)).filter((it) => it.qty > 0),
    )
    pushFeed('player', `（投出${ball.name}！）`)
    sendAction('', { catchBall: ball })
  }

  function handleSend() {
    const text = input.trim()
    if (!text || loading || finished) return
    setInput('')
    sendAction(text)
  }

  function handleKeyDown(e) {
    if (e.nativeEvent?.isComposing) return
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
    if (e.key === 'Tab' && suggestions.length > 0) {
      e.preventDefault()
      applySuggestion(getMoveDisplayName(suggestions[0]))
    }
  }

  // 攻击时向对手冲刺双方距离的 55% 再返回，通过 left 和 top 的 CSS 过渡实现平滑移动。
  const renderPPos = fx?.phase === 'playerAtk' && fx.dash ? lerp(pPos, ePos, 0.55) : pPos
  const renderEPos = fx?.phase === 'enemyAtk' && fx.dash ? lerp(ePos, pPos, 0.55) : ePos
  const tint = envTint(env)

  return (
    <div className="panel">
      <h2 className="page-title">动画对战测试</h2>
      <p className="page-subtitle">
        输入文字实时指挥宝可梦按坐标移动，使用完整招式池（不限 4 招），连招伤害可以叠加，招式还能改变场地。犹豫太久就会挨打。测试版暂未接入正式剧情。
      </p>

      <div className="status-pill" style={{ marginBottom: 12, display: 'inline-block' }}>
        裁判使用的接口： {animeApiConfig?.model ? `独立 API (${animeApiConfig.model})` : '主 API（可在设置中单独配置动画对战 API）'}
      </div>

      {!started || finished ? (
        <div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <SidePicker
              label="我方"
              species={playerSpecies}
              onChangeSpecies={setPlayerSpecies}
              level={playerLevel}
              onChangeLevel={setPlayerLevel}
              pokedexSpecies={pokedexSpecies}
            />
            <SidePicker
              label="敌方"
              species={enemySpecies}
              onChangeSpecies={setEnemySpecies}
              level={enemyLevel}
              onChangeLevel={setEnemyLevel}
              pokedexSpecies={pokedexSpecies}
            />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 12 }}>
            <div className="field">
              <label style={{ fontSize: 11.5 }}>解说显示速度： {cps} 字/秒</label>
              <input type="range" min="10" max="120" value={cps} onChange={(e) => setCps(Number(e.target.value))} />
            </div>
            <div className="field">
              <label style={{ fontSize: 11.5 }}>行动时限： {idleSeconds} 秒</label>
              <input type="range" min="10" max="60" value={idleSeconds} onChange={(e) => setIdleSeconds(Number(e.target.value))} />
            </div>
          </div>
          <div className="field" style={{ marginBottom: 12 }}>
            <label style={{ fontSize: 11.5 }}>对战场地</label>
            <select value={terrainMode} onChange={(e) => setTerrainMode(e.target.value)}>
              <option value="auto">跟随地图位置（默认，与正式游戏一致）</option>
              {TERRAIN_PRESETS.map((t) => (
                <option key={t.id} value={t.id}>预设 {t.name}</option>
              ))}
              <option value="custom">✍ 自行输入描述（测试 AI 根据正文生成地形）</option>
            </select>
            {terrainMode === 'custom' && (
              <textarea
                value={customEnv}
                onChange={(e) => setCustomEnv(e.target.value)}
                placeholder='自由描述地形，例如“酸雨中的钟楼顶，玻璃地板已开裂，脚下是五十层楼高的深渊。”'
                style={{ width: '100%', minHeight: 52, marginTop: 6 }}
              />
            )}
          </div>
          <button className="btn btn--primary" onClick={startBattle} disabled={!playerSpecies || !enemySpecies || (terrainMode === 'custom' && !customEnv.trim())}>
            {finished ? '再来一场' : '开始动画对战'}
          </button>
          {finished && (
            <span className={`status-pill ${finished === 'lose' ? 'status-pill--error' : 'status-pill--ok'}`} style={{ marginLeft: 10 }}>
              上场对战结果： {({ win: '胜利', lose: '失败', calm: '和解', join: '说服成功', flee: '对方逃走', caught: '捕获成功' })[finished] ?? finished}
            </span>
          )}
        </div>
      ) : null}

      {started && (
        <div style={{ marginTop: 16 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 16,
              flexWrap: 'wrap',
              border: '1px solid var(--line)',
              borderRadius: '8px 8px 0 0',
              padding: '10px 12px',
              background: 'var(--bg-panel)',
            }}
          >
            <SideCard mon={pMon} side="player" />
            <SideCard mon={eMon} side="enemy" />
          </div>

          {/* 按百分比坐标放置宝可梦，移动时平滑过渡。 */}
          <div
            style={{
              position: 'relative',
              height: 240,
              border: '1px solid var(--line)',
              borderTop: 'none',
              borderRadius: '0 0 8px 8px',
              background: 'linear-gradient(180deg, #12181f 0%, #17202a 55%, #1b2733 100%)',
              overflow: 'hidden',
            }}
          >
            {tint && <div style={{ position: 'absolute', inset: 0, background: tint, pointerEvents: 'none' }} />}
            {/* 场地说明 */}
            <div
              style={{
                position: 'absolute',
                left: 8,
                bottom: 6,
                right: 8,
                fontSize: 10,
                color: 'var(--text-dim)',
                fontFamily: 'var(--font-mono)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                zIndex: 3,
              }}
              title={env}
            >
              ⛰ {arenaName} · {env}
            </div>

            {/* 敌方 */}
            <div
              className={fx?.phase === 'playerAtk' && !fx.dash && fx.dmgE > 0 ? 'anim-hurt' : undefined}
              style={{
                position: 'absolute',
                left: `${renderEPos.x}%`,
                top: `${renderEPos.y}%`,
                transform: 'translate(-50%, -50%)',
                transition: 'left 0.4s ease-in-out, top 0.4s ease-in-out',
                zIndex: 2,
              }}
            >
              <MonAvatar mon={eMon} side="enemy" />
              {fx?.phase === 'playerAtk' && fx.dmgE > 0 && (
                <React.Fragment key={fx.key}>
                  <div className="anim-impact" style={{ position: 'absolute', inset: '18%', pointerEvents: 'none' }} />
                  <span className="anim-dmg" style={{ position: 'absolute', top: -8, right: -10, fontSize: 17 }}>
                    -{fx.dmgE}
                  </span>
                </React.Fragment>
              )}
            </div>

            {/* 我方 */}
            <div
              className={fx?.phase === 'enemyAtk' && !fx.dash && fx.dmgP > 0 ? 'anim-hurt' : undefined}
              style={{
                position: 'absolute',
                left: `${renderPPos.x}%`,
                top: `${renderPPos.y}%`,
                transform: 'translate(-50%, -50%)',
                transition: 'left 0.4s ease-in-out, top 0.4s ease-in-out',
                zIndex: 2,
              }}
            >
              <MonAvatar mon={pMon} side="player" />
              {fx?.phase === 'enemyAtk' && fx.dmgP > 0 && (
                <React.Fragment key={fx.key}>
                  <div className="anim-impact" style={{ position: 'absolute', inset: '18%', pointerEvents: 'none' }} />
                  <span className="anim-dmg" style={{ position: 'absolute', top: -8, left: -10, fontSize: 17 }}>
                    -{fx.dmgP}
                  </span>
                </React.Fragment>
              )}
            </div>
          </div>

          <div
            ref={scrollRef}
            style={{ maxHeight: 260, overflowY: 'auto', margin: '12px 0', display: 'flex', flexDirection: 'column', gap: 8, paddingRight: 4 }}
          >
            {feed.map((item) => {
              if (item.who === 'system') {
                return (
                  <div key={item.id} style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--amber)' }}>
                    ⚡ {item.text}
                  </div>
                )
              }
              if (item.who === 'player') {
                return (
                  <p key={item.id} className="story-text story-text--player" style={{ margin: 0 }}>
                    » {item.text}
                  </p>
                )
              }
              const isLatestNarration = item.id === lastNarratorId
              return (
                <p key={item.id} className="story-text" style={{ margin: 0 }}>
                  {item.typed ? (
                    <TypewriterText text={item.text} cps={cps} onDone={isLatestNarration ? () => setCountdown((c) => c ?? idleSeconds) : undefined} />
                  ) : (
                    item.text
                  )}
                </p>
              )
            })}
            {loading && (
              <p style={{ color: 'var(--text-dim)', fontSize: 12, fontStyle: 'italic', margin: 0 }}>
                裁判正在观察战况……
              </p>
            )}
          </div>

          {error && (
            <div className="status-pill status-pill--error" style={{ marginBottom: 10 }}>
              {error}
            </div>
          )}

          {!finished && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6, gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 11, color: paused ? 'var(--amber)' : 'var(--text-dim)' }}>
                  {paused
                    ? '⏸ 已暂停，可以慢慢思考。'
                    : countdown !== null
                      ? `对手主动进攻倒计时：${countdown} 秒`
                      : loading
                        ? '计时已暂停（正在结算交锋）……'
                        : '计时已暂停（正在解说）……'}
                </span>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    className="btn"
                    style={{ fontSize: 11, padding: '3px 10px', borderColor: paused ? 'var(--amber)' : undefined }}
                    onClick={() => setPaused((v) => !v)}
                    disabled={loading}
                  >
                    {paused ? '▶ 继续' : '⏸ 暂停'}
                  </button>
                  <button className="btn" style={{ fontSize: 11, padding: '3px 10px' }} onClick={() => setSwitchOpen((v) => !v)} disabled={loading}>
                    🔄 替换宝可梦
                  </button>
                  {balls.map((b) => (
                    <button key={b.id} className="btn" style={{ fontSize: 11, padding: '3px 10px' }} onClick={() => throwBall(b)} disabled={loading} title="投球捕获（会消耗背包中的精灵球）">
                      🎯 {b.name} x{b.qty}
                    </button>
                  ))}
                  {balls.length === 0 && (
                    <span style={{ fontSize: 10, color: 'var(--text-dim)', alignSelf: 'center' }}>（没有精灵球，可在测试商店购买）</span>
                  )}
                  <button className="btn" style={{ fontSize: 11, padding: '3px 10px' }} onClick={() => { setFinished('lose'); pushFeed('system', '你放弃了对战。') }}>
                    放弃对战
                  </button>
                </div>
              </div>

              {switchOpen && (
                <div style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 10, marginBottom: 8 }}>
                  <div style={{ fontSize: 11.5, fontWeight: 700, marginBottom: 6 }}>
                    替换宝可梦（每场最多 4 只，换人时对手可能趁机攻击）
                  </div>
                  {bench.length > 0 && (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
                      {bench.map((m, i) => (
                        <button key={i} className="btn" style={{ fontSize: 11 }} onClick={() => performSwitch(m)} disabled={m.hp <= 0}>
                          {m.name} Lv{m.level} ({m.hp}/{m.maxHp}){m.hp <= 0 ? '— 已倒下' : ''}
                        </button>
                      ))}
                    </div>
                  )}
                  {1 + bench.length < 4 ? (
                    <div>
                      <SidePicker
                        label="派出新的宝可梦"
                        species={benchSpecies}
                        onChangeSpecies={setBenchSpecies}
                        level={benchLevel}
                        onChangeLevel={setBenchLevel}
                        pokedexSpecies={pokedexSpecies}
                      />
                      <button className="btn btn--primary" style={{ fontSize: 11 }} onClick={switchInNew} disabled={!benchSpecies}>
                        上场！
                      </button>
                    </div>
                  ) : (
                    <div style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>本场已有 4 只宝可梦。</div>
                  )}
                </div>
              )}

              {/* 从招式池自动补全，Tab 选第一项。 */}
              {suggestions.length > 0 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                  {suggestions.map((mv) => (
                    <button
                      key={mv.name}
                      className="btn"
                      style={{ fontSize: 11, padding: '2px 10px', borderColor: 'var(--mint)' }}
                      onClick={() => applySuggestion(getMoveDisplayName(mv))}
                    >
                      {getMoveDisplayName(mv)} <span style={{ opacity: 0.6 }}>({TYPE_LABELS[mv.type] ?? mv.type}{mv.power > 0 ? ` ${mv.power}` : ''})</span>
                    </button>
                  ))}
                  <span style={{ fontSize: 10, color: 'var(--text-dim)', alignSelf: 'center' }}>按 Tab 选择第一条建议</span>
                </div>
              )}

              {/* 绿色或红色标签表示指令中的招式是否在池中。 */}
              {mentionedMoves.length > 0 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                  {mentionedMoves.map((f) => (
                    <span
                      key={f.name}
                      title={f.inPool ? `${pMon.name}可以学会此招` : `${pMon.name}无法学会此招，使用时会失败`}
                      style={{
                        fontSize: 10.5,
                        fontFamily: 'var(--font-mono)',
                        padding: '2px 9px',
                        borderRadius: 999,
                        border: `1px solid ${f.inPool ? 'var(--mint)' : '#d94f4f'}`,
                        color: f.inPool ? 'var(--mint)' : '#d94f4f',
                      }}
                    >
                      {f.inPool ? '✓' : '✗'} {f.name}
                    </span>
                  ))}
                </div>
              )}

              <div style={{ display: 'flex', gap: 10 }}>
                <textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={`指挥${pMon.name}移动、连招、利用环境，或试着说服对手！例如“绕到它身后，用${pMon.movePool?.[0] ? getMoveDisplayName(pMon.movePool[0]) : '招式'}连续打它的翅膀三次！”`}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    maxHeight: 100,
                    background: 'var(--bg-deep)',
                    border: '1px solid var(--line)',
                    borderRadius: 8,
                    color: 'var(--text-hi)',
                    padding: '10px 12px',
                    fontFamily: 'var(--font-body)',
                    fontSize: 13.5,
                  }}
                />
                <button className="btn btn--primary" onClick={handleSend} disabled={loading || !input.trim()}>
                  下达指令
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
