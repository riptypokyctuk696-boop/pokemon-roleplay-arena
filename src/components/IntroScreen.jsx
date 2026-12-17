import { calendarLabel } from '../i18n/calendar.js'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { chatCompletion } from '../services/aiClient.js'
import { generateActionChoices } from '../services/actionChoiceGenerator.js'
import { createSemanticSession, semanticCandidates } from '../services/semanticStateEngine.js'
import { buildMainApiMessages } from '../utils/buildMainMessages.js'
import { resolveStoryLanguage } from '../i18n/storyLanguage.js'
import { GENRES, buildToneNote } from '../data/storyTones.js'
import { GAME_MODES, legendaryAccess, normalizeGameMode, sanitizeTraitsForMode } from '../data/gameModes.js'
import { ensurePokemonIdentity } from '../data/persistentIdentity.js'
import { buildWildMon, normalizeAcquiredMon, recomputeMonStats, describeNature, NATURES, getMovePoolDetailed, moveId } from '../data/pokemonSpecies.js'
import { buildCustomSpeciesEntry, resolveSpeciesEntryFlexible } from '../data/customPokemon.js'
import { applyWorldDirectives, DEFAULT_WORLD_PROGRESS } from '../data/worldProgress.js'
import { proseHasCompletedPokemonAcquisition, proseSupportsSemanticPokemonAcquisition, validateStateAgainstProse } from '../utils/stateEvidence.js'
import { gateSemanticOwnership } from '../utils/semanticOwnershipGate.js'
import { DEFAULT_POKEMON_LIFE } from '../data/pokemonLife.js'
import { DEFAULT_TRADE_STATE } from '../data/trading.js'
import { PERSONALITY_TRAITS, SUPERPOWERS, buildCharacterTraitsNote } from '../data/characterTraits.js'
import { applyPerksToMon, describeCustomMechanicEffects, syncTraitGrantedItems } from '../data/playerPerks.js'
import { loadCharacterPresets, saveCharacterPreset, deleteCharacterPreset } from '../utils/characterPresets.js'
import AvatarPicker from './AvatarPicker.jsx'
import MonAvatar from './MonAvatar.jsx'
import { cleanAiOutput, extractStateTags } from '../utils/outputCleanup.js'
import { actionChoicesMatchLanguage, extractActionChoices } from '../utils/actionChoices.js'
import { REGIONS, getRegion, getArea } from '../data/regions.js'
import { applyStoryState, parseStoryStateTags } from '../utils/storyStateProtocol.js'
import { clearMemory, rememberExchange } from '../utils/storyMemory.js'
import { archiveExchange, clearArchive } from '../utils/storyArchive.js'
import { addFact, clearNotebook, upsertNpc } from '../utils/storyNotebook.js'
import { clearSummary } from '../utils/storySummary.js'
import { resetDirectorState } from '../data/storyDirector.js'
import { IDENTITIES_V2, buildIdentityContext, getIdentityV2, startingMoneyForIdentity } from '../data/identities.js'
import { OPENINGS } from '../data/openings.js'
import { getSeason } from '../data/weather.js'
import { SHOP_ITEMS, resolveItemByName, createCustomItemDescriptor, resolveInventoryItemByName } from '../data/shopItems.js'
import { HELD_ITEMS, normalizeHeldItem } from '../data/pokemonHeldItems.js'
import { normalizeAbilityOptions } from '../data/pokemonAbilities.js'
import { ALL_TYPES, TYPE_LABELS } from '../data/pokemonTypes.js'
import { generateLootItems } from '../data/shopGenerator.js'
import PokeballSpinner from './PokeballSpinner.jsx'
import RetroBattleIntro from './RetroBattleIntro.jsx'
import LanguageSwitcher from './LanguageSwitcher.jsx'
import { musicManager } from '../utils/musicManager.js'
import { applyDynamicStateUpdates } from '../data/dynamicState.js'
import { saveSandboxBootstrap } from '../utils/sandboxBootstrap.js'
import { loadZhPokemonSpeciesNames, getCachedZhPokemonSpeciesNames } from '../utils/pokemonNameTranslations.js'
import { filterAndSortSandboxItems, groupSandboxItemsByInitial, localizedPokemonNameForEntry, resolveSandboxPokemonEntry, searchSandboxPokemon } from '../utils/sandboxSearch.js'
import { estimateStateChangeLoad } from '../utils/stateScanPlan.js'

// 第 34 版，角色创建向导 v3
// 采用多页向导，包含进度条、身份分类、地区简介、开场说明和角色总结。
// 现实和动画模式默认空手开局。沙盒模式允许预先配置宝可梦、等级、资金、道具和能力，随后采用动画模式规则。

const GENDERS = ['男性', '女性', '其他 / 不透露']
const TITLE_INTRO_SESSION_KEY = 'trainer-arena-title-seen-v1'
const SANDBOX_STAT_KEYS = ['hp', 'atk', 'def', 'spa', 'spd', 'spe']
const SANDBOX_STAT_LABELS = { hp: 'HP', atk: '攻击', def: '防御', spa: '特攻', spd: '特防', spe: '速度' }
const SANDBOX_DEFAULT_IVS = { hp: '31', atk: '31', def: '31', spa: '31', spd: '31', spe: '31' }
const SANDBOX_DEFAULT_EVS = { hp: '0', atk: '0', def: '0', spa: '0', spd: '0', spe: '0' }

