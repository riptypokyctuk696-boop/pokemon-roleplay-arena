import React, { createContext, useContext, useState, useCallback, useEffect } from 'react'
import { SAMPLE_CHARACTER, SAMPLE_PLAYER_MON, SAMPLE_ENEMY_MON } from '../data/sampleData.js'
import { POKEMON_SPECIES, guardMonRegression, guardPartyRegression, isSameMon, repairEncounterMonMoves, repairOwnedMonMoves, recomputeMonStats, setMoveStar } from '../data/pokemonSpecies.js'
import { applyPerksToMon, normalizeLegacyPerkBoost, resolveMechanicEffects, syncTraitGrantedItems } from '../data/playerPerks.js'
import { loadFullPokedex } from '../utils/pokedexFetch.js'
import { loadMovesData, loadLearnsets } from '../utils/movesFetch.js'
import { normalizeMapLocation } from '../data/mapPins.js'
import { abilityId, ensureMonAbility } from '../data/pokemonAbilities.js'
import { normalizeHeldItem, isCanonicalMegaStoneId, isCanonicalZCrystalId } from '../data/pokemonHeldItems.js'
import { normalizeFriendship } from '../data/pokemonFriendship.js'
import { loadStoredMessages, persistMessagesSafely } from '../utils/storageOptimizer.js'
import { repairSaveSlots } from '../utils/saveManager.js'
import { normalizePokedexRecords, recordPokedexEncounter } from '../data/pokedexProgress.js'
import { normalizeGameMode, sanitizeTraitsForMode } from '../data/gameModes.js'
import { createStableId, ensurePokemonIdentity, publicTrainerCode } from '../data/persistentIdentity.js'
import { DEFAULT_WORLD_PROGRESS, normalizeWorldProgress } from '../data/worldProgress.js'
import { DEFAULT_POKEMON_LIFE, normalizePokemonLife } from '../data/pokemonLife.js'
import { DEFAULT_TRADE_STATE, normalizeTradeState } from '../data/trading.js'
import { verifyAdminCode } from '../data/adminMode.js'
import { normalizeStoryTone } from '../data/storyTones.js'
import { ensurePokemonGender, inferPokemonGenderForMonFromStory } from '../data/pokemonGender.js'
import { startingMoneyForIdentity } from '../data/identities.js'
import { normalizeDynamicState } from '../data/dynamicState.js'
import { createCustomItemDescriptor, resolveInventoryItemByName } from '../data/shopItems.js'
import { completeSandboxBootstrap, loadSandboxBootstrap } from '../utils/sandboxBootstrap.js'
import { DEFAULT_UI_LANGUAGE, normalizeUiLanguage, UI_LANGUAGE_STORAGE_KEY } from '../i18n/uiLanguage.js'
import { DEFAULT_MOVE_NAME_MODE, MOVE_NAME_MODE_STORAGE_KEY, displayMoveName, normalizeMoveNameMode } from '../i18n/moveNames.js'
import { loadZhMoveNames } from '../utils/moveNameTranslations.js'
import { normalizeWorldbookCollection } from '../utils/worldbook.js'

const STORAGE_KEY = 'trainer-arena:api-config'

const GameContext = createContext(null)

function storedGameMode() {
  try { return normalizeGameMode(JSON.parse(localStorage.getItem('trainer-arena:story-tone') || '{}')) } catch { return 'anime' }
}

function dedupePokemonRecords(list) {
  const seenUids = new Set()
  const seenSources = new Set()
  return (Array.isArray(list) ? list : []).filter((mon) => {
    const uid = mon?.uid || null
    const source = mon?.acquisitionSourceId || null
    if ((uid && seenUids.has(uid)) || (source && seenSources.has(source))) return false
    if (uid) seenUids.add(uid)
    if (source) seenSources.add(source)
    return true
  })
}

function assistantSourceMessageId(mon) {
  const source = String(mon?.acquisitionSourceId ?? '')
  if (!source.startsWith('assistant-')) return null
  const marker = ':pokemon:'
  const at = source.indexOf(marker)
  return at > 0 ? source.slice(0, at) : null
}

const DEFAULT_CHAT_PREFERENCES = Object.freeze({ autoScroll: true, enterBehavior: 'send', layoutMode: 'standard' })
function normalizeChatPreferences(value) {
  const raw = value && typeof value === 'object' ? value : {}
  return {
    autoScroll: raw.autoScroll !== false,
    enterBehavior: raw.enterBehavior === 'newline' ? 'newline' : 'send',
    layoutMode: raw.layoutMode === 'wide' ? 'wide' : 'standard',
  }
}