function pokemonId(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

function sandboxFormFamily(entry, pokedex = []) {
  if (!entry) return []
  const bySameDex = Number.isFinite(entry.num)
    ? pokedex.filter((candidate) => Number(candidate.num) === Number(entry.num))
    : []
  const rootId = pokemonId(entry.baseSpeciesId ?? entry.species ?? entry.name)
  const byRoot = pokedex.filter((candidate) => {
    const candidateRoot = pokemonId(candidate.baseSpeciesId ?? candidate.species ?? candidate.name)
    return candidateRoot === rootId || pokemonId(candidate.species) === rootId
  })
  const source = bySameDex.length ? bySameDex : byRoot
  const seen = new Set()
  return source
    .filter((candidate) => {
      const key = candidate.species ?? candidate.name
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .sort((a, b) => Number(Boolean(a.forme)) - Number(Boolean(b.forme)) || String(a.name).localeCompare(String(b.name)))
}

function sandboxGenderOptions(entry) {
  if (!entry) return [{ value: 'auto', label: '按原作自动' }]
  const fixed = String(entry.gender ?? '').toUpperCase()
  if (fixed === 'N') return [{ value: 'unknown', label: '◇ 无性别' }]
  if (fixed === 'M') return [{ value: 'male', label: '♂ 雄性' }]
  if (fixed === 'F') return [{ value: 'female', label: '♀ 雌性' }]
  const male = Number(entry.genderRatio?.M)
  const female = Number(entry.genderRatio?.F)
  const options = [{ value: 'auto', label: '🎲 按原作比例自动' }]
  if (!Number.isFinite(male) || male > 0) options.push({ value: 'male', label: '♂ 雄性' })
  if (!Number.isFinite(female) || female > 0) options.push({ value: 'female', label: '♀ 雌性' })
  return options
}

function clampSandboxStats(raw, maxValue, fallback = 0) {
  return Object.fromEntries(SANDBOX_STAT_KEYS.map((key) => {
    const value = Math.floor(Number(raw?.[key]))
    return [key, Math.max(0, Math.min(maxValue, Number.isFinite(value) ? value : fallback))]
  }))
}

function starterGenderLabel(value) {
  if (value === 'male') return '♂ 雄性'
  if (value === 'female') return '♀ 雌性'
  if (value === 'unknown') return '◇ 无性别'
  return '🎲 自动'
}

const SANDBOX_MOVE_METHOD_LABELS = {
  L: '升级',
  M: '招式学习器 / 记录',
  T: '招式教学',
  E: '蛋招式',
  S: '特殊来源 / 活动',
  D: '特殊来源',
  V: '虚拟主机',
  R: '回忆招式 / 特殊来源',
}

function sandboxMoveSourceLabel(sources = []) {
  const labels = []
  for (const source of sources) {
    let label = SANDBOX_MOVE_METHOD_LABELS[source?.method] ?? `来源 ${source?.method ?? '?'}`
    if (source?.method === 'L' && Number.isFinite(Number(source?.level))) label += ` Lv.${Number(source.level)}`
    if (!labels.includes(label)) labels.push(label)
  }
  return labels.join(' · ')
}

function sandboxMoveWithPp(move) {
  const maxPp = Math.max(1, Number(move?.maxPp ?? move?.pp) || 35)
  return { ...move, maxPp, currentPp: maxPp, starred: Boolean(move?.starred) }
}



const INTRO_STATE_ARRAY_FIELDS = [
  'rel', 'body', 'shops', 'loots', 'npcs', 'facts', 'pokemons', 'pokemonRemovals', 'levels', 'evolutions',
  'friendships', 'pokemonPatches', 'equipment', 'hunger', 'moves', 'moveDirectives', 'items',
  'badges', 'quests', 'reputations', 'wanted', 'legendaryAccess', 'collectionAwards', 'customEvents', 'dynamicUpdates',
]

function mergeIntroState(base, extra) {
  const out = {
    ...(base ?? {}),
    money: (Number(base?.money) || 0) + (Number(extra?.money) || 0),
    moneyEntries: [...(base?.moneyEntries ?? []), ...(extra?.moneyEntries ?? [])],
    dateAdvance: (Number(base?.dateAdvance) || 0) + (Number(extra?.dateAdvance) || 0),
    training: (Number(base?.training) || 0) + (Number(extra?.training) || 0),
    datePart: extra?.datePart ?? base?.datePart ?? null,
    pokecenter: extra?.pokecenter ?? base?.pokecenter ?? null,
  }
  for (const field of INTRO_STATE_ARRAY_FIELDS) out[field] = [...(base?.[field] ?? []), ...(extra?.[field] ?? [])]
  return out
}

function introMessageId(role, trainerId, index) {
  return `${role}-intro-${trainerId}-${index}`
}

function introApiKey(cfg) {
  return `${String(cfg?.baseUrl ?? '').replace(/\/+$/, '')}|${String(cfg?.model ?? '')}|${String(cfg?.apiKey ?? '')}`
}

function introSemanticApiPool(apiConfig, stateApiConfig, stateApiConfig2, outcomeApiConfig) {
  const seen = new Set()
  return [
    stateApiConfig ? { ...apiConfig, ...stateApiConfig } : null,
    stateApiConfig2 ? { ...apiConfig, ...stateApiConfig2 } : null,
    outcomeApiConfig?.escaped ? { ...apiConfig, ...outcomeApiConfig.escaped } : null,
    outcomeApiConfig?.lose ? { ...apiConfig, ...outcomeApiConfig.lose } : null,
    apiConfig,
  ].filter((cfg) => {
    if (!cfg?.baseUrl || !cfg?.model) return false
    const key = introApiKey(cfg)
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

async function extractIntroSemanticWithFailover(pool, args, storyText) {
  if (!pool.length) throw new Error('没有可用于开场语义状态提取的有效 API。')
  const expectedLoad = estimateStateChangeLoad(storyText)
  const needsPokemon = proseHasCompletedPokemonAcquisition(storyText)
  const errors = []
  let sawValidEmpty = false
  // 已检测到状态线索时，最多进行提取和审核两轮。若接口成功但事件为空，或漏掉正文中的宝可梦交付，则继续尝试其他接口及主 API。
  const extract = createSemanticSession()
  const modes = expectedLoad > 0 ? ['extractor', 'auditor'] : ['extractor']
  for (const scanMode of modes) {
    if (scanMode === 'auditor' && !sawValidEmpty) break
    for (const cfg of semanticCandidates(pool)) {
      try {
        const result = await extract(cfg, { ...args, scanMode })
        const hasAny = Number(result?.acceptedCount) > 0
        const hasPokemon = (result?.parsed?.pokemons?.length ?? 0) > 0
        if ((result.explicitNoChange && !needsPokemon) || expectedLoad === 0 || (hasAny && (!needsPokemon || hasPokemon))) return { result, config: cfg, errors, scanMode }
        sawValidEmpty = true
        errors.push(`${scanMode}:${cfg.model}: ${needsPokemon && !hasPokemon ? '缺少 pokemon_acquired 事件' : 'empty'}`)
      } catch (error) {
        errors.push(`${scanMode}:${cfg?.model ?? 'unknown'}: ${String(error?.message ?? error)}`)
      }
    }
  }
  if (sawValidEmpty) throw new Error('开场正文显示状态发生了变化，但所有语义状态提取接口都返回了空结果。')
  throw new Error(errors[errors.length - 1] || '所有开场语义状态 API 均调用失败。')
}


const STEPS = [
  { key: 'mode', label: '模式' },
  { key: 'profile', label: '档案' },
  { key: 'identity', label: '身份' },
  // 第 61 版，用性格和特殊能力设定避免主角总被描写成冷漠务实的人。
  { key: 'traits', label: '性格' },
  { key: 'sandbox', label: '沙盒' },
  { key: 'origin', label: '出身' },
  // 模式在第一步选定，这里只调整故事风格。
  { key: 'tone', label: '故事风格' },
  { key: 'opening', label: '开场' },
]

// 九个地区的原创写实简介。
const REGION_BLURBS = {
  kanto: '经典地区：平原、小镇，以及围绕金黄市发展的工业都市。这里有历史最悠久的联盟，也曾是火箭队的老地盘。',
  johto: '关都西侧的邻居：高塔寺庙、传统工艺与保留古老习俗的城市。生活节奏缓慢，传统分量很重，旧事也从未真正沉睡。',
  hoenn: '由海洋与火山构成的热带地区：岛屿、渔港，以及多变的晴雨。人们依赖自然生活——关于自然的争论也在这里最为激烈。',
  sinnoh: '围绕天冠山的北方寒冷地区：煤矿、古老神殿与圣湖。关于世界起源的神话比任何地方都更深入日常生活。',
  unova: '城市化程度最高的地区：跨海大桥、飞云市高楼、城市边缘的沙漠。来自各地的人群不断涌入——机会很多，分化也同样明显。',
  kalos: '时尚、美食与旧战争历史交织的地区。密阿雷市有多繁华耀眼，周边小镇就有多安静。',
  alola: '由四座度假岛屿组成的群岛：崇敬岛屿守护神，以诸岛巡礼取代传统道馆。旅游业养活这里——也正在改变这里。',
  galar: '老牌工业地区，竞技文化如同足球：大型场馆、狂热观众与赞助合同。赛场灯光背后，是掌控整个地区的能源集团。',
  paldea: '辽阔的半岛型地区：桌台市拥有大型学院，各地散布着传统村镇，还有人人都听过、却少有人真正了解的第零区巨大坑洞。',
}

// 按 poolKey 分组显示身份。
const POOL_GROUP_LABELS = {
  wanderer: '自由开局',
  laborer: '劳动阶层',
  clan: '家族与权贵',
  league: '竞技圈',
  street: '灰色地带',
  criminal: '灰色地带',
  police: '执法体系',
  ranger: '护林与自然',
  scholar: '学术界',
  medic: '医疗',
  media: '媒体',
  performer: '表演',
  merchant: '商业',
  breeder: '培育',
}
const GROUP_ORDER = ['自由开局', '劳动阶层', '家族与权贵', '竞技圈', '灰色地带', '执法体系', '护林与自然', '学术界', '医疗', '媒体', '表演', '商业', '培育']

function groupedIdentities() {
  const groups = new Map()
  for (const i of IDENTITIES_V2) {
    const label = POOL_GROUP_LABELS[i.poolKey] ?? '其他'
    if (!groups.has(label)) groups.set(label, [])
    groups.get(label).push(i)
  }
  return GROUP_ORDER.filter((g) => groups.has(g)).map((g) => ({ label: g, items: groups.get(g) }))
}

// 身份、地区、开场情境共用的选择卡。
function PickCard({ selected, title, desc, onClick, compact }) {
  return (
    <button
      onClick={onClick}
      style={{
        textAlign: 'left',
        border: `1px solid ${selected ? 'var(--amber)' : 'var(--line)'}`,
        background: selected ? 'rgba(232,184,74,0.08)' : 'var(--bg-deep)',
        borderRadius: 10,
        padding: compact ? '8px 10px' : '10px 12px',
        cursor: 'pointer',
        display: 'block',
        width: '100%',
        color: 'inherit',
      }}
    >
      <div style={{ fontSize: 13, fontWeight: 700, color: selected ? 'var(--amber)' : 'var(--text-hi)' }}>
        {selected ? '● ' : ''}{title}
      </div>
      {desc && <div style={{ fontSize: 11.5, color: 'var(--text-mid)', marginTop: 3, lineHeight: 1.5 }}>{desc}</div>}
    </button>
  )
}

export default function IntroScreen({ onOpenSettings }) {
  const {
    apiConfig, stateApiConfig, stateApiConfig2, outcomeApiConfig, character, stylePreset, mainPreset, assistantPrefill, uiLanguage, getMoveDisplayName,
    setPlayerName, setPlayerMon, setMessages, setGameStarted, setPcBox, setPokedexRecords,
    resetTrainerIdentity, setWorldProgress, setPokemonLife, setTradeState, setDynamicState,
    pokedexSpecies, movesDb, setPlayerLocation, setParty,
    memoryApiConfig, playerIdentity, setPlayerIdentity,
    setPlayerCharacter, storyDate, setStoryDate, worldbook,
    messages,
    storyTone, setStoryTone,
    setPlayerTraits,
    setInventory, setRelationships, setBodyStatus, setHunger, playerProfile, setPlayerProfile,
  } = useGame()
  const storyLanguage = resolveStoryLanguage(uiLanguage, mainPreset, stylePreset)
  const actionChoiceLanguage = uiLanguage || 'zh'

  const [stage, setStage] = useState('title') // 'title' | 'setup'
  const [step, setStep] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const introSeen = typeof window !== 'undefined' && window.sessionStorage.getItem(TITLE_INTRO_SESSION_KEY) === '1'
  const [showMenu, setShowMenu] = useState(introSeen)
  const [showHomage, setShowHomage] = useState(!introSeen)
  const [homageDimmed, setHomageDimmed] = useState(false)
  const [titlePhase, setTitlePhase] = useState(introSeen ? 'settled' : 'intro')
  const titleIntroHideTimerRef = useRef(null)
  const titleIntroSafetyTimerRef = useRef(null)

  const finishTitleIntro = useCallback((options = {}) => {
    const immediate = Boolean(options.immediate)
    if (showMenu && !showHomage) return
    if (typeof window !== 'undefined') {
      if (titleIntroHideTimerRef.current) window.clearTimeout(titleIntroHideTimerRef.current)
      if (titleIntroSafetyTimerRef.current) window.clearTimeout(titleIntroSafetyTimerRef.current)
    }
    setShowMenu(true)
    setHomageDimmed(true)
    setTitlePhase('reveal')
    const delay = immediate ? 150 : 260
    titleIntroHideTimerRef.current = window.setTimeout(() => {
      setShowHomage(false)
      setTitlePhase('settled')
    }, delay)
  }, [showHomage, showMenu])

  useEffect(() => {
    if (stage !== 'title') return undefined
    const seen = typeof window !== 'undefined' && window.sessionStorage.getItem(TITLE_INTRO_SESSION_KEY) === '1'
    if (seen) {
      setShowMenu(true)
      setShowHomage(false)
      setHomageDimmed(false)
      setTitlePhase('settled')
      return undefined
    }
    setShowMenu(false)
    setShowHomage(true)
    setHomageDimmed(false)
    setTitlePhase('intro')
    if (typeof window !== 'undefined') window.sessionStorage.setItem(TITLE_INTRO_SESSION_KEY, '1')
    const jingleTimer = window.setTimeout(() => musicManager.playJingle(['intro']), 120)
    titleIntroSafetyTimerRef.current = window.setTimeout(() => finishTitleIntro(), 11000)
    return () => {
      window.clearTimeout(jingleTimer)
      if (titleIntroHideTimerRef.current) window.clearTimeout(titleIntroHideTimerRef.current)
      if (titleIntroSafetyTimerRef.current) window.clearTimeout(titleIntroSafetyTimerRef.current)
    }
  }, [finishTitleIntro, stage])

  function skipTitleIntro() {
    finishTitleIntro({ immediate: true })
  }

  // 档案
  const [trainerName, setTrainerName] = useState('')
  const [gender, setGender] = useState('')
  const [age, setAge] = useState('')
  const [appearance, setAppearance] = useState('')
  // 自定义身份
  const [customName, setCustomName] = useState('')
  const [customDesc, setCustomDesc] = useState('')
  // 出身和日期
  const [originRegionKey, setOriginRegionKey] = useState('kanto')
  const [originAreaKey, setOriginAreaKey] = useState('pallet')
  const [startDay, setStartDay] = useState(storyDate.day)
  const [startMonth, setStartMonth] = useState(storyDate.month)
  const [startYear, setStartYear] = useState(storyDate.year)
  // 第 61 版，性格与特殊能力
  const [personality, setPersonality] = useState([])
  const [superpower, setSuperpower] = useState('none')
  const [customPower, setCustomPower] = useState('')
  // 玩家自行确定沙盒初始状态，不让 AI 推测数值，确保开场与状态栏一致。
  const [sandboxMoney, setSandboxMoney] = useState('100000')
  const [sandboxStarters, setSandboxStarters] = useState([])
  const [sandboxStarterSpecies, setSandboxStarterSpecies] = useState('')
  const [sandboxStarterLevel, setSandboxStarterLevel] = useState('5')
  const [sandboxStarterFormSpecies, setSandboxStarterFormSpecies] = useState('')
  const [sandboxStarterGender, setSandboxStarterGender] = useState('auto')
  const [sandboxStarterShiny, setSandboxStarterShiny] = useState(false)
  const [sandboxStarterNature, setSandboxStarterNature] = useState('auto')
  const [sandboxStarterAbilitySlot, setSandboxStarterAbilitySlot] = useState('auto')
  const [sandboxStarterTeraType, setSandboxStarterTeraType] = useState('auto')
  const [sandboxStarterSize, setSandboxStarterSize] = useState('auto')
  const [sandboxStarterFriendship, setSandboxStarterFriendship] = useState('')
  const [sandboxStarterHeldItem, setSandboxStarterHeldItem] = useState('')
  const [sandboxStarterNickname, setSandboxStarterNickname] = useState('')
  const [sandboxStarterGmaxFactor, setSandboxStarterGmaxFactor] = useState(false)
  const [sandboxStarterIvMode, setSandboxStarterIvMode] = useState('max')
  const [sandboxStarterIvs, setSandboxStarterIvs] = useState({ ...SANDBOX_DEFAULT_IVS })
  const [sandboxStarterEvMode, setSandboxStarterEvMode] = useState('zero')
  const [sandboxStarterEvs, setSandboxStarterEvs] = useState({ ...SANDBOX_DEFAULT_EVS })
  // 第 119 版，沙盒可从该种类和形态的完整合法招式表中挑选招式。
  const [sandboxStarterMoveIds, setSandboxStarterMoveIds] = useState([])
  const [sandboxMoveSearch, setSandboxMoveSearch] = useState('')
  const [sandboxZhPokemonCatalog, setSandboxZhPokemonCatalog] = useState(() => getCachedZhPokemonSpeciesNames())
  const [editingSandboxStarterIndex, setEditingSandboxStarterIndex] = useState(null)
  const [sandboxItems, setSandboxItems] = useState([])
  const [sandboxItemSearch, setSandboxItemSearch] = useState('')
  const [sandboxItemId, setSandboxItemId] = useState('pokeball')
  const [sandboxItemQty, setSandboxItemQty] = useState('1')
  const [sandboxItemInfinite, setSandboxItemInfinite] = useState(false)
  // 开场
  const [openingKey, setOpeningKey] = useState('auto')
  const [desiredOpening, setDesiredOpening] = useState('')
  // 第 61 版，已保存的角色预设
  const [presets, setPresets] = useState(() => loadCharacterPresets())
  const [presetSaveName, setPresetSaveName] = useState('')

  // 将当前所有设置整合为可保存和读取的对象。
  function collectSetup() {
    return {
      trainerName, gender, age, appearance,
      avatarUrl: playerProfile.avatarUrl || '',
      playerIdentity, customName, customDesc,
      originRegionKey, originAreaKey,
      personality, superpower, customPower,
      sandboxMoney, sandboxStarters, sandboxItems,
      storyTone,
      openingKey, desiredOpening,
    }
  }

  function applySetup(d) {
    if (!d) return
    setTrainerName(d.trainerName ?? '')
    setGender(({ Nam: '男性', 'Nữ': '女性', 'Khác / không tiết lộ': '其他 / 不透露' })[d.gender] ?? d.gender ?? '')
    setAge(d.age ?? '')
    setAppearance(d.appearance ?? '')
    if (d.avatarUrl !== undefined) setPlayerProfile((prof) => ({ ...prof, avatarUrl: d.avatarUrl }))
    if (d.playerIdentity) setPlayerIdentity(d.playerIdentity)
    setCustomName(d.customName ?? '')
    setCustomDesc(d.customDesc ?? '')
    const presetRegionKey = d.originRegionKey || originRegionKey
    if (d.originRegionKey) setOriginRegionKey(d.originRegionKey)
    setOriginAreaKey(d.originAreaKey || getRegion(presetRegionKey)?.areas?.[0]?.key || '')
    setPersonality(d.personality ?? [])
    // 旧预设可以保留故事风格，但不能覆盖首步选定的模式，以免绕过现实模式规则。
    const incomingTone = d.storyTone ? { ...d.storyTone, difficulty: storyTone.difficulty } : storyTone
    const safeTraits = sanitizeTraitsForMode({ personality: d.personality, superpower: d.superpower, customPower: d.customPower }, incomingTone)
    setSuperpower(safeTraits.superpower)
    setCustomPower(safeTraits.customPower)
    setSandboxMoney(String(d.sandboxMoney ?? '100000'))
    setSandboxStarters(Array.isArray(d.sandboxStarters) ? d.sandboxStarters : [])
    setSandboxItems(Array.isArray(d.sandboxItems) ? d.sandboxItems : [])
    if (d.storyTone) setStoryTone(incomingTone)
    setOpeningKey(d.openingKey ?? 'auto')
    setDesiredOpening(d.desiredOpening ?? '')
  }

  const configured = Boolean(apiConfig.baseUrl && apiConfig.model)
  const originRegion = getRegion(originRegionKey)
  const isCustomIdentity = playerIdentity === 'custom'
  const identity = isCustomIdentity
    ? { name: customName.trim() || '自定义身份', desc: customDesc.trim() }
    : getIdentityV2(playerIdentity)
  const sandboxMode = normalizeGameMode(storyTone) === 'sandbox'
  const activeSteps = STEPS.filter((entry) => entry.key !== 'sandbox' || sandboxMode)

  useEffect(() => {
    if (!sandboxMode) return undefined
    let alive = true
    loadZhPokemonSpeciesNames()
      .then((catalog) => {
        if (alive) setSandboxZhPokemonCatalog(catalog)
      })
      .catch(() => {})
    return () => { alive = false }
  }, [sandboxMode])

  const sandboxBaseStarterEntry = resolveSandboxPokemonEntry(pokedexSpecies, sandboxStarterSpecies, sandboxZhPokemonCatalog)
  const sandboxPokemonMatches = searchSandboxPokemon(pokedexSpecies, sandboxStarterSpecies, sandboxZhPokemonCatalog, 24)
  const sandboxSelectedZhName = localizedPokemonNameForEntry(sandboxBaseStarterEntry, sandboxZhPokemonCatalog)
  const sandboxFilteredItems = filterAndSortSandboxItems(SHOP_ITEMS, sandboxItemSearch)
  const sandboxItemGroups = groupSandboxItemsByInitial(sandboxFilteredItems)
  const sandboxStarterForms = sandboxFormFamily(sandboxBaseStarterEntry, pokedexSpecies)
  const sandboxEffectiveStarterEntry = (
    sandboxStarterFormSpecies
      ? pokedexSpecies.find((entry) => String(entry.species) === String(sandboxStarterFormSpecies))
      : null
  ) ?? sandboxBaseStarterEntry
  const sandboxStarterAbilityOptions = (() => {
    const own = normalizeAbilityOptions(sandboxEffectiveStarterEntry?.abilities)
    if (own.length) return own
    const base = sandboxEffectiveStarterEntry?.baseSpeciesId
      ? pokedexSpecies.find((entry) => pokemonId(entry.species) === pokemonId(sandboxEffectiveStarterEntry.baseSpeciesId))
      : null
    return normalizeAbilityOptions(base?.abilities)
  })()
  const sandboxStarterGenderOptions = sandboxGenderOptions(sandboxEffectiveStarterEntry)
  const sandboxStarterMovePool = sandboxEffectiveStarterEntry ? getMovePoolDetailed(sandboxEffectiveStarterEntry, movesDb) : []
  const sandboxFilteredMovePool = sandboxStarterMovePool.filter((entry) => {
    const q = sandboxMoveSearch.trim().toLowerCase()
    if (!q) return true
    return entry.move.name.toLowerCase().includes(q)
      || getMoveDisplayName(entry.move).toLowerCase().includes(q)
      || String(TYPE_LABELS[entry.move.type] ?? '').includes(q)
      || String(entry.move.type ?? '').toLowerCase().includes(q)
      || sandboxMoveSourceLabel(entry.sources).toLowerCase().includes(q)
  })
  const sandboxPreviewMon = sandboxEffectiveStarterEntry ? {
    name: sandboxEffectiveStarterEntry.name,
    species: sandboxEffectiveStarterEntry.species,
    spriteId: sandboxEffectiveStarterEntry.spriteId ?? sandboxEffectiveStarterEntry.species,
    shiny: sandboxStarterShiny,
    gender: sandboxStarterGender === 'auto' ? null : sandboxStarterGender,
  } : null

  function resetSandboxStarterDraft({ keepLevel = true } = {}) {
    setSandboxStarterSpecies('')
    setSandboxStarterFormSpecies('')
    setSandboxStarterGender('auto')
    setSandboxStarterShiny(false)
    setSandboxStarterNature('auto')
    setSandboxStarterAbilitySlot('auto')
    setSandboxStarterTeraType('auto')
    setSandboxStarterSize('auto')
    setSandboxStarterFriendship('')
    setSandboxStarterHeldItem('')
    setSandboxStarterNickname('')
    setSandboxStarterGmaxFactor(false)
    setSandboxStarterIvMode('max')
    setSandboxStarterIvs({ ...SANDBOX_DEFAULT_IVS })
    setSandboxStarterEvMode('zero')
    setSandboxStarterEvs({ ...SANDBOX_DEFAULT_EVS })
    setSandboxStarterMoveIds([])
    setSandboxMoveSearch('')
    setEditingSandboxStarterIndex(null)
    if (!keepLevel) setSandboxStarterLevel('5')
  }

  function buildSandboxStarterDraft({ quiet = false } = {}) {
    const species = sandboxEffectiveStarterEntry
    if (!species) {
      if (!quiet) setError('在已加载的图鉴中找不到该宝可梦/形态。请从建议列表中选择正确名称。')
      return null
    }
    const level = Math.max(1, Math.min(100, Math.floor(Number(sandboxStarterLevel) || 1)))
    const allowedGenders = new Set(sandboxStarterGenderOptions.map((option) => option.value))
    const gender = sandboxStarterGender === 'auto' || allowedGenders.has(sandboxStarterGender) ? sandboxStarterGender : 'auto'
    const ivs = sandboxStarterIvMode === 'random'
      ? null
      : sandboxStarterIvMode === 'max'
        ? { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 }
        : clampSandboxStats(sandboxStarterIvs, 31, 31)
    const evs = sandboxStarterEvMode === 'max'
      ? { hp: 252, atk: 252, def: 252, spa: 252, spd: 252, spe: 252 }
      : sandboxStarterEvMode === 'zero'
        ? { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
        : clampSandboxStats(sandboxStarterEvs, 252, 0)
    const friendshipNumber = sandboxStarterFriendship === ''
      ? null
      : Math.max(0, Math.min(255, Math.floor(Number(sandboxStarterFriendship) || 0)))
    return {
      species: species.name,
      speciesKey: species.species,
      level,
      gender,
      shiny: Boolean(sandboxStarterShiny),
      nature: sandboxStarterNature,
      abilitySlot: sandboxStarterAbilitySlot,
      abilityName: sandboxStarterAbilitySlot === 'auto'
        ? null
        : (sandboxStarterAbilityOptions.find((ability) => String(ability.slot) === String(sandboxStarterAbilitySlot))?.name ?? null),
      teraType: sandboxStarterTeraType,
      sizeClass: sandboxStarterSize,
      friendship: friendshipNumber,
      heldItemId: sandboxStarterHeldItem || null,
      nickname: sandboxStarterNickname.trim(),
      gmaxFactor: Boolean(sandboxStarterGmaxFactor),
      ivMode: sandboxStarterIvMode,
      ivs,
      evMode: sandboxStarterEvMode,
      evs,
      // 空列表使用默认初始招式。手动选择则保留所有选定的招式 ID，不限四个。
      moveIds: [...new Set(sandboxStarterMoveIds.map(moveId).filter(Boolean))],
    }
  }

  function effectiveSandboxStarterConfigs() {
    const current = [...sandboxStarters]
    // 第 117 版，开始游戏时也要保留构建器中已选但尚未点击“添加宝可梦”的草稿。
    if (!sandboxStarterSpecies.trim()) return current
    const draft = buildSandboxStarterDraft({ quiet: true })
    if (!draft) return current
    if (Number.isInteger(editingSandboxStarterIndex) && editingSandboxStarterIndex >= 0 && editingSandboxStarterIndex < current.length) {
      current[editingSandboxStarterIndex] = draft
      return current
    }
    return [...current, draft]
  }

  function addSandboxStarter() {
    const starter = buildSandboxStarterDraft()
    if (!starter) return
    setSandboxStarters((current) => {
      if (Number.isInteger(editingSandboxStarterIndex) && editingSandboxStarterIndex >= 0 && editingSandboxStarterIndex < current.length) {
        return current.map((entry, index) => index === editingSandboxStarterIndex ? starter : entry)
      }
      return [...current, starter]
    })
    resetSandboxStarterDraft({ keepLevel: true })
    setSandboxStarterLevel(String(starter.level))
    setError(null)
  }

  function editSandboxStarter(index) {
    const starter = sandboxStarters[index]
    if (!starter) return
    const entry = pokedexSpecies.find((candidate) => candidate.species === starter.speciesKey)
      ?? pokedexSpecies.find((candidate) => candidate.name.toLowerCase() === String(starter.species).toLowerCase())
    const base = entry?.baseSpeciesId
      ? pokedexSpecies.find((candidate) => pokemonId(candidate.species) === pokemonId(entry.baseSpeciesId))
      : entry
    setSandboxStarterSpecies(base?.name ?? entry?.name ?? starter.species ?? '')
    setSandboxStarterFormSpecies(entry?.species ?? starter.speciesKey ?? '')
    setSandboxStarterLevel(String(starter.level ?? 5))
    setSandboxStarterGender(starter.gender ?? 'auto')
    setSandboxStarterShiny(Boolean(starter.shiny))
    setSandboxStarterNature(starter.nature ?? 'auto')
    setSandboxStarterAbilitySlot(starter.abilitySlot ?? 'auto')
    setSandboxStarterTeraType(starter.teraType ?? 'auto')
    setSandboxStarterSize(starter.sizeClass ?? 'auto')
    setSandboxStarterFriendship(starter.friendship === null || starter.friendship === undefined ? '' : String(starter.friendship))
    setSandboxStarterHeldItem(starter.heldItemId ?? '')
    setSandboxStarterNickname(starter.nickname ?? '')
    setSandboxStarterGmaxFactor(Boolean(starter.gmaxFactor))
    setSandboxStarterIvMode(starter.ivMode ?? (starter.ivs ? 'custom' : 'random'))
    setSandboxStarterIvs(Object.fromEntries(SANDBOX_STAT_KEYS.map((key) => [key, String(starter.ivs?.[key] ?? 31)])))
    setSandboxStarterEvMode(starter.evMode ?? (starter.evs ? 'custom' : 'zero'))
    setSandboxStarterEvs(Object.fromEntries(SANDBOX_STAT_KEYS.map((key) => [key, String(starter.evs?.[key] ?? 0)])))
    setSandboxStarterMoveIds(Array.isArray(starter.moveIds) ? starter.moveIds.map(moveId).filter(Boolean) : [])
    setSandboxMoveSearch('')
    setEditingSandboxStarterIndex(index)
    setError(null)
  }

  function addSandboxItem() {
    const entry = SHOP_ITEMS.find((item) => item.id === sandboxItemId)
    if (!entry) return
    const qty = Math.max(1, Math.min(999999999, Math.floor(Number(sandboxItemQty) || 1)))
    setSandboxItems((current) => [...current, { id: entry.id, name: entry.name, qty, infinite: Boolean(sandboxItemInfinite) }])
    setSandboxItemQty('1')
    setSandboxItemInfinite(false)
  }

  function stepError() {
    // 点击“继续”时校验当前页。
    if (activeSteps[step]?.key === 'identity' && isCustomIdentity && !customDesc.trim()) {
      return '自定义身份至少需要填写描述，或者选择一个现成身份。'
    }
    return null
  }

  function goNext() {
    const e = stepError()
    if (e) {
      setError(e)
      return
    }
    setError(null)
    setStep((s) => Math.min(s + 1, activeSteps.length - 1))
  }

  async function handleBegin() {
    if (loading) return
    setError(null)
    if (!configured) {
      setError('尚未配置 API——请返回主界面，先点击“API 设置”。')
      return
    }
    const e = stepError()
    if (e) {
      setError(e)
      return
    }

    const finalName = trainerName.trim() || '训练家'
    const originArea = (originAreaKey ? getArea(originRegionKey, originAreaKey) : null)
      ?? originRegion?.areas?.[0]
      ?? null
    const resolvedOriginAreaKey = originArea?.key ?? ''
    setPlayerName(finalName)
    const characterSetup = {
      gender: gender || '',
      age: age || '',
      appearance: appearance.trim(),
      originRegionKey,
      originAreaKey: resolvedOriginAreaKey,
      customIdentity: isCustomIdentity ? { name: identity.name, desc: identity.desc } : null,
    }
    setPlayerCharacter(characterSetup)

    const d = Math.max(1, Math.min(31, Number(startDay) || 1))
    const m = Math.max(1, Math.min(12, Number(startMonth) || 1))
    const y = Math.max(1, Math.min(9999, Number(startYear) || 2000))
    setStoryDate({ day: d, month: m, year: y, part: 'sáng' })

    // 现实和动画模式空手开局，沙盒在生成开场前建立初始状态。
    // 第 69 版，保存性格和天赋，供后续每回合发送给 AI。
    // 第 73 版，解析同一对象中可执行的自定义规则。
    const traits = sanitizeTraitsForMode({ personality, superpower, customPower, perks: [] }, storyTone)
    setPlayerTraits(traits)
    const journeyTrainerId = resetTrainerIdentity()
    const committedSandboxStarters = sandboxMode ? effectiveSandboxStarterConfigs() : []
    const unresolvedSandboxStarters = []
    const sandboxOwned = sandboxMode ? committedSandboxStarters.flatMap((starter, index) => {
      const entry = pokedexSpecies.find((species) => String(species.species) === String(starter.speciesKey))
        ?? pokedexSpecies.find((species) => species.name.toLowerCase() === String(starter.species).toLowerCase())
      if (!entry) {
        unresolvedSandboxStarters.push(starter.species || starter.speciesKey || `starter ${index + 1}`)
        return []
      }
      const level = Math.max(1, Math.min(100, Math.floor(Number(starter.level) || 1)))
      const built = normalizeAcquiredMon(buildWildMon(entry, level, movesDb))
      const abilities = (() => {
        const own = normalizeAbilityOptions(entry.abilities)
        if (own.length) return own
        const base = entry.baseSpeciesId
          ? pokedexSpecies.find((candidate) => pokemonId(candidate.species) === pokemonId(entry.baseSpeciesId))
          : null
        return normalizeAbilityOptions(base?.abilities)
      })()
      const chosenAbility = starter.abilitySlot && starter.abilitySlot !== 'auto'
        ? abilities.find((ability) => String(ability.slot) === String(starter.abilitySlot))
        : null
      const allowedGenders = new Set(sandboxGenderOptions(entry).map((option) => option.value))
      const requestedGender = starter.gender && starter.gender !== 'auto' && allowedGenders.has(starter.gender)
        ? starter.gender
        : built.gender
      let customized = {
        ...built,
        shiny: starter.shiny === undefined ? built.shiny : Boolean(starter.shiny),
        gender: requestedGender,
        nature: starter.nature && starter.nature !== 'auto' ? starter.nature : built.nature,
        ivs: starter.ivs ? clampSandboxStats(starter.ivs, 31, 31) : built.ivs,
        evs: starter.evs ? clampSandboxStats(starter.evs, 252, 0) : built.evs,
        teraType: starter.teraType && starter.teraType !== 'auto' ? starter.teraType : built.teraType,
        sizeClass: starter.sizeClass && starter.sizeClass !== 'auto' ? starter.sizeClass : built.sizeClass,
        friendship: Number.isFinite(starter.friendship) ? Math.max(0, Math.min(255, starter.friendship)) : built.friendship,
        heldItem: starter.heldItemId ? normalizeHeldItem(starter.heldItemId) : null,
        nickname: String(starter.nickname ?? '').trim() || undefined,
        gmaxFactor: Boolean(starter.gmaxFactor),
      }
      if (chosenAbility) {
        customized = {
          ...customized,
          ability: chosenAbility.name,
          abilitySlot: chosenAbility.slot,
          abilityHidden: Boolean(chosenAbility.hidden),
        }
      }
      if (Array.isArray(starter.moveIds) && starter.moveIds.length) {
        const legalIds = new Set(getMovePoolDetailed(entry, movesDb).map((poolEntry) => moveId(poolEntry.move)))
        const selectedMoves = [...new Set(starter.moveIds.map(moveId).filter(Boolean))]
          .filter((id) => legalIds.has(id))
          .map((id) => movesDb?.allMoves?.[id])
          .filter(Boolean)
          .map(sandboxMoveWithPp)
        if (selectedMoves.length) {
          customized = {
            ...customized,
            moves: selectedMoves,
            movesetSource: 'sandbox-full-learnset-selected',
            sandboxMoveSelection: true,
          }
        }
      }
      customized = recomputeMonStats(customized)
      customized = { ...customized, hp: customized.maxHp, status: null }
      customized = applyPerksToMon(customized, traits)
      return [ensurePokemonIdentity({
        ...customized,
        acquisitionSourceId: `sandbox-${journeyTrainerId}:starter:${index}:${entry.species ?? entry.name.toLowerCase()}`,
      }, journeyTrainerId)]
    }) : []
    if (sandboxMode && unresolvedSandboxStarters.length) {
      setError(`无法生成沙盒宝可梦： ${unresolvedSandboxStarters.join(', ')}。图鉴可能尚未加载完毕，或形态 ID 已变更。请返回沙盒页面，重新选择正确的名称。`)
      return
    }
    if (sandboxMode && committedSandboxStarters.length > 0 && sandboxOwned.length !== committedSandboxStarters.length) {
      setError(`沙盒初始宝可梦未能完整保存（${sandboxOwned.length}/${committedSandboxStarters.length}）。为避免丢失所选的宝可梦，游戏已在开场前暂停。`)
      return
    }
    const openingParty = sandboxOwned.slice(0, 6)
    const openingPc = sandboxOwned.slice(6)
    if (sandboxMode) saveSandboxBootstrap({ trainerId: journeyTrainerId, party: openingParty, pc: openingPc })
    setPlayerMon(openingParty[0] ?? null)
    setParty(openingParty)
    // 沙盒可配置任意数量的初始宝可梦，前六只入队，其余存入 PC。其他模式从空队伍开始。
    setPcBox(openingPc)
    setPokedexRecords({})
    setWorldProgress({ ...DEFAULT_WORLD_PROGRESS, wanted: { ...DEFAULT_WORLD_PROGRESS.wanted } })
    setDynamicState({ version: 1, values: {} })
    setPokemonLife({ ...DEFAULT_POKEMON_LIFE })
    setTradeState({ ...DEFAULT_TRADE_STATE })
    clearMemory()
    // 编年史按训练家隔离。开始新旅程时保留其他存档中的历史记录。
    await clearArchive(journeyTrainerId)
    clearNotebook()
    clearSummary()
    resetDirectorState()
    // 第 46 版，重置上一轮持久化的资金、道具、关系、伤势和饱食度，避免带入新旅程。
    const sandboxOpeningItems = sandboxMode ? sandboxItems.reduce((items, configuredItem) => {
      const entry = SHOP_ITEMS.find((item) => item.id === configuredItem.id) ?? resolveItemByName(configuredItem.name)
      if (!entry) return items
      const qty = Math.max(1, Math.floor(Number(configuredItem.qty) || 1))
      const infinite = Boolean(configuredItem.infinite)
      const at = items.findIndex((item) => item.id === entry.id)
      if (at < 0) items.push({ ...entry, qty, infinite })
      else items[at] = {
        ...entry,
        ...items[at],
        qty: items[at].infinite || infinite ? Math.max(1, Number(items[at].qty) || 1) : (Number(items[at].qty) || 0) + qty,
        infinite: Boolean(items[at].infinite || infinite),
      }
      return items
    }, []) : []
    const openingInventory = syncTraitGrantedItems(sandboxOpeningItems, traits)
    setInventory(openingInventory)
    setRelationships([])
    setBodyStatus({ head: 0, torso: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0 })
    setHunger({ player: 100, mon: 100 })
    // 初始资金取决于身份，避免富裕家庭出身的角色也固定从 3000 开始。
    const ageNum = Number(age) || null
    const startingMoney = sandboxMode
      ? Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.floor(Number(sandboxMoney) || 0)))
      : startingMoneyForIdentity(playerIdentity, characterSetup)
    const openingProfile = { ...playerProfile, name: finalName, age: ageNum ?? playerProfile.age, money: startingMoney, identityEconomyVersion: 1 }
    setPlayerProfile((prof) => ({ ...prof, ...openingProfile }))

    if (originArea) setPlayerLocation({ regionKey: originRegionKey, areaKey: resolvedOriginAreaKey })

    const opening = OPENINGS.find((o) => o.key === openingKey) ?? null
    const directive = [
      `[系统指令，非角色台词] 请为故事撰写开场。`,
      // 第 50 版，采用玩家选择的难度和风格，取消固定写实风格。
      buildToneNote(storyTone),
      `主角（玩家）： ${finalName}${gender ? `，性别为 ${gender}` : ''}${age ? `, ${age} 岁` : ''}.`,
      appearance.trim() ? `外貌： ${appearance.trim()}.` : '',
      `身份： ${identity.name} — ${identity.desc} 让身份自然融入情境，避免一次交代所有背景。`,
      // 第 61 版，性格与特殊能力
      buildCharacterTraitsNote(traits, normalizeGameMode(storyTone)),
      originArea
        ? `固定开场地点： ${originArea.name}，所属地区为 ${originRegion?.name}。玩家已选定这个地点，开场必须发生在这里，不能替换为真新镇、关都或其他默认故乡。只有正文明确写出移动过程后，才能离开此处。`
        : `出身地区： ${originRegion?.name} （请自行选择一个符合其身份的具体地点）。`,
      `故事起始日期： ${y}年${m}月${d}日，上午，季节为 ${calendarLabel(getSeason(m))}.`,
      // 第 63 版，通常将获得首只宝可梦保留为剧情里程碑。若开场即为领取场景，则须完整介绍并给予选择机会。
      sandboxMode
        ? `沙盒模式已在叙事开始前确定初始状态。金钱=${startingMoney}，已拥有的宝可梦=${openingParty.length + openingPc.length ? [...openingParty, ...openingPc].map((mon) => `${mon.nickname ? `${mon.nickname} (${mon.name})` : mon.name} Lv${mon.level}${mon.shiny ? ' ✨' : ''}${mon.gender === 'female' ? ' ♀' : mon.gender === 'male' ? ' ♂' : mon.gender === 'unknown' ? ' ◇' : ''} [性格 ${mon.nature}，特性 ${mon.ability}，太晶属性 ${String(mon.teraType ?? 'auto').toUpperCase()}]`).join(', ') : '没有'}，道具=${openingInventory.length ? openingInventory.map((item) => `${item.name} ${item.infinite ? '∞' : `x${item.qty}`}`).join(', ') : '没有'}。这些数据已经写入存档。请勿在开场使用 MONEY/ITEM/POKEMON 重复发放。将这些财产和伙伴视为首幕开始前已有的资源，以动画风格的节奏展开故事。`
        : `玩家开局时两手空空，尚未拥有任何宝可梦。通常，获得第一只宝可梦应是意义重大的里程碑${ageNum && ageNum < 10 ? ' （角色年龄还小——也可以安排得更晚，几章后再获得）' : ''} ，应随剧情自然发生，避免开头第一句就匆忙发放。但若玩家选择的开场就是领取宝可梦（如到访研究所、拜访博士、参加宝可梦授予仪式），务必完整描写该场景，逐一介绍在场的初始宝可梦，让玩家有机会观察、互动和选择。绝不允许在尚未介绍或交付宝可梦时就催促玩家离开。实际交付时，请在正文明确写出哪只宝可梦已归玩家所有，语义状态引擎会自动同步。`,
      opening
        ? `必须遵照以下开场情境。它体现了玩家意愿，应是开场的核心： ${opening.seed}`
        : openingKey === 'custom' && desiredOpening.trim()
          ? `必须按玩家亲自撰写的以下情境开场，不得用其他场景替换："${desiredOpening.trim()}"`
          : `玩家没有指定情境，请根据其身份和出身自行创作一个日常而鲜活的开场。`,
      // 第 63 版，有预设时遵循其篇幅规则，避免额外的字数要求与预设冲突。
      mainPreset
        ? `开场篇幅必须严格遵守当前预设的要求。`
        : `写一个有深度的开场，约 400–700 字，分成多段，注重感官细节和氛围，避免草草收场。`,
      // 第 63 版，允许围绕玩家行动自由补充场景细节，避免只复述输入。
      `创作自由：玩家输入只描述主角的行动，并不限制整个剧本。主动描写围绕这些行动展开的生活细节，如忙于私事的 NPC、循着天性活动的宝可梦、声音、气味、天气、突发的小插曲或无意中听到的闲谈。无论玩家是否行动，世界都应继续运转。`,
      `直接进入故事，无需询问玩家。正文结束后，按系统协议另起行动选项区块，供应用生成按钮。请勿把选项混入正文。`,
    ].filter(Boolean).join('\n')

    setLoading(true)
    try {
      const { apiMessages, callOptions, regexScripts } = buildMainApiMessages({
        character,
        playerName: finalName,
        stylePreset,
        mainPreset,
        history: [{ role: 'user', content: directive }],
        scanText: `${directive}\n${originArea?.name ?? ''} ${originRegion?.name ?? ''}`,
        identityContext: buildIdentityContext({
          identityKey: playerIdentity,
          playerCharacter: characterSetup,
          playerName: finalName,
          playerProfile: openingProfile,
          regionName: originRegion?.name,
          areaName: originArea?.name,
        }),
        worldbook,
        toneNote: buildToneNote(storyTone),
        lastUserMessage: directive,
        uiLanguage,
        storyLanguage,
      })
      callOptions.assistantPrefill = assistantPrefill

      const reply = await chatCompletion(apiConfig, apiMessages, { ...callOptions, debugLabel: '主线剧情 · 开场', debugRole: 'main-opening' })
      let actionChoices = extractActionChoices(reply, actionChoiceLanguage)
      if (actionChoices.length && !actionChoicesMatchLanguage(actionChoices, actionChoiceLanguage)) {
        actionChoices = []
      }
      const cleaned = cleanAiOutput(reply, regexScripts)
      if (!cleaned) {
        throw new Error('AI 只返回了思考内容（CoT），还未来得及生成正文。请在 API 设置页面提高预设的“Max tokens”。')
      }
      // 旧标签仅供兼容。开场与普通回合共用语义状态引擎，可直接从自然语言更新状态。
      const rawStateTags = extractStateTags(reply).filter((tag) => !cleaned.includes(tag))
      let legacyParsed = parseStoryStateTags(cleaned + (rawStateTags.length ? '\n' + rawStateTags.join('\n') : ''))
      legacyParsed = validateStateAgainstProse(legacyParsed, cleaned, {
        playerName: finalName,
        party: openingParty,
        mode: normalizeGameMode(storyTone),
        adminMode: false,
        inventory: openingInventory,
        location: originArea ? { regionKey: originRegionKey, areaKey: resolvedOriginAreaKey } : null,
        blockPokemonAcquisition: false,
      }).parsed
      // 第 106 版起，只有语义 API 出错才依赖标签，防止旧关键词校验错误拒绝正文已交付的物品或宝可梦。
      let parsed = parseStoryStateTags('')
      let semanticSucceeded = false
      try {
        const introPool = introSemanticApiPool(apiConfig, stateApiConfig, stateApiConfig2, outcomeApiConfig)
        const semanticRun = await extractIntroSemanticWithFailover(introPool, {
          storyText: cleaned,
          userText: directive,
          stateSnapshot: {
            player: { name: finalName, trainerId: journeyTrainerId, mode: normalizeGameMode(storyTone) },
            money: startingMoney,
            inventory: openingInventory.map((item) => ({ id: item.id, name: item.name, qty: item.qty, infinite: Boolean(item.infinite) })),
            party: openingParty.map((mon) => ({ uid: mon.uid, name: mon.name, nickname: mon.nickname, species: mon.species, level: mon.level })),
            pc: openingPc.map((mon) => ({ uid: mon.uid, name: mon.name, nickname: mon.nickname, species: mon.species, level: mon.level })),
            location: originArea ? { regionKey: originRegionKey, areaKey: resolvedOriginAreaKey } : null,
          },
          appliedState: sandboxMode ? {
            money: startingMoney,
            items: openingInventory.map((item) => ({ name: item.name, qty: item.qty })),
            pokemons: [...openingParty, ...openingPc].map((mon) => ({ species: mon.species ?? mon.name, level: mon.level, nickname: mon.nickname })),
          } : null,
          mode: normalizeGameMode(storyTone),
        }, cleaned)
        parsed = mergeIntroState(parsed, semanticRun.result.parsed)
        // 第 136 版，HTTP 200 和空事件列表不一定表示成功，须确实提取到操作或原本就没有状态线索。
        semanticSucceeded = Number(semanticRun.result?.acceptedCount) > 0 || estimateStateChangeLoad(cleaned) === 0
      } catch (semanticError) {
        console.warn('[semantic-state:intro] 回退到旧版解析：', semanticError.message)
      }
      if (!semanticSucceeded) parsed = mergeIntroState(parsed, legacyParsed)
      // 采用与普通回合相同的归属校验。中文证据可通过 storyName 和 evidence 匹配标准英文名，没有正文依据时不得自动创建初始宝可梦。
      parsed = gateSemanticOwnership(parsed, cleaned, { playerName: finalName })
      const openingText = cleaned
      // 开场同样应用合法的 MONEY、REL、BODY、HUNGER、ITEM 和 LOOT 变化，使状态栏与正文一致。
      applyStoryState(parsed, { setPlayerProfile, setRelationships, setBodyStatus })
      const hungerDelta = (parsed.hunger ?? []).reduce((sum, entry) => {
        sum[entry.who === 'mon' ? 'mon' : 'player'] += Number(entry.delta) || 0
        return sum
      }, { player: 0, mon: 0 })
      if (hungerDelta.player || hungerDelta.mon) {
        setHunger((cur) => ({
          player: Math.max(0, Math.min(100, (Number(cur?.player) || 0) + hungerDelta.player)),
          mon: Math.max(0, Math.min(100, (Number(cur?.mon) || 0) + hungerDelta.mon)),
        }))
      }
      let resolvedOpeningInventory = openingInventory.map((item) => ({ ...item }))
      const mergeOpeningItem = (entry, qty, lootSourceId = '') => {
        if (!entry || !Number.isFinite(Number(qty)) || Number(qty) === 0) return
        const index = resolvedOpeningInventory.findIndex((item) => item.id === entry.id)
        if (Number(qty) > 0) {
          if (index < 0) {
            resolvedOpeningInventory.push({
              ...entry,
              qty: Number(qty),
              ...(lootSourceId ? { lootSourceIds: [lootSourceId] } : {}),
            })
          } else {
            const current = resolvedOpeningInventory[index]
            resolvedOpeningInventory[index] = {
              ...entry,
              ...current,
              qty: current.infinite ? current.qty : (Number(current.qty) || 0) + Number(qty),
              ...(lootSourceId ? { lootSourceIds: [...new Set([...(current.lootSourceIds ?? []), lootSourceId])] } : {}),
            }
          }
          return
        }
        if (index < 0 || resolvedOpeningInventory[index].infinite) return
        const left = Math.max(0, (Number(resolvedOpeningInventory[index].qty) || 0) + Number(qty))
        if (left > 0) resolvedOpeningInventory[index] = { ...resolvedOpeningInventory[index], qty: left }
        else resolvedOpeningInventory.splice(index, 1)
      }
      for (const item of parsed.items ?? []) {
        const entry = resolveInventoryItemByName(item.name, resolvedOpeningInventory)
          ?? resolveItemByName(item.name)
          ?? (Number(item.qty) > 0 ? createCustomItemDescriptor(item.name, item) : null)
        mergeOpeningItem(entry, item.qty)
      }
      for (const [lootIndex, loot] of (parsed.loots ?? []).entries()) {
        const lootSourceId = `intro-${journeyTrainerId}:loot:${lootIndex}`
        for (const item of generateLootItems(loot, lootSourceId)) mergeOpeningItem(item, item.qty, lootSourceId)
      }
      resolvedOpeningInventory = syncTraitGrantedItems(resolvedOpeningInventory, traits)
      setInventory(resolvedOpeningInventory)
      const openingWorldProgress = applyWorldDirectives(DEFAULT_WORLD_PROGRESS, parsed, {
        mode: storyTone, turn: 2, date: { day: d, month: m, year: y, part: 'sáng' },
      })
      setWorldProgress(openingWorldProgress)
      if ((parsed.dynamicUpdates?.length ?? 0) > 0) {
        const dynamicResult = applyDynamicStateUpdates({ version: 1, values: {} }, parsed.dynamicUpdates, { turn: 2, sourceMessageId: `intro-${journeyTrainerId}` })
        setDynamicState(dynamicResult.state)
      }
      for (const npc of parsed.npcs ?? []) upsertNpc(npc.name, npc.fields, 2)
      for (const fact of parsed.facts ?? []) addFact(fact.key, fact.text, 2)
      // 仅当主回复遗漏选项或预设正则删除选项时，再发起一次短请求，补上符合开场剧情的行动按钮。
      if (!actionChoices.length && !openingText.includes('[[BATTLE]]')) {
        try {
          actionChoices = await generateActionChoices(apiConfig, {
            recentContext: directive,
            storyText: openingText,
            userText: '开始故事',
            playerName: finalName,
            language: actionChoiceLanguage,
          })
        } catch (choiceErr) {
          console.warn('[action-choices:intro] 已跳过：', choiceErr.message)
        }
      }
      setMessages([
        { id: introMessageId('user', journeyTrainerId, 0), role: 'user', hidden: true, resultLabel: '开始故事', content: directive },
        { id: introMessageId('assistant', journeyTrainerId, 1), role: 'assistant', content: openingText, actionChoices },
      ])
      // 正文交付的合法宝可梦仍可加入。沙盒队伍已满六只时，额外个体必须转入 PC。
      const resolvedOpeningParty = [...openingParty]
      const resolvedOpeningPc = [...openingPc]
      for (const [pokemonIndex, pk] of (parsed.pokemons ?? []).entries()) {
        const canonEvent = Boolean(pk.semantic || pk.canon)
        let entry = resolveSpeciesEntryFlexible(pokedexSpecies, pk.species)
        if (!entry && canonEvent) {
          entry = buildCustomSpeciesEntry(pk.species, {
            ...(pk.details ?? {}),
            types: pk.types ?? pk.details?.types,
            baseStats: pk.baseStats ?? pk.details?.baseStats,
            ability: pk.ability ?? pk.details?.ability,
            friendship: pk.friendship,
            gender: pk.gender,
            description: pk.description ?? pk.details?.description,
          })
        }
        if (!entry) continue
        const access = canonEvent ? { allowed: true } : legendaryAccess(entry, openingWorldProgress, storyTone)
        if (access.allowed) {
          const { buildMonSmart } = await import('../data/pokemonSpecies.js')
          // 模式只能在写作前引导生成。正文确认归属后，保留等级和传说属性。
          const buildOwnedMon = normalizeGameMode(storyTone) === 'realistic' && !canonEvent ? buildMonSmart : buildWildMon
          let acquired = normalizeAcquiredMon({
            ...buildOwnedMon(entry, pk.level, movesDb),
            ...(pk.gender ? { gender: pk.gender, genderSource: canonEvent ? 'semantic' : 'story' } : {}),
            ...(pk.shiny !== undefined ? { shiny: Boolean(pk.shiny) } : {}),
            ...(pk.nature ? { nature: pk.nature } : {}),
            ...(pk.ability ? { ability: pk.ability } : {}),
            ...(pk.teraType ? { teraType: String(pk.teraType).toLowerCase() } : {}),
            ...(pk.nickname ? { nickname: pk.nickname } : {}),
            ...(pk.form ? { forme: pk.form } : {}),
            ...(Number.isFinite(Number(pk.friendship)) ? { friendship: Math.max(0, Math.min(255, Number(pk.friendship))) } : {}),
          })
          acquired = recomputeMonStats(acquired)
          const mon = ensurePokemonIdentity({
            ...applyPerksToMon(acquired, traits),
            acquisitionSourceId: `intro-${journeyTrainerId}:pokemon:${String(pk.species).toLowerCase()}:${pokemonIndex}`,
          }, journeyTrainerId)
          if (resolvedOpeningParty.length < 6) resolvedOpeningParty.push(mon)
          else resolvedOpeningPc.push(mon)
        } else {
          console.warn(`[intro] 旧版校验拦截 ${entry.name}: ${access.reason}`)
        }
      }
      setParty(resolvedOpeningParty)
      setPcBox(resolvedOpeningPc)
      setPlayerMon(resolvedOpeningParty[0] ?? null)
      const embCfg = memoryApiConfig?.embedding
      archiveExchange(
        `开场： ${finalName} （${identity.name}），出身 ${originArea?.name ?? originRegion?.name}，日期 ${y}年${m}月${d}日.`,
        openingText,
        2,
        1,
        journeyTrainerId,
      ).catch((archiveErr) => console.warn('[archive] 写入开场记录失败，已跳过：', archiveErr.message))
      if (embCfg?.baseUrl && embCfg?.model) {
        rememberExchange(
          embCfg,
          `开场： ${finalName} （${identity.name}），出身 ${originArea?.name ?? originRegion?.name}，日期 ${y}年${m}月${d}日.`,
          openingText,
          2,
        ).catch((memErr) => console.warn('[memory] 写入开场记忆失败，已跳过：', memErr.message))
      }
      // 以玩家选择的地点为准，不因开场正文提及其他地点而改动初始位置。
      if (originArea) setPlayerLocation({ regionKey: originRegionKey, areaKey: resolvedOriginAreaKey })
      setGameStarted(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  if (stage === 'title') {
    return (
      <div className={`intro-bg ${showMenu ? 'intro-bg--revealed' : ''}`}>
        <LanguageSwitcher fixed />
        {showHomage && <RetroBattleIntro active={!homageDimmed} dimmed={homageDimmed} onComplete={finishTitleIntro} />}
        {showHomage && (
          <button className="intro-skip" onClick={skipTitleIntro}>
            跳过开场动画
          </button>
        )}
        <div className={`intro-content intro-content--title ${showMenu ? 'is-visible' : 'is-hidden'}`}>
          <div className="intro-stage-card">
            <div>
              <div className="intro-title">训练家竞技场</div>
              <p className="intro-subtitle">宝可梦训练家角色扮演世界</p>
            </div>

            <div className="intro-spinner-wrap intro-spinner-wrap--hero">
              <PokeballSpinner
                size={112}
                label={titlePhase === 'intro'
                  ? '正在播放开场动画…'
                  : titlePhase === 'reveal'
                    ? '开场动画仍在播放——主界面正在渐显。'
                    : '准备开始旅程。'}
              />
            </div>

            <div className="intro-menu intro-menu--hero">
              {messages.length > 0 && (
                <button className="btn--gold intro-hero-btn intro-hero-btn--gold" onClick={() => setGameStarted(true)}>
                  ▶ 继续旅程
                </button>
              )}
              <button className={messages.length > 0 ? 'btn intro-hero-btn' : 'btn--gold intro-hero-btn intro-hero-btn--gold'} onClick={() => { setStage('setup'); setStep(0) }}>
                开始新的旅程
              </button>
              <div className="intro-actions-inline">
                <button className="btn intro-hero-btn intro-hero-btn--secondary" onClick={onOpenSettings}>
                  API 设置
                </button>
              </div>
            </div>

            <div className="intro-meta-row">
              <span className={`status-pill ${configured ? 'status-pill--ok' : 'status-pill--error'}`}>
                {configured ? 'API 已就绪' : '尚未配置 API'}
              </span>
              <span className="status-pill">{messages.length > 0 ? '已有故事存档' : '全新开局'}</span>
            </div>

            {!configured && <p className="intro-hint">提示：开始前可先打开“API 设置”检查模型与连接。</p>}
          </div>
        </div>
      </div>
    )
  }

  const stepKey = activeSteps[step]?.key ?? activeSteps[0].key

  if (loading) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18, padding: 20 }}>
        <PokeballSpinner size={72} />
        <div style={{ fontSize: 15, color: 'var(--text-hi)', fontWeight: 600 }}>正在为你的旅程编写开场…</div>
        <div style={{ fontSize: 12.5, color: 'var(--text-dim)' }}>AI 正在构建开场场景——请稍候。</div>
      </div>
    )
  }

  return (
    <div className="wizard-wrap" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div className="panel panel--wizard" style={{ width: 'min(720px, 100%)', maxHeight: '94vh', display: 'flex', flexDirection: 'column' }}>
        {/* 进度条 */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6, overflowX: 'auto', paddingBottom: 3 }}>
          {activeSteps.map((s2, i) => (
            <React.Fragment key={s2.key}>
              <button
                onClick={() => i < step && setStep(i)}
                style={{
                  border: 'none', background: 'none', cursor: i < step ? 'pointer' : 'default',
                  display: 'flex', alignItems: 'center', gap: 6, padding: 0, color: 'inherit',
                }}
              >
                <span
                  style={{
                    width: 22, height: 22, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 11, fontWeight: 700,
                    background: i === step ? 'var(--amber)' : i < step ? 'var(--mint)' : 'var(--bg-deep)',
                    color: i <= step ? '#0d1a16' : 'var(--text-dim)',
                    border: `1px solid ${i <= step ? 'transparent' : 'var(--line)'}`,
                  }}
                >
                  {i < step ? '✓' : i + 1}
                </span>
                <span style={{ fontSize: 11.5, color: i === step ? 'var(--amber)' : 'var(--text-dim)', fontWeight: i === step ? 700 : 400 }}>
                  {s2.label}
                </span>
              </button>
              {i < activeSteps.length - 1 && <span style={{ flex: 1, height: 1, background: 'var(--line)' }} />}
            </React.Fragment>
          ))}
        </div>
        <h2 className="page-title" style={{ marginTop: 8 }}>
          {stepKey === 'mode' && '选择整段旅程的运行规则'}
          {stepKey === 'profile' && '你是谁？'}
          {stepKey === 'identity' && '身份——你的社会起点'}
          {stepKey === 'traits' && '性格与能力——你的角色是怎样的人？'}
          {stepKey === 'sandbox' && '沙盒——配置初始资源与宝可梦'}
          {stepKey === 'origin' && '故乡与开始时间'}
          {stepKey === 'tone' && '类型——故事将呈现怎样的风格？'}
          {stepKey === 'opening' && '故事如何开始？'}
        </h2>

        <div style={{ overflowY: 'auto', flex: 1, paddingRight: 4 }}>
          {/* 模式在首步选择，决定数据规则和叙事风格。 */}
          {stepKey === 'mode' && (
            <div>
              <p className="page-subtitle">
                模式决定数据规则、成长进度以及正文能够确立的内容。该选择会随旅程锁定，避免通过存档或交换绕过规则。
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {GAME_MODES.map((mode) => (
                  <button
                    key={mode.key}
                    onClick={() => {
                      setStoryTone((tone) => ({ ...tone, difficulty: mode.key }))
                      if (mode.key === 'realistic' && superpower === 'custom') {
                        setSuperpower('none')
                        setCustomPower('')
                      }
                    }}
                    style={{
                      textAlign: 'left', border: `1px solid ${normalizeGameMode(storyTone) === mode.key ? 'var(--amber)' : 'var(--line)'}`,
                      background: normalizeGameMode(storyTone) === mode.key ? 'var(--bg-deep)' : 'transparent',
                      borderRadius: 12, padding: '14px 16px', cursor: 'pointer', color: 'var(--text-main)',
                    }}
                  >
                    <div style={{ fontWeight: 800, color: normalizeGameMode(storyTone) === mode.key ? 'var(--amber)' : 'var(--text-hi)' }}>{mode.label} · {mode.short}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-mid)', lineHeight: 1.6, marginTop: 5 }}>{mode.desc}</div>
                  </button>
                ))}
              </div>
              <div style={{ marginTop: 12, padding: 11, border: '1px dashed var(--line)', borderRadius: 10, color: 'var(--text-dim)', fontSize: 11, lineHeight: 1.65 }}>
                实验性多人交换仅在 <b style={{ color: 'var(--text-hi)' }}>现实</b>。动画和沙盒模式允许更灵活的叙事，但无法创建转移宝可梦所有权的交换包。
              </div>
            </div>
          )}

          {/* 角色档案 */}
          {stepKey === 'profile' && (
            <>
              <p className="page-subtitle">
                填写基本信息。未填写的部分由 AI 补全。在“模式”步骤中选定的世界规则已锁定，下方的角色预设无法更改。
              </p>
              {/* 第 61 版，载入已保存的角色档案 */}
              {presets.length > 0 && (
                <div style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 10, marginBottom: 14 }}>
                  <div style={{ fontSize: 12, color: 'var(--text-mid)', marginBottom: 8, fontWeight: 700 }}>
                    ⚡ 载入已保存角色
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {presets.map((pr) => (
                      <div key={pr.name} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <button
                          className="btn"
                          style={{ flex: 1, textAlign: 'left', fontSize: 12.5 }}
                          onClick={() => { applySetup(pr.data); setError(null) }}
                        >
                          {pr.name}
                        </button>
                        <button
                          className="btn"
                          style={{ fontSize: 11, padding: '4px 8px' }}
                          title="删除此档案"
                          onClick={() => setPresets(deleteCharacterPreset(pr.name))}
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {/* 第 54 版，上传头像或粘贴链接 */}
              <div className="field" style={{ marginBottom: 12 }}>
                <label>头像（可选）</label>
                <AvatarPicker
                  value={playerProfile.avatarUrl}
                  onChange={(v) => setPlayerProfile({ ...playerProfile, avatarUrl: v })}
                  fallbackLetter={(trainerName || '?')[0]?.toUpperCase()}
                  size={104}
                />
              </div>

              <div className="grid-resp" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 10 }}>
                <div className="field">
                  <label>角色名</label>
                  <input value={trainerName} onChange={(e2) => setTrainerName(e2.target.value)} placeholder="留空 = '训练家'" />
                </div>
                <div className="field">
                  <label>性别</label>
                  <select value={gender} onChange={(e2) => setGender(e2.target.value)}>
                    <option value="">— 选择 —</option>
                    {GENDERS.map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>年龄</label>
                  <input type="number" min={6} max={99} value={age} onChange={(e2) => setAge(e2.target.value)} placeholder="例如 16" />
                </div>
              </div>
              <div className="field">
                <label>外貌特征（可选）</label>
                <textarea
                  value={appearance}
                  onChange={(e2) => setAppearance(e2.target.value)}
                  placeholder="例如：黑色短发、晒黑的皮肤、左眉有一道小疤，经常穿褪色的卡其夹克……"
                  style={{ minHeight: 64 }}
                />
                <small style={{ color: 'var(--text-dim)' }}>外貌会作为固定设定写入提示词——NPC 会按照你的描述真正“看到”你。</small>
              </div>
              <div className="field" style={{ background: 'rgba(95,215,232,0.06)', border: '1px solid var(--line)', borderRadius: 10, padding: 10 }}>
                <label style={{ color: 'var(--mint)' }}>关于初始宝可梦</label>
                <small style={{ color: 'var(--text-mid)', lineHeight: 1.6 }}>
                  {sandboxMode
                    ? '沙盒模式可在沙盒页面自由选择任意数量的初始宝可梦。最多 6 只进入队伍，其余自动存入 PC。'
                    : '你将以“没有宝可梦”的状态开始。获得第一只宝可梦会成为故事中的一个重要里程碑——可能发生在第一章，也可能因年龄与经历而更晚。'}
                </small>
              </div>
            </>
          )}

          {/* 身份 */}
          {stepKey === 'identity' && (
            <>
              <p className="page-subtitle">
                身份决定世界如何看待你，也会影响你遇到的事件。情境导演会从该身份对应的事件中选择。请选择一种身份，或在列表末尾自行填写。
              </p>
              {groupedIdentities().map((g) => (
                <div key={g.label} style={{ marginBottom: 12 }}>
                  <div style={{ fontSize: 10.5, letterSpacing: '0.12em', fontWeight: 700, color: 'var(--mint)', margin: '10px 0 6px' }}>
                    {g.label.toUpperCase()}
                  </div>
                  <div className="grid-resp" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    {g.items.map((i2) => (
                      <PickCard
                        key={i2.key}
                        selected={playerIdentity === i2.key}
                        title={i2.name}
                        desc={i2.desc}
                        onClick={() => setPlayerIdentity(i2.key)}
                      />
                    ))}
                  </div>
                </div>
              ))}
              <div style={{ marginBottom: 4 }}>
                <div style={{ fontSize: 10.5, letterSpacing: '0.12em', fontWeight: 700, color: 'var(--mint)', margin: '10px 0 6px' }}>
                  自定义
                </div>
                <PickCard
                  selected={isCustomIdentity}
                  title="✎ 自定义你的身份"
                  desc="自行描述社会起点、职业/技能、约束与典型麻烦——AI 会严格按照描述展开。"
                  onClick={() => setPlayerIdentity('custom')}
                />
                {isCustomIdentity && (
                  <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <input value={customName} onChange={(e2) => setCustomName(e2.target.value)} placeholder="身份名称（例如：持证赏金猎人）" />
                    <textarea
                      value={customDesc}
                      onChange={(e2) => setCustomDesc(e2.target.value)}
                      placeholder="描述：社会起点、职业/技能、约束、典型麻烦……"
                      style={{ minHeight: 64 }}
                    />
                  </div>
                )}
              </div>
            </>
          )}

          {/* 出身与日期 */}
          {stepKey === 'traits' && (
            <div>
              <p className="page-subtitle">
                选择几个性格特质，帮助 AI 准确刻画你的角色。不选时，AI 容易默认角色冷漠而务实。可多选。
              </p>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-mid)', margin: '4px 0 8px' }}>
                性格（可自由选择多个特质）
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {PERSONALITY_TRAITS.map((t) => {
                  const on = personality.includes(t.key)
                  return (
                    <button
                      key={t.key}
                      onClick={() => setPersonality((cur) => {
                        if (cur.includes(t.key)) return cur.filter((k) => k !== t.key)
                        return [...cur, t.key]
                      })}
                      style={{
                        border: `1px solid ${on ? 'var(--mint)' : 'var(--line)'}`,
                        color: on ? 'var(--mint)' : 'var(--text-mid)',
                        background: 'transparent', borderRadius: 999, padding: '5px 14px',
                        fontSize: 12.5, cursor: 'pointer',
                      }}
                    >
                      {t.label}
                    </button>
                  )
                })}
              </div>

              <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-mid)', margin: '18px 0 8px' }}>
                特殊能力（可选）
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {SUPERPOWERS.filter((p2) => normalizeGameMode(storyTone) !== 'realistic' || p2.key !== 'custom').map((p2) => (
                  <button
                    key={p2.key}
                    onClick={() => setSuperpower(p2.key)}
                    style={{
                      border: `1px solid ${superpower === p2.key ? 'var(--amber)' : 'var(--line)'}`,
                      color: superpower === p2.key ? 'var(--amber)' : 'var(--text-mid)',
                      background: 'transparent', borderRadius: 999, padding: '5px 14px',
                      fontSize: 12.5, cursor: 'pointer',
                    }}
                  >
                    {p2.label}
                  </button>
                ))}
              </div>
              {superpower === 'custom' && (
                <textarea
                  className="input"
                  style={{ width: '100%', marginTop: 10, minHeight: 70 }}
                  placeholder={sandboxMode ? '自由描述一个或多个能力/机制（可以很强）。例如：操纵天气；全队获得经验；道具 X 无限……' : '描述你的特殊能力（例如：小范围操纵天气、与幽灵系宝可梦交流……）'}
                  value={customPower}
                  onChange={(e) => setCustomPower(e.target.value)}
                />
              )}
              {superpower === 'custom' && customPower.trim() && (() => {
                const detected = describeCustomMechanicEffects({ superpower, customPower, perks: [] })
                return (
                  <div style={{ marginTop: 8, padding: '8px 10px', border: '1px solid var(--line)', borderRadius: 8, fontSize: 10.5, lineHeight: 1.7 }}>
                    <div style={{ color: 'var(--mint)', fontWeight: 700, marginBottom: 3 }}>⚙ 应用识别到的机制：</div>
                    {detected.length > 0 ? detected.map((label) => (
                      <div key={label} style={{ color: 'var(--text-mid)' }}>• {label}</div>
                    )) : (
                      <div style={{ color: 'var(--text-dim)' }}>
                        暂未识别出明确的数值效果，描述仍会影响叙事。可以试试“战后经验 ×3”“无限神奇糖果”“未出战的队员也能获得经验”“拥有的宝可梦 IV/EV 全满”。
                      </div>
                    )}
                  </div>
                )
              })()}
              <div style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 10 }}>
                {sandboxMode
                  ? '沙盒模式在创建角色时不强制限制能力上限。请清楚描述你想要的机制；进入故事后，世界会按照 动画 节奏作出反应。'
                  : '特殊能力会以适度方式呈现，并有明确限制与代价——不会让角色变得无敌。'}
              </div>

              <div
                style={{
                  marginTop: 16, padding: '10px 12px', borderRadius: 10,
                  border: '1px solid var(--line)', background: 'rgba(120,200,170,0.04)',
                  fontSize: 11, color: 'var(--text-mid)', lineHeight: 1.7,
                }}
              >
                <strong style={{ color: 'var(--mint)' }}>⚙ 各模式能力规则</strong><br />
                {normalizeGameMode(storyTone) === 'realistic'
                  ? '现实模式：只能选择一个内置能力（或普通人）。没有自定义能力、满 IV/EV、经验倍率、无限道具或作弊。'
                  : sandboxMode
                    ? '沙盒模式：可在自定义框中描述多个能力/机制。初始状态在沙盒页面配置；进入故事后采用 动画 规则。'
                    : '动画 模式：若描述足够明确，自定义能力可以形成实际数值机制。内置能力仍主要影响角色扮演。'}
              </div>
            </div>
          )}

          {stepKey === 'sandbox' && (
            <div>
              <p className="page-subtitle">
                自由配置初始状态。这里设置的内容会在 AI 编写开场前直接写入存档；之后旅程按 动画 规则运行。
              </p>

              <div className="field">
                <label>初始资金</label>
                <input
                  type="number" min="0" step="1" value={sandboxMoney}
                  onChange={(event) => setSandboxMoney(event.target.value)}
                  placeholder="例如 1000000"
                />
                <small style={{ color: 'var(--text-dim)' }}>沙盒模式不采用身份自带的初始资金。</small>
              </div>

              <div style={{ marginTop: 16, padding: 12, border: '1px solid var(--line)', borderRadius: 10 }}>
                <div style={{ color: 'var(--amber)', fontWeight: 800, marginBottom: 4 }}>宝可梦构建器 · 数量不限</div>
                <div style={{ fontSize: 10.5, color: 'var(--text-dim)', marginBottom: 10 }}>
                  每只宝可梦都会在开场前单独确定。前 6 只进入队伍，第 7 只起进入 PC。AI 不得重新随机你已选择的属性。
                </div>

                <div className="grid-resp" style={{ display: 'grid', gridTemplateColumns: 'minmax(190px,1.4fr) minmax(170px,1fr) 100px', gap: 8 }}>
                  <div style={{ position: 'relative' }}>
                    <label style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>种类 · 可用英文或中文搜索</label>
                    <input
                      value={sandboxStarterSpecies}
                      onChange={(event) => {
                        setSandboxStarterSpecies(event.target.value)
                        setSandboxStarterFormSpecies('')
                        setSandboxStarterAbilitySlot('auto')
                        setSandboxStarterGender('auto')
                        setSandboxStarterMoveIds([])
                        setSandboxMoveSearch('')
                      }}
                      placeholder="例如 Geodude / 小拳石 / Garchomp"
                      autoComplete="off"
                    />
                    {sandboxStarterSpecies.trim() && !sandboxBaseStarterEntry && sandboxPokemonMatches.length > 0 && (
                      <div style={{
                        position: 'absolute', zIndex: 20, left: 0, right: 0, top: 'calc(100% + 4px)',
                        maxHeight: 220, overflowY: 'auto', border: '1px solid var(--line)', borderRadius: 8,
                        background: 'var(--bg-deep)', boxShadow: '0 12px 28px rgba(0,0,0,.35)',
                      }}>
                        {sandboxPokemonMatches.map((entry) => {
                          const zh = localizedPokemonNameForEntry(entry, sandboxZhPokemonCatalog)
                          const dex = Number(entry.num)
                          return (
                            <button
                              key={`sandbox-search-${entry.species ?? entry.name}`}
                              type="button"
                              onClick={() => {
                                setSandboxStarterSpecies(entry.name)
                                setSandboxStarterFormSpecies('')
                                setSandboxStarterAbilitySlot('auto')
                                setSandboxStarterGender('auto')
                                setSandboxStarterMoveIds([])
                                setSandboxMoveSearch('')
                              }}
                              style={{
                                display: 'grid', gridTemplateColumns: '52px minmax(0,1fr)', gap: 8, width: '100%',
                                border: 0, borderBottom: '1px solid rgba(255,255,255,.045)', padding: '7px 9px',
                                textAlign: 'left', cursor: 'pointer', background: 'transparent', color: 'inherit',
                              }}
                            >
                              <span style={{ color: 'var(--text-dim)', fontSize: 9.5 }}>{Number.isFinite(dex) ? `#${String(dex).padStart(3, '0')}` : '形态'}</span>
                              <span style={{ minWidth: 0 }}>
                                <b style={{ color: 'var(--text-hi)', fontSize: 10.8 }}>{zh ? `${zh} · ` : ''}{entry.name}</b>
                                {entry.forme && <span style={{ color: 'var(--text-dim)', fontSize: 9.2 }}> · {entry.forme}</span>}
                              </span>
                            </button>
                          )
                        })}
                      </div>
                    )}
                    {sandboxBaseStarterEntry && (
                      <div style={{ marginTop: 4, color: 'var(--text-dim)', fontSize: 9.7 }}>
                        {sandboxSelectedZhName ? `中文 ${sandboxSelectedZhName} · ` : ''}英文 {sandboxBaseStarterEntry.name}
                        {Number.isFinite(Number(sandboxBaseStarterEntry.num)) ? ` · #${String(Number(sandboxBaseStarterEntry.num)).padStart(3, '0')}` : ''}
                      </div>
                    )}
                    {sandboxStarterSpecies.trim() && !sandboxBaseStarterEntry && sandboxPokemonMatches.length === 0 && (
                      <div style={{ marginTop: 4, color: 'var(--text-dim)', fontSize: 9.7 }}>
                        没有匹配的宝可梦。中文名称目录会自动加载并缓存，也可继续用英文名搜索。
                      </div>
                    )}
                  </div>
                  <div>
                    <label style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>形态</label>
                    <select
                      value={sandboxEffectiveStarterEntry?.species ?? ''}
                      disabled={!sandboxBaseStarterEntry}
                      onChange={(event) => {
                        setSandboxStarterFormSpecies(event.target.value)
                        setSandboxStarterAbilitySlot('auto')
                        setSandboxStarterGender('auto')
                        setSandboxStarterMoveIds([])
                        setSandboxMoveSearch('')
                      }}
                    >
                      {!sandboxBaseStarterEntry && <option value="">请先选择种类</option>}
                      {sandboxStarterForms.map((entry) => (
                        <option key={entry.species} value={entry.species}>
                          {entry.forme ? `${entry.forme} · ${entry.name}` : `默认 · ${entry.name}`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>等级</label>
                    <input type="number" min="1" max="100" value={sandboxStarterLevel} onChange={(event) => setSandboxStarterLevel(event.target.value)} title="等级 1–100" />
                  </div>
                </div>

                {sandboxEffectiveStarterEntry && (
                  <div style={{ display: 'grid', gridTemplateColumns: '90px minmax(0,1fr)', gap: 12, alignItems: 'start', marginTop: 12, padding: 10, border: '1px solid var(--line)', borderRadius: 10, background: 'rgba(255,255,255,0.015)' }}>
                    <div style={{ textAlign: 'center' }}>
                      <MonAvatar mon={sandboxPreviewMon} side="enemy" size={82} />
                      <div style={{ fontSize: 10, color: 'var(--text-dim)', marginTop: 3 }}>{sandboxEffectiveStarterEntry.name}</div>
                    </div>
                    <div style={{ display: 'grid', gap: 9 }}>
                      <div className="grid-resp" style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(120px,1fr))', gap: 8 }}>
                        <div>
                          <label style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>性别</label>
                          <select value={sandboxStarterGenderOptions.some((option) => option.value === sandboxStarterGender) ? sandboxStarterGender : sandboxStarterGenderOptions[0]?.value} onChange={(event) => setSandboxStarterGender(event.target.value)}>
                            {sandboxStarterGenderOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>性格</label>
                          <select value={sandboxStarterNature} onChange={(event) => setSandboxStarterNature(event.target.value)}>
                            <option value="auto">🎲 自动</option>
                            {Object.keys(NATURES).map((nature) => <option key={nature} value={nature}>{describeNature(nature)}</option>)}
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>特性</label>
                          <select value={sandboxStarterAbilitySlot} onChange={(event) => setSandboxStarterAbilitySlot(event.target.value)}>
                            <option value="auto">🎲 自动</option>
                            {sandboxStarterAbilityOptions.map((ability) => (
                              <option key={`${ability.slot}-${ability.name}`} value={ability.slot}>{ability.name}{ability.hidden ? ' · 隐藏特性' : ''}</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid-resp" style={{ display: 'grid', gridTemplateColumns: 'repeat(4,minmax(110px,1fr))', gap: 8 }}>
                        <div>
                          <label style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>太晶属性</label>
                          <select value={sandboxStarterTeraType} onChange={(event) => setSandboxStarterTeraType(event.target.value)}>
                            <option value="auto">🎲 自动</option>
                            {ALL_TYPES.map((type) => <option key={type} value={type}>{TYPE_LABELS[type] ?? type}</option>)}
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>体型</label>
                          <select value={sandboxStarterSize} onChange={(event) => setSandboxStarterSize(event.target.value)}>
                            <option value="auto">🎲 自动</option>
                            <option value="tiny">迷你</option>
                            <option value="average">一般</option>
                            <option value="jumbo">巨大</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>亲密度 0–255</label>
                          <input type="number" min="0" max="255" value={sandboxStarterFriendship} onChange={(event) => setSandboxStarterFriendship(event.target.value)} placeholder="自动" />
                        </div>
                        <div>
                          <label style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>昵称</label>
                          <input value={sandboxStarterNickname} onChange={(event) => setSandboxStarterNickname(event.target.value)} placeholder="可选" />
                        </div>
                      </div>

                      <div className="grid-resp" style={{ display: 'grid', gridTemplateColumns: 'minmax(170px,1fr) 1fr', gap: 8, alignItems: 'end' }}>
                        <div>
                          <label style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>携带道具</label>
                          <select value={sandboxStarterHeldItem} onChange={(event) => setSandboxStarterHeldItem(event.target.value)}>
                            <option value="">不携带</option>
                            {HELD_ITEMS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                          </select>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, minHeight: 34, alignItems: 'center' }}>
                          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11.5, color: 'var(--text-mid)' }}>
                            <input type="checkbox" checked={sandboxStarterShiny} onChange={(event) => setSandboxStarterShiny(event.target.checked)} /> ✨ 异色
                          </label>
                          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11.5, color: 'var(--text-mid)' }} title="当该种类拥有超极巨化形态且当前对战允许极巨化时，允许使用超极巨化形态。">
                            <input type="checkbox" checked={sandboxStarterGmaxFactor} onChange={(event) => setSandboxStarterGmaxFactor(event.target.checked)} /> 超极巨化因子
                          </label>
                        </div>
                      </div>

                      <div style={{ padding: 9, border: '1px solid var(--line)', borderRadius: 8 }}>
                        <div className="grid-resp" style={{ display: 'grid', gridTemplateColumns: '150px minmax(0,1fr)', gap: 10, alignItems: 'start' }}>
                          <div>
                            <label style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>个体值（IV）</label>
                            <select value={sandboxStarterIvMode} onChange={(event) => setSandboxStarterIvMode(event.target.value)}>
                              <option value="random">🎲 随机 0–31</option>
                              <option value="max">全 31</option>
                              <option value="custom">自定义</option>
                            </select>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6,minmax(38px,1fr))', gap: 5 }}>
                            {SANDBOX_STAT_KEYS.map((key) => (
                              <label key={`iv-${key}`} style={{ fontSize: 9.5, color: 'var(--text-dim)', textAlign: 'center' }}>
                                {SANDBOX_STAT_LABELS[key]}
                                <input
                                  type="number" min="0" max="31"
                                  disabled={sandboxStarterIvMode !== 'custom'}
                                  value={sandboxStarterIvMode === 'max' ? '31' : sandboxStarterIvMode === 'random' ? '' : sandboxStarterIvs[key]}
                                  placeholder={sandboxStarterIvMode === 'random' ? '🎲' : '31'}
                                  onChange={(event) => setSandboxStarterIvs((current) => ({ ...current, [key]: event.target.value }))}
                                  style={{ padding: '6px 3px', textAlign: 'center' }}
                                />
                              </label>
                            ))}
                          </div>
                        </div>
                        <div className="grid-resp" style={{ display: 'grid', gridTemplateColumns: '150px minmax(0,1fr)', gap: 10, alignItems: 'start', marginTop: 8 }}>
                          <div>
                            <label style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>努力值（EV）</label>
                            <select value={sandboxStarterEvMode} onChange={(event) => setSandboxStarterEvMode(event.target.value)}>
                              <option value="zero">全 0</option>
                              <option value="max">全 252 · 沙盒</option>
                              <option value="custom">自定义</option>
                            </select>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6,minmax(38px,1fr))', gap: 5 }}>
                            {SANDBOX_STAT_KEYS.map((key) => (
                              <label key={`ev-${key}`} style={{ fontSize: 9.5, color: 'var(--text-dim)', textAlign: 'center' }}>
                                {SANDBOX_STAT_LABELS[key]}
                                <input
                                  type="number" min="0" max="252"
                                  disabled={sandboxStarterEvMode !== 'custom'}
                                  value={sandboxStarterEvMode === 'max' ? '252' : sandboxStarterEvMode === 'zero' ? '0' : sandboxStarterEvs[key]}
                                  onChange={(event) => setSandboxStarterEvs((current) => ({ ...current, [key]: event.target.value }))}
                                  style={{ padding: '6px 3px', textAlign: 'center' }}
                                />
                              </label>
                            ))}
                          </div>
                        </div>
                        <div style={{ fontSize: 9.8, color: 'var(--text-dim)', marginTop: 6 }}>
                          沙盒允许将六项 EV 全部预设为 252，以创建超强个体。之后的战斗仍使用当前战斗公式计算。
                        </div>
                      </div>

                      <div style={{ padding: 10, border: '1px solid var(--line)', borderRadius: 8, background: 'rgba(80,180,255,0.025)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                          <div>
                            <div style={{ color: 'var(--mint)', fontWeight: 800, fontSize: 11.5 }}>沙盒招式 · 完整可学习招式表</div>
                            <div style={{ color: 'var(--text-dim)', fontSize: 9.8, marginTop: 2 }}>
                              可从该种类/形态能够学习的全部招式中选择：升级招式、TM/TR、招式教学、遗传招式以及可学习表中的特殊来源。不限制 4 个招式。
                            </div>
                          </div>
                          <div style={{ color: 'var(--amber)', fontSize: 10.5, fontWeight: 700 }}>
                            {sandboxStarterMoveIds.length ? `${sandboxStarterMoveIds.length}/${sandboxStarterMovePool.length} 已选` : `自动 · ${sandboxStarterMovePool.length} 个可用招式`}
                          </div>
                        </div>

                        {!movesDb?.learnsets || !movesDb?.allMoves ? (
                          <div style={{ marginTop: 8, color: 'var(--text-dim)', fontSize: 10.5 }}>正在加载完整可学习招式表… 你可以继续配置，数据就绪后列表会自动出现。</div>
                        ) : sandboxStarterMovePool.length === 0 ? (
                          <div style={{ marginTop: 8, color: 'var(--text-dim)', fontSize: 10.5 }}>未找到该形态的可学习招式表。若该形态继承基础种类，请尝试默认形态。</div>
                        ) : (
                          <>
                            <div className="grid-resp" style={{ display: 'grid', gridTemplateColumns: 'minmax(180px,1fr) auto auto auto', gap: 7, marginTop: 9, alignItems: 'center' }}>
                              <input
                                value={sandboxMoveSearch}
                                onChange={(event) => setSandboxMoveSearch(event.target.value)}
                                placeholder="搜索招式、属性或学习来源…"
                              />
                              <button className="btn" type="button" onClick={() => setSandboxStarterMoveIds(sandboxStarterMovePool.map((entry) => moveId(entry.move)))}>全选</button>
                              <button className="btn" type="button" onClick={() => setSandboxStarterMoveIds(sandboxStarterMovePool.filter((entry) => entry.sources.some((source) => source.method === 'L')).map((entry) => moveId(entry.move)))}>升级</button>
                              <button className="btn" type="button" onClick={() => setSandboxStarterMoveIds([])}>自动 / 清除选择</button>
                            </div>
                            <div style={{ marginTop: 8, maxHeight: 260, overflowY: 'auto', border: '1px solid var(--line)', borderRadius: 7 }}>
                              {sandboxFilteredMovePool.map((entry) => {
                                const id = moveId(entry.move)
                                const checked = sandboxStarterMoveIds.includes(id)
                                return (
                                  <label
                                    key={id}
                                    style={{
                                      display: 'grid', gridTemplateColumns: '24px minmax(130px,1fr) 72px minmax(120px,1fr)', gap: 7,
                                      alignItems: 'center', padding: '6px 8px', borderBottom: '1px solid rgba(255,255,255,0.035)',
                                      cursor: 'pointer', background: checked ? 'rgba(100,220,180,0.06)' : 'transparent',
                                    }}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={(event) => setSandboxStarterMoveIds((current) => event.target.checked
                                        ? [...new Set([...current, id])]
                                        : current.filter((move) => move !== id))}
                                    />
                                    <span style={{ color: 'var(--text-hi)', fontSize: 10.8, fontWeight: 700 }} title={getMoveDisplayName(entry.move) !== entry.move.name ? entry.move.name : undefined}>{getMoveDisplayName(entry.move)}</span>
                                    <span style={{ color: 'var(--text-mid)', fontSize: 9.5, textTransform: 'uppercase' }}>{TYPE_LABELS[entry.move.type] ?? entry.move.type}</span>
                                    <span style={{ color: 'var(--text-dim)', fontSize: 9.2 }}>{sandboxMoveSourceLabel(entry.sources)}</span>
                                  </label>
                                )
                              })}
                              {sandboxFilteredMovePool.length === 0 && (
                                <div style={{ padding: 10, color: 'var(--text-dim)', fontSize: 10.5 }}>没有符合搜索条件的招式。</div>
                              )}
                            </div>
                          </>
                        )}
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end', flexWrap: 'wrap', gap: 8 }}>
                        {editingSandboxStarterIndex !== null && (
                          <button className="btn" type="button" onClick={() => resetSandboxStarterDraft({ keepLevel: true })}>取消编辑</button>
                        )}
                        <button className="btn btn--primary" type="button" onClick={addSandboxStarter}>
                          {editingSandboxStarterIndex !== null ? '✓ 保存宝可梦' : '+ 添加宝可梦'}
                        </button>
                      </div>
                      <div style={{ fontSize: 9.8, color: 'var(--text-dim)', textAlign: 'right' }}>
                        如果已经选择了宝可梦却忘记点击“+ 添加宝可梦”，按下开始时仍会自动确认构建器中当前的宝可梦。
                      </div>
                    </div>
                  </div>
                )}

                {!sandboxEffectiveStarterEntry && (
                  <div style={{ fontSize: 10.5, color: 'var(--text-dim)', marginTop: 7 }}>
                    请选择正确的宝可梦名称，以解锁性别、形态、异色、性格、特性、IV/EV 与个体属性等完整设置。
                  </div>
                )}

                {sandboxStarters.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12 }}>
                    {sandboxStarters.map((entry, index) => (
                      <div key={`${entry.speciesKey ?? entry.species}-${index}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', padding: '8px 9px', border: `1px solid ${editingSandboxStarterIndex === index ? 'var(--amber)' : 'var(--line)'}`, borderRadius: 8 }}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ color: 'var(--text-hi)', fontSize: 12, fontWeight: 700 }}>
                            {index < 6 ? `队伍 ${index + 1}` : `PC ${index - 5}`} · {entry.shiny ? '✨ ' : ''}{entry.nickname ? `${entry.nickname} (${entry.species})` : entry.species} · Lv.{entry.level} · {starterGenderLabel(entry.gender)}
                          </div>
                          <div style={{ fontSize: 9.8, color: 'var(--text-dim)', marginTop: 2 }}>
                            性格 {entry.nature === 'auto' ? '自动' : describeNature(entry.nature)} · 特性 {entry.abilityName ?? (entry.abilitySlot === 'auto' ? '自动' : `槽位 ${entry.abilitySlot}`)} · 太晶属性 {entry.teraType === 'auto' ? '自动' : (TYPE_LABELS[entry.teraType] ?? entry.teraType)} · IV {entry.ivMode === 'random' ? '随机' : entry.ivMode === 'max' ? '31×6' : '自定义'} · EV {entry.evMode === 'max' ? '252×6' : entry.evMode === 'zero' ? '0' : '自定义'} · 招式 {entry.moveIds?.length ? `${entry.moveIds.length} 已选` : '自动'}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                          <button className="btn" type="button" onClick={() => editSandboxStarter(index)}>编辑</button>
                          <button className="btn" type="button" onClick={() => {
                            setSandboxStarters((current) => current.filter((_, at) => at !== index))
                            if (editingSandboxStarterIndex === index) resetSandboxStarterDraft({ keepLevel: true })
                            else if (editingSandboxStarterIndex !== null && editingSandboxStarterIndex > index) setEditingSandboxStarterIndex(editingSandboxStarterIndex - 1)
                          }}>×</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div style={{ marginTop: 16, padding: 12, border: '1px solid var(--line)', borderRadius: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline', flexWrap: 'wrap', marginBottom: 8 }}>
                  <div style={{ color: 'var(--mint)', fontWeight: 800 }}>初始道具</div>
                  <div style={{ color: 'var(--text-dim)', fontSize: 9.8 }}>{sandboxFilteredItems.length}/{SHOP_ITEMS.length} · A → Z</div>
                </div>
                <input
                  value={sandboxItemSearch}
                  onChange={(event) => {
                    const query = event.target.value
                    setSandboxItemSearch(query)
                    const next = filterAndSortSandboxItems(SHOP_ITEMS, query)
                    if (next.length && !next.some((item) => item.id === sandboxItemId)) setSandboxItemId(next[0].id)
                  }}
                  placeholder="按名称搜索道具…"
                  style={{ marginBottom: 8 }}
                />
                <div className="grid-resp" style={{ display: 'grid', gridTemplateColumns: 'minmax(180px,1fr) 100px auto auto', gap: 8, alignItems: 'center' }}>
                  <select value={sandboxFilteredItems.some((item) => item.id === sandboxItemId) ? sandboxItemId : ''} onChange={(event) => setSandboxItemId(event.target.value)}>
                    {sandboxItemGroups.length === 0 && <option value="">未找到道具</option>}
                    {sandboxItemGroups.map((group) => (
                      <optgroup key={group.initial} label={group.initial}>
                        {group.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                      </optgroup>
                    ))}
                  </select>
                  <input type="number" min="1" value={sandboxItemQty} onChange={(event) => setSandboxItemQty(event.target.value)} />
                  <label style={{ display: 'flex', gap: 5, alignItems: 'center', fontSize: 11.5, color: 'var(--text-mid)' }}>
                    <input type="checkbox" checked={sandboxItemInfinite} onChange={(event) => setSandboxItemInfinite(event.target.checked)} /> ∞
                  </label>
                  <button className="btn" type="button" disabled={!sandboxFilteredItems.length} onClick={addSandboxItem}>+ 添加</button>
                </div>
                {sandboxItems.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                    {sandboxItems.map((entry, index) => (
                      <button key={`${entry.id}-${index}`} className="btn" type="button" title="点击删除" onClick={() => setSandboxItems((current) => current.filter((_, at) => at !== index))}>
                        {entry.name} {entry.infinite ? '∞' : `x${entry.qty}`} ×
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {stepKey === 'origin' && (
            <>
              <p className="page-subtitle">
                故乡会影响你的口音、早年的关系，以及当地新闻里经常出现的反派组织。每个地区都有独特的风土人情。
              </p>
              <div className="grid-resp" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 12 }}>
                {REGIONS.map((r) => (
                  <PickCard
                    key={r.key}
                    compact
                    selected={originRegionKey === r.key}
                    title={`${r.name} （第 ${r.gen} 世代）`}
                    desc={REGION_BLURBS[r.key]}
                    onClick={() => { setOriginRegionKey(r.key); setOriginAreaKey(r.areas?.[0]?.key ?? '') }}
                  />
                ))}
              </div>
              <div className="field">
                <label>城市 / 出身区域： {originRegion?.name}</label>
                <select value={originAreaKey} onChange={(e2) => setOriginAreaKey(e2.target.value)}>
                  {(originRegion?.areas ?? []).map((a) => (
                    <option key={a.key} value={a.key}>{a.name}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label>开始日期（故事内日历）</label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input type="number" min={1} max={31} value={startDay} onChange={(e2) => setStartDay(e2.target.value)} style={{ width: 70 }} title="日" />
                  /
                  <input type="number" min={1} max={12} value={startMonth} onChange={(e2) => setStartMonth(e2.target.value)} style={{ width: 70 }} title="月" />
                  /
                  <input type="number" min={1} max={9999} value={startYear} onChange={(e2) => setStartYear(e2.target.value)} style={{ width: 90 }} title="年" />
                  <span style={{ fontSize: 12, color: 'var(--text-dim)' }}>
                    → 季节 {calendarLabel(getSeason(Math.max(1, Math.min(12, Number(startMonth) || 1))))}
                  </span>
                </div>
                <small style={{ color: 'var(--text-dim)' }}>
                  日历决定每天的季节和天气，以及当地的节庆。AI 会随剧情推进日期，笔记中也会标注日期，方便按时间回顾。
                </small>
              </div>
            </>
          )}

          {/* 开场与总结 */}
          {stepKey === 'tone' && (
            <div>
              <div style={{ padding: '9px 11px', border: '1px solid var(--line)', borderRadius: 9, color: 'var(--text-mid)', fontSize: 11.5 }}>
                已选模式： <b style={{ color: 'var(--amber)' }}>{GAME_MODES.find((m) => m.key === normalizeGameMode(storyTone))?.label}</b>。此步骤只选择故事类型，不会改变数据规则。
              </div>
              <div style={{ marginTop: 16 }}>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-mid)', marginBottom: 8 }}>
                  文风标签（自由选择，可组合多个）
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {GENRES.map((g) => {
                    const on = storyTone.genres?.includes(g.key)
                    return (
                      <button
                        key={g.key}
                        onClick={() => setStoryTone((t) => {
                          const cur = t.genres ?? []
                          if (cur.includes(g.key)) return { ...t, genres: cur.filter((k) => k !== g.key) }
                          return { ...t, genres: [...cur, g.key] }
                        })}
                        style={{
                          border: `1px solid ${on ? 'var(--mint)' : 'var(--line)'}`,
                          color: on ? 'var(--mint)' : 'var(--text-mid)',
                          background: 'transparent', borderRadius: 999, padding: '5px 14px',
                          fontSize: 12.5, cursor: 'pointer',
                        }}
                      >
                        {g.label}
                      </button>
                    )
                  })}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 8 }}>
                  已选择 {storyTone.genres?.length ?? 0}/{GENRES.length}。可自由选择任意数量的标签；AI 会把它们组合成写作风格。模式规则已在第一步确定。
                </div>
              </div>
            </div>
          )}

          {stepKey === 'opening' && (
            <>
              <p className="page-subtitle">选择故事如何开场——每个选项下方都有完整说明。</p>
              <div className="grid-resp" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <PickCard
                  selected={openingKey === 'auto'}
                  title="🎲 让 AI 决定"
                  desc="让 AI 根据身份与出身自由创作开场——自然、有生活气息。"
                  onClick={() => setOpeningKey('auto')}
                />
                {OPENINGS.map((o) => (
                  <PickCard
                    key={o.key}
                    selected={openingKey === o.key}
                    title={o.name}
                    desc={o.seed}
                    onClick={() => setOpeningKey(o.key)}
                  />
                ))}
                <PickCard
                  selected={openingKey === 'custom'}
                  title="✎ 自定义开场"
                  desc="描述你想要的开场场景——AI 会据此创作。"
                  onClick={() => setOpeningKey('custom')}
                />
              </div>
              {openingKey === 'custom' && (
                <textarea
                  value={desiredOpening}
                  onChange={(e2) => setDesiredOpening(e2.target.value)}
                  placeholder="例如：我想从一个雨夜开始，正在宝可梦中心值班时突然有人猛烈敲门……"
                  style={{ minHeight: 64, marginTop: 8, width: '100%' }}
                />
              )}
              {/* 总结 */}
              <div style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 12, marginTop: 14, background: 'var(--bg-deep)' }}>
                <div style={{ fontSize: 10.5, letterSpacing: '0.12em', fontWeight: 700, color: 'var(--amber)', marginBottom: 6 }}>
                  角色总结
                </div>
                <div style={{ fontSize: 12.5, lineHeight: 1.7, color: 'var(--text-mid)' }}>
                  <b style={{ color: 'var(--text-hi)' }}>{trainerName.trim() || '训练家'}</b>
                  {gender && ` · ${gender}`}{age && ` · ${age} 岁`}
                  <br />
                  模式： <b style={{ color: 'var(--amber)' }}>{GAME_MODES.find((m) => m.key === normalizeGameMode(storyTone))?.label}</b>
                  <br />
                  身份： <b style={{ color: 'var(--text-hi)' }}>{identity.name}</b>
                  <br />
                  出身： {originAreaKey ? getArea(originRegionKey, originAreaKey)?.name + ', ' : ''}{originRegion?.name}
                  {' '}· 开始日期 {startDay}/{startMonth}/{startYear} （季节 {calendarLabel(getSeason(Math.max(1, Math.min(12, Number(startMonth) || 1))))})
                  <br />
                  宝可梦： <span style={{ color: 'var(--mint)' }}>空手开始——将在故事中获得</span>
                </div>
              </div>
            </>
          )}
        </div>

        {error && (
          <div className="status-pill status-pill--error" style={{ marginTop: 10 }}>{error}</div>
        )}

        {/* 第 61 版，最后一步可保存角色档案，供下次复用。 */}
        {step === activeSteps.length - 1 && (
          <div style={{ display: 'flex', gap: 6, marginTop: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              className="input"
              style={{ flex: 1, minWidth: 160 }}
              placeholder="输入名称以保存该角色……"
              value={presetSaveName}
              onChange={(e) => setPresetSaveName(e.target.value)}
            />
            <button
              className="btn"
              disabled={loading}
              onClick={() => {
                const nm = presetSaveName.trim() || trainerName.trim() || '角色'
                setPresets(saveCharacterPreset(nm, collectSetup()))
                setPresetSaveName('')
                setError(null)
              }}
            >
              💾 保存角色
            </button>
          </div>
        )}

        <div className="btn-row" style={{ marginTop: 12 }}>
          <button
            className="btn"
            onClick={() => (step === 0 ? setStage('title') : setStep(step - 1))}
            disabled={loading}
          >
            ← {step === 0 ? '主界面' : '返回'}
          </button>
          <span style={{ flex: 1 }} />
          {step < activeSteps.length - 1 ? (
            <button className="btn btn--primary" onClick={goNext}>继续 →</button>
          ) : (
            <button className="btn btn--primary" onClick={handleBegin} disabled={loading}>
              ✦ 开始旅程
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