export function GameProvider({ children }) {
  // 第 120 版：界面语言是设备偏好，不写入剧情存档。
  const [uiLanguage, setUiLanguageState] = useState(() => {
    try { return normalizeUiLanguage(localStorage.getItem(UI_LANGUAGE_STORAGE_KEY) || DEFAULT_UI_LANGUAGE) } catch { return DEFAULT_UI_LANGUAGE }
  })
  const setUiLanguage = useCallback((next) => {
    setUiLanguageState((cur) => {
      const resolved = normalizeUiLanguage(typeof next === 'function' ? next(cur) : next)
      try { localStorage.setItem(UI_LANGUAGE_STORAGE_KEY, resolved) } catch { /* ignore */ }
      return resolved
    })
  }, [])


  // 第 141 版：招式名的显示方式只在本设备生效。标准 move.id 和 move.name 始终使用英文，以兼容对战数据和存档。
  const [moveNameMode, setMoveNameModeState] = useState(() => {
    try { return normalizeMoveNameMode(localStorage.getItem(MOVE_NAME_MODE_STORAGE_KEY) || DEFAULT_MOVE_NAME_MODE) } catch { return DEFAULT_MOVE_NAME_MODE }
  })
  const setMoveNameMode = useCallback((next) => {
    setMoveNameModeState((cur) => {
      const resolved = normalizeMoveNameMode(typeof next === 'function' ? next(cur) : next)
      try { localStorage.setItem(MOVE_NAME_MODE_STORAGE_KEY, resolved) } catch { /* ignore */ }
      return resolved
    })
  }, [])
  const [zhMoveNames, setZhMoveNames] = useState({})
  const [moveNameTranslationStatus, setMoveNameTranslationStatus] = useState('idle') // idle|loading|ready|error
  const [moveNameTranslationError, setMoveNameTranslationError] = useState(null)

  useEffect(() => {
    if (uiLanguage !== 'zh' || moveNameMode !== 'ui') return undefined
    if (Object.keys(zhMoveNames).length > 500) {
      setMoveNameTranslationStatus('ready')
      return undefined
    }
    let cancelled = false
    setMoveNameTranslationStatus('loading')
    setMoveNameTranslationError(null)
    loadZhMoveNames()
      .then((catalog) => {
        if (cancelled) return
        setZhMoveNames(catalog || {})
        setMoveNameTranslationStatus('ready')
      })
      .catch((error) => {
        if (cancelled) return
        setMoveNameTranslationStatus('error')
        setMoveNameTranslationError(error?.message || String(error))
      })
    return () => { cancelled = true }
  }, [moveNameMode, uiLanguage])

  // 加载期间或加载失败时离开需要名称目录的模式，状态重置为 idle。用户再次选择中文界面并让招式名跟随界面后，加载器会重试。加载成功的目录保留在内存中。
  useEffect(() => {
    if (uiLanguage === 'zh' && moveNameMode === 'ui') return
    // 依赖项中不包含 moveNameTranslationStatus，以免加载器刚设为 loading 就因重新渲染而清理并取消当前请求。离开中文跟随模式时，以函数式更新将 loading 或 error 还原为 idle，保留 ready 状态的目录供下次直接使用。
    setMoveNameTranslationStatus((current) => current === 'ready' ? current : 'idle')
    setMoveNameTranslationError(null)
  }, [moveNameMode, uiLanguage])

  const getMoveDisplayName = useCallback((move) => (
    displayMoveName(move, uiLanguage, moveNameMode, zhMoveNames)
  ), [moveNameMode, uiLanguage, zhMoveNames])

  // 管理员模式仅在当前会话生效，不写入存档，不随玩家迁移设备，也没有通过公开网址或查询参数启用的入口。
  const [adminMode, setAdminModeState] = useState(() => {
    try { return sessionStorage.getItem('trainer-arena:admin-session') === '1' } catch { return false }
  })
  const unlockAdmin = useCallback((code) => {
    const allowed = verifyAdminCode(code)
    if (allowed) {
      setAdminModeState(true)
      try { sessionStorage.setItem('trainer-arena:admin-session', '1') } catch { /* ignore */ }
    }
    return allowed
  }, [])
  const lockAdmin = useCallback(() => {
    setAdminModeState(false)
    try { sessionStorage.removeItem('trainer-arena:admin-session') } catch { /* ignore */ }
  }, [])

  // API 配置（兼容 OpenAI 接口）。
  const [apiConfig, setApiConfigState] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) return JSON.parse(saved)
    } catch {
      /* ignore corrupted storage */
    }
    return {
      baseUrl: 'https://api.openai.com/v1',
      apiKey: '',
      model: 'gpt-4o-mini',
      temperature: 0.9,
      maxTokens: 8192, // 第 55 版：原为 1024，提高上限以免推理模型返回空正文。
    }
  })

  const setApiConfig = useCallback((next) => {
    setApiConfigState(next)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      /* 隐私模式等场景可能禁用 localStorage，可安全忽略。 */
    }
  }, [])


  // 第 108 版：聊天偏好。
  const [chatPreferences, setChatPreferencesState] = useState(() => {
    try { return normalizeChatPreferences(JSON.parse(localStorage.getItem('trainer-arena:chat-preferences') || 'null')) } catch { return { ...DEFAULT_CHAT_PREFERENCES } }
  })
  const setChatPreferences = useCallback((next) => {
    setChatPreferencesState((cur) => {
      const resolved = normalizeChatPreferences(typeof next === 'function' ? next(cur) : next)
      try { localStorage.setItem('trainer-arena:chat-preferences', JSON.stringify(resolved)) } catch { /* ignore */ }
      return resolved
    })
  }, [])

  // 角色扮演用的角色卡。已移除 Elara，默认留空，仅用于兼容旧预设和流程。第 41 版起，用户主要导入世界书。
  const [character, setCharacter] = useState({ name: '', description: '', personality: '', scenario: '', first_mes: '', lorebook: [] })

  // 独立世界书（World Info）。第 146 版起可同时使用多本，加载时自动将旧格式 {name,entries} 兼容转换为 {books:[...]}。
  const [worldbook, setWorldbookState] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:worldbook')
      if (saved) return normalizeWorldbookCollection(JSON.parse(saved))
    } catch { /* ignore */ }
    return { books: [] }
  })
  const setWorldbook = useCallback((next) => {
    setWorldbookState((current) => {
      const raw = typeof next === 'function' ? next(current) : next
      const resolved = normalizeWorldbookCollection(raw)
      try { localStorage.setItem('trainer-arena:worldbook', JSON.stringify(resolved)) } catch { /* ignore */ }
      return resolved
    })
  }, [])

  // 第 69 版：性格与天赋。玩家反馈天赋只出现在文字里，没能影响变量。第 61 版仅在开场（IntroScreen）发送提示，后续回合的 AI 不再知情，几条消息后便遗忘设定。现将其保存在上下文中，每回合注入并显示在状态栏。
  const [playerTraits, setPlayerTraitsState] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:player-traits')
      if (saved) {
        const parsed = JSON.parse(saved)
        // 第 74 版：移除带有内置机制的天赋。只有选择“自行描述…”并将能力写入 customPower 时，特殊加成才会生效。
        return sanitizeTraitsForMode({ ...parsed, perks: [] }, storedGameMode())
      }
    } catch { /* ignore */ }
    return { personality: [], superpower: 'none', customPower: '', perks: [] }
  })
  const setPlayerTraits = useCallback((next) => {
    setPlayerTraitsState((cur) => {
      const raw = typeof next === 'function' ? next(cur) : next
      const resolved = sanitizeTraitsForMode({ ...(raw ?? {}), perks: [] }, storedGameMode())
      try { localStorage.setItem('trainer-arena:player-traits', JSON.stringify(resolved)) } catch { /* ignore */ }
      return resolved
    })
  }, [])

  // 第 50 版：创建角色时选择的故事基调，包括难度和类型。
  const [storyTone, setStoryToneState] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:story-tone')
      if (saved) return normalizeStoryTone(JSON.parse(saved))
    } catch { /* ignore */ }
    return normalizeStoryTone(null)
  })
  const setStoryTone = useCallback((next) => {
    setStoryToneState((cur) => {
      const resolved = normalizeStoryTone(typeof next === 'function' ? next(cur) : next)
      try { localStorage.setItem('trainer-arena:story-tone', JSON.stringify(resolved)) } catch { /* ignore */ }
      return resolved
    })
  }, [])

  // 切换或载入现实模式时，无论特质来自预设还是旧存档，都要立即清除作弊效果。此限制由状态层执行，不依赖界面。
  useEffect(() => {
    setPlayerTraitsState((cur) => {
      const resolved = sanitizeTraitsForMode(cur, storyTone)
      try { localStorage.setItem('trainer-arena:player-traits', JSON.stringify(resolved)) } catch { /* ignore */ }
      return JSON.stringify(resolved) === JSON.stringify(cur) ? cur : resolved
    })
  }, [storyTone?.difficulty])

  // 第 46 版：持久化角色扮演聊天记录，刷新后保留剧情。此前消息仅存在会话内，刷新会丢失全部正文，却留下金钱、背包和位置，导致数据与剧情脱节。
  const [messages, setMessagesState] = useState(() => loadStoredMessages())
  // 第 78 版：图鉴和招式的大型缓存已迁至 IndexedDB。保存历史时仅精简旧回合的原始响应和思考过程，保留完整正文及变量记录。空间不足时，persistMessagesSafely 会先清除旧版 localStorage 缓存并重试一次，仍失败才通知玩家。
  const [storageFull, setStorageFull] = useState(false)
  const setMessages = useCallback((next) => {
    setMessagesState((cur) => {
      const resolved = typeof next === 'function' ? next(cur) : next
      const result = persistMessagesSafely(resolved)
      // 不要在 React 更新函数内直接调用其他 setState。通过微任务延迟执行，以免在更新或渲染期间再次触发项目曾出现的状态错误。
      const updateFlag = () => setStorageFull(!result.ok)
      if (typeof queueMicrotask === 'function') queueMicrotask(updateFlag)
      else setTimeout(updateFlag, 0)
      return resolved
    })
  }, [])
  const resetChat = useCallback(() => setMessages([]), [setMessages])

  // 启动新版时立即迁移，清理旧缓存并精简历史调试记录。即使更新后尚未发送新消息也会执行。
  useEffect(() => {
    void repairSaveSlots()
    const result = persistMessagesSafely(messages)
    setStorageFull(!result.ok)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // 开场流程为标题画面、创建角色、进入剧情。第 46 版起记录当前阶段，剧情中刷新后会直接回到游戏画面。
  const [gameStarted, setGameStartedState] = useState(() => {
    try { return localStorage.getItem('trainer-arena:game-started') === '1' } catch { return false }
  })
  const setGameStarted = useCallback((next) => {
    setGameStartedState((cur) => {
      const resolved = typeof next === 'function' ? next(cur) : next
      try { localStorage.setItem('trainer-arena:game-started', resolved ? '1' : '0') } catch { /* ignore */ }
      return resolved
    })
  }, [])
  const [playerName, setPlayerNameState] = useState(() => {
    try { return localStorage.getItem('trainer-arena:player-name') ?? '' } catch { return '' }
  })
  const setPlayerName = useCallback((val) => {
    setPlayerNameState(val)
    try { localStorage.setItem('trainer-arena:player-name', val ?? '') } catch { /* ignore */ }
  }, [])

  // 训练家编号属于当前旅程和存档，刷新页面不会改变。
  const [trainerId, setTrainerIdState] = useState(() => {
    try { return localStorage.getItem('trainer-arena:trainer-id') || createStableId('trainer') } catch { return createStableId('trainer') }
  })
  useEffect(() => {
    try { localStorage.setItem('trainer-arena:trainer-id', trainerId) } catch { /* ignore */ }
  }, [trainerId])
  const resetTrainerIdentity = useCallback(() => {
    const next = createStableId('trainer')
    setTrainerIdState(next)
    return next
  }, [])
  const trainerCode = publicTrainerCode(trainerId)

  // 对战状态。第 46 版起持久化 playerMon。此前仅保存队伍，漏掉当前出战个体，导致刷新后状态栏误显示示例宝可梦。
  const [playerMon, setPlayerMonState] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:player-mon')
      if (saved !== null) return ensurePokemonIdentity(JSON.parse(saved), trainerId) // 空手开局时 null 是有效值。
    } catch { /* ignore */ }
    return ensurePokemonIdentity(SAMPLE_PLAYER_MON, trainerId)
  })
  const setPlayerMon = useCallback((next, { allowProgressReset = false } = {}) => {
    setPlayerMonState((cur) => {
      const raw = typeof next === 'function' ? next(cur) : next
      // 第 70 版：防止等级回退。参见 pokemonSpecies.js 的 guardMonRegression。后台辅助 API、旧闭包回调等流程以旧快照覆盖出战个体时，保留较高的等级与经验值，以免丢失玩家进度。
      const guarded = allowProgressReset ? raw : guardMonRegression(cur, raw)
      const resolved = ensurePokemonIdentity(guarded, guarded?.currentTrainerId ?? trainerId)
      try { localStorage.setItem('trainer-arena:player-mon', JSON.stringify(resolved ?? null)) } catch { /* ignore */ }
      return resolved
    })
  }, [trainerId])
  const [enemyMon, setEnemyMon] = useState(SAMPLE_ENEMY_MON)

  const resetBattle = useCallback(() => {
    // 第 71 版：按项目要求取消战后自动恢复。原先对战结束即回满 HP 并清除异常状态，受伤没有实际影响。现在只重置战后即弃用的对手。玩家宝可梦的 HP 和异常状态按原作保留，需前往宝可梦中心或使用道具治疗。第 32 版加入空值保护，兼容空手开局。
    setEnemyMon((m) => (m ? { ...m, hp: m.maxHp, status: null, sleepTurns: undefined } : m))
  }, [])


  // 文风预设，可替换默认文风指令。
  const [stylePreset, setStylePresetState] = useState(() => {
    try {
      return localStorage.getItem('trainer-arena:style-preset') ?? ''
    } catch {
      return ''
    }
  })
  const setStylePreset = useCallback((val) => {
    setStylePresetState(val)
    try {
      localStorage.setItem('trainer-arena:style-preset', val)
    } catch {
      /* 存储被禁用时忽略。 */
    }
  }, [])

  // 正文预设采用 SillyTavern 聊天补全预设的 JSON 格式。null 表示未载入，沿用默认的 buildSystemPrompt。
  const [mainPreset, setMainPresetState] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:main-preset')
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })
  const setMainPreset = useCallback((val) => {
    setMainPresetState(val)
    try {
      if (val) localStorage.setItem('trainer-arena:main-preset', JSON.stringify(val))
      else localStorage.removeItem('trainer-arena:main-preset')
    } catch {
      /* 预设过大，无法写入 localStorage。当前会话仍可使用。 */
    }
  }, [])

  // 助手回复预填。先提供一段开头供 AI 续写，减少模型在回复开头直接拒绝的情况。导入时自动读取 preset.meta.assistantPrefill，用户可随后手动修改。
  const [assistantPrefill, setAssistantPrefill] = useState(() => {
    try {
      return localStorage.getItem('trainer-arena:assistant-prefill') ?? ''
    } catch {
      return ''
    }
  })
  const updateAssistantPrefill = useCallback((val) => {
    setAssistantPrefill(val)
    try {
      localStorage.setItem('trainer-arena:assistant-prefill', val)
    } catch {
      /* ignore */
    }
  }, [])

  // 多 API 方案中的战果分支配置。留空时使用主 apiConfig。可将“战败”和“逃跑”分支转到不同的模型或接口，例如成本较低或提示词更有针对性的模型。
  const [outcomeApiConfig, setOutcomeApiConfigState] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:outcome-api-config')
      if (saved) return JSON.parse(saved)
    } catch {
      /* ignore */
    }
    return { escaped: null, lose: null }
  })
  const setOutcomeApiConfig = useCallback((next) => {
    setOutcomeApiConfigState(next)
    try {
      localStorage.setItem('trainer-arena:outcome-api-config', JSON.stringify(next))
    } catch {
      /* ignore */
    }
  }, [])
  const [battleOpen, setBattleOpen] = useState(false)

  // 动画对战的独立裁判 API。null 表示使用主 API。
  const [animeApiConfig, setAnimeApiConfigState] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:anime-api')
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })
  const setAnimeApiConfig = useCallback((cfg) => {
    setAnimeApiConfigState(cfg)
    try {
      if (cfg) localStorage.setItem('trainer-arena:anime-api', JSON.stringify(cfg))
      else localStorage.removeItem('trainer-arena:anime-api')
    } catch { /* ignore */ }
  }, [])

  // 第 36 版：玩家和全队宝可梦各有一条 0–100 的饱腹度。每天 advanceStoryDate 自动为双方各扣 18 点。正文明确描写进食或劳累时，AI 也可用 [[HUNGER người+25]] 等标签更新。刷新后保留。
  const [hunger, setHungerState] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:hunger')
      if (saved) return JSON.parse(saved)
    } catch { /* ignore */ }
    return { player: 100, mon: 100 }
  })
  const setHunger = useCallback((next) => {
    setHungerState((cur) => {
      const resolved = typeof next === 'function' ? next(cur) : next
      const normalized = {
        player: Math.max(0, Math.min(100, Number(resolved?.player) || 0)),
        mon: Math.max(0, Math.min(100, Number(resolved?.mon) || 0)),
      }
      try { localStorage.setItem('trainer-arena:hunger', JSON.stringify(normalized)) } catch { /* ignore */ }
      return normalized
    })
  }, [])
  const adjustHunger = useCallback((deltas) => {
    setHungerState((cur) => {
      const next = {
        player: Math.max(0, Math.min(100, cur.player + (deltas.player ?? 0))),
        mon: Math.max(0, Math.min(100, cur.mon + (deltas.mon ?? 0))),
      }
      try { localStorage.setItem('trainer-arena:hunger', JSON.stringify(next)) } catch { /* ignore */ }
      return next
    })
  }, [])

  // 第 32 版：在角色创建画面设置性别、年龄、外貌、出身及自定义身份，固定写入提示词。
  const [playerCharacter, setPlayerCharacterState] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:player-character')
      if (saved) return JSON.parse(saved)
    } catch { /* ignore */ }
    return { gender: '', age: '', appearance: '', originRegionKey: '', originAreaKey: '', customIdentity: null }
  })
  const setPlayerCharacter = useCallback((next) => {
    setPlayerCharacterState(next)
    try { localStorage.setItem('trainer-arena:player-character', JSON.stringify(next)) } catch { /* ignore */ }
  }, [])

  // 第 32 版：由玩家设定起始日期，AI 通过 [[DATE +N]] 或 [[DATE buổi=...]] 推进时间。日期用于保持叙事一致，并为笔记中的 FACT 添加时间标记。时段沿用存档协议键。
  const [storyDate, setStoryDateState] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:story-date')
      if (saved) return JSON.parse(saved)
    } catch { /* ignore */ }
    return { day: 1, month: 4, year: 2000, part: 'sáng' }
  })
  const setStoryDate = useCallback((next) => {
    setStoryDateState(next)
    try { localStorage.setItem('trainer-arena:story-date', JSON.stringify(next)) } catch { /* ignore */ }
  }, [])
  // 使用 Date 累加天数。通过 setFullYear 避免 JavaScript 将 40 年等较小年份转换成 1940 年。跨日后自动回到早晨。
  const advanceStoryDate = useCallback((days, part) => {
    setStoryDateState((cur) => {
      let next = { ...cur }
      if (days > 0) {
        const dt = new Date(2000, 0, 1)
        dt.setFullYear(cur.year, cur.month - 1, cur.day)
        dt.setDate(dt.getDate() + days)
        next = { day: dt.getDate(), month: dt.getMonth() + 1, year: dt.getFullYear(), part: 'sáng' }
      }
      if (part) next.part = part
      try { localStorage.setItem('trainer-arena:story-date', JSON.stringify(next)) } catch { /* ignore */ }
      return next
    })
    // 第 36 版：按时间更新饱腹度。每天玩家和全队各消耗 18 点。
    if (days > 0) adjustHunger({ player: -18 * days, mon: -18 * days })
  }, [adjustHunger])

  // 第 36 版：独立状态更新 API。辅助模型读取正文并补全主模型遗漏的状态标签。null 表示关闭，配置为 {baseUrl, apiKey, model}，可在设置中加载模型。
  const [stateApiConfig, setStateApiConfigState] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:state-api')
      if (saved) return JSON.parse(saved)
    } catch { /* ignore */ }
    return null
  })
  const setStateApiConfig = useCallback((cfg) => {
    setStateApiConfigState(cfg)
    try {
      if (cfg) localStorage.setItem('trainer-arena:state-api', JSON.stringify(cfg))
      else localStorage.removeItem('trainer-arena:state-api')
    } catch { /* ignore */ }
  }, [])
  const [stateApiConfig2, setStateApiConfig2State] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:state-api-2')
      if (saved) return JSON.parse(saved)
    } catch { /* ignore */ }
    return null
  })
  const setStateApiConfig2 = useCallback((cfg) => {
    setStateApiConfig2State(cfg)
    try {
      if (cfg) localStorage.setItem('trainer-arena:state-api-2', JSON.stringify(cfg))
      else localStorage.removeItem('trainer-arena:state-api-2')
    } catch { /* ignore */ }
  }, [])

  // 第 31 版：玩家身份决定剧情导演的情境池，也会写入系统提示词。有效键参见 data/storyDirector.js 中的 IDENTITIES。刷新后保留。
  const [playerIdentity, setPlayerIdentityState] = useState(() => {
    try { return localStorage.getItem('trainer-arena:player-identity') || 'wanderer' } catch { return 'wanderer' }
  })
  const setPlayerIdentity = useCallback((key) => {
    setPlayerIdentityState(key)
    try { localStorage.setItem('trainer-arena:player-identity', key) } catch { /* ignore */ }
  }, [])

  // 第 29 版：长期记忆 API。向量嵌入是启用记忆的必要条件，重排可选，用于重新评估相关度。两者的接口独立于聊天补全及主 apiConfig，均配置 {baseUrl, apiKey, model}。嵌入调用 POST /embeddings，重排调用 POST /rerank（Jina、Cohere 或 vLLM 格式）。null 表示关闭相应功能。
  const [memoryApiConfig, setMemoryApiConfigState] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:memory-api')
      if (saved) {
        const parsed = JSON.parse(saved)
        return { embedding: parsed.embedding ?? null, rerank: parsed.rerank ?? null }
      }
    } catch { /* ignore */ }
    return { embedding: null, rerank: null }
  })
  const setMemoryApiConfig = useCallback((next) => {
    setMemoryApiConfigState(next)
    try { localStorage.setItem('trainer-arena:memory-api', JSON.stringify(next)) } catch { /* ignore */ }
  }, [])

  // 状态栏中的玩家资料，包括年龄、金钱和头像。
  const [playerProfile, setPlayerProfileState] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:player-profile')
      return saved ? JSON.parse(saved) : { age: 16, money: 3000, avatarUrl: '' }
    } catch {
      return { age: 16, money: 3000, avatarUrl: '' }
    }
  })
  const setPlayerProfile = useCallback((next) => {
    setPlayerProfileState((cur) => {
      const resolved = typeof next === 'function' ? next(cur) : next
      try { localStorage.setItem('trainer-arena:player-profile', JSON.stringify(resolved)) } catch { /* ignore */ }
      return resolved
    })
  }, [])

  // 旧存档只迁移一次。旧版强制所有身份以 ₽3,000 开局。仅将富裕身份补至对应起始金额，避免玩家消费后反复补款。
  useEffect(() => {
    if (!gameStarted || Number(playerProfile?.identityEconomyVersion) >= 1) return
    const identityStart = startingMoneyForIdentity(playerIdentity, playerCharacter)
    setPlayerProfile((cur) => ({
      ...(cur ?? {}),
      money: identityStart > 3000 ? Math.max(Number(cur?.money) || 0, identityStart) : Number(cur?.money) || 0,
      identityEconomyVersion: 1,
    }))
  }, [gameStarted, playerCharacter, playerIdentity, playerProfile?.identityEconomyVersion, setPlayerProfile])

  // 现实模式下宝可梦可能攻击人类，按身体部位记录伤势。0 为完好，数值随伤势增加，100 表示部位缺失或完全损毁，在人体图上显示为黑色。
  const DEFAULT_BODY = { head: 0, torso: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0 }
  const [bodyStatus, setBodyStatusState] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:body-status')
      return saved ? { ...DEFAULT_BODY, ...JSON.parse(saved) } : { ...DEFAULT_BODY }
    } catch {
      return { ...DEFAULT_BODY }
    }
  })
  // 第 45 版：和其他持久化设置函数一样，也支持函数式更新。
  const setBodyStatus = useCallback((next) => {
    setBodyStatusState((cur) => {
      const resolved = typeof next === 'function' ? next(cur) : next
      try { localStorage.setItem('trainer-arena:body-status', JSON.stringify(resolved)) } catch { /* ignore */ }
      return resolved
    })
  }, [])

  // 状态栏中的六只宝可梦。当前出战个体仍为 playerMon。
  const [party, setPartyState] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:party')
      return saved ? dedupePokemonRecords(JSON.parse(saved)).map((mon) => ensurePokemonIdentity(mon, trainerId)) : []
    } catch {
      return []
    }
  })
  // 第 36 版：支持函数式更新。吸取 setPlayerMon 崩溃的教训，所有持久化设置函数都必须兼容直接传值和传入函数。
  const setParty = useCallback((next, { allowProgressReset = false } = {}) => {
    setPartyState((cur) => {
      const raw = dedupePokemonRecords(typeof next === 'function' ? next(cur) : next).slice(0, 6)
      // 第 70 版：玩家曾反馈状态栏等级退回 Lv.5，队伍也存在旧数据覆盖问题。按 uid 对每个队员应用与 setPlayerMon 相同的等级回退保护。
      const resolved = (allowProgressReset ? raw : guardPartyRegression(cur, raw)).map((mon) => ensurePokemonIdentity(mon, mon?.currentTrainerId ?? trainerId))
      try { localStorage.setItem('trainer-arena:party', JSON.stringify(resolved)) } catch { /* ignore */ }
      return resolved
    })
  }, [trainerId])

  // 第 71 版：PC 盒子不受队伍六只上限限制。此前第七只宝可梦仅会留下“已送回家”的日志，实际数据却丢失。现在会存入 PC，可在宝可梦中心的电脑中取出。
  const [pcBox, setPcBoxState] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:pc-box')
      return saved ? dedupePokemonRecords(JSON.parse(saved)).map((mon) => ensurePokemonIdentity(mon, trainerId)) : []
    } catch {
      return []
    }
  })
  const setPcBox = useCallback((next) => {
    setPcBoxState((cur) => {
      const resolved = dedupePokemonRecords(typeof next === 'function' ? next(cur) : next)
        .map((mon) => ensurePokemonIdentity(mon, mon?.currentTrainerId ?? trainerId))
      try { localStorage.setItem('trainer-arena:pc-box', JSON.stringify(resolved)) } catch { /* ignore */ }
      return resolved
    })
  }, [trainerId])

  // 第 117 版：沙盒初始化是独立事务，不依赖 AI 开场。若界面、React 批处理或提供程序出错，导致已确定的队员在开局前缺失，待处理清单会按 UID 和来源补齐一次后关闭。
  useEffect(() => {
    if (!gameStarted || normalizeGameMode(storyTone) !== 'sandbox') return
    const manifest = loadSandboxBootstrap()
    if (!manifest || manifest.status !== 'pending' || manifest.trainerId !== trainerId) return
    const currentParty = [...(party ?? [])]
    const currentPc = [...(pcBox ?? [])]
    const hasMon = (mon) => [...currentParty, ...currentPc].some((owned) =>
      (mon?.uid && owned?.uid === mon.uid)
      || (mon?.acquisitionSourceId && owned?.acquisitionSourceId === mon.acquisitionSourceId),
    )
    let repaired = false
    for (const expected of [...(manifest.party ?? []), ...(manifest.pc ?? [])]) {
      if (!expected || hasMon(expected)) continue
      const wantedInParty = (manifest.party ?? []).some((mon) => mon?.uid === expected.uid || (mon?.acquisitionSourceId && mon.acquisitionSourceId === expected.acquisitionSourceId))
      if (wantedInParty && currentParty.length < 6) currentParty.push(expected)
      else currentPc.push(expected)
      repaired = true
    }
    if (repaired) {
      setParty(currentParty)
      setPcBox(currentPc)
      if (!playerMon && currentParty[0]) setPlayerMon(currentParty[0])
      console.warn('[sandbox-bootstrap] 已在开场前恢复遗漏的初始宝可梦')
    }
    completeSandboxBootstrap(trainerId)
  // 清单只存在 localStorage 中。此副作用须在游戏开始或持有关系改变时运行。
  }, [gameStarted, storyTone?.difficulty, trainerId, party, pcBox])

  // 置顶招式属于具体的宝可梦个体。出战位、队伍和 PC 中须同步更新，以免换队或重新加载时丢失。
  const setPokemonMoveStar = useCallback((target, targetMoveId, starred) => {
    const update = (mon) => isSameMon(mon, target) ? setMoveStar(mon, targetMoveId, starred) : mon
    setPlayerMon((cur) => update(cur))
    setParty((cur) => (cur ?? []).map(update))
    setPcBox((cur) => (cur ?? []).map(update))
  }, [setParty, setPcBox, setPlayerMon])

  // 昵称是所有模式均可用的个体属性。留空时显示种类名。
  const setPokemonNickname = useCallback((target, nickname) => {
    const clean = String(nickname ?? '').trim().slice(0, 40)
    const update = (mon) => isSameMon(mon, target) ? { ...mon, nickname: clean || undefined } : mon
    setPlayerMon((cur) => update(cur))
    setParty((cur) => (cur ?? []).map(update))
    setPcBox((cur) => (cur ?? []).map(update))
  }, [setParty, setPcBox, setPlayerMon])

  // 队伍和 PC 分别存储持有记录。旧存档错误或相邻回调可能将同一个体写入两个 localStorage 键，仅在各数组内部去重无法发现。优先保留队伍个体，PC 依据 uid 或稳定的来源消息标识移除副本。
  useEffect(() => {
    const partyUids = new Set((party ?? []).map((mon) => mon?.uid).filter(Boolean))
    const partySources = new Set((party ?? []).map((mon) => mon?.acquisitionSourceId).filter(Boolean))
    setPcBox((cur) => {
      const filtered = (cur ?? []).filter((mon) =>
        !(mon?.uid && partyUids.has(mon.uid))
        && !(mon?.acquisitionSourceId && partySources.has(mon.acquisitionSourceId)),
      )
      return filtered.length === (cur ?? []).length ? cur : filtered
    })
  }, [party, setPcBox])


  // 第 108 版：自动清除旧版已删除剧情分支留下的宝可梦。初始、开场和交换个体的来源不含 assistant- 前缀，不受影响。仅在聊天记录变化时运行，以免在提交语义状态到插入 AI 消息的短暂间隙误删个体。
  useEffect(() => {
    if (!gameStarted) return
    const liveMessageIds = new Set((messages ?? []).map((message) => message?.id).filter(Boolean))
    const isOrphan = (mon) => {
      const sourceMessageId = assistantSourceMessageId(mon)
      return Boolean(sourceMessageId && !liveMessageIds.has(sourceMessageId))
    }
    const currentParty = party ?? []
    const currentPc = pcBox ?? []
    if (!currentParty.some(isOrphan) && !currentPc.some(isOrphan) && !isOrphan(playerMon)) return
    const nextParty = currentParty.filter((mon) => !isOrphan(mon))
    const nextPc = currentPc.filter((mon) => !isOrphan(mon))
    setParty(nextParty)
    setPcBox(nextPc)
    if (isOrphan(playerMon)) setPlayerMon(nextParty[0] ?? null)
    console.warn('[branch-repair] 已移除来源消息不在当前剧情分支中的宝可梦')
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, gameStarted])

  // 第 87 版：结构化世界进度，包括徽章、任务、阵营、声望、法律及通缉状态。
  const [worldProgress, setWorldProgressState] = useState(() => {
    try { return normalizeWorldProgress(JSON.parse(localStorage.getItem('trainer-arena:world-progress') || 'null')) } catch { return { ...DEFAULT_WORLD_PROGRESS } }
  })
  const setWorldProgress = useCallback((next) => {
    setWorldProgressState((cur) => {
      const resolved = normalizeWorldProgress(typeof next === 'function' ? next(cur) : next)
      try { localStorage.setItem('trainer-arena:world-progress', JSON.stringify(resolved)) } catch { /* ignore */ }
      return resolved
    })
  }, [])

  // 第 105 版：语义状态引擎的自定义动态变量。核心结构无法预见玩家自创的所有权限、资产、设备或规则。用稳定的键保存开放变量，开发者无需为每个新想法另加 [[TAG]]。
  const [dynamicState, setDynamicStateState] = useState(() => {
    try { return normalizeDynamicState(JSON.parse(localStorage.getItem('trainer-arena:dynamic-state') || 'null')) } catch { return normalizeDynamicState(null) }
  })
  const setDynamicState = useCallback((next) => {
    setDynamicStateState((cur) => {
      const resolved = normalizeDynamicState(typeof next === 'function' ? next(cur) : next)
      try { localStorage.setItem('trainer-arena:dynamic-state', JSON.stringify(resolved)) } catch { /* ignore */ }
      return resolved
    })
  }, [])


  useEffect(() => {
    if (!gameStarted) return
    const liveMessageIds = new Set((messages ?? []).map((message) => message?.id).filter(Boolean))
    setDynamicState((cur) => {
      const values = cur?.values ?? {}
      let changed = false
      const nextValues = {}
      for (const [key, entry] of Object.entries(values)) {
        const source = entry?.sourceMessageId
        if (source && String(source).startsWith('assistant-') && !liveMessageIds.has(source)) { changed = true; continue }
        nextValues[key] = entry
      }
      return changed ? { ...cur, values: nextValues } : cur
    })
  }, [messages, gameStarted, setDynamicState])

  // 蛋、露营和华丽大赛使用独立状态，避免将个体数据塞进任务日志。奖章及证章仍保存在宝可梦身上。
  const [pokemonLife, setPokemonLifeState] = useState(() => {
    try { return normalizePokemonLife(JSON.parse(localStorage.getItem('trainer-arena:pokemon-life') || 'null')) } catch { return { ...DEFAULT_POKEMON_LIFE } }
  })
  const setPokemonLife = useCallback((next) => {
    setPokemonLifeState((cur) => {
      const resolved = normalizePokemonLife(typeof next === 'function' ? next(cur) : next)
      try { localStorage.setItem('trainer-arena:pokemon-life', JSON.stringify(resolved)) } catch { /* ignore */ }
      return resolved
    })
  }, [])

  const [tradeState, setTradeStateState] = useState(() => {
    try { return normalizeTradeState(JSON.parse(localStorage.getItem('trainer-arena:trade-state') || 'null')) } catch { return { ...DEFAULT_TRADE_STATE } }
  })
  const setTradeState = useCallback((next) => {
    setTradeStateState((cur) => {
      const resolved = normalizeTradeState(typeof next === 'function' ? next(cur) : next)
      try { localStorage.setItem('trainer-arena:trade-state', JSON.stringify(resolved)) } catch { /* ignore */ }
      return resolved
    })
  }, [])


  /* 在宝可梦中心为全队回满 HP 并清除异常状态。 */
  const healAll = useCallback(() => {
    setPlayerMon(healPartyMember)
    setParty((cur) => (cur ?? []).map(healPartyMember))
  }, [setPlayerMon, setParty])

  // 背包存放商店购买的道具，供对战或剧情中使用。
  const [inventory, setInventoryState] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:inventory')
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })
  const setInventory = useCallback((next) => {
    setInventoryState((cur) => {
      const resolved = typeof next === 'function' ? next(cur) : next
      try { localStorage.setItem('trainer-arena:inventory', JSON.stringify(resolved)) } catch { /* ignore */ }
      return resolved
    })
  }, [])

  // 第 114 版：修复旧存档把名称以 -ite 结尾的道具当作超级石的问题。包含 Elite 等词的道具可能因此带有 megaStone 或 holdable 标记并被自动携带。将其从携带栏移出，归还一件至背包，再由道具描述协议补全元数据。按 UID 去重，避免出战位和队伍重复返还。
  useEffect(() => {
    const fakeHeld = (held) => {
      if (!held || typeof held !== 'object') return false
      if (held.megaStone && !isCanonicalMegaStoneId(held.id ?? held.name)) return true
      if ((held.zCrystal || held.zType) && !isCanonicalZCrystalId(held.id ?? held.name)) return true
      return false
    }
    const seenMon = new Set()
    const recovered = []
    for (const mon of [playerMon, ...(party ?? []), ...(pcBox ?? [])]) {
      if (!mon || !fakeHeld(mon.heldItem)) continue
      const monKey = mon.uid || mon.pokemonId || `${mon.species ?? mon.name}:${mon.level ?? 0}`
      if (seenMon.has(monKey)) continue
      seenMon.add(monKey)
      recovered.push(mon.heldItem)
    }
    if (!recovered.length) return
    const repair = (mon) => (mon && fakeHeld(mon.heldItem) ? { ...mon, heldItem: null } : mon)
    setPlayerMon((cur) => repair(cur))
    setParty((cur) => (cur ?? []).map(repair))
    setPcBox((cur) => (cur ?? []).map(repair))
    setInventory((cur) => {
      const next = [...(cur ?? [])]
      for (const held of recovered) {
        const name = held.name ?? held.id ?? '剧情道具'
        const existing = resolveInventoryItemByName(name, next)
        const descriptor = existing ?? createCustomItemDescriptor(name, { category: 'misc' })
        if (!descriptor) continue
        const at = next.findIndex((item) => item.id === descriptor.id)
        if (at >= 0) next[at] = { ...next[at], qty: (Number(next[at].qty) || 0) + 1, descriptionStatus: 'needs-enrichment' }
        else next.push({ ...descriptor, qty: 1, descriptionStatus: 'needs-enrichment' })
      }
      return next
    })
  }, [playerMon, party, pcBox, setInventory, setParty, setPcBox, setPlayerMon])

  // 第 73–74 版：立即按自定义能力同步存档。若旧存档启用了内置的满个体值或满努力值天赋，仅移除带 perkMark 标记的加成，以免选项删除后效果永久保留。不改动无标记个体。若 customPower 明确要求满值，仍按玩家设定应用。
  useEffect(() => {
    const effects = resolveMechanicEffects(playerTraits)
    const syncMon = (mon) => {
      if (!mon) return mon
      return effects.maxIvEv
        ? applyPerksToMon(mon, playerTraits)
        : normalizeLegacyPerkBoost(mon, playerTraits)
    }

    setInventory((cur) => syncTraitGrantedItems(cur, playerTraits))
    setPlayerMon((cur) => syncMon(cur))
    setParty((cur) => (cur ?? []).map(syncMon))
    setPcBox((cur) => (cur ?? []).map(syncMon))
  }, [playerTraits, setInventory, setParty, setPcBox, setPlayerMon])

  // NPC 关系，好感度范围为 −100 至 100。
  const [relationships, setRelationshipsState] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:relationships')
      return saved ? JSON.parse(saved) : []
    } catch {
      return []
    }
  })
  // 第 45 版：所有持久化设置函数统一支持函数式更新。
  const setRelationships = useCallback((next) => {
    setRelationshipsState((cur) => {
      const resolved = typeof next === 'function' ? next(cur) : next
      try { localStorage.setItem('trainer-arena:relationships', JSON.stringify(resolved)) } catch { /* ignore */ }
      return resolved
    })
  }, [])

  // 玩家在九大地区地图上的位置，见 src/data/regions.js。null 表示尚未确定，野生遭遇默认使用 8–15 级。AI 正文提到地点时由 RoleplayChat 中的 detectMentionedArea 自动更新，玩家也可在地图面板手动选择。
  const [playerLocation, setPlayerLocationState] = useState(() => {
    try {
      const saved = localStorage.getItem('trainer-arena:player-location')
      return saved ? normalizeMapLocation(JSON.parse(saved)) : null
    } catch {
      return null
    }
  })
  const setPlayerLocation = useCallback((next) => {
    setPlayerLocationState((cur) => {
      const raw = typeof next === 'function' ? next(cur) : next
      const loc = normalizeMapLocation(raw)
      try {
        if (loc) localStorage.setItem('trainer-arena:player-location', JSON.stringify(loc))
        else localStorage.removeItem('trainer-arena:player-location')
      } catch {
        /* ignore */
      }
      return loc
    })
  }, [])

  // 启动时从 Showdown 加载完整图鉴，涵盖所有世代、超级进化与超极巨化。加载完成前或因网络、跨域等原因失败时，使用 POKEMON_SPECIES 内置的第一世代 151 种宝可梦。
  const [pokedexSpecies, setPokedexSpecies] = useState(POKEMON_SPECIES)
  const [pokedexStatus, setPokedexStatus] = useState('idle') // idle|loading|ready|error
  const [pokedexError, setPokedexError] = useState(null)

  // 第 86 版：旅程图鉴记录当前存档的已见和已捕获进度，与上面的种类数据库分开。使用 trainer-arena:* 键，自动随三个存档位和导出文件保存，无需修改 saveManager。
  const [pokedexRecords, setPokedexRecordsState] = useState(() => {
    try {
      return normalizePokedexRecords(JSON.parse(localStorage.getItem('trainer-arena:pokedex-records') || '{}'))
    } catch {
      return {}
    }
  })
  const setPokedexRecords = useCallback((next) => {
    setPokedexRecordsState((cur) => {
      const resolved = normalizePokedexRecords(typeof next === 'function' ? next(cur) : next)
      try { localStorage.setItem('trainer-arena:pokedex-records', JSON.stringify(resolved)) } catch { /* ignore */ }
      return resolved
    })
  }, [])
  const markPokedexSeen = useCallback((subject, meta = {}) => {
    setPokedexRecordsState((cur) => {
      const next = recordPokedexEncounter(cur, subject, { ...meta, caught: false }, pokedexSpecies)
      if (next === cur) return cur
      try { localStorage.setItem('trainer-arena:pokedex-records', JSON.stringify(next)) } catch { /* ignore */ }
      return next
    })
  }, [pokedexSpecies])
  const markPokedexCaught = useCallback((subject, meta = {}) => {
    setPokedexRecordsState((cur) => {
      const next = recordPokedexEncounter(cur, subject, { ...meta, caught: true }, pokedexSpecies)
      if (next === cur) return cur
      try { localStorage.setItem('trainer-arena:pokedex-records', JSON.stringify(next)) } catch { /* ignore */ }
      return next
    })
  }, [pokedexSpecies])

  useEffect(() => {
    let cancelled = false
    setPokedexStatus('loading')
    loadFullPokedex()
      .then((list) => {
        if (cancelled) return
        if (list?.length) {
          setPokedexSpecies(list)
          setPokedexStatus('ready')
        }
      })
      .catch((err) => {
        if (cancelled) return
        setPokedexStatus('error')
        setPokedexError(err.message)
        // 保留内置的第一世代 151 种宝可梦，应用仍能正常使用。
      })
    return () => {
      cancelled = true
    }
  }, [])

  // 第 86 版之前旧存档已拥有的宝可梦应自动标为“已捕获”。该副作用还覆盖对战、狩猎地带、[[POKEMON]] 和 PC 等所有获得途径，无需依赖模型另写图鉴标签。
  useEffect(() => {
    const owned = [...(party ?? []), ...(pcBox ?? []), playerMon].filter(Boolean)
    if (!owned.length) return
    setPokedexRecordsState((cur) => {
      let next = cur
      for (const mon of owned) {
        next = recordPokedexEncounter(next, mon, { caught: true, source: 'owned' }, pokedexSpecies)
      }
      if (next === cur) return cur
      try { localStorage.setItem('trainer-arena:pokedex-records', JSON.stringify(next)) } catch { /* ignore */ }
      return next
    })
  }, [party, pcBox, playerMon, pokedexSpecies])

  // 第 81 版：为旧存档补齐特性、亲密度及装备元数据。进化奇石需判断该个体能否继续进化，旧版携带物可能只有一段文字。Showdown 图鉴加载后统一规范化一次，保留 uid，避免刷新时改变特性或道具。
  useEffect(() => {
    if (pokedexStatus !== 'ready') return
    // 第 100 版：除获得宝可梦的消息外，还检查后续回合，尤其是进化或形态变化时的性别描述。只从新到旧检查已确认的 AI 正文，让最新证据优先于旧随机结果或存档。
    const genderFromNarrativeHistory = (mon, entry) => {
      const candidates = (messages ?? []).filter((message) => message?.role === 'assistant').slice().reverse()
      const aliases = [entry?.name, entry?.species, mon?.evolvedFrom]
      for (const message of candidates) {
        const story = message.meta?.evidenceText || message.content || ''
        const inferred = inferPokemonGenderForMonFromStory(story, mon, aliases)
        if (inferred) return { gender: inferred, messageId: message.id ?? null }
      }
      return null
    }
    const upgrade = (mon, useNarrativeHistory = true) => {
      if (!mon) return mon
      const key = abilityId(mon.species ?? mon.name)
      const entry = (pokedexSpecies ?? []).find((item) =>
        abilityId(item.species) === key || abilityId(item.name) === key,
      )
      const narrativeGender = useNarrativeHistory ? genderFromNarrativeHistory(mon, entry) : null
      const withGender = ensurePokemonGender(narrativeGender
        ? {
          ...mon,
          gender: narrativeGender.gender,
          genderSource: 'story',
          ...(narrativeGender.messageId ? { genderEvidenceMessageId: narrativeGender.messageId } : {}),
        }
        : mon, entry)
      const normalized = ensureMonAbility(normalizeFriendship(withGender, entry?.baseFriendship), pokedexSpecies)
      // 第 111 版：早期存档可能只有 HP，缺少能力值、种族值、个体值或努力值。按图鉴确定性补齐，刷新时不重新随机生成个体。
      const hydrated = {
        ...normalized,
        species: normalized.species ?? entry?.species ?? normalized.name,
        spriteId: normalized.spriteId ?? entry?.spriteId ?? entry?.species ?? normalized.species,
        types: normalized.types?.length ? normalized.types : (entry?.types ?? []),
        baseStats: normalized.baseStats ?? entry?.baseStats ?? null,
        ivs: normalized.ivs ?? { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 },
        evs: normalized.evs ?? { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 },
        nature: normalized.nature ?? 'Hardy',
        heldItem: normalizeHeldItem(normalized.heldItem),
        hasEvo: entry?.hasEvo ?? normalized.hasEvo ?? false,
        hasPrevo: entry?.hasPrevo ?? normalized.hasPrevo ?? false,
        baseSpeciesId: normalized.baseSpeciesId ?? entry?.baseSpeciesId ?? null,
      }
      const missingStats = !hydrated.stats || ['hp','atk','def','spa','spd','spe'].some((key) => !Number.isFinite(Number(hydrated.stats?.[key])))
      return missingStats && hydrated.baseStats ? recomputeMonStats(hydrated) : hydrated
    }
    setPlayerMon((cur) => upgrade(cur))
    setParty((cur) => (cur ?? []).map(upgrade))
    setPcBox((cur) => (cur ?? []).map(upgrade))
    setEnemyMon((cur) => upgrade(cur, false))
    // 一并修复历史记录中的对手快照，保证重新打开旧对战或旧回合时，对手和状态栏个体都能显示正确的性别与图像。
    setMessages((cur) => (cur ?? []).map((message) => {
      let changed = false
      const next = { ...message }
      const upgradeOne = (mon) => {
        const upgraded = upgrade(mon, false)
        if (upgraded !== mon) changed = true
        return upgraded
      }
      if (message.enemySnapshot) next.enemySnapshot = upgradeOne(message.enemySnapshot)
      if (Array.isArray(message.enemySnapshots)) next.enemySnapshots = message.enemySnapshots.map(upgradeOne)
      if (message.battleRuntime?.enemy) next.battleRuntime = { ...message.battleRuntime, enemy: upgradeOne(message.battleRuntime.enemy) }
      if (Array.isArray(message.doubleBattleRuntime?.enemies)) {
        next.doubleBattleRuntime = { ...message.doubleBattleRuntime, enemies: message.doubleBattleRuntime.enemies.map(upgradeOne) }
      }
      return changed ? next : message
    }))
  }, [pokedexStatus, pokedexSpecies, setMessages, setParty, setPcBox, setPlayerMon])

  // 实际招式数据及按等级习得的招式表与图鉴同时加载。完成前 movesDb 为 null，pokemonSpecies.js 的 pickMoves() 自动使用固定的同属性加成招式。
  const [movesDb, setMovesDb] = useState(null)
  const [movesDbStatus, setMovesDbStatus] = useState('idle') // idle|loading|ready|error
  const [movesDbError, setMovesDbError] = useState(null)

  useEffect(() => {
    let cancelled = false
    setMovesDbStatus('loading')
    Promise.all([loadMovesData(), loadLearnsets()])
      .then(([movesData, learnsets]) => {
        if (cancelled) return
        // movesData.damaging 包含造成伤害的招式，供回合制对战使用。保留原字段 moves 以兼容既有代码。movesData.all 包含变化招式在内的所有招式，供动画对战和自动补全使用。
        setMovesDb({ moves: movesData.damaging, allMoves: movesData.all, learnsets })
        setMovesDbStatus('ready')
      })
      .catch((err) => {
        if (cancelled) return
        setMovesDbStatus('error')
        setMovesDbError(err.message)
        // movesDb 保持为 null，所有创建宝可梦的流程会自动使用旧版招式方案。
      })
    return () => {
      cancelled = true
    }
  }, [])


  // 第 98 版：招式表就绪后修复旧存档，自动补全所有符合等级的招式，保留 PP 和星标，取消四招限制。
  useEffect(() => {
    if (movesDbStatus !== 'ready' || !movesDb?.allMoves) return
    const repair = (mon) => repairOwnedMonMoves(mon, movesDb)
    setPlayerMon((cur) => repair(cur))
    setParty((cur) => (cur ?? []).map(repair))
    setPcBox((cur) => (cur ?? []).map(repair))
  }, [movesDb, movesDbStatus, setParty, setPcBox, setPlayerMon])


  // 第 83 版：野生宝可梦和 NPC 可能在招式表就绪前创建，导致快照一直使用备用招式，或让低等级训练家掌握过强的招式学习器招式。数据就绪后，修复当前对手及消息中的快照，只更新招式，不重置 HP、异常状态或对战运行数据。
  useEffect(() => {
    if (movesDbStatus !== 'ready' || !movesDb?.allMoves || !pokedexSpecies?.length) return
    const findEntry = (mon) => {
      const key = abilityId(mon?.species ?? mon?.name)
      return (pokedexSpecies ?? []).find((entry) =>
        abilityId(entry.species) === key || abilityId(entry.name) === key,
      ) ?? null
    }
    const repairEncounter = (mon) => {
      if (!mon) return mon
      const entry = findEntry(mon)
      return entry ? repairEncounterMonMoves(mon, entry, movesDb, playerMon?.types ?? null) : mon
    }
    setEnemyMon((cur) => repairEncounter(cur))
    setMessages((cur) => (cur ?? []).map((message) => {
      let changed = false
      const next = { ...message }
      if (message.enemySnapshot) {
        const repaired = repairEncounter(message.enemySnapshot)
        if (repaired !== message.enemySnapshot) {
          next.enemySnapshot = repaired
          changed = true
        }
      }
      if (Array.isArray(message.enemySnapshots)) {
        const repaired = message.enemySnapshots.map(repairEncounter)
        if (repaired.some((mon, index) => mon !== message.enemySnapshots[index])) {
          next.enemySnapshots = repaired
          if (repaired[0]) next.enemySnapshot = repaired[0]
          changed = true
        }
      }
      if (message.battleRuntime?.enemy) {
        const repaired = repairEncounter(message.battleRuntime.enemy)
        if (repaired !== message.battleRuntime.enemy) {
          next.battleRuntime = { ...message.battleRuntime, enemy: repaired }
          changed = true
        }
      }
      if (Array.isArray(message.doubleBattleRuntime?.enemies)) {
        const repaired = message.doubleBattleRuntime.enemies.map(repairEncounter)
        if (repaired.some((mon, index) => mon !== message.doubleBattleRuntime.enemies[index])) {
          next.doubleBattleRuntime = { ...message.doubleBattleRuntime, enemies: repaired }
          changed = true
        }
      }
      return changed ? next : message
    }))
  }, [movesDb, movesDbStatus, playerMon?.types, pokedexSpecies, setEnemyMon, setMessages])

  const value = {
    uiLanguage,
    setUiLanguage,
    moveNameMode,
    setMoveNameMode,
    moveNameTranslationStatus,
    moveNameTranslationError,
    getMoveDisplayName, zhMoveNames,
    adminMode,
    unlockAdmin,
    lockAdmin,
    apiConfig,
    setApiConfig,
    chatPreferences,
    setChatPreferences,
    character,
    setCharacter,
    worldbook,
    setWorldbook,
    messages,
    setMessages,
    resetChat,
    storyTone, setStoryTone,
    playerTraits, setPlayerTraits,
    storageFull,
    gameStarted,
    setGameStarted,
    playerName,
    setPlayerName,
    trainerId,
    trainerCode,
    resetTrainerIdentity,
    playerMon,
    setPlayerMon,
    enemyMon,
    setEnemyMon,
    resetBattle,
    battleOpen,
    setBattleOpen,
    playerLocation,
    setPlayerLocation,
    animeApiConfig,
    setAnimeApiConfig,
    memoryApiConfig,
    setMemoryApiConfig,
    playerIdentity,
    setPlayerIdentity,
    hunger,
    setHunger,
    adjustHunger,
    stateApiConfig,
    setStateApiConfig,
    stateApiConfig2,
    setStateApiConfig2,
    playerCharacter,
    setPlayerCharacter,
    storyDate,
    setStoryDate,
    advanceStoryDate,
    playerProfile,
    setPlayerProfile,
    bodyStatus,
    setBodyStatus,
    party,
    setParty,
    pcBox,
    setPcBox,
    setPokemonMoveStar,
    setPokemonNickname,
    worldProgress,
    setWorldProgress,
    dynamicState,
    setDynamicState,
    pokemonLife,
    setPokemonLife,
    tradeState,
    setTradeState,
    healAll,
    relationships,
    setRelationships,
    inventory,
    setInventory,
    pokedexSpecies,
    pokedexStatus,
    pokedexError,
    pokedexRecords,
    setPokedexRecords,
    markPokedexSeen,
    markPokedexCaught,
    movesDb,
    movesDbStatus,
    movesDbError,
    stylePreset,
    setStylePreset,
    mainPreset,
    setMainPreset,
    assistantPrefill,
    updateAssistantPrefill,
    outcomeApiConfig,
    setOutcomeApiConfig,
  }

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>
}

export function useGame() {
  const ctx = useContext(GameContext)
  if (!ctx) throw new Error('useGame 必须在 <GameProvider> 中使用')
  return ctx
}

export const healPartyMember = (m) => (m ? {
  ...m,
  hp: m.maxHp,
  status: null,
  sleepTurns: undefined,
  toxicCounter: undefined,
  moves: (m.moves ?? []).map((move) => ({ ...move, currentPp: Math.max(1, Number(move.maxPp ?? move.pp) || 35) })),
} : m)
