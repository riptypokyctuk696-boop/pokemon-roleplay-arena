import { moveChangeKey, patchMoveList, verifiedMoveEvidence } from '../utils/pokemonMoveChanges.js'
import { previewFreePokemonEdit, applyFreePokemonEdit } from '../utils/pokemonFreeEdit.js'
import { buildDoubleOpponent, isWildDouble } from '../data/battleCapture.js'
import React, { useState, useRef, useEffect } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { chatCompletion, polishProse } from '../services/aiClient.js'
import { createSemanticSession, semanticCandidates } from '../services/semanticStateEngine.js'
import { auditTargets, filterGameplayEchoes, gameplayManifestFromReceipt, inspectGameplayReceipt, needsNarrativeExtraction, selectRelevantDynamicState } from '../services/gameplayEngine.js'
import { commitGameplay, gameplayProgress, gameplaySource, purchaseChanges } from '../services/gameplayLedger.js'
import { generateActionChoices } from '../services/actionChoiceGenerator.js'
import { enrichItemDescription, itemDescriptionNeedsEnrichment, applyEnrichedItemMetadata, prepareItemForDescriptionEnrichment } from '../services/itemDescriptionEnricher.js'
import { importCharacterCard } from '../utils/characterCardImport.js'
import { BATTLE_MARKER } from '../utils/promptBuilder.js'
import { battleBelongsToPlayer } from '../utils/battleOwnership.js'
import { directWildEncounterBoundary } from '../utils/wildBattleGate.js'
import { gateSemanticOwnership } from '../utils/semanticOwnershipGate.js'
import { buildScanText, getActiveLoreEntries } from '../utils/lorebook.js'
import { buildMainApiMessages } from '../utils/buildMainMessages.js'
import { resolveStoryLanguage } from '../i18n/storyLanguage.js'
import { loadZhPokemonSpeciesNames, zhSpeciesDetectOptions } from '../utils/pokemonNameTranslations.js'
import { buildToneNote } from '../data/storyTones.js'
import { buildCharacterTraitsNote } from '../data/characterTraits.js'
import {
  applyPerksToMon, trainingExpMultiplier, battleExpMultiplier,
  sharesBattleExpWithParty, syncTraitGrantedItems, canRewritePokemonAbility,
} from '../data/playerPerks.js'
import { normalizeMarker, validateBattleDraft, battleOpening, cleanAiOutput, extractPresetUiVariables, extractStateTags, extractThinking, truncateAfterInteractiveMarker } from '../utils/outputCleanup.js'
import { actionChoicesMatchLanguage, extractActionChoices } from '../utils/actionChoices.js'
import { normalizeMonTarget, monIdentityMatches, resolveOwnedMonTarget } from '../utils/ownedMonTarget.js'
import { storyClaimsEvolution, inferEvolutionDirectives, findEvolutionSpeciesEntry } from '../utils/evolutionProtocol.js'
import { buildMonSmart, buildWildMon, detectBattleOpponentSpecies, detectBattleOpponentSpeciesList, detectMentionedSpecies, detectMentionedSpeciesList, applyEvGain, applyExpGain, expGainFrom, expFromDays, expFromTraining, buildPartyBehaviorNote, isSameMon, normalizeAcquiredMon, raiseMonToLevel, applyLevelDirective, evolveOwnedMon, isDirectEvolution, validateEvolutionRequirements, recomputeMonStats } from '../data/pokemonSpecies.js'
import { buildCustomSpeciesEntry, resolveSpeciesEntryFlexible } from '../data/customPokemon.js'
import { detectMentionedArea, randomWildLevel } from '../data/regions.js'
import { wildLevel, receivedMonLevel, trainerBattleLevel } from '../data/levelLogic.js'
import { detectTrainerBattle, detectDoubleBattle, detectPokecenter, detectInteractiveShop, inferInteractiveShop } from '../data/storyScenes.js'
import { resolveItemByName, createCustomItemDescriptor, resolveInventoryItemByName, applyCustomItemStatePatch, isPokemonAccessoryItem, craftedPokemonAccessoryName } from '../data/shopItems.js'
import { generateLootItems } from '../data/shopGenerator.js'
import { isHoldableItem, normalizeHeldItem, resolveHeldItemByName } from '../data/pokemonHeldItems.js'
import ShopModal from './ShopModal.jsx'
import PokecenterModal from './PokecenterModal.jsx'
import { parseStoryStateTags, applyStoryState } from '../utils/storyStateProtocol.js'
import { validateStateAgainstProse, proseSupportsMove, proseSupportsMysteryBallReveal, proseHasCompletedPokemonAcquisition, proseSupportsPokemonAcquisition, proseSupportsSemanticPokemonAcquisition, reconcileMoneyDirectives, filterMoneyEntriesAgainstCanon, reconcileAppliedMoneyLedger } from '../utils/stateEvidence.js'
import { estimateStateChangeLoad } from '../utils/stateScanPlan.js'
import { applyTrainingEvGain, reconcileTrainingManifest } from '../utils/trainingProgress.js'
import { adjustFriendship } from '../data/pokemonFriendship.js'
import BattleModal from './BattleModal.jsx'
import DoubleBattleModal from './DoubleBattleModal.jsx'
import TurnInfoModal from './TurnInfoModal.jsx'
import StateCorrectionModal from './StateCorrectionModal.jsx'
import { parseCorrectionJson, validateCorrectionProposal, patchPokemonAcrossRoster, undoPokemonCorrection, correctionHistoryKey } from '../utils/stateCorrection.js'
import { validateManualStateRepair, repairEvidenceMessages } from '../utils/manualStateRepair.js'
import { getBuiltInZhPokemonSpeciesNames, normalizeLocalizedPokemonName } from '../utils/pokemonNameTranslations.js'
import ActionChoices from './ActionChoices.jsx'
import { renderInlineFormatting, stripInlineTags } from '../utils/inlineFormat.jsx'
import SafariModal from './SafariModal.jsx'
import { isSafariArea } from '../data/regions.js'
import { musicManager } from '../utils/musicManager.js'
import { VICTORY_TRACK_KEYS, DEFEAT_TRACK_KEYS } from '../data/musicTracks.js'
import { rememberExchange, recallRelevant, buildMemoryNote, forgetMemoriesInTurnRange, clearMemory } from '../utils/storyMemory.js'
import { archiveExchange, recallArchive, recallFromTranscript, mergeMemoryResults, forgetArchiveRange, clearArchive, backfillArchiveFromMessages } from '../utils/storyArchive.js'
import { upsertNpc, addFact, upsertSemanticFact, findRelevantNotes, buildNotebookNote, findNpcProfileInText, recordNpcBattle } from '../utils/storyNotebook.js'
import { maybeUpdateSummary, buildSummaryNote, trimSummaryCoverage, clearSummary } from '../utils/storySummary.js'
import { maybeMakeNudge, getIdentity } from '../data/storyDirector.js'
import { getRegion, getArea } from '../data/regions.js'
import { normalizeMapLocation } from '../data/mapPins.js'
import { calendarLabel } from '../i18n/calendar.js'
import { getWeather } from '../data/weather.js'
import { buildEcologyNote, pickEcologicalEncounter } from '../data/pokemonEcology.js'
import { envFromWeather } from '../data/battleEnvironments.js'
import { buildFestivalLine } from '../data/festivals.js'
import { getActiveWorldbookCollection } from '../utils/worldbook.js'
import { buildCanonNote } from '../services/wikiLookup.js'
import { buildModeRulesNote, legendaryAccess, normalizeGameMode } from '../data/gameModes.js'
import { getBossTier } from '../data/bossTiers.js'
import { restoreBranchStateCheckpoint, restoreTurnCheckpoint, saveBranchStateCheckpoint, saveTurnCheckpoint } from '../utils/saveManager.js'
import { applyWorldDirectives, buildWorldProgressNote, directorPriority } from '../data/worldProgress.js'
import { addCollectionAward } from '../data/pokemonLife.js'
import { ensurePokemonIdentity } from '../data/persistentIdentity.js'
import { applyNarrativeGenderEvidence, normalizePokemonGender } from '../data/pokemonGender.js'
import { buildIdentityContext } from '../data/identities.js'
import { applyDynamicStateUpdates, dynamicStateForPrompt, dynamicStateKey } from '../data/dynamicState.js'
import {
  buildSearchGateCorrection, buildSearchGateFallback, classifyRealisticInput,
  responseViolatesSearchGate,
} from '../data/inputAdjudicator.js'

// 近期上下文始终有长度上限。较早内容从编年史原文中检索，向量嵌入和重排仅作可选增强，未启用时仍能记忆。
const MEMORY_RECENT_WINDOW = 24


// 第 113 版：获得新宝可梦、打开宝可梦中心和开始对战这三类影响较大的操作，不能只依赖语义猜测或孤立标记。状态仍可读取自然语言，但持有关系和互动须有独立剧情依据，避免重新生成时凭空增加宝可梦或互动按钮。


function semanticResultCoversStoryCues(result, storyText, appliedState = null) {
  const expectedLoad = estimateStateChangeLoad(storyText)
  if (!result || (result.malformed && !result.salvaged && !result.repaired)) return false
  // High-impact ownership updates are checked independently of the fuzzy
  // cue-load score: multilingual narrative may evade generic word counters.
  const needsPokemon = proseHasCompletedPokemonAcquisition(storyText)
    && !(appliedState?.pokemons?.length)
  if (needsPokemon && !(result?.parsed?.pokemons?.length)) return false
  if (expectedLoad <= 0) return true
  // A correctly parsed {"events":[]} means "no state change". Narrative
  // mentions alone are NOT proof of a completed transaction. Subsequent
  // focused auditor passes can still find missed operations; never raise a
  // fake API failure on a valid no-change response.
  const validNoChange = Boolean(result.explicitNoChange)
  if (Number(result?.acceptedCount) <= 0 && !validNoChange) return false
  return true
}

function rerollPriorSupportsPokecenter(priorText) {
  const text = String(priorText ?? '').trim()
  if (!text) return false
  if (detectPokecenter(text).inside) return true
  // 若前文已在柜台，允许“帮全队治疗”“打开 PC”等简短指令。
  const centerMention = /(trung\s*tâm\s*pok[eé]mon|pokemon\s*center|pok[eé]mon\s*center|nurse\s*joy|y\s*tá\s*joy)/iu.test(text)
  const explicitUse = /(chữa\s*trị|hồi\s*phục|heal(?:ing)?|mở\s+(?:máy\s*)?pc|máy\s*pc|gửi\s+pok[eé]mon|rút\s+pok[eé]mon|đứng\s+trước\s+quầy|bước\s+vào|đi\s+vào|tiến\s+vào)/iu.test(text)
  return centerMention && explicitUse
}

function gatePokecenterInteraction(parsed, storyText, { reroll = false, priorText = '' } = {}) {
  if (!parsed?.pokecenter) return parsed
  const detected = detectPokecenter(storyText)
  const rerollAllowed = !reroll || rerollPriorSupportsPokecenter(priorText)
  return detected.inside && rerollAllowed
    ? parsed
    : { ...parsed, pokecenter: null, _rejectedPokecenter: parsed.pokecenter }
}

const STRONG_BATTLE_CUE_RE = /(xuất\s*trận|ra\s*sân|tung\s+ra|sent\s+out|thách\s*đấu|khiêu\s*chiến|giao\s*đấu|đấu\s+pokemon|đấu\s+pokémon|chiến\s*đấu|bắt\s*đầu\s+trận|trận\s+đấu\s+bắt\s+đầu|lao\s+(?:vào|tới)|tấn\s*công|đánh\s+(?:nó|hắn|cậu|cô|pok[eé]mon|trận)|attack(?:ed|s)?|battle\s+begins?|wild\s+pokemon|wild\s+pokémon|pok[eé]mon\s+hoang|hoang\s+dã|发起(?:了)?挑战|向(?:你|玩家|主角)挑战|接受(?:了)?挑战|进入(?:了)?战斗|开始(?:了)?战斗|战斗(?:正式)?开始|准备(?:开始)?战斗|摆出(?:了)?战斗姿态|迎战|应战|出战|派出(?:了)?|放出(?:了)?|野生宝可梦|野生精灵|发动(?:了)?攻击|发起(?:了)?攻击|冲(?:向|了)|扑(?:向|了))/iu

// 第 140 版：模型用中文或英文写作却遗漏机器标记时，为明确的对战开场补上标记，避免整场对战被当作普通正文写完。仅修复玩家参与且尚无明确结果的对战，避免重启回忆中已经结束的战斗。
const BATTLE_RESULT_CUE_RE = /(đã\s+thắng|chiến\s+thắng|bị\s+đánh\s+bại|đã\s+thua|gục\s+ngã|mất\s+khả\s+năng\s+chiến\s+đấu|battle\s+(?:was\s+)?won|defeated|fainted|victory|取得(?:了)?胜利|赢得(?:了)?.{0,12}(?:战斗|对战)|输掉(?:了)?.{0,12}(?:战斗|对战)|被击败|失去战斗能力|战斗结束|对战结束)/iu
const EXPLICIT_ZH_BATTLE_START_RE = /(发起(?:了)?挑战|向(?:你|玩家|主角)挑战|接受(?:了)?挑战|进入(?:了)?战斗|开始(?:了)?战斗|战斗(?:正式)?开始|准备(?:开始)?战斗|摆出(?:了)?战斗姿态|迎战|应战)/u
export function ensureBattleMarkerFromNarrative(storyText, userText, pokedex, ownNames = [], detectOptions = {}) {
  const text = String(storyText ?? '')
  if (!text.trim() || text.includes(BATTLE_MARKER)) return text
  if (BATTLE_RESULT_CUE_RE.test(text)) return text
  if (!battleBelongsToPlayer({ storyText: text, userText, ownNames })) return text
  if (!STRONG_BATTLE_CUE_RE.test(`${String(userText ?? '')}\n${text}`)) return text

  const activeOpponent = detectBattleOpponentSpecies(text, pokedex ?? [], { ...detectOptions, excludeNames: ownNames })
  const trainer = detectTrainerBattle(`${String(userText ?? '')}\n${text}`)
  // 直接遭遇野生宝可梦时，在它现身处立即停笔。不要等模型写完扑咬或其他招式后，才在回复末尾放置对战按钮。
  if (activeOpponent && !trainer.isTrainer) {
    const boundary = directWildEncounterBoundary(text, activeOpponent, detectOptions)
    if (boundary >= 0) return `${text.slice(0, boundary).trimEnd()}\n\n${BATTLE_MARKER}`
  }
  // 中文正文常使用本地化名称，依赖标准英文名的检测器可能无法识别种类。仅在挑战意图非常明确时启用后备判断，泛泛提到“攻击”或“战斗”仍需识别对手或训练家。
  if (!activeOpponent && !trainer.isTrainer && !EXPLICIT_ZH_BATTLE_START_RE.test(text)) return text
  return `${text.trimEnd()}\n\n${BATTLE_MARKER}`
}


async function loadBattleSpeciesDetectOptions(storyLanguage) {
  // 第 143 版：中文正文优先按官方种类名目录确定匹配。仅在目录或 CDN 出错，或使用了 PokeAPI 未收录的昵称时，才由 AI 辅助判断。
  if (storyLanguage !== 'zh') return zhSpeciesDetectOptions(getBuiltInZhPokemonSpeciesNames())
  try {
    const catalog = await loadZhPokemonSpeciesNames()
    return zhSpeciesDetectOptions(catalog)
  } catch (error) {
    console.warn('[battle-target] 无法加载宝可梦中文名称目录：', error?.message ?? error)
    return zhSpeciesDetectOptions(getBuiltInZhPokemonSpeciesNames())
  }
}

async function resolveLocalizedBattleOpponent(apiConfig, storyText, pokedex, ownNames = []) {
  if (!apiConfig?.baseUrl || !apiConfig?.model || !String(storyText ?? '').trim()) return null
  try {
    const reply = await chatCompletion(apiConfig, [
      {
        role: 'system',
        content: `找出正在本场对战中与玩家交手的对方宝可梦种类。正文可能是简体中文、英语或越南语，并可能使用本地化名称。只回复 Pokémon Showdown 使用的标准英文种名，例如 Tauros。无法确定参战对手时只回复 NONE。不要选择玩家自己的宝可梦或旁观者。`,
      },
      { role: 'user', content: String(storyText).slice(-2600) },
    ], { temperature: 0, maxTokens: 40 })
    const candidate = String(cleanAiOutput(reply) ?? '').trim().split(/[\n,;|]/)[0].replace(/^[`"']+|[`"'.]+$/g, '').trim()
    if (!candidate || /^none$/i.test(candidate)) return null
    const wanted = normalizeMonTarget(candidate)
    const excluded = new Set((ownNames ?? []).map(normalizeMonTarget).filter(Boolean))
    return (pokedex ?? []).find((entry) => {
      const keys = [entry?.name, entry?.species].map(normalizeMonTarget).filter(Boolean)
      return keys.includes(wanted) && !keys.some((key) => excluded.has(key))
    }) ?? null
  } catch (error) {
    console.warn('[battle-target] 无法识别宝可梦的本地化名称：', error?.message ?? error)
    return null
  }
}

function rerollPriorSupportsBattle(priorText) {
  const text = String(priorText ?? '')
  if (!text.trim()) return false
  if (STRONG_BATTLE_CUE_RE.test(text)) return true
  const trainer = detectTrainerBattle(text)
  return Boolean(trainer.isTrainer && /(đối\s*thủ|trận|battle|gym|nhà\s*thi\s*đấu)/iu.test(text))
}

function battleMarkerHasCanonSetup(storyText, userText, pokedex, ownNames = [], { reroll = false, priorText = '', detectOptions = {} } = {}) {
  if (!String(storyText ?? '').includes(BATTLE_MARKER)) return true
  // 重新生成时，即便模型临时安排相遇，也不能凭空触发新的状态变更。前一分支或当前输入须已有对战铺垫。
  if (reroll && !rerollPriorSupportsBattle(priorText)) return false
  const beforeMarker = String(storyText ?? '').split(BATTLE_MARKER)[0]
  const combined = `${String(userText ?? '')}\n${beforeMarker}`
  // 第 119 版：玩家仅旁观 NPC 或道馆对战时，即便有标记，也不能使用玩家队伍打开 BattleModal。
  if (!battleBelongsToPlayer({ storyText: beforeMarker, userText, ownNames })) return false
  const activeOpponent = detectBattleOpponentSpecies(beforeMarker, pokedex ?? [], { ...detectOptions, excludeNames: ownNames })
  if (activeOpponent) return true
  const trainer = detectTrainerBattle(combined)
  return Boolean(trainer.isTrainer && STRONG_BATTLE_CUE_RE.test(combined))
    || STRONG_BATTLE_CUE_RE.test(beforeMarker) || /双方.{0,8}(?:就位|准备完毕|确认应战|对峙)/u.test(beforeMarker)
}

function makeMessageId(prefix = 'msg') {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`
}

const OUTCOME_LABEL = {
  win: '胜利',
  lose: '失败',
  escaped: '逃脱',
  calm: '和解',
  join: '成功说服入队',
  flee: '对手逃跑',
  caught: '成功捕获宝可梦',
}
const OUTCOME_TEXT = {
  win: '玩家获胜',
  lose: '玩家落败',
  escaped: '玩家已成功逃跑（未分胜负）',
  calm: '玩家说服对手停手，对战和平结束，双方都没有倒下',
  join: '玩家成功说服野生宝可梦。它对玩家产生了好感，决定跟随玩家（已加入队伍）',
  flee: '听到玩家的话后，对手受惊逃跑（未分胜负）',
  caught: '玩家捕获了野生宝可梦（已加入队伍或存入 PC）',
}

const LEAGUE_TEAM_SIZE = 6

// 计算四天王或冠军六只队员中的下一个位置。每个 [[BATTLE]] 单打占一位，双打占两位。用满六位后回到零，确保挑战下一位四天王时从等级最低的一对开始。
function nextLeagueTeamSlot(messages, currentIndex, tier) {
  if (tier !== 'elite' && tier !== 'champion') return null
  let used = 0
  for (let index = 0; index < currentIndex; index++) {
    const message = messages[index]
    if (!message?.battleStarted || message.trainerTier !== tier) continue
    const count = Number(message.trainerTeamCount)
      || (message.battleMode === 'double' ? Math.max(2, message.enemySnapshots?.length ?? 0) : 1)
    used += count
  }
  return used % LEAGUE_TEAM_SIZE
}

function PokeballIcon({ size = 26 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" style={{ display: 'block' }}>
      <circle cx="20" cy="20" r="18" fill="#eef3f6" stroke="#0d131a" strokeWidth="2" />
      <path d="M2 20a18 18 0 0136 0z" fill="#ea6a5c" stroke="#0d131a" strokeWidth="2" />
      <line x1="2" y1="20" x2="38" y2="20" stroke="#0d131a" strokeWidth="2" />
      <circle cx="20" cy="20" r="6" fill="#eef3f6" stroke="#0d131a" strokeWidth="2" />
      <circle cx="20" cy="20" r="2.4" fill="#0d131a" />
    </svg>
  )
}

function PokeballTrigger({ onClick, used }) {
  if (used) {
    return (
      <div
        title="这场对战已结束"
        style={{ display: 'inline-flex', alignItems: 'center', padding: '6px 0', margin: '6px 0', opacity: 0.35 }}
      >
        <PokeballIcon />
      </div>
    )
  }
  return (
    <button
      onClick={onClick}
      title="点击开始对战"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'transparent',
        border: 'none',
        padding: '6px 0',
        margin: '6px 0',
        cursor: 'pointer',
        animation: 'pokeball-bounce 1.4s ease-in-out infinite',
      }}
    >
      <style>{`@keyframes pokeball-bounce { 0%,100%{transform:translateY(0)} 50%{transform:translateY(-4px)} }`}</style>
      <PokeballIcon />
    </button>
  )
}

// 按 [[BATTLE]] 标记切分内容，将精灵球单独放在一行。每颗球只可使用一次，进入对战后由 used 标记已用。
function StoryParagraph({ content, onOpenBattle, used }) {
  // 第 63 版：将预设中的行内标签（如 <span style="color…">、<i>、<b>）渲染为实际格式，避免显示标签原文。
  if (!content.includes(BATTLE_MARKER)) {
    return <p className="story-text">{renderInlineFormatting(content)}</p>
  }
  const parts = content.split(BATTLE_MARKER)
  return (
    <>
      {parts.map((part, i) => (
        <React.Fragment key={i}>
          {part.trim() && <p className="story-text">{renderInlineFormatting(part)}</p>}
          {i < parts.length - 1 && (
            <div>
              <PokeballTrigger onClick={onOpenBattle} used={used} />
            </div>
          )}
        </React.Fragment>
      ))}
    </>
  )
}

const LOREBOOK_PAGE_SIZE = 5

function LorebookEditor({ lorebook, onChange }) {
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)

  function updateEntry(originalIndex, field, value) {
    const next = [...lorebook]
    next[originalIndex] = { ...next[originalIndex], [field]: value }
    onChange(next)
  }
  function removeEntry(originalIndex) {
    onChange(lorebook.filter((_, idx) => idx !== originalIndex))
  }
  function addEntry() {
    onChange([...lorebook, { name: '', keys: [], content: '' }])
    setPage(0)
    setSearch('')
  }

  // 同时检索名称、关键词和内容，类似 SillyTavern 的世界信息搜索框。
  const q = search.trim().toLowerCase()
  const filtered = lorebook
    .map((entry, originalIndex) => ({ entry, originalIndex }))
    .filter(({ entry }) => {
      if (!q) return true
      const inName = (entry.name ?? '').toLowerCase().includes(q)
      const inKeys = (entry.keys ?? []).some((k) => k.toLowerCase().includes(q))
      const inContent = (entry.content ?? '').toLowerCase().includes(q)
      return inName || inKeys || inContent
    })

  const totalPages = Math.max(1, Math.ceil(filtered.length / LOREBOOK_PAGE_SIZE))
  const safePage = Math.min(page, totalPages - 1)
  const pageItems = filtered.slice(safePage * LOREBOOK_PAGE_SIZE, safePage * LOREBOOK_PAGE_SIZE + LOREBOOK_PAGE_SIZE)

  return (
    <div className="field">
      <label>世界书（按关键词触发，类似 World Info）· 共 {lorebook.length} 条</label>

      <input
        value={search}
        onChange={(e) => {
          setSearch(e.target.value)
          setPage(0)
        }}
        placeholder="按名称、关键词或条目内容搜索…"
        style={{ marginBottom: 10 }}
      />

      {filtered.length === 0 && (
        <small>{lorebook.length === 0 ? '暂无条目。' : '未找到匹配条目。'}</small>
      )}

      {pageItems.map(({ entry, originalIndex }) => (
        <div
          key={originalIndex}
          style={{
            border: '1px solid var(--line)',
            borderRadius: 8,
            padding: 10,
            marginTop: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
          }}
        >
          <input
            value={entry.name ?? ''}
            onChange={(e) => updateEntry(originalIndex, 'name', e.target.value)}
            placeholder="条目名称（仅便于识别/搜索，不影响触发）"
            style={{ fontWeight: 600 }}
          />
          <input
            value={(entry.keys ?? []).join(', ')}
            onChange={(e) =>
              updateEntry(
                originalIndex,
                'keys',
                e.target.value.split(',').map((k) => k.trim()).filter(Boolean),
              )
            }
            placeholder="触发关键词，用英文逗号分隔（例如 League, Aurelia）"
          />
          <textarea
            value={entry.content}
            onChange={(e) => updateEntry(originalIndex, 'content', e.target.value)}
            placeholder="触发关键词时，这段内容会插入系统提示词"
            style={{ minHeight: 50 }}
          />
          <button className="btn" onClick={() => removeEntry(originalIndex)} style={{ alignSelf: 'flex-start' }}>
            删除条目
          </button>
        </div>
      ))}

      {filtered.length > LOREBOOK_PAGE_SIZE && (
        <div className="btn-row" style={{ marginTop: 10, justifyContent: 'center' }}>
          <button className="btn" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>
            ← 上一页
          </button>
          <span style={{ fontSize: 12, color: 'var(--text-dim)' }}>
            第 {safePage + 1} / {totalPages} 页
          </span>
          <button className="btn" disabled={safePage >= totalPages - 1} onClick={() => setPage(safePage + 1)}>
            下一页 →
          </button>
        </div>
      )}

      <button className="btn" style={{ marginTop: 10 }} onClick={addEntry}>
        + 添加世界书条目
      </button>
    </div>
  )
}


// 匹配状态标签指向的宝可梦。纯逻辑位于 utils/ownedMonTarget.js，便于直接进行回归测试。

// 辅助 API 只补充遗漏的标签。即便已提供应用清单，模型仍可能重复主标签。重复一次 LEVEL +1 会误升两级，ITEM 也会重复增减，因此在应用端过滤完全相同的指令。
function filterSupplementalDuplicates(extra, applied, { consumeExactMoney = false, moneyText = '' } = {}) {
  const monKey = (value) => normalizeMonTarget(value)
  const itemKey = (value) => resolveItemByName(value)?.id ?? monKey(value)
  const appliedLevels = new Set((applied?.levels ?? []).map((entry) => `${monKey(entry.target)}|${entry.mode}|${entry.value}`))
  // 主观累加值和单一状态在同一剧情回合对同一目标只能判定一次。例如提取器已为蒂蕾喵提交 FRIEND +5，审核器不能仅因对同一场景评分不同而再加 10。
  const appliedLevelTargets = new Set((applied?.levels ?? []).map((entry) => monKey(entry.target)))
  const appliedFriendTargets = new Set((applied?.friendships ?? []).map((entry) => monKey(entry.target)))
  const appliedPokemonPatchTargets = new Set((applied?.pokemonPatches ?? []).map((entry) => monKey(entry.target)))
  const appliedRelTargets = new Set((applied?.rel ?? []).map((entry) => monKey(entry.name)))
  const appliedBodyParts = new Set((applied?.body ?? []).map((entry) => entry.part))
  const appliedHungerWho = new Set((applied?.hunger ?? []).map((entry) => entry.who))
  const appliedRepTargets = new Set((applied?.reputations ?? []).map((entry) => monKey(entry.name)))
  const appliedEvolutions = new Set((applied?.evolutions ?? []).map((entry) => `${monKey(entry.from)}|${monKey(entry.to)}`))
  const appliedItems = new Set((applied?.items ?? []).map((entry) => `${itemKey(entry.name)}|${Number(entry.qty)}`))
  const appliedItemPatchFields = new Map()
  for (const entry of applied?.itemPatches ?? []) {
    const key = itemKey(entry.target)
    const fields = appliedItemPatchFields.get(key) ?? new Set()
    for (const field of Object.keys(entry.fields ?? {})) fields.add(field)
    appliedItemPatchFields.set(key, fields)
  }
  const appliedSemanticItemTargets = new Set((applied?.items ?? []).filter((entry) => entry?.semantic || entry?.canon).map((entry) => itemKey(entry.name)))
  const appliedItemSigns = new Map()
  for (const entry of applied?.items ?? []) {
    const key = itemKey(entry.name)
    if (!appliedItemSigns.has(key)) appliedItemSigns.set(key, new Set())
    appliedItemSigns.get(key).add(Math.sign(Number(entry.qty) || 0))
  }
  const appliedFriends = new Set((applied?.friendships ?? []).map((entry) => `${monKey(entry.target)}|${Number(entry.delta)}|${monKey(entry.note)}`))
  const appliedEquipment = new Set((applied?.equipment ?? []).map((entry) => `${monKey(entry.target)}|${itemKey(entry.item ?? 'none')}|${entry.mode}`))
  // 多轮语义分析可能对同一只宝可梦的等级略有分歧。按种类和昵称去重，避免审核器猜测 Lv.12、提取器猜测 Lv.13 时生成副本。
  const appliedPokemon = new Set((applied?.pokemons ?? []).map((entry) => `${monKey(entry.species)}|${monKey(entry.nickname ?? '')}`))
  const appliedSemanticPokemonSpecies = new Set((applied?.pokemons ?? [])
    .filter((entry) => entry?.semantic || entry?.canon)
    .map((entry) => monKey(entry.species)))
  const appliedPokemonRemovalTargets = new Set((applied?.pokemonRemovals ?? []).map((entry) => monKey(entry.target)))
  const appliedRel = new Set((applied?.rel ?? []).map((entry) => `${monKey(entry.name)}|${Number(entry.delta)}|${monKey(entry.note)}`))
  const appliedBody = new Set((applied?.body ?? []).map((entry) => `${entry.part}|${Number(entry.delta)}`))
  const appliedHunger = new Set((applied?.hunger ?? []).map((entry) => `${entry.who}|${Number(entry.delta)}`))
  const appliedNpc = new Set((applied?.npcs ?? []).map((entry) => `${monKey(entry.name)}|${JSON.stringify(entry.fields ?? {})}`))
  const appliedFact = new Set((applied?.facts ?? []).map((entry) => `${monKey(entry.key)}|${monKey(entry.text)}`))
  const appliedBadges = new Set((applied?.badges ?? []).map((entry) => JSON.stringify(entry)))
  const appliedQuests = new Set((applied?.quests ?? []).map((entry) => JSON.stringify(entry)))
  const appliedReps = new Set((applied?.reputations ?? []).map((entry) => `${monKey(entry.name)}|${Number(entry.delta)}|${monKey(entry.note)}`))
  const appliedAwards = new Set((applied?.collectionAwards ?? []).map((entry) => `${entry.kind}|${monKey(entry.target)}|${monKey(entry.name)}`))
  const appliedLegendaryAccess = new Set((applied?.legendaryAccess ?? []).map((entry) => `${monKey(entry.species)}|${monKey(entry.reason)}`))
  const appliedLoots = new Set((applied?.loots ?? []).map((entry) => `${monKey(entry.type)}|${monKey(entry.size)}`))
  const appliedMoves = new Set((applied?.moveDirectives ?? []).map((entry) => `${monKey(entry.place)}|${entry.x ?? ''}|${entry.y ?? ''}`))
  const appliedWanted = new Set((applied?.wanted ?? []).map((entry) => JSON.stringify(entry)))
  const appliedShops = new Set((applied?.shops ?? []).map((entry) => JSON.stringify(entry)))
  const extraMoneyEntries = extra?.moneyEntries?.length
    ? extra.moneyEntries.map(Number)
    : extra?.money ? [Number(extra.money)] : []
  // 金额相同不一定重复，正文可能真的支付过两次 500。后续校验器统计证据数量并读取 alreadyApplied，只允许应用尚未处理的部分。
  const appliedMoneyCounts = new Map()
  if (consumeExactMoney) {
    const appliedMoney = applied?.moneyEntries?.length ? applied.moneyEntries : (applied?.money ? [applied.money] : [])
    for (const value of appliedMoney) appliedMoneyCounts.set(Number(value), (appliedMoneyCounts.get(Number(value)) ?? 0) + 1)
  }
  let filteredMoneyEntries = extraMoneyEntries.filter((value) => {
    if (!consumeExactMoney) return true
    const count = appliedMoneyCounts.get(Number(value)) ?? 0
    if (count <= 0) return true
    appliedMoneyCounts.set(Number(value), count - 1)
    return false
  })

  // 第 118 版：金钱以正文中可确定的交易为准。此前若应用已识别 −600、语义模型误判为 −98,800，差额逻辑可能仍提交 −98,200。现在每笔剩余 MONEY 变动都必须有正文中的独立交易证据，不能用余额、价格或数量推算差额。
  if (moneyText && filteredMoneyEntries.length) {
    filteredMoneyEntries = filterMoneyEntriesAgainstCanon(filteredMoneyEntries, moneyText, {
      alreadyApplied: applied,
    }).accepted
  }
  return {
    ...extra,
    moneyEntries: filteredMoneyEntries,
    money: filteredMoneyEntries.reduce((sum, value) => sum + value, 0),
    levels: (extra?.levels ?? []).filter((entry) => !appliedLevelTargets.has(monKey(entry.target)) && !appliedLevels.has(`${monKey(entry.target)}|${entry.mode}|${entry.value}`)),
    evolutions: (extra?.evolutions ?? []).filter((entry) => !appliedEvolutions.has(`${monKey(entry.from)}|${monKey(entry.to)}`)),
    items: (extra?.items ?? []).filter((entry) => {
      const key = itemKey(entry.name)
      const qty = Number(entry.qty) || 0
      if (!qty || appliedItems.has(`${key}|${qty}`)) return false
      if (!(entry?.semantic || entry?.canon) || !appliedSemanticItemTargets.has(key)) return true
      // A received item can be consumed later in THIS SAME story turn.
      // Keep opposite-sign events only when their independent evidence contains
      // a concrete consumption/action and the story includes that item.
      const signs = appliedItemSigns.get(key) ?? new Set()
      const opposite = signs.has(-Math.sign(qty))
      const evidence = String(entry.evidence ?? entry.rawEvidence ?? '')
      const story = String(moneyText ?? '')
      const consumption = /(?:用掉|使用|消耗|投掷|扔出|捕捉|扔掉|đã dùng|tiêu hao|sử dụng|ném|bắt được|threw|thrown|used|consum|catch|caught)/iu
      return opposite && qty < 0 && consumption.test(evidence) && consumption.test(story)
    }),
    itemPatches: (extra?.itemPatches ?? []).map((entry) => {
      const used = appliedItemPatchFields.get(itemKey(entry.target)) ?? new Set()
      const fields = Object.fromEntries(Object.entries(entry.fields ?? {}).filter(([field]) => !used.has(field)))
      return { ...entry, fields }
    }).filter((entry) => Object.keys(entry.fields ?? {}).length > 0),
    loots: (extra?.loots ?? []).filter((entry) => !appliedLoots.has(`${monKey(entry.type)}|${monKey(entry.size)}`)),
    friendships: (extra?.friendships ?? []).filter((entry) => !appliedFriendTargets.has(monKey(entry.target)) && !appliedFriends.has(`${monKey(entry.target)}|${Number(entry.delta)}|${monKey(entry.note)}`)),
    pokemonPatches: (extra?.pokemonPatches ?? []).filter((entry) => !appliedPokemonPatchTargets.has(monKey(entry.target))),
    equipment: (extra?.equipment ?? []).filter((entry) => !appliedEquipment.has(`${monKey(entry.target)}|${itemKey(entry.item ?? 'none')}|${entry.mode}`)),
    pokemons: (extra?.pokemons ?? []).filter((entry) =>
      !appliedPokemon.has(`${monKey(entry.species)}|${monKey(entry.nickname ?? '')}`)
      && !((entry?.semantic || entry?.canon) && appliedSemanticPokemonSpecies.has(monKey(entry.species)))),
    pokemonRemovals: (extra?.pokemonRemovals ?? []).filter((entry) => !appliedPokemonRemovalTargets.has(monKey(entry.target))),
    rel: (extra?.rel ?? []).filter((entry) => !appliedRelTargets.has(monKey(entry.name)) && !appliedRel.has(`${monKey(entry.name)}|${Number(entry.delta)}|${monKey(entry.note)}`)),
    body: (extra?.body ?? []).filter((entry) => !appliedBodyParts.has(entry.part) && !appliedBody.has(`${entry.part}|${Number(entry.delta)}`)),
    hunger: (extra?.hunger ?? []).filter((entry) => !appliedHungerWho.has(entry.who) && !appliedHunger.has(`${entry.who}|${Number(entry.delta)}`)),
    moveDirectives: (extra?.moveDirectives ?? []).filter((entry) => !appliedMoves.has(`${monKey(entry.place)}|${entry.x ?? ''}|${entry.y ?? ''}`)),
    moves: (extra?.moveDirectives ?? []).filter((entry) => !appliedMoves.has(`${monKey(entry.place)}|${entry.x ?? ''}|${entry.y ?? ''}`)).map((entry) => entry.place),
    dateAdvance: applied?.dateAdvance ? 0 : (extra?.dateAdvance ?? 0),
    datePart: applied?.datePart === extra?.datePart ? null : (extra?.datePart ?? null),
    training: Number(applied?.training) > 0 || (applied?.trainingEvents?.length ?? 0) > 0 ? 0 : (extra?.training ?? 0),
    trainingEvents: (extra?.trainingEvents ?? []).filter((entry) => !(applied?.trainingEvents ?? []).some((prior) => monKey(prior.target) === monKey(entry.target))),
    npcs: (extra?.npcs ?? []).filter((entry) => !appliedNpc.has(`${monKey(entry.name)}|${JSON.stringify(entry.fields ?? {})}`)),
    facts: (extra?.facts ?? []).filter((entry) => !appliedFact.has(`${monKey(entry.key)}|${monKey(entry.text)}`)),
    badges: (extra?.badges ?? []).filter((entry) => !appliedBadges.has(JSON.stringify(entry))),
    quests: (extra?.quests ?? []).filter((entry) => !appliedQuests.has(JSON.stringify(entry))),
    reputations: (extra?.reputations ?? []).filter((entry) => !appliedRepTargets.has(monKey(entry.name)) && !appliedReps.has(`${monKey(entry.name)}|${Number(entry.delta)}|${monKey(entry.note)}`)),
    wanted: (extra?.wanted ?? []).filter((entry) => !appliedWanted.has(JSON.stringify(entry))),
    legendaryAccess: (extra?.legendaryAccess ?? []).filter((entry) => !appliedLegendaryAccess.has(`${monKey(entry.species)}|${monKey(entry.reason)}`)),
    collectionAwards: (extra?.collectionAwards ?? []).filter((entry) => !appliedAwards.has(`${entry.kind}|${monKey(entry.target)}|${monKey(entry.name)}`)),
    pokemonMoves: extra?.pokemonMoves ?? [],
    customEvents: extra?.customEvents ?? [],
    dynamicUpdates: (extra?.dynamicUpdates ?? []).filter((entry) => {
      const key = dynamicStateKey(entry)
      return !(applied?.dynamicUpdates ?? []).some((prev) => dynamicStateKey(prev) === key
        && String(prev.operation ?? prev.op ?? 'set') === String(entry.operation ?? entry.op ?? 'set')
        && JSON.stringify(prev.value ?? prev.details ?? null) === JSON.stringify(entry.value ?? entry.details ?? null))
    }),
    shops: (extra?.shops ?? []).filter((entry) => !appliedShops.has(JSON.stringify(entry))),
    pokecenter: JSON.stringify(applied?.pokecenter) === JSON.stringify(extra?.pokecenter) ? null : (extra?.pokecenter ?? null),
  }
}

// 商店界面已在 AI 叙述前记录交易。即使模型将总金额拆成多个标签，或将两件拆成两次一件，也要阻止该交易的所有同向变动。反向奖励或退款仍可应用。
const STATE_ARRAY_FIELDS = [
  'gameplay', 'rel', 'body', 'shops', 'loots', 'npcs', 'facts', 'pokemons', 'pokemonRemovals', 'levels', 'evolutions',
  'friendships', 'pokemonPatches', 'pokemonMoves', 'equipment', 'hunger', 'trainingEvents', 'moves', 'moveDirectives', 'items', 'itemPatches', 'badges',
  'quests', 'reputations', 'wanted', 'legendaryAccess', 'collectionAwards', 'customEvents', 'dynamicUpdates',
]

function compactStateManifest(parsed) {
  const manifest = {
    money: Number(parsed?.money) || 0,
    moneyEntries: [...(parsed?.moneyEntries ?? [])],
    dateAdvance: Number(parsed?.dateAdvance) || 0,
    training: Number(parsed?.training) || 0,
    datePart: parsed?.datePart ?? null,
    pokecenter: parsed?.pokecenter ?? null,
  }
  for (const field of STATE_ARRAY_FIELDS) manifest[field] = [...(parsed?.[field] ?? [])]
  return manifest
}

function mergeStateManifests(base, extra) {
  const merged = compactStateManifest(base)
  const next = compactStateManifest(extra)
  merged.money += next.money
  merged.moneyEntries.push(...next.moneyEntries)
  merged.dateAdvance += next.dateAdvance
  merged.training += next.training
  merged.datePart = next.datePart ?? merged.datePart
  merged.pokecenter = next.pokecenter ?? merged.pokecenter
  for (const field of STATE_ARRAY_FIELDS) merged[field].push(...next[field])
  return merged
}

// 通过证据校验的指令仍可能因目标不存在、缺少道具或未满足进化条件等原因无法提交。仅将已执行或已达目标状态的操作记入账本，否则审核器会误判为已更新并漏掉实际错误。
const APPLY_GATED_FIELDS = ['levels', 'evolutions', 'friendships', 'pokemonPatches', 'pokemonMoves', 'pokemons', 'pokemonRemovals', 'items', 'itemPatches', 'loots', 'equipment', 'collectionAwards', 'dynamicUpdates', 'trainingEvents']
function ledgerManifestFromApplyReport(parsed, report) {
  const manifest = compactStateManifest(parsed)
  for (const field of APPLY_GATED_FIELDS) {
    if (report?.ledgerState?.[field]) manifest[field] = [...report.ledgerState[field]]
  }
  return manifest
}

function countParsedStateOperations(parsed) {
  if (!parsed) return 0
  let count = (parsed.moneyEntries?.length ?? (parsed.money ? 1 : 0))
  for (const field of STATE_ARRAY_FIELDS) {
    if (field === 'customEvents' && (parsed.dynamicUpdates?.length ?? 0) > 0) continue
    count += parsed[field]?.length ?? 0
  }
  if (parsed.dateAdvance) count += 1
  if (parsed.datePart) count += 1
  if (parsed.training) count += 1
  if (parsed.pokecenter) count += 1
  return count
}

function scheduleIdleStateTask(task) {
  if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
    return window.requestIdleCallback(() => task(), { timeout: 2500 })
  }
  return setTimeout(task, 350)
}

function resolveMoveLocation(parsed, baseLocation) {
  const directives = parsed?.moveDirectives ?? []
  if (!directives.length) return null
  const directive = directives[directives.length - 1]
  const named = detectMentionedArea(directive.place, baseLocation)
  const base = named ?? (baseLocation?.regionKey ? {
    regionKey: baseLocation.regionKey, areaKey: baseLocation.areaKey,
  } : null)
  if (!base || (!named && directive.x === null && directive.y === null)) return null
  const moved = normalizeMapLocation({
    ...base,
    x: directive.x ?? (named ? undefined : baseLocation?.x),
    y: directive.y ?? (named ? undefined : baseLocation?.y),
    source: 'story-move',
  })
  if (moved.regionKey === baseLocation?.regionKey && moved.areaKey === baseLocation?.areaKey
      && directive.x === null && directive.y === null) {
    return { ...moved, x: baseLocation?.x, y: baseLocation?.y }
  }
  return moved
}


// 第 48 版：参考 PNTT 角色卡，将单回合的 stateParsed 转成人类可读的变更说明，存入 message.meta，供“变量更新”查看器显示。自第 46 版起消息已持久化，限制原始响应和思考过程的长度，以免 localStorage 膨胀。
const META_CLIP = 14000
function describeParsedChanges(parsed, movedTo, suffix = '', applicationReport = null) {
  const out = []
  const tag = suffix ? ` ${suffix}` : ''
  if (parsed.money) out.push(`✅ 💰 金钱 ${parsed.money > 0 ? '+' : ''}${parsed.money}${tag}`)
  for (const r of parsed.rel ?? []) out.push(`💞 好感度 ${r.name} ${r.delta > 0 ? '+' : ''}${r.delta}${r.note ? ` (${r.note})` : ''}${tag}`)
  for (const b of parsed.body ?? []) out.push(`🩹 伤势 ${b.part} ${b.delta > 0 ? '+' : ''}${b.delta}${tag}`)
  // 第 69 版修复：解析器返回 {who, delta}，此前却读取 h.target，导致玩家反馈显示“饱腹度 undefined +20”。
  for (const h of parsed.hunger ?? []) {
    const label = h.who === 'mon' ? '宝可梦' : '玩家'
    out.push(`🍙 饱腹度 ${label} ${h.delta > 0 ? '+' : ''}${h.delta}${tag}`)
  }
  // 第 74 版：不能仅凭标签宣称已经应用。POKEMON、LEVEL 和 ITEM 必须以 applyParsedState 的实际报告为准，目标不存在或道具无效时显示警告，避免变量面板误报。
  if (applicationReport) {
    for (const line of applicationReport.lines ?? []) out.push(`${line}${tag}`)
  } else {
    // 兼容没有状态应用报告的旧消息和旧测试。
    for (const pk of parsed.pokemons ?? []) out.push(`🔴 请求获得宝可梦：${pk.species ?? pk.name ?? '???'} Lv.${pk.level}${tag}`)
    for (const rm of parsed.pokemonRemovals ?? []) out.push(`↗ 请求移出持有的宝可梦：${rm.target}${tag}`)
    for (const ev of parsed.evolutions ?? []) out.push(`✨ 请求进化：${ev.from} → ${ev.to}${tag}`)
    for (const lv of parsed.levels ?? []) {
      const value = lv.mode === 'delta' ? `${lv.value > 0 ? '+' : ''}${lv.value}` : `Lv.${lv.value}`
      out.push(`⬆ 请求更改等级：${lv.target}: ${value}${tag}`)
    }
    for (const it of parsed.items ?? []) {
      const known = resolveItemByName(it.name)
      const label = known?.name ?? it.name
      out.push(`🎒 ${it.qty > 0 ? '请求获得' : '请求扣除'}: ${label} x${Math.abs(it.qty)}${known ? '' : ' · 动态道具'}${tag}`)
    }
    for (const patch of parsed.itemPatches ?? []) {
      out.push(`🧰 道具属性 ${patch.target}: ${Object.keys(patch.fields ?? {}).join(', ') || '按剧情更新'}${tag}`)
    }
    for (const friend of parsed.friendships ?? []) {
      out.push(`💗 请求更改亲密度：${friend.target}: ${friend.delta > 0 ? '+' : ''}${friend.delta}${friend.note ? ` (${friend.note})` : ''}${tag}`)
    }
    for (const patch of parsed.pokemonPatches ?? []) {
      out.push(`🧬 属性 ${patch.target}: ${Object.entries(patch.fields ?? {}).map(([k, v]) => `${k}=${v}`).join(', ')}${tag}`)
    }
  }
  for (const n of parsed.npcs ?? []) out.push(`👤 NPC 笔记：${n.name}${tag}`)
  for (const f of parsed.facts ?? []) out.push(`📌 事实 [${f.key}]: ${f.text.length > 90 ? f.text.slice(0, 90) + '…' : f.text}${tag}`)
  for (const e of parsed.customEvents ?? []) out.push(`🧩 动态状态：${e.target ?? e.kind ?? '事件'}${tag}`)
  for (const badge of parsed.badges ?? []) out.push(`🏅 徽章：${badge.name}${tag}`)
  for (const quest of parsed.quests ?? []) out.push(`📋 任务：${quest.title} · ${quest.status}${tag}`)
  for (const rep of parsed.reputations ?? []) out.push(`⚑ 声望 ${rep.name} ${rep.delta > 0 ? '+' : ''}${rep.delta}${tag}`)
  for (const wanted of parsed.wanted ?? []) out.push(`⚖ 通缉度 ${wanted.delta > 0 ? '+' : ''}${wanted.delta}${wanted.reason ? ` · ${wanted.reason}` : ''}${tag}`)
  for (const award of parsed.collectionAwards ?? []) out.push(`${award.kind === 'mark' ? '✦ 证章' : '🎗 奖章'} ${award.target}: ${award.name}${tag}`)
  for (const sh of parsed.shops ?? []) out.push(`🛒 打开商店：${sh.name}${tag}`)
  if (parsed.pokecenter) out.push(`✚ 宝可梦中心：${parsed.pokecenter.name}${tag}`)
  if (parsed.dateAdvance) out.push(`📅 时间 +${parsed.dateAdvance} 天${tag}`)
  if (parsed.training) out.push(`🏋 训练强度 ${parsed.training}，全队获得经验值${tag}`)
  for (const event of parsed.trainingEvents ?? []) out.push(`🏋 训练：${event.target} · ${event.stat ?? '主要能力'} · 经验值与努力值${tag}`)
  if (parsed.datePart) out.push(`🕐 时段切换为${calendarLabel(parsed.datePart)}${tag}`)
  if (movedTo) out.push(`🗺 移动至${movedTo.areaKey} (${movedTo.regionKey})${Number.isFinite(movedTo.x) && Number.isFinite(movedTo.y) ? ` · X${movedTo.x} Y${movedTo.y}` : ''}${tag}`)
  return out
}

export default function RoleplayChat() {
  const {
    adminMode,
    gameStarted,
    uiLanguage,
    apiConfig,
    character,
    setCharacter,
    worldbook,
    playerName,
    messages,
    setMessages,
    resetChat,
    battleOpen,
    setBattleOpen,
    enemyMon,
    setEnemyMon, resetBattle,
    pokedexSpecies,
    movesDb, zhMoveNames, getMoveDisplayName,
    playerMon,
    setPlayerMon, // 第 36 版修复：[[POKEMON]] 标签曾因 setPlayerMon 未定义而崩溃。
    stylePreset,
    mainPreset,
    assistantPrefill,
    outcomeApiConfig,
    // 第 62 版修复：第 50 版使用 animeApiConfig 进行文风润色，却漏写了解构，导致 callAI 执行中抛出 ReferenceError，所有回合均失败。测试玩家曾反馈 API 持续出错。从上下文新增变量时需同时核对声明和使用位置。
    animeApiConfig,
    memoryApiConfig,
    playerIdentity,
    playerCharacter,
    storyDate,
    advanceStoryDate,
    party, pcBox,
    setParty, setPcBox, storyTone, storageFull, playerTraits,
    hunger,
    adjustHunger,
    stateApiConfig,
    stateApiConfig2,
    playerLocation,
    setPlayerLocation,
    playerProfile,
    setPlayerProfile,
    relationships,
    setRelationships,
    bodyStatus,
    setBodyStatus,
    inventory,
    setInventory,
    worldProgress,
    setWorldProgress,
    dynamicState,
    setDynamicState,
    chatPreferences,
    trainerId,
  } = useGame()
  const storyLanguage = resolveStoryLanguage(uiLanguage, mainPreset, stylePreset)
  const actionChoiceLanguage = uiLanguage || 'zh'
  const originRegion = getRegion(playerCharacter?.originRegionKey)
  const originArea = getArea(playerCharacter?.originRegionKey, playerCharacter?.originAreaKey)
  const identityContext = buildIdentityContext({
    identityKey: playerIdentity,
    playerCharacter,
    playerName,
    playerProfile,
    regionName: originRegion?.name,
    areaName: originArea?.name,
  })
  const [input, setInput] = useState('')
  const inputRef = useRef(null)
  const [loading, setLoading] = useState(false)
  // Dot149: Main call may finish before the Semantic Audit. Keep the input
  // draft editable but do not permit new turns until the state ledger is done.
  const [correctionOpen, setCorrectionOpen] = useState(false)
  const [correctionBusy, setCorrectionBusy] = useState(false)
  const correctionBusyRef = useRef(false)
  const [correctionHistory, setCorrectionHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem(correctionHistoryKey(trainerId)) || '[]') }
    catch { return [] }
  })
  const syncMarkerKey = `trainer-arena:pending-state-sync:${trainerId}`
  const [syncFailure, setSyncFailure] = useState(() => {
    try { return JSON.parse(sessionStorage.getItem(`trainer-arena:pending-state-sync:${trainerId}`) || 'null') }
    catch { return null }
  })
  const [stateSyncing, setStateSyncing] = useState(false)
  const stateSyncingRef = useRef(false)
  useEffect(() => {
    if (!stateSyncing) return undefined
    const warn = (event) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [stateSyncing])

  const turnBusy = loading || stateSyncing || correctionBusy || correctionOpen || Boolean(syncFailure)
  useEffect(() => {
    try { setCorrectionHistory(JSON.parse(localStorage.getItem(correctionHistoryKey(trainerId)) || '[]')) }
    catch { setCorrectionHistory([]) }
  }, [trainerId])

  const [error, setError] = useState(null)
  const [cardOpen, setCardOpen] = useState(false)
  const [importError, setImportError] = useState(null)
  const [debugOpen, setDebugOpen] = useState(false)
  const [editingIndex, setEditingIndex] = useState(null) // 第 39 版：编辑消息。
  // 第 48 版：参考 PNTT 角色卡，将消息下方的编辑和重新生成按钮移至每条消息的右键菜单。通过 🧬 查看各回合变量更新。
  const [ctxMenu, setCtxMenu] = useState(null) // {x, y, index}
  const [turnInfoIndex, setTurnInfoIndex] = useState(null)
  // 第 61 版：输入框右键菜单，可清空输入或聊天记录。
  const [inputMenu, setInputMenu] = useState(null) // {x, y}
  // 第 65 版：把刚结束的对战所获经验及升级信息写入提示，供 AI 叙述。
  const expNoteRef = useRef(null)
  // 第 73 版：辅助 API 的回调可能延迟执行。引用始终指向最新出战个体，避免给当前宝可梦升级的指令误用旧闭包。不要从状态更新函数中取出结果。
  const latestPlayerMonRef = useRef(playerMon)
  const latestPartyRef = useRef(party)
  const latestPcBoxRef = useRef(pcBox)
  const latestInventoryRef = useRef(inventory)
  const latestPlayerLocationRef = useRef(playerLocation)
  const latestDynamicStateRef = useRef(dynamicState)
  // 延迟返回的辅助 API 必须确认原消息仍存在，且未被编辑或重新生成，以免应用玩家已删除分支中的状态变更。
  const latestMessagesRef = useRef(messages)
  // 第 77、102 版：未指定独立状态 API 时，轮流使用空闲的辅助 API。高密度回合可在同一提供方进行多轮独立分析，通过轮次间共享的账本避免重复应用。
  const actionChoiceApiRoundRobinRef = useRef(0)
  const stateScanLocksRef = useRef(new Set())
  // 第 136 版：部分存档在状态提交前漏掉了首只宝可梦。只有实际持有列表完全为空且正文明确记录获得事件时才尝试自动恢复。用 Set 避免同一会话内反复请求。
  const emptyRosterRecoveryRef = useRef(new Set())
  // 第 114 版：状态、行动和道具元数据等辅助 AI 任务按提供方共享调度器。道具描述只使用空闲 API，全部忙碌时等待释放，避免干扰游戏或向同一提供方并发请求。
  const apiLeaseRef = useRef({ busy: new Set(), waiters: new Set() })
  const itemDescriptionQueuedRef = useRef(new Set())
  const itemDescriptionFailureRef = useRef(new Map())

  const apiLeaseKey = (cfg) => `${String(cfg?.baseUrl ?? '').replace(/\/+$/, '')}|${String(cfg?.model ?? '')}`
  // 同一接口和模型的不同密钥属于不同的故障切换配置。仍按接口和模型分配使用权以免并发，但去重和失败记录必须包含凭据，防止辅助密钥失效时误排除正常的主 API。
  const apiConfigKey = (cfg) => `${apiLeaseKey(cfg)}|${String(cfg?.apiKey ?? '')}`
  const uniqueApiConfigs = (configs) => {
    const seen = new Set()
    return (configs ?? []).filter((cfg) => {
      if (!cfg?.baseUrl || !cfg?.model) return false
      const key = apiConfigKey(cfg)
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
  }
  const waitForApiLeaseChange = () => new Promise((resolve) => {
    const wake = () => { apiLeaseRef.current.waiters.delete(wake); resolve() }
    apiLeaseRef.current.waiters.add(wake)
  })
  const wakeApiLeaseWaiters = () => {
    for (const wake of [...apiLeaseRef.current.waiters]) wake()
  }
  async function withApiLease(cfg, task) {
    if (!cfg?.baseUrl || !cfg?.model) return task()
    const key = apiLeaseKey(cfg)
    while (apiLeaseRef.current.busy.has(key)) await waitForApiLeaseChange()
    apiLeaseRef.current.busy.add(key)
    try { return await task() } finally {
      apiLeaseRef.current.busy.delete(key)
      wakeApiLeaseWaiters()
    }
  }
  async function runOnFirstFreeApi(configs, task) {
    const pool = uniqueApiConfigs(configs)
    if (!pool.length) throw new Error('没有可供后台任务使用的空闲 API 或有效配置。')
    while (true) {
      const free = pool.find((cfg) => !apiLeaseRef.current.busy.has(apiLeaseKey(cfg)))
      if (free) return withApiLease(free, () => task(free))
      await waitForApiLeaseChange()
    }
  }

  // 第 135 版：辅助状态 API 用于提高可靠性，不能成为单点故障。部分中国玩家的辅助代理受跨域限制，主 API 却仍能正常写作。旧版首个 stateApiConfig 失败便直接回退至旧标签解析器，导致不含 [[TAG]] 的中文正文丢失全部状态，尤其是首只宝可梦。现在依次尝试已配置的接口，最后可回退至主 API。避免无限重试或因单次错误阻塞回合。
  async function runWithApiFailover(configs, task, { skipKeys = null, acceptValue = null } = {}) {
    const pool = uniqueApiConfigs(configs).filter((cfg) => !skipKeys?.has(apiConfigKey(cfg)))
    if (!pool.length) throw new Error('没有可用于更新状态的有效 API。')
    const failures = []
    let lastError = null
    const candidates = semanticCandidates(pool)
    for (const cfg of candidates) {
      try {
        const value = await withApiLease(cfg, () => task(cfg))
        if (acceptValue && !acceptValue(value, cfg)) {
          const softError = new Error('正文可能包含状态变化，但语义分析 API 返回了空结果。正在尝试下一个接口。')
          lastError = softError
          failures.push({ key: apiConfigKey(cfg), message: softError.message, soft: true })
          continue
        }
        return { value, config: cfg, failures }
      } catch (error) {
        if (error.code === 'budget') throw error
        lastError = error
        failures.push({ key: apiConfigKey(cfg), message: String(error?.message ?? error) })
      }
    }
    const error = new Error(lastError?.message || '所有状态更新 API 均调用失败。')
    error.failures = failures
    throw error
  }
  useEffect(() => { latestPlayerMonRef.current = playerMon }, [playerMon])
  useEffect(() => { latestPartyRef.current = party }, [party])
  useEffect(() => { latestPcBoxRef.current = pcBox }, [pcBox])
  useEffect(() => { latestInventoryRef.current = inventory }, [inventory])
  useEffect(() => { latestPlayerLocationRef.current = playerLocation }, [playerLocation])
  useEffect(() => { latestDynamicStateRef.current = dynamicState }, [dynamicState])
  useEffect(() => { latestMessagesRef.current = messages }, [messages])

  function semanticStateApiPool() {
    return uniqueApiConfigs([
      stateApiConfig ? { ...apiConfig, ...stateApiConfig } : null,
      stateApiConfig2 ? { ...apiConfig, ...stateApiConfig2 } : null,
      outcomeApiConfig?.escaped ? { ...apiConfig, ...outcomeApiConfig.escaped } : null,
      outcomeApiConfig?.lose ? { ...apiConfig, ...outcomeApiConfig.lose } : null,
      apiConfig,
    ])
  }

  function itemDescriptionApiPool() {
    const auxiliary = uniqueApiConfigs([
      stateApiConfig ? { ...apiConfig, ...stateApiConfig } : null,
      stateApiConfig2 ? { ...apiConfig, ...stateApiConfig2 } : null,
      outcomeApiConfig?.escaped ? { ...apiConfig, ...outcomeApiConfig.escaped } : null,
      outcomeApiConfig?.lose ? { ...apiConfig, ...outcomeApiConfig.lose } : null,
    ])
    // 有辅助 API 时不占用主叙事 API。只有完全未配置辅助 API 时才使用主 API，调度器会等到该提供方空闲后再补充数据。
    return auxiliary.length ? auxiliary : uniqueApiConfigs([apiConfig])
  }

  function findItemCanonContext(itemName) {
    const name = String(itemName ?? '').trim().toLowerCase()
    const assistantMessages = (latestMessagesRef.current ?? []).filter((message) => message?.role === 'assistant').slice().reverse()
    const exact = name ? assistantMessages.find((message) => String(message.meta?.evidenceText || message.content || '').toLowerCase().includes(name)) : null
    const source = exact ?? assistantMessages[0] ?? null
    if (!source) return ''
    const text = stripInlineTags(source.meta?.evidenceText || source.content || '')
    if (!name) return text.slice(-2400)
    const lower = text.toLowerCase()
    const at = lower.indexOf(name)
    if (at < 0) return text.slice(-2400)
    const start = Math.max(0, at - 900)
    const end = Math.min(text.length, at + name.length + 1400)
    return text.slice(start, end)
  }

  // 第 114 版：动态道具立即提交，描述由空闲 API 在后台补全，游戏无需等待。因 -ite 或 -z 规则而描述有误的旧存档也会进入队列就地修复，无需重置游戏。
  useEffect(() => {
    const now = Date.now()
    const candidates = (inventory ?? []).filter((item) => itemDescriptionNeedsEnrichment(item))
    if (candidates.some((item) => item.descriptionStatus !== 'pending' || item.descriptionSource !== 'pending' || /mega stone|z-crystal/i.test(String(item.desc ?? '')))) {
      setInventory((cur) => (cur ?? []).map((item) => itemDescriptionNeedsEnrichment(item)
        ? prepareItemForDescriptionEnrichment(item)
        : item))
    }
    for (const item of candidates) {
      const key = String(item.id ?? item.name)
      if (!key || itemDescriptionQueuedRef.current.has(key)) continue
      const lastFailure = itemDescriptionFailureRef.current.get(key) ?? 0
      if (now - lastFailure < 60_000) continue
      itemDescriptionQueuedRef.current.add(key)
      Promise.resolve().then(async () => {
        try {
          const context = findItemCanonContext(item.name)
          const meta = await runOnFirstFreeApi(itemDescriptionApiPool(), (cfg) => enrichItemDescription(cfg, {
            item,
            canonContext: context,
            categoryHint: item.category,
          }))
          setInventory((cur) => (cur ?? []).map((owned) => (String(owned.id ?? owned.name) === key
            ? applyEnrichedItemMetadata(owned, meta)
            : owned)))
          itemDescriptionFailureRef.current.delete(key)
        } catch (descriptionError) {
          itemDescriptionFailureRef.current.set(key, Date.now())
          console.warn('[item-description] 无法补充道具描述，保留原有描述：', descriptionError.message)
        } finally {
          itemDescriptionQueuedRef.current.delete(key)
        }
      })
    }
  }, [inventory, messages, stateApiConfig, stateApiConfig2, outcomeApiConfig, apiConfig, setInventory])

  // 第 102 版：专项分析无需携带无关快照。按关注项拆分快照，使拥有大型 PC 或背包的存档仍能使用简短而稳定的提示词。这里只优化上下文，绝不限制正文可更新的变量数量。
  function buildStateScanSnapshot(focus, moneyValue, sceneText = '') {
    const focusId = focus?.id ?? null
    const snapshot = {
      player: {
        name: playerName || playerProfile?.name || '玩家',
        trainerId,
        mode: normalizeGameMode(storyTone),
        abilityRewriteAllowed: canRewritePokemonAbility(playerTraits),
      },
    }
    if (!focusId || focusId === 'economy') {
      snapshot.money = Number(moneyValue) || 0
      snapshot.inventory = (latestInventoryRef.current ?? []).map((item) => ({
        id: item.id, name: item.name, qty: item.qty, infinite: Boolean(item.infinite),
        category: item.category, holdable: Boolean(item.holdable), wearable: Boolean(item.wearable), pokemonAccessory: Boolean(item.pokemonAccessory), keyItem: Boolean(item.keyItem),
        description: item.desc, custom: Boolean(item.custom), customAttributes: item.customAttributes ?? undefined,
      }))
    }
    if (!focusId || focusId === 'pokemon') {
      snapshot.party = (latestPartyRef.current ?? []).map((mon) => ({
        uid: mon.uid, pokemonId: mon.pokemonId, name: mon.name, nickname: mon.nickname,
        species: mon.species, forme: mon.forme, level: mon.level, gender: mon.gender,
        shiny: Boolean(mon.shiny), nature: mon.nature, ability: mon.ability,
        teraType: mon.teraType, friendship: mon.friendship,
        moves: (mon.moves ?? []).map(move => ({ id: move.id, name: move.name })),
        heldItem: mon.heldItem?.name ?? mon.heldItem ?? null,
        accessories: (mon.accessories ?? []).map((item) => ({ id: item.id, name: item.name, category: item.category })),
        status: mon.status ?? null,
        customAttributes: mon.customAttributes ?? undefined,
      }))
      snapshot.pc = (latestPcBoxRef.current ?? []).map((mon) => ({
        uid: mon.uid, pokemonId: mon.pokemonId, name: mon.name, nickname: mon.nickname,
        species: mon.species, forme: mon.forme, level: mon.level, gender: mon.gender,
        shiny: Boolean(mon.shiny), nature: mon.nature, ability: mon.ability,
        teraType: mon.teraType, friendship: mon.friendship,
        moves: (mon.moves ?? []).map(move => ({ id: move.id, name: move.name })),
        heldItem: mon.heldItem?.name ?? mon.heldItem ?? null,
        accessories: (mon.accessories ?? []).map((item) => ({ id: item.id, name: item.name, category: item.category })),
        status: mon.status ?? null,
        customAttributes: mon.customAttributes ?? undefined,
      }))
    }
    if (!focusId || focusId === 'world') {
      snapshot.location = latestPlayerLocationRef.current
      snapshot.relationships = relationships
      snapshot.bodyStatus = bodyStatus
      snapshot.hunger = hunger
    }
    if (!focusId || focusId === 'progress') {
      snapshot.worldProgress = worldProgress
      snapshot.dynamicState = selectRelevantDynamicState(dynamicStateForPrompt(latestDynamicStateRef.current), sceneText, 24)
    } else if (focusId === 'world') {
      snapshot.dynamicState = selectRelevantDynamicState(dynamicStateForPrompt(latestDynamicStateRef.current), sceneText, 24)
    }
    return Object.keys(snapshot).length ? snapshot : null
  }
  // 旧版存档尚无 IndexedDB 原文记录。进入游戏时在后台复制一次，无需等待向量嵌入，也不阻塞界面。
  useEffect(() => {
    backfillArchiveFromMessages(messages, trainerId).catch((error) => console.warn('[archive] 已跳过历史记录补录：', error.message))
    // 仅在挂载时补录快照，新回合由 archiveExchange 自动写入。
  }, [])

  // 重新生成时先恢复检查点再刷新页面，让 React 全部状态重新读取正确快照。会话标记只跨越这次刷新，并在调用 API 前清除。
  useEffect(() => {
    let pending = null
    try {
      pending = JSON.parse(sessionStorage.getItem('trainer-arena:pending-reroll') || 'null')
      // StrictMode may cancel the first timer. Consume the flag only when it fires.
    } catch { /* ignore */ }
    if (!pending || pending.trainerId !== trainerId || loading) return
    const restored = latestMessagesRef.current
    const timer = setTimeout(() => { sessionStorage.removeItem('trainer-arena:pending-reroll'); void callAI(restored, pending.userText ?? '', null, { reroll: true }) }, 80)
    return () => clearTimeout(timer)
    // 刷新后仅检查一次。callAI 是函数声明，在本次挂载期间保持稳定。
  }, [])

  // 第 61 版：清理已删除消息的记忆与摘要，idxs 是已删除的索引数组。“清空全部记录”需要清空所有记忆层。
  async function wipeAllMemory() {
    // 回退整个分支前，先断开所有后台回调与旧聊天记录的关联。
    latestMessagesRef.current = []
    const firstTurn = (messages ?? []).find((message) => message?.role === 'user' && message?.id)
    let restored = null
    if (firstTurn?.id) restored = await restoreBranchStateCheckpoint(trainerId, firstTurn.id, [])
    if (!restored && messages.length) rollbackLegacyBranch(messages)
    resetChat()
    closeIndexBoundUi()
    try { clearMemory() } catch { /* ignore */ }
    await clearArchive(trainerId)
    try { clearSummary() } catch { /* ignore */ }
    if (restored) window.location.reload()
  }

  async function cleanupMemoryFor(idxs, newCount) {
    if (idxs.length) {
      const lo = Math.min(...idxs)
      // 从分支截断处清理至末尾。若保留后续记忆，已重新生成或删除的时间线即使索引改变，也会再次被当作正式剧情。
      forgetMemoriesInTurnRange(lo, Number.MAX_SAFE_INTEGER)
      await forgetArchiveRange(lo, Number.MAX_SAFE_INTEGER, trainerId)
    }
    // 回退摘要覆盖范围，避免下次摘要提及已删除内容。
    trimSummaryCoverage(newCount)
  }

  // 第 64 版：关闭所有按 messages 数组索引定位的界面。删除消息后索引会偏移，导致弹窗或编辑框指向错误的消息。例如编辑第 5 条时从别处删除第 2 条，保存就会覆盖原第 6 条。
  function closeIndexBoundUi() {
    setShopMsgIndex(null)
    setTurnInfoIndex(null)
    setEditingIndex(null)
    setCtxMenu(null)
    // 已打开的对战也依靠索引在点击“隐藏”时记录对手快照，需一并关闭，以免写到其他消息。
    if (activeBattleMsgIndex !== null) {
      setActiveBattleMsgIndex(null)
      setBattleOpen(false)
    }
  }

  function findTurnTriggerIndex(messageIndex) {
    const message = messages[messageIndex]
    if (!message) return -1
    if (message.role === 'user') return messageIndex
    const checkpointId = message.meta?.branchCheckpointId
    if (checkpointId) {
      const exact = messages.findIndex((entry) => entry?.id === checkpointId)
      if (exact >= 0) return exact
    }
    for (let index = messageIndex - 1; index >= 0; index -= 1) {
      if (messages[index]?.role === 'user') return index
    }
    return messageIndex
  }


  // 第 108 版：所有删除聊天记录的操作都必须经过此处。以前输入框菜单有一条仅过滤消息的捷径，导致正文消失后状态和宝可梦仍然存在，下次重新生成时会产生副本。
  async function rollbackAndCutBranch(triggerIndex, { keepTrigger = false } = {}) {
    if (triggerIndex < 0 || triggerIndex >= messages.length) return false
    const trigger = messages[triggerIndex]
    const branchMessages = messages.slice(triggerIndex)
    const restoredMessages = keepTrigger ? messages.slice(0, triggerIndex + 1) : messages.slice(0, triggerIndex)
    latestMessagesRef.current = restoredMessages
    stateScanLocksRef.current.clear()

    let restored = null
    if (trigger?.id) restored = await restoreBranchStateCheckpoint(trainerId, trigger.id, restoredMessages)
    if (!restored) rollbackLegacyBranch(branchMessages)

    setMessages(restoredMessages)
    const removedStart = keepTrigger ? triggerIndex + 1 : triggerIndex
    const removedIndexes = [...Array(Math.max(0, messages.length - removedStart))].map((_, offset) => removedStart + offset)
    await cleanupMemoryFor(removedIndexes, restoredMessages.length)
    closeIndexBoundUi()
    if (restored) {
      // 刷新后，所有持久化的 React 状态将重新读取正确快照，GameContext 也会清理旧版错误遗留的无来源个体。
      window.location.reload()
    }
    return true
  }

  // 兼容没有分支检查点的早期存档和消息。无法精确恢复早期历史中的进化或绝对等级，但至少应移除带来源标识的实体并撤销累计变化，避免之后重新生成时出现残留或重复宝可梦。
  function rollbackLegacyBranch(branchMessages) {
    const assistantMessages = (branchMessages ?? []).filter((message) => message?.role === 'assistant')
    const sourceIds = new Set(assistantMessages.map((message) => message?.id).filter(Boolean))
    const manifests = assistantMessages.map((message) => message?.meta?.appliedState).filter(Boolean)

    const acquiredByRemovedSource = (mon) => {
      const source = String(mon?.acquisitionSourceId ?? '')
      return source && [...sourceIds].some((id) => source.startsWith(`${id}:pokemon:`))
    }
    const nextParty = (latestPartyRef.current ?? []).filter((mon) => !acquiredByRemovedSource(mon))
    const nextPc = (latestPcBoxRef.current ?? []).filter((mon) => !acquiredByRemovedSource(mon))
    let nextActive = latestPlayerMonRef.current
    if (acquiredByRemovedSource(nextActive)) nextActive = nextParty[0] ?? null
    setParty(nextParty)
    setPcBox(nextPc)
    setPlayerMon(nextActive)
    latestPartyRef.current = nextParty
    latestPcBoxRef.current = nextPc
    latestPlayerMonRef.current = nextActive

    const moneyDelta = manifests.reduce((sum, manifest) => sum + (Number(manifest?.money) || 0), 0)
    if (moneyDelta) setPlayerProfile((cur) => ({ ...cur, money: Math.max(0, (Number(cur?.money) || 0) - moneyDelta) }))

    const relDeltas = new Map()
    const bodyDeltas = new Map()
    const hungerDelta = { player: 0, mon: 0 }
    const itemDeltas = new Map()
    for (const manifest of manifests) {
      for (const entry of manifest?.rel ?? []) relDeltas.set(normalizeMonTarget(entry.name), (relDeltas.get(normalizeMonTarget(entry.name)) ?? 0) + (Number(entry.delta) || 0))
      for (const entry of manifest?.body ?? []) bodyDeltas.set(entry.part, (bodyDeltas.get(entry.part) ?? 0) + (Number(entry.delta) || 0))
      for (const entry of manifest?.hunger ?? []) hungerDelta[entry.who === 'mon' ? 'mon' : 'player'] += Number(entry.delta) || 0
      for (const entry of manifest?.items ?? []) {
        const key = resolveItemByName(entry.name)?.id ?? normalizeMonTarget(entry.name)
        const row = itemDeltas.get(key) ?? { name: entry.name, qty: 0 }
        row.qty += Number(entry.qty) || 0
        itemDeltas.set(key, row)
      }
    }
    if (relDeltas.size) setRelationships((cur) => (cur ?? []).map((entry) => {
      const delta = relDeltas.get(normalizeMonTarget(entry.name)) ?? 0
      return delta ? { ...entry, affinity: Math.max(-100, Math.min(100, (Number(entry.affinity) || 0) - delta)) } : entry
    }))
    if (bodyDeltas.size) setBodyStatus((cur) => {
      const next = { ...(cur ?? {}) }
      for (const [part, delta] of bodyDeltas) next[part] = Math.max(0, Math.min(100, (Number(next[part]) || 0) - delta))
      return next
    })
    if (hungerDelta.player || hungerDelta.mon) adjustHunger({ player: -hungerDelta.player, mon: -hungerDelta.mon })
    if (itemDeltas.size) setInventory((cur) => {
      const next = [...(cur ?? [])]
      for (const row of itemDeltas.values()) {
        const known = resolveInventoryItemByName(row.name, next) ?? resolveItemByName(row.name) ?? createCustomItemDescriptor(row.name)
        if (!known || !row.qty) continue
        const at = next.findIndex((item) => item.id === known.id)
        const inverse = -row.qty
        if (inverse > 0) {
          if (at >= 0) next[at] = { ...next[at], qty: (Number(next[at].qty) || 0) + inverse }
          else next.push({ ...known, qty: inverse })
        } else if (at >= 0 && !next[at].infinite) {
          const left = Math.max(0, (Number(next[at].qty) || 0) + inverse)
          if (left > 0) next[at] = { ...next[at], qty: left }
          else next.splice(at, 1)
        }
      }
      latestInventoryRef.current = next
      return next
    })

    if (sourceIds.size) {
      const current = latestDynamicStateRef.current ?? { version: 1, values: {} }
      const values = Object.fromEntries(Object.entries(current.values ?? {}).filter(([, entry]) => !sourceIds.has(entry?.sourceMessageId)))
      const nextDynamic = { ...current, values }
      latestDynamicStateRef.current = nextDynamic
      setDynamicState(nextDynamic)
    }
  }

  async function handleDeleteMessage(i) {
    const target = messages[i]
    if (!target || loading || stateSyncingRef.current || correctionOpen) return
    const triggerIndex = findTurnTriggerIndex(i)
    if (triggerIndex < 0) return
    const trigger = messages[triggerIndex]
    const keepTrigger = target.role === 'assistant' && trigger?.role === 'user'
    const cutCount = messages.length - (keepTrigger ? triggerIndex + 1 : triggerIndex)
    const removedAssistantCount = messages.slice(triggerIndex).filter((message) => message?.role === 'assistant').length
    const ok = window.confirm(
      `删除${target.role === 'assistant' ? '这条回复' : '这一回合'}，并移除该分支后续的 ${Math.max(0, cutCount)} 条消息？\n\n` +
      `已删除分支中的宝可梦、金钱、道具、等级、位置及动态变量等变化都将撤销。${removedAssistantCount ? `共 ${removedAssistantCount} 条 AI 回复将从正式剧情中移除。` : ''}`,
    )
    if (!ok) return
    await rollbackAndCutBranch(triggerIndex, { keepTrigger })
  }

  function openCtxMenuAt(clientX, clientY, i) {
    // 限制菜单位置，防止超出屏幕右侧或下边缘。
    const MENU_W = 230
    const MENU_H = 250
    setCtxMenu({
      x: Math.max(8, Math.min(clientX, window.innerWidth - MENU_W - 8)),
      y: Math.max(8, Math.min(clientY, window.innerHeight - MENU_H - 8)),
      index: i,
    })
  }

  function openCtxMenu(e, i) {
    e.preventDefault()
    openCtxMenuAt(e.clientX, e.clientY, i)
  }

  // 第 53 版：手机没有鼠标右键，长按消息约 500 毫秒即可打开同一菜单。滑动或提前松开则取消。
  const longPressRef = useRef({ timer: null, x: 0, y: 0 })
  function touchProps(i) {
    return {
      onTouchStart: (e) => {
        const t = e.touches[0]
        if (!t) return
        longPressRef.current.x = t.clientX
        longPressRef.current.y = t.clientY
        clearTimeout(longPressRef.current.timer)
        longPressRef.current.timer = setTimeout(() => {
          openCtxMenuAt(longPressRef.current.x, longPressRef.current.y, i)
        }, 500)
      },
      onTouchMove: (e) => {
        const t = e.touches[0]
        if (!t) return
        // 移动超过 10 像素视为滚动，取消长按。
        if (Math.abs(t.clientX - longPressRef.current.x) > 10 || Math.abs(t.clientY - longPressRef.current.y) > 10) {
          clearTimeout(longPressRef.current.timer)
        }
      },
      onTouchEnd: () => clearTimeout(longPressRef.current.timer),
      onTouchCancel: () => clearTimeout(longPressRef.current.timer),
    }
  }
  const [editDraft, setEditDraft] = useState('')
  const [shopMsgIndex, setShopMsgIndex] = useState(null) // 正在打开商店的消息索引。
  // 第 71 版：打开宝可梦中心的消息索引及预选页签（'heal' 或 'pc'）。
  const [pokecenterMsg, setPokecenterMsg] = useState(null) // {index, tab} | null
  const [lastPromptDebug, setLastPromptDebug] = useState(null)
  // 记住触发对战的消息，只在对战真正结束（胜利、战败或逃跑）后标记为已使用。点击“隐藏”暂时关闭弹窗后仍可继续对战，首次打开时不锁定精灵球。
  const [activeBattleMsgIndex, setActiveBattleMsgIndex] = useState(null)
  const scrollRef = useRef(null)
  const fileInputRef = useRef(null)
  const stickToBottomRef = useRef(true)
  // 第 110 版：玩家主动上滑查看历史后暂停自动跟随，直至自行回到底部附近或按下 ↓。避免行动建议、状态审核或后台回调每隔几秒就将画面拉到底部。
  const manualScrollLockRef = useRef(false)
  const lastScrollTopRef = useRef(0)
  const initialScrollDoneRef = useRef(false)
  const scrollRafRef = useRef(null)
  const [showJumpToBottom, setShowJumpToBottom] = useState(false)
  const [hasNewBelow, setHasNewBelow] = useState(false)

  function chatDistanceFromBottom(el = scrollRef.current) {
    if (!el) return 0
    return Math.max(0, el.scrollHeight - el.scrollTop - el.clientHeight)
  }

  function jumpToChatBottom({ behavior = 'smooth', force = true } = {}) {
    const el = scrollRef.current
    if (!el) return
    if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current)
    scrollRafRef.current = requestAnimationFrame(() => {
      if (!scrollRef.current) return
      if (force) {
        manualScrollLockRef.current = false
        stickToBottomRef.current = true
      }
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior })
      lastScrollTopRef.current = scrollRef.current.scrollTop
      setShowJumpToBottom(false)
      setHasNewBelow(false)
      scrollRafRef.current = null
    })
  }

  function detachChatAutoScroll() {
    manualScrollLockRef.current = true
    stickToBottomRef.current = false
    setShowJumpToBottom(true)
  }

  function handleChatScroll() {
    const el = scrollRef.current
    if (!el) return
    const currentTop = el.scrollTop
    const movedUp = currentTop < lastScrollTopRef.current - 2
    const nearBottom = chatDistanceFromBottom(el) <= 96
    const trulyAtBottom = chatDistanceFromBottom(el) <= 12

    // 任何向上移动都视为有意查看历史。即便距底部仍不足 96 像素，也不自动解除锁定。
    if (movedUp) manualScrollLockRef.current = true
    if (trulyAtBottom && !movedUp) manualScrollLockRef.current = false

    stickToBottomRef.current = nearBottom && !manualScrollLockRef.current
    lastScrollTopRef.current = currentTop
    setShowJumpToBottom(!trulyAtBottom || manualScrollLockRef.current)
    if (trulyAtBottom && !manualScrollLockRef.current) setHasNewBelow(false)
  }

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return undefined
    // 挂载或加载时仅立即滚动到底部一次。避免多个后台回调依次填充界面时出现三四次跳动。
    if (!initialScrollDoneRef.current) {
      initialScrollDoneRef.current = true
      if (chatPreferences?.autoScroll !== false) jumpToChatBottom({ behavior: 'auto' })
      return undefined
    }
    if (chatPreferences?.autoScroll !== false && stickToBottomRef.current && !manualScrollLockRef.current) {
      // 行动建议和状态审核等后台回调使用 auto，避免滚动条反复平滑移动。↓ 按钮仍使用 smooth。
      if (chatDistanceFromBottom(el) > 6) jumpToChatBottom({ behavior: 'auto' })
      else { setShowJumpToBottom(false); setHasNewBelow(false) }
    } else if (chatDistanceFromBottom(el) > 24 || manualScrollLockRef.current) {
      setShowJumpToBottom(true)
      setHasNewBelow(true)
    }
    return undefined
  }, [messages, loading, chatPreferences?.autoScroll])

  useEffect(() => () => {
    if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current)
  }, [])

  function updateCharField(key, val) {
    setCharacter((c) => ({ ...c, [key]: val }))
  }

  async function handleImportFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setImportError(null)
    try {
      const card = await importCharacterCard(file)
      setCharacter((c) => ({ ...c, ...card }))
    } catch (err) {
      setImportError(err.message)
    }
  }

  // configOverride 将战败或逃跑等分支路由至辅助 API。仅主 API（未提供 configOverride）使用已载入的 JSON 正文预设，辅助 API 沿用简短的纯文本文风预设。第 36 版起，此处应用 parseStoryStateTags 解析出的 POKEMON、LEVEL、ITEM、DATE、TRAIN、HUNGER、NPC 和 FACT。金钱、关系、身体及商店各有独立流程。神奇糖果和能力应通过 LEVEL 升级，同种类 POKEMON 标签仅用于兼容旧模型。
  function applyParsedState(parsed, turnNow, storyText = '', sourceMessageId = '') {
    const report = {
      lines: [],
      ledgerState: Object.fromEntries(APPLY_GATED_FIELDS.map((field) => [field, []])),
    }
    const markLedger = (field, entry) => {
      if (report.ledgerState[field]) report.ledgerState[field].push(entry)
    }
    const semanticFallbackUpdates = []
    const deferSemanticState = (entry, target, value, namespace = 'unresolved') => {
      if (!(entry?.semantic || entry?.canon) || !target) return
      semanticFallbackUpdates.push({
        kind: 'custom_state',
        target,
        namespace,
        operation: 'set',
        value,
        details: {
          sourceKind: entry.kind ?? null,
          evidence: entry.evidence ?? entry.note ?? '',
          semanticEventId: entry.semanticEventId ?? null,
        },
        semantic: true,
        canon: true,
      })
    }
    let previewActive = latestPlayerMonRef.current
    let previewParty = [...(latestPartyRef.current ?? [])]
    let previewPc = [...(latestPcBoxRef.current ?? [])]
    const resolveOwned = (target) => resolveOwnedMonTarget(target, previewActive, [...previewParty, ...previewPc])
    const evolutionDebits = new Map()
    const appliedFriendshipDirectives = new Set()
    let mysteryBallRevealsApplied = 0
    // 允许同一合法回合完成仪式并遇见或说服传说宝可梦。使用已通过证据校验的预计进度，避免读取尚未重新渲染的旧 worldProgress 闭包。
    let prospectiveWorldProgress = worldProgress
    try {
      prospectiveWorldProgress = applyWorldDirectives(worldProgress, parsed, { mode: storyTone, turn: turnNow, date: storyDate })
    } catch (worldPreviewError) {
      // 第 102 版：预览仅用于同回合的遭遇和传说宝可梦条件检查。单条世界指令出错不得阻塞 LEVEL、ITEM、POKEMON 等独立变量。下方提交世界状态时仍有独立校验，这里保留回合前快照并继续处理。
      console.warn('[state] 世界进度预览失败，已保留当前快照：', worldPreviewError.message)
      report.lines.push(`⚠ 世界进度预览失败，独立变量仍将继续处理：${worldPreviewError.message}`)
    }

    function replacePreviewMon(identity, transform) {
      if (previewActive && monIdentityMatches(previewActive, identity)) previewActive = transform(previewActive)
      previewParty = previewParty.map((mon) => (monIdentityMatches(mon, identity) ? transform(mon) : mon))
      previewPc = previewPc.map((mon) => (monIdentityMatches(mon, identity) ? transform(mon) : mon))
    }

    try {
      const findSpeciesEntry = (value) => resolveSpeciesEntryFlexible(pokedexSpecies, value)
        ?? findEvolutionSpeciesEntry(pokedexSpecies, value)
      const isCanonDirective = (entry) => Boolean(entry?.semantic || entry?.canon)
      // 剧情可能在同一回合创建实体并立即更改它，指令数组顺序不能决定数据依赖。若目标宝可梦尚未出现，先在当前事务中保留变更，获得或进化后立即重试，仍不成功才考虑转存动态状态。
      const pendingLevelDirectives = []
      const pendingEvolutionDirectives = []
      const evolveOne = (targetMon, targetEntry, source = 'tag') => {
        const fromName = targetMon.name
        const identity = { uid: targetMon.uid, name: targetMon.name }
        // 只构造一份快照，供 playerMon 和队伍共用。若重复调用 evolveOwnedMon，缺少招式的旧存档可能随机出两套招式，导致相同 uid 的数据不一致。
        const evolvedSnapshot = evolveOwnedMon(targetMon, targetEntry, movesDb)
        const transform = () => evolvedSnapshot
        setPlayerMon((cur) => (monIdentityMatches(cur, identity) ? transform() : cur))
        setParty((cur) => (cur ?? []).map((mon) => (monIdentityMatches(mon, identity) ? transform() : mon)))
        setPcBox((cur) => (cur ?? []).map((mon) => (monIdentityMatches(mon, identity) ? transform() : mon)))
        replacePreviewMon(identity, transform)
        report.lines.push(`✅ 进化：${fromName} → ${targetEntry.name} · Lv.${targetMon.level ?? 1}${source === 'inferred' ? '（系统已根据正文确认）' : ''}`)
      }

      // 先处理 LEVEL，再处理 EVOLVE。升级进化通常同时包含 [[LEVEL Fletchling | +1]] 和 [[EVOLVE Fletchling | Fletchinder]]。若先更名，使用旧名称的 LEVEL 标签会失去目标。
      const realisticMode = normalizeGameMode(storyTone) === 'realistic' && !adminMode
      const reserveEvolutionItem = (targetEntry) => {
        if (!realisticMode || !String(targetEntry?.evoType ?? '').toLowerCase().includes('useitem') || !targetEntry.evoItem) return { ok: true }
        const item = resolveItemByName(targetEntry.evoItem)
        if (!item) return { ok: false, reason: `进化道具“${targetEntry.evoItem}”尚未收录` }
        const stock = (latestInventoryRef.current ?? []).filter((entry) => entry.id === item.id)
          .reduce((sum, entry) => sum + (entry.infinite ? 999999 : Math.max(0, Number(entry.qty) || 0)), 0)
        const reserved = evolutionDebits.get(item.id) ?? 0
        if (stock <= reserved) return { ok: false, reason: `没有剩余的${item.name}可供本次进化消耗` }
        evolutionDebits.set(item.id, reserved + 1)
        return { ok: true, item }
      }
      const candyStock = (latestInventoryRef.current ?? []).filter((item) => /rare\s*candy|kẹo\s*hiếm/i.test(`${item.name} ${item.id}`))
        .reduce((sum, item) => sum + Math.max(0, Number(item.qty) || 0), 0)
      const candyDebit = (parsed.items ?? []).filter((item) => item.qty < 0 && /rare\s*candy|kẹo\s*hiếm/i.test(item.name))
        .reduce((sum, item) => sum + Math.abs(item.qty), 0)
      let verifiedCandyBudget = Math.min(candyStock, candyDebit)
      for (const directive of parsed.levels ?? []) {
        let targetMon = resolveOwned(directive.target)
        // 模型有时在 LEVEL 中使用进化后的名称，但状态中的个体仍叫旧名。若同回合存在 EVOLVE A→B，先将目标 B 匹配回个体 A，再升级。
        if (!targetMon) {
          const linkedEvolution = (parsed.evolutions ?? []).find((ev) =>
            normalizeMonTarget(ev.to) === normalizeMonTarget(directive.target),
          )
          if (linkedEvolution) {
            targetMon = resolveOwned(linkedEvolution.from)
          }
        }
        if (!targetMon) {
          if (isCanonDirective(directive)) {
            pendingLevelDirectives.push(directive)
            report.lines.push(`ℹ 等待创建或匹配个体“${directive.target}”，再在同一事务中更新等级`)
          } else {
            report.lines.push(`⚠ 无法更新“${directive.target}”的等级，队伍中没有找到对应的宝可梦`)
          }
          continue
        }
        const requiredCandy = directive.mode === 'delta'
          ? Math.max(0, directive.value)
          : Math.max(0, directive.value - (targetMon.level ?? 1))
        if (realisticMode && !isCanonDirective(directive)
          && (requiredCandy <= 0 || verifiedCandyBudget < requiredCandy || !/rare\s*candy|kẹo\s*hiếm/i.test(storyText))) {
          report.lines.push(`⚠ 现实模式已阻止旧版指令为${directive.target}升级，需要 ${requiredCandy || 1} 颗有效的神奇糖果`)
          continue
        }
        if (realisticMode && !isCanonDirective(directive)) verifiedCandyBudget -= requiredCandy
        const before = targetMon.level ?? 1
        const previewAfter = applyLevelDirective(targetMon, directive, movesDb)
        const after = previewAfter?.level ?? before
        if (after <= before) {
          report.lines.push(`ℹ ${targetMon.name} 当前为 Lv.${before}，此指令不会改变状态`)
          markLedger('levels', directive)
          continue
        }
        const identity = { uid: targetMon.uid, name: targetMon.name }
        const apply = (mon) => applyLevelDirective(mon, directive, movesDb)
        setPlayerMon((cur) => (monIdentityMatches(cur, identity) ? apply(cur) : cur))
        setParty((cur) => (cur ?? []).map((mon) => (monIdentityMatches(mon, identity) ? apply(mon) : mon)))
        setPcBox((cur) => (cur ?? []).map((mon) => (monIdentityMatches(mon, identity) ? apply(mon) : mon)))
        replacePreviewMon(identity, apply)
        report.lines.push(`✅ ${targetMon.name}: Lv.${before} → Lv.${after}`)
        markLedger('levels', directive)
      }

      // 同回合必须先应用 FRIEND 再处理 EVOLVE，否则刚达到亲密度门槛便进化的情节仍会按旧亲密度校验。
      for (const [index, directive] of (parsed.friendships ?? []).entries()) {
        const targetMon = resolveOwned(directive.target)
        if (!targetMon) continue // 可能是下方 POKEMON 步骤中才获得的宝可梦。
        const before = Number.isFinite(targetMon.friendship) ? targetMon.friendship : 70
        const identity = { uid: targetMon.uid, name: targetMon.name }
        const apply = (mon) => adjustFriendship(mon, directive.delta)
        const after = apply(targetMon).friendship
        setPlayerMon((cur) => (monIdentityMatches(cur, identity) ? apply(cur) : cur))
        setParty((cur) => (cur ?? []).map((mon) => (monIdentityMatches(mon, identity) ? apply(mon) : mon)))
        setPcBox((cur) => (cur ?? []).map((mon) => (monIdentityMatches(mon, identity) ? apply(mon) : mon)))
        replacePreviewMon(identity, apply)
        appliedFriendshipDirectives.add(index)
        markLedger('friendships', directive)
        report.lines.push(`✅ 亲密度 ${targetMon.name}: ${before} → ${after}${directive.note ? ` (${directive.note})` : ''}`)
      }

      for (const evolution of parsed.evolutions ?? []) {
        const targetMon = resolveOwned(evolution.from)
        if (!targetMon) {
          if (isCanonDirective(evolution)) {
            pendingEvolutionDirectives.push(evolution)
            report.lines.push(`ℹ 等待创建或匹配个体“${evolution.from}”，再在同一事务中应用进化`)
          } else {
            report.lines.push(`⚠ 无法让“${evolution.from}”进化，队伍中没有找到对应个体`)
          }
          continue
        }
        const fromEntry = findSpeciesEntry(targetMon.species ?? targetMon.name)
        let targetEntry = findSpeciesEntry(evolution.to)
        if (!targetEntry && isCanonDirective(evolution)) {
          targetEntry = buildCustomSpeciesEntry(evolution.to, {
            ...(evolution.details ?? {}),
            // 自定义进化没有官方数据时，沿用原有基础能力值和属性，避免仅因数据库未收录新形态就突然变弱或改变属性。
            baseStats: evolution.details?.baseStats ?? targetMon.baseStats,
            types: evolution.details?.types ?? targetMon.types,
            ability: evolution.details?.ability ?? targetMon.ability,
          })
        }
        if (!targetEntry) {
          report.lines.push(`⚠ 无法让${targetMon.name}进化，无法识别形态“${evolution.to}”`)
          continue
        }
        if (!isCanonDirective(evolution)) {
          const evolutionCheck = validateEvolutionRequirements(targetMon, fromEntry, targetEntry, {
            mode: normalizeGameMode(storyTone), adminMode, inventory: latestInventoryRef.current,
            storyText, storyDate, location: latestPlayerLocationRef.current,
          })
          if (!evolutionCheck.ok) {
            report.lines.push(`⛔ 无法进化：${targetMon.name} → ${targetEntry.name}: ${evolutionCheck.reason}`)
            continue
          }
        }
        if (normalizeMonTarget(targetMon.species ?? targetMon.name) === normalizeMonTarget(targetEntry.species ?? targetEntry.name)) {
          report.lines.push(`ℹ ${targetMon.name}已经是${targetEntry.name}形态，状态不变`)
          markLedger('evolutions', evolution)
          continue
        }
        if (!isCanonDirective(evolution)) {
          const itemReservation = reserveEvolutionItem(targetEntry)
          if (!itemReservation.ok) {
            report.lines.push(`⛔ 无法进化：${targetMon.name} → ${targetEntry.name}: ${itemReservation.reason}`)
            continue
          }
        }
        evolveOne(targetMon, targetEntry, isCanonDirective(evolution) ? 'semantic' : (evolution.inferred ? 'inferred' : 'tag'))
        markLedger('evolutions', evolution)
      }

      // 语义识别的所有权转出，包括交换、放生和赠送。先转出再接收，以便同一回合的交换能先腾出空位再接收新个体。
      for (const removal of parsed.pokemonRemovals ?? []) {
        const targetMon = resolveOwned(removal.target)
        if (!targetMon) {
          // 目标状态已达到，玩家已不持有该个体。记入账本以防审核无限重复，也无需对符合剧情的状态发出警告。
          report.lines.push(`ℹ ${removal.target}：剧情已确认玩家不再拥有该个体，当前存档中也已移除`)
          markLedger('pokemonRemovals', removal)
          continue
        }
        const identity = { uid: targetMon.uid, name: targetMon.name }
        const remainingParty = previewParty.filter((mon) => !monIdentityMatches(mon, identity))
        previewParty = remainingParty
        if (previewActive && monIdentityMatches(previewActive, identity)) previewActive = remainingParty[0] ?? null
        previewPc = previewPc.filter((mon) => !monIdentityMatches(mon, identity))
        setParty((cur) => (cur ?? []).filter((mon) => !monIdentityMatches(mon, identity)))
        setPcBox((cur) => (cur ?? []).filter((mon) => !monIdentityMatches(mon, identity)))
        setPlayerMon((cur) => (monIdentityMatches(cur, identity) ? (remainingParty[0] ?? null) : cur))
        latestPartyRef.current = previewParty
        latestPlayerMonRef.current = previewActive
        latestPcBoxRef.current = previewPc
        report.lines.push(`✅ ${targetMon.nickname || targetMon.name}已不再归玩家所有${removal.reason ? ` · ${removal.reason}` : ''}`)
        markLedger('pokemonRemovals', removal)
      }

      for (const [pokemonIndex, pk] of (parsed.pokemons ?? []).entries()) {
        let entry = findSpeciesEntry(pk.species)
        if (!entry && isCanonDirective(pk)) {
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
        if (!entry) {
          console.warn('[pokemon-state] 无法识别宝可梦种类：', pk.species)
          report.lines.push(`⚠ 无法同步宝可梦“${pk.species}”，无法识别种类`)
          continue
        }

        // 模式及传说宝可梦的限制必须在生成故事阶段生效。若最终 displayText 已明确所有权，状态必须遵循正文，避免事后限制导致界面与剧情冲突。
        if (!isCanonDirective(pk)) {
          const access = legendaryAccess(entry, prospectiveWorldProgress, storyTone, adminMode)
          if (!access.allowed) {
            report.lines.push(`⛔ 无法获得${entry.name}，尚未满足“${access.tier?.label ?? '传说'}”的进度要求。原因：${access.reason}`)
            continue
          }
        }

        // 以 AI 消息及标签位置保证幂等性。刷新或后台回调再次处理同一回复也不会生成新的 uid。
        const acquisitionSourceId = sourceMessageId
          ? `${sourceMessageId}:pokemon:${normalizeMonTarget(pk.species)}:${pokemonIndex}`
          : ''
        const alreadyApplied = acquisitionSourceId && [previewActive, ...previewParty, ...previewPc]
          .some((mon) => mon?.acquisitionSourceId === acquisitionSourceId)
        if (alreadyApplied) {
          report.lines.push(`ℹ 已跳过${entry.name}，此前已应用这条消息的更改`)
          markLedger('pokemons', pk)
          continue
        }

        // 兼容旧模型。例如正文描述小箭雀进化，模型却仍用 [[POKEMON Fletchinder | Lv19]]。若图鉴确认直接进化关系且正文确认已进化，替换对应旧个体，避免额外添加第二只进化型。
        const owned = []
        for (const mon of [previewActive, ...previewParty, ...previewPc]) {
          if (mon && !owned.some((x) => isSameMon(x, mon))) owned.push(mon)
        }
        const prevo = owned.find((mon) => {
          const fromEntry = findSpeciesEntry(mon.species ?? mon.name)
          return isDirectEvolution(fromEntry, entry) && storyClaimsEvolution(storyText, mon.name, entry.name)
        })
        if (prevo) {
          const beforeLevel = prevo.level ?? 1
          const requestedLevel = Math.max(beforeLevel, Math.min(getBossTier(entry?.name)?.maxLevel ?? 100, Number(pk.level) || beforeLevel))
          let current = prevo
          if (requestedLevel > beforeLevel) {
            if (realisticMode && !isCanonDirective(pk)) {
              report.lines.push(`⛔ 现实模式已忽略 POKEMON 标签中的隐含升级：${prevo.name} Lv.${beforeLevel} → Lv.${requestedLevel}`)
              if (Number.isFinite(entry.evoLevel) && beforeLevel < entry.evoLevel) continue
            } else {
            const identity = { uid: prevo.uid, name: prevo.name }
            const raise = (mon) => raiseMonToLevel(mon, requestedLevel, movesDb)
            setPlayerMon((cur) => (monIdentityMatches(cur, identity) ? raise(cur) : cur))
            setParty((cur) => (cur ?? []).map((mon) => (monIdentityMatches(mon, identity) ? raise(mon) : mon)))
            setPcBox((cur) => (cur ?? []).map((mon) => (monIdentityMatches(mon, identity) ? raise(mon) : mon)))
            replacePreviewMon(identity, raise)
            current = raise(prevo)
            report.lines.push(`✅ ${prevo.name}: Lv.${beforeLevel} → Lv.${requestedLevel}`)
            }
          }
          const fromEntry = findSpeciesEntry(current.species ?? current.name)
          if (!isCanonDirective(pk)) {
            const inferredCheck = validateEvolutionRequirements(current, fromEntry, entry, {
              mode: normalizeGameMode(storyTone), adminMode, inventory: latestInventoryRef.current,
              storyText, storyDate, location: latestPlayerLocationRef.current,
            })
            if (!inferredCheck.ok) {
              report.lines.push(`⛔ 无法进化：${current.name} → ${entry.name}: ${inferredCheck.reason}`)
              continue
            }
            const itemReservation = reserveEvolutionItem(entry)
            if (!itemReservation.ok) {
              report.lines.push(`⛔ 无法进化：${current.name} → ${entry.name}: ${itemReservation.reason}`)
              continue
            }
          }
          evolveOne(current, entry, isCanonDirective(pk) ? 'semantic' : 'inferred')
          markLedger('pokemons', pk)
          continue
        }

        // 仅现实模式按生态调整等级。动画和沙盒模式须保留玩家或 AI 声明的等级，且不能把已拥有的宝可梦变成首领。
        const saneLv = realisticMode && !isCanonDirective(pk)
          ? receivedMonLevel({ entry, requestedLevel: pk.level, location: playerLocation })
          : Math.max(1, Math.min(getBossTier(entry?.name)?.maxLevel ?? 100, Math.floor(Number(pk.level) || 1)))
        const builtMon = realisticMode && !isCanonDirective(pk)
          ? buildMonSmart(entry, saneLv, movesDb)
          : buildWildMon(entry, saneLv, movesDb)
        let acquiredSnapshot = normalizeAcquiredMon({
          ...builtMon,
          ...(pk.gender ? { gender: pk.gender, genderSource: pk.semantic ? 'semantic' : 'story' } : {}),
          ...(pk.shiny !== undefined ? { shiny: Boolean(pk.shiny) } : {}),
          ...(pk.nature ? { nature: pk.nature } : {}),
          ...(pk.ability ? { ability: String(pk.ability) } : {}),
          ...(pk.teraType ? { teraType: String(pk.teraType).toLowerCase() } : {}),
          ...(pk.nickname ? { nickname: String(pk.nickname) } : {}),
          ...(pk.form ? { forme: String(pk.form) } : {}),
          ...(Number.isFinite(Number(pk.friendship)) ? { friendship: Math.max(0, Math.min(255, Number(pk.friendship))) } : {}),
          ...((pk.details?.customAttributes && typeof pk.details.customAttributes === 'object') ? {
            customAttributes: { ...pk.details.customAttributes },
          } : {}),
        })
        acquiredSnapshot = recomputeMonStats(acquiredSnapshot)
        // Dot149: do not reroll a gender already canonized in preceding
        // assistant prose, before the Pokémon was formally received.
        const precedingCanon = (latestMessagesRef.current ?? [])
          .filter((msg) => msg?.role === 'assistant' && !msg.hidden)
          .slice(-12)
          .map((msg) => msg.meta?.evidenceText || msg.content || '')
          .join('\n')
        const zhCatalog = getBuiltInZhPokemonSpeciesNames()
        const localizedName = zhCatalog.byCanonical[normalizeLocalizedPokemonName(entry.name)]
        const withGenderEvidence = applyNarrativeGenderEvidence(
          acquiredSnapshot, `${precedingCanon}\n${storyText}`, entry,
          [pk.species, pk.nickname, localizedName].filter(Boolean), sourceMessageId,
        )
        const newMon = ensurePokemonIdentity({
          ...applyPerksToMon(withGenderEvidence, playerTraits),
          ...(acquisitionSourceId ? { acquisitionSourceId } : {}),
        }, trainerId)
        if (previewParty.length < 6) {
          setParty((cur) => {
            const next = [...(cur ?? [])]
            if (next.some((mon) => monIdentityMatches(mon, newMon))) return next
            return next.length < 6 ? [...next, newMon] : next
          })
          setPlayerMon((cur) => cur ?? newMon)
          previewParty.push(newMon)
          if (!previewActive) previewActive = newMon
          report.lines.push(`✅ 获得宝可梦：${newMon.name} Lv.${newMon.level}`)
        } else {
          // 队伍已满时存入 PC，避免变量面板报告获得后实际数据丢失。
          setPcBox((cur) => [...(cur ?? []), newMon])
          previewPc.push(newMon)
          latestPcBoxRef.current = previewPc
          report.lines.push(`✅ 获得宝可梦：${newMon.name} Lv.${newMon.level} · 队伍已满，已送入 PC`)
        }
        markLedger('pokemons', pk)
        if (proseSupportsMysteryBallReveal(storyText, pk.species, { inventory: latestInventoryRef.current })) {
          mysteryBallRevealsApplied += 1
        }
      }

      // 获得流程创建个体后，重试依赖该个体的语义操作。例如同回合获得百变怪并升级或进化，状态结果不应取决于模型在 JSON 中的事件排列顺序。
      const retryPendingLevel = (directive, finalAttempt = false) => {
        const targetMon = resolveOwned(directive.target)
        if (!targetMon) {
          if (finalAttempt) {
            deferSemanticState(directive, `Pokémon ${directive.target} · cấp`, { mode: directive.mode, value: directive.value }, 'pokemon')
            report.lines.push(`ℹ 事务完成后仍无法匹配个体“${directive.target}”，等级变化已保留在动态状态中`)
          }
          return false
        }
        const before = targetMon.level ?? 1
        const previewAfter = applyLevelDirective(targetMon, directive, movesDb)
        const after = previewAfter?.level ?? before
        if (after <= before) {
          report.lines.push(`ℹ ${targetMon.name} 当前为 Lv.${before}，已达到指令要求的等级`)
          markLedger('levels', directive)
          return true
        }
        const identity = { uid: targetMon.uid, name: targetMon.name }
        const apply = (mon) => applyLevelDirective(mon, directive, movesDb)
        setPlayerMon((cur) => (monIdentityMatches(cur, identity) ? apply(cur) : cur))
        setParty((cur) => (cur ?? []).map((mon) => (monIdentityMatches(mon, identity) ? apply(mon) : mon)))
        setPcBox((cur) => (cur ?? []).map((mon) => (monIdentityMatches(mon, identity) ? apply(mon) : mon)))
        replacePreviewMon(identity, apply)
        report.lines.push(`✅ ${targetMon.name}: Lv.${before} → Lv.${after}（重试依赖项）`)
        markLedger('levels', directive)
        return true
      }
      let unresolvedPendingLevels = pendingLevelDirectives.filter((directive) => !retryPendingLevel(directive, false))

      for (const evolution of pendingEvolutionDirectives) {
        const targetMon = resolveOwned(evolution.from)
        if (!targetMon) {
          deferSemanticState(evolution, `Pokémon ${evolution.from} · tiến hoá`, evolution.to, 'pokemon')
          report.lines.push(`ℹ 获得宝可梦后仍无法匹配个体“${evolution.from}”，进化记录已保留在动态状态中`)
          continue
        }
        let targetEntry = findSpeciesEntry(evolution.to)
        if (!targetEntry) {
          targetEntry = buildCustomSpeciesEntry(evolution.to, {
            ...(evolution.details ?? {}),
            baseStats: evolution.details?.baseStats ?? targetMon.baseStats,
            types: evolution.details?.types ?? targetMon.types,
            ability: evolution.details?.ability ?? targetMon.ability,
          })
        }
        evolveOne(targetMon, targetEntry, 'semantic')
        markLedger('evolutions', evolution)
      }
      // LEVEL 可能使用进化后的名称，进化完成后最后重试一次。
      for (const directive of unresolvedPendingLevels) retryPendingLevel(directive, true)

      for (const [index, directive] of (parsed.friendships ?? []).entries()) {
        if (appliedFriendshipDirectives.has(index)) continue
        const targetMon = resolveOwned(directive.target)
        if (!targetMon) {
          deferSemanticState(directive, `Pokémon ${directive.target} · friendship`, directive.delta, 'pokemon')
          report.lines.push((directive.semantic || directive.canon)
            ? `ℹ 尚未匹配到${directive.target}，亲密度变化已保留在动态状态中`
            : `⚠ 无法更新“${directive.target}”的亲密度，队伍中没有找到对应的宝可梦`)
          continue
        }
        const before = Number.isFinite(targetMon.friendship) ? targetMon.friendship : 70
        const identity = { uid: targetMon.uid, name: targetMon.name }
        const apply = (mon) => adjustFriendship(mon, directive.delta)
        const after = apply(targetMon).friendship
        setPlayerMon((cur) => (monIdentityMatches(cur, identity) ? apply(cur) : cur))
        setParty((cur) => (cur ?? []).map((mon) => (monIdentityMatches(mon, identity) ? apply(mon) : mon)))
        setPcBox((cur) => (cur ?? []).map((mon) => (monIdentityMatches(mon, identity) ? apply(mon) : mon)))
        replacePreviewMon(identity, apply)
        markLedger('friendships', directive)
        report.lines.push(`✅ 亲密度 ${targetMon.name}: ${before} → ${after}${directive.note ? ` (${directive.note})` : ''}`)
      }

      // 第 105 版：通过语义状态引擎修改个体属性，处理不宜强制写成标签的剧情变化，例如确认异色或更改性格、特性、太晶属性、昵称和形态。每次变更按 uid 或名称定位，同步出战位、队伍和 PC。
      for (const patch of parsed.pokemonPatches ?? []) {
        const targetMon = resolveOwned(patch.target)
        if (!targetMon) {
          deferSemanticState(patch, `Pokémon ${patch.target} · thuộc tính`, patch.fields ?? {}, 'pokemon')
          report.lines.push((patch.semantic || patch.canon)
            ? `ℹ 尚未匹配到个体“${patch.target}”，属性已保留在动态状态中`
            : `⚠ 无法更新宝可梦“${patch.target}”的属性，没有找到对应个体`)
          continue
        }
        const fields = { ...(patch.fields ?? {}) }
        // Dot151: IV is genetic and EV is earned from verified battle or
        // completed training. Do not let a semantic-model guess such as
        // "Pikachu seems stronger" overwrite all six IV/EV stats in normal
        // gameplay. Sandbox/admin may explicitly customize these values.
        if (!adminMode && normalizeGameMode(storyTone) !== 'sandbox') {
          if (fields.ivs !== undefined || fields.evs !== undefined) {
            report.lines.push(`ℹ ${targetMon.name}：已阻止 AI 自行设置个体值或努力值。对战和训练进度单独计算`)
          }
          delete fields.ivs
          delete fields.evs
        }
        const abilityChangeRequested = Boolean(fields.ability)
        const abilityChangeAllowed = canRewritePokemonAbility(playerTraits)
        if (abilityChangeRequested && !abilityChangeAllowed) {
          report.lines.push(`⚠ 无法更改特性：${targetMon.name} → ${fields.ability}，玩家没有可以更改特性的天赋`)
          delete fields.ability
        }
        if (Object.keys(fields).length === 0) continue
        const identity = { uid: targetMon.uid, name: targetMon.name }
        const transform = (mon) => {
          if (!mon) return mon
          let next = { ...mon }
          const gender = normalizePokemonGender(fields.gender)
          if (gender) next.gender = gender
          if (fields.shiny !== undefined) next.shiny = Boolean(fields.shiny)
          if (fields.nature) next.nature = String(fields.nature)
          if (fields.ability) {
            next.ability = String(fields.ability)
            next.abilitySlot = null
            next.abilityHidden = false
            next.abilityOverride = true
            next.abilitySource = 'custom-talent'
          }
          if (fields.teraType) next.teraType = String(fields.teraType).toLowerCase()
          if (fields.nickname !== undefined) next.nickname = String(fields.nickname ?? '').trim() || undefined
          if (Number.isFinite(Number(fields.friendship))) next.friendship = Math.max(0, Math.min(255, Number(fields.friendship)))
          if (fields.heldItem !== undefined) {
            if (!fields.heldItem) next.heldItem = null
            else {
              const rawHeld = typeof fields.heldItem === 'object' ? fields.heldItem : { name: String(fields.heldItem) }
              const knownHeld = resolveHeldItemByName(rawHeld) ?? resolveInventoryItemByName(rawHeld.name, latestInventoryRef.current)
              const descriptor = knownHeld ?? createCustomItemDescriptor(rawHeld.name, { ...rawHeld, holdable: true })
              next.heldItem = descriptor ? normalizeHeldItem({ ...descriptor, holdable: true, custom: Boolean(descriptor.custom) }) : next.heldItem
            }
          }
          if (Array.isArray(fields.accessories)) {
            next.accessories = fields.accessories
              .map((rawAccessory) => {
                const raw = typeof rawAccessory === 'object' && rawAccessory
                  ? rawAccessory
                  : { name: String(rawAccessory ?? '').trim() }
                if (!raw.name && !raw.id) return null
                const known = resolveInventoryItemByName(raw.name ?? raw.id, latestInventoryRef.current)
                  ?? resolveItemByName(raw.name ?? raw.id)
                const descriptor = known && isPokemonAccessoryItem(known)
                  ? known
                  : createCustomItemDescriptor(raw.name ?? raw.id, {
                      ...raw,
                      category: 'accessory',
                      wearable: true,
                      pokemonAccessory: true,
                      holdable: false,
                    })
                return descriptor ? {
                  ...descriptor,
                  ...raw,
                  category: 'accessory',
                  wearable: true,
                  pokemonAccessory: true,
                  holdable: false,
                } : null
              })
              .filter(Boolean)
          }
          const patchStats = (raw, max, previous) => {
            if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return previous
            const out = { ...(previous ?? {}) }
            for (const stat of ['hp', 'atk', 'def', 'spa', 'spd', 'spe']) {
              if (!Number.isFinite(Number(raw[stat]))) continue
              out[stat] = Math.max(0, Math.min(max, Math.round(Number(raw[stat]))))
            }
            return out
          }
          if (fields.ivs) next.ivs = patchStats(fields.ivs, 31, next.ivs)
          if (fields.evs) {
            const candidate = patchStats(fields.evs, 252, next.evs)
            const total = Object.values(candidate).reduce((sum, val) => sum + Math.max(0, Number(val) || 0), 0)
            if (total <= 510) next.evs = candidate
            else report.lines.push(`⚠ 已忽略${targetMon.name}的努力值分配，总和超过 510`)
          }
          if (fields.status !== undefined) next.status = fields.status ? String(fields.status) : null
          if (fields.customAttributes && typeof fields.customAttributes === 'object' && !Array.isArray(fields.customAttributes)) {
            next.customAttributes = { ...(next.customAttributes ?? {}), ...fields.customAttributes }
          }
          // 对战结构之外的自创属性仍随个体保存，后续回合通过 customAttributes 回传语义引擎。
          const knownPatchKeys = new Set(['gender','shiny','nature','ability','teraType','nickname','form','friendship','heldItem','accessories','ivs','evs','status'])
          const extraAttributes = Object.fromEntries(Object.entries(fields).filter(([key]) => !knownPatchKeys.has(key)))
          if (Object.keys(extraAttributes).length) next.customAttributes = { ...(next.customAttributes ?? {}), ...extraAttributes }
          if (fields.form) {
            const formEntry = findSpeciesEntry(fields.form)
            if (formEntry) {
              next = {
                ...next,
                name: formEntry.name,
                species: formEntry.species,
                spriteId: formEntry.spriteId ?? formEntry.species,
                forme: formEntry.forme ?? fields.form,
                baseSpeciesId: formEntry.baseSpeciesId ?? next.baseSpeciesId,
                types: formEntry.types ?? next.types,
                baseStats: formEntry.baseStats ?? next.baseStats,
              }
            } else next.forme = String(fields.form)
          }
          return recomputeMonStats(next)
        }
        setPlayerMon((cur) => (monIdentityMatches(cur, identity) ? transform(cur) : cur))
        setParty((cur) => (cur ?? []).map((mon) => (monIdentityMatches(mon, identity) ? transform(mon) : mon)))
        setPcBox((cur) => (cur ?? []).map((mon) => (monIdentityMatches(mon, identity) ? transform(mon) : mon)))
        replacePreviewMon(identity, transform)
        markLedger('pokemonPatches', patch)
        report.lines.push(`✅ 更新属性：${targetMon.nickname || targetMon.name}: ${Object.keys(fields).join(', ')}`)
      }

      // 第 100 版：每回合均从正式正文直接同步性别，避免获得时随机为雄性、后续进化或改变形态后正文确认雌性，摘要仍显示雄性。出战位、队伍和 PC 使用相同转换，避免同一 uid 出现三种不同的性别记录。
      const applyStoryGender = (mon) => {
        if (!mon) return mon
        // A confirmed user correction may not be undone by an unrelated
        // semantic pass that repeats earlier text.
        if (mon.genderSource === 'manual-correction') return mon
        const entry = findSpeciesEntry(mon.species ?? mon.name)
        return applyNarrativeGenderEvidence(
          mon,
          storyText,
          entry,
          [mon.evolvedFrom],
          sourceMessageId,
        )
      }
      const beforePreviewGender = previewActive?.gender
      previewActive = applyStoryGender(previewActive)
      previewParty = previewParty.map(applyStoryGender)
      previewPc = previewPc.map(applyStoryGender)
      setPlayerMon((cur) => applyStoryGender(cur))
      setParty((cur) => (cur ?? []).map(applyStoryGender))
      setPcBox((cur) => (cur ?? []).map(applyStoryGender))
      if (previewActive && beforePreviewGender && previewActive.gender !== beforePreviewGender) {
        report.lines.push(`✅ 性别 ${previewActive.name}: ${previewActive.gender === 'female' ? '♀ 雌性' : previewActive.gender === 'male' ? '♂ 雄性' : '◇ 无性别'}（根据正文）`)
      }

      // 先更新引用，使随即执行的辅助 API 能读到刚应用的版本，避免再次使用旧快照造成变量面板不一致。
      latestPlayerMonRef.current = previewActive
      latestPartyRef.current = previewParty
      latestPcBoxRef.current = previewPc
    } catch (e2) {
      console.warn('[state] POKEMON/LEVEL/EVOLVE 出错：', e2.message)
      report.lines.push(`⚠ 应用宝可梦、等级或进化变更时出错：${e2.message}`)
    }

    try {
      // 某些模型对同一动作同时输出 [[ITEM Leftovers | -1]] 和 [[EQUIP Pikachu | Leftovers]]。EQUIP 已自动从背包取走一件，若不合并就会重复扣除，甚至在玩家正好只有一件时导致装备失败。
      const equipDebits = new Map()
      for (const directive of parsed.equipment ?? []) {
        if (directive.mode !== 'equip') continue
        const entry = resolveHeldItemByName(directive.item) ?? resolveInventoryItemByName(directive.item, latestInventoryRef.current) ?? resolveItemByName(directive.item)
        if (entry && (isHoldableItem(entry) || (directive.semantic && entry.custom))) equipDebits.set(entry.id, (equipDebits.get(entry.id) ?? 0) + 1)
      }
      const declaredMysteryDebits = (parsed.items ?? []).filter((item) => (
        item.qty < 0 && resolveItemByName(item.name)?.id === 'unknown-pokemon-ball'
      )).reduce((sum, item) => sum + Math.abs(item.qty), 0)
      // 若 POKEMON 来自已验证的未知精灵球，自动消耗一个容器，不依赖模型是否还输出 ITEM -1。
      const automaticMysteryDebits = Math.max(0, mysteryBallRevealsApplied - declaredMysteryDebits)
      const rawItemChanges = [
        ...(parsed.items ?? []),
        ...(automaticMysteryDebits > 0 ? [{ name: '未鉴定的精灵球', qty: -automaticMysteryDebits, automaticMysteryReveal: true }] : []),
      ]
      // Resolve received-in-this-turn items before debits. Without this, a
      // brand-new Poké Ball received and immediately used leaves a ghost ball.
      const sameTurnCredits = rawItemChanges.filter((raw) => Number(raw.qty) > 0).map((raw) =>
        resolveInventoryItemByName(raw.name, latestInventoryRef.current) ?? createCustomItemDescriptor(raw.name, raw)
      ).filter(Boolean)
      const itemChanges = [...rawItemChanges].sort((a, b) => Number(b.qty > 0) - Number(a.qty > 0)).map((raw) => {
        // 角色扮演的背包支持开放世界。即便数据库未收录，只要剧情确认玩家已获得，也会创建并保存道具。移除自定义道具时直接按名称或 ID 在当前背包中查找。
        const knownOrOwned = resolveInventoryItemByName(raw.name, latestInventoryRef.current)
          ?? resolveInventoryItemByName(raw.name, sameTurnCredits)
        const entry = knownOrOwned ?? (Number(raw.qty) > 0
          ? createCustomItemDescriptor(raw.name, raw)
          : null)
        let qty = raw.qty
        let absorbedByEquip = 0
        let absorbedByEvolution = 0
        if (entry && qty < 0) {
          const pendingEvolution = evolutionDebits.get(entry.id) ?? 0
          absorbedByEvolution = Math.min(Math.abs(qty), pendingEvolution)
          if (absorbedByEvolution > 0) {
            qty += absorbedByEvolution
            evolutionDebits.set(entry.id, pendingEvolution - absorbedByEvolution)
          }
          const pending = equipDebits.get(entry.id) ?? 0
          absorbedByEquip = Math.min(Math.abs(qty), pending)
          if (absorbedByEquip > 0) {
            qty += absorbedByEquip
            equipDebits.set(entry.id, pending - absorbedByEquip)
          }
        }
        return { entry, qty, raw, absorbedByEquip, absorbedByEvolution }
      })
      let previewInventory = [...(latestInventoryRef.current ?? [])]
      let lootChanged = false

      for (const [lootIndex, loot] of (parsed.loots ?? []).entries()) {
        const lootSourceId = sourceMessageId
          ? `${sourceMessageId}:loot:${normalizeMonTarget(loot.type)}:${lootIndex}`
          : `turn-${turnNow}:loot:${normalizeMonTarget(loot.type)}:${lootIndex}`
        if (previewInventory.some((item) => (item.lootSourceIds ?? []).includes(lootSourceId))) {
          report.lines.push(`ℹ 已跳过战利品 ${loot.type}，此事件此前已处理`)
          markLedger('loots', loot)
          continue
        }
        const generatedLoot = generateLootItems(loot, lootSourceId)
        for (const award of generatedLoot) {
          const at = previewInventory.findIndex((item) => item.id === award.id)
          if (at < 0) {
            previewInventory.push({ ...award, lootSourceIds: [lootSourceId] })
          } else {
            const current = previewInventory[at]
            previewInventory[at] = {
              ...award,
              ...current,
              qty: current.infinite ? current.qty : (Number(current.qty) || 0) + award.qty,
              lootSourceIds: [...new Set([...(current.lootSourceIds ?? []), lootSourceId])],
            }
          }
        }
        lootChanged = generatedLoot.length > 0 || lootChanged
        report.lines.push(`✅ 战利品（${loot.type}、${loot.size}）：${generatedLoot.map((item) => `${item.name} x${item.qty}`).join(', ')}`)
        markLedger('loots', loot)
      }

      // 用进化石或其他道具进化时固定消耗一件，即使模型忘记输出 ITEM -1 也一样。若模型已输出，上方流程已合并扣除，防止重复消耗。
      for (const [itemId, remaining] of evolutionDebits) {
        const totalNeeded = remaining + itemChanges.reduce((sum, change) => sum + (change.entry?.id === itemId ? change.absorbedByEvolution : 0), 0)
        if (totalNeeded <= 0) continue
        const at = previewInventory.findIndex((item) => item.id === itemId)
        if (at < 0 || previewInventory[at].infinite) continue
        const left = Math.max(0, (Number(previewInventory[at].qty) || 0) - totalNeeded)
        const label = previewInventory[at].name
        if (left > 0) previewInventory[at] = { ...previewInventory[at], qty: left }
        else previewInventory.splice(at, 1)
        report.lines.push(`✅ 消耗进化道具：${label} x${totalNeeded}`)
      }

      for (const { entry, qty, raw, absorbedByEquip, absorbedByEvolution } of itemChanges) {
        if (!entry) {
          if (raw.semantic || raw.canon) {
            // 剧情确认道具已离开背包，存档中也已没有该道具，说明状态符合目标。标记为已处理，避免重复审核。
            report.lines.push(`ℹ ${raw.name}：剧情已确认该道具已移出背包，当前背包中也没有此道具`)
            markLedger('items', raw)
            continue
          }
          report.lines.push(`⚠ 无法更新道具“${raw.name}”，无法识别此道具`)
          continue
        }
        if (absorbedByEquip > 0) {
          report.lines.push(`ℹ ${entry.name} x${absorbedByEquip}将由装备指令扣除，不通过 ITEM 重复扣除`)
        }
        if (absorbedByEvolution > 0) {
          report.lines.push(`ℹ ${entry.name} x${absorbedByEvolution}已在进化时消耗，不通过 ITEM 重复扣除`)
        }
        if (qty === 0) {
          markLedger('items', raw)
          continue
        }
        const at = previewInventory.findIndex((it) => it.id === entry.id)
        if (qty > 0) {
          const sourceIds = sourceMessageId ? [sourceMessageId] : []
          if (at === -1) {
            previewInventory.push({
              ...entry, qty, ...(raw.infinite ? { infinite: true } : {}),
              ...(sourceIds.length ? { acquisitionSourceIds: sourceIds } : {}),
              ...(raw.evidence ? { lastCanonEvidence: raw.evidence } : {}),
              ...(raw.semanticEventId ? { lastSemanticEventId: raw.semanticEventId } : {}),
            })
          } else {
            const current = previewInventory[at]
            const mergedAttrs = { ...(current.customAttributes ?? {}), ...(entry.customAttributes ?? {}) }
            previewInventory[at] = {
              ...entry, ...current, qty: (current.qty ?? 0) + qty,
              ...(Object.keys(mergedAttrs).length ? { customAttributes: mergedAttrs } : {}),
              acquisitionSourceIds: [...new Set([...(current.acquisitionSourceIds ?? []), ...sourceIds])],
              ...(raw.evidence ? { lastCanonEvidence: raw.evidence } : {}),
              ...(raw.semanticEventId ? { lastSemanticEventId: raw.semanticEventId } : {}),
            }
          }
          report.lines.push(`✅ 获得道具：${entry.name} x${qty}${entry.custom ? ' · 动态实体' : ''}`)
          markLedger('items', raw)
        } else if (at === -1) {
          report.lines.push(`⚠ 无法扣除${entry.name}，背包中没有此道具`)
        } else if (previewInventory[at].infinite) {
          report.lines.push(`ℹ ${entry.name}可无限使用，不扣除数量`)
          markLedger('items', raw)
        } else {
          const have = Math.max(0, Number(previewInventory[at].qty) || 0)
          const removed = Math.min(have, Math.abs(qty))
          const left = have - removed
          if (left > 0) previewInventory[at] = { ...previewInventory[at], qty: left }
          else previewInventory.splice(at, 1)
          report.lines.push(`✅ 失去道具：${entry.name} x${removed}`)
          if (removed > 0) markLedger('items', raw)
        }
      }

      // 第 115 版：自定义道具除了名称和数量，还会持续更新自身状态。后续剧情可以补充用途、状态、耐久度或访问权限而不改变数量。item_patch 直接更新背包中的实体，排在上方 item_change 循环之后，因此同回合刚获得的道具也能被修改。
      let itemPatchChanged = false
      for (const patch of parsed.itemPatches ?? []) {
        const owned = resolveInventoryItemByName(patch.target, previewInventory)
        if (!owned) {
          if (patch.semantic || patch.canon) {
            deferSemanticState(patch, `Vật phẩm ${patch.target}`, patch.fields ?? {}, 'inventory-item')
            report.lines.push(`ℹ 背包中尚未找到“${patch.target}”，已将道具变更保留在动态状态中，避免丢失剧情记录`)
          } else {
            report.lines.push(`⚠ 无法更新道具“${patch.target}”的属性，背包中还没有此道具`)
          }
          continue
        }
        const at = previewInventory.findIndex((it) => it.id === owned.id)
        if (at < 0) continue
        previewInventory[at] = applyCustomItemStatePatch(previewInventory[at], patch.fields ?? {}, {
          sourceMessageId, evidence: patch.evidence, semanticEventId: patch.semanticEventId,
        })
        itemPatchChanged = true
        report.lines.push(`✅ 更新道具：${previewInventory[at].name} · ${Object.keys(patch.fields ?? {}).join(', ') || '剧情确认的属性'}`)
        markLedger('itemPatches', patch)
      }

      const validItemChanges = itemChanges.filter((x) => x.entry && (x.qty !== 0 || x.absorbedByEquip > 0 || x.absorbedByEvolution > 0))

      // 第 109 版：道具、战利品和进化结算后立即提交背包。此前报告已写“✅ 获得道具”，setInventory 却要等到 EQUIP 和 DATE 循环后才执行。后续任一指令抛出异常，审核就会显示已应用，实际却未写入 React 或 localStorage。此检查点确保报告与实际状态一致。若有 EQUIP，则基于刚提交的快照再次提交。
      const baseInventoryChanged = validItemChanges.length > 0 || itemPatchChanged || evolutionDebits.size > 0 || lootChanged
      if (baseInventoryChanged) {
        const committedInventory = syncTraitGrantedItems(previewInventory, playerTraits)
        setInventory(committedInventory)
        latestInventoryRef.current = committedInventory
        previewInventory = [...committedInventory]
      }

      let equipmentChanged = false

      const addPreviewItem = (entry) => {
        const at = previewInventory.findIndex((it) => it.id === entry.id)
        if (at >= 0) previewInventory[at] = { ...previewInventory[at], qty: (previewInventory[at].qty ?? 1) + 1 }
        else previewInventory.push({ ...entry, id: entry.id, name: entry.name, qty: 1, fromInfinite: undefined })
      }

      // 装备在 ITEM 之后应用，支持同回合先获得再佩戴。基础背包已在上方检查点提交，EQUIP 沿用该快照，第二次只提交装备引起的变化。
      for (const directive of parsed.equipment ?? []) {
        const targetMon = resolveOwned(directive.target)
        if (!targetMon) {
          deferSemanticState(directive, `Pokémon ${directive.target} · held item`, directive.mode === 'unequip' ? null : directive.item, 'pokemon')
          report.lines.push((directive.semantic || directive.canon)
            ? `ℹ 尚未匹配到${directive.target}，装备状态已保留在动态状态中`
            : `⚠ 无法更新“${directive.target}”的装备，队伍中没有找到对应的宝可梦`)
          continue
        }
        const identity = { uid: targetMon.uid, name: targetMon.name }
        const oldItem = resolveHeldItemByName(targetMon.heldItem)
        const accessoryList = Array.isArray(targetMon.accessories) ? targetMon.accessories : []
        const accessoryTargetKey = normalizeMonTarget(directive.item ?? '')
        const accessoryIndex = accessoryList.findIndex((item) => {
          if (!directive.item) return directive.equipmentKind === 'accessory' && accessoryList.length === 1
          return [item?.id, item?.name].filter(Boolean).some((value) => normalizeMonTarget(value) === accessoryTargetKey)
        })

        if (directive.mode === 'unequip' && (directive.equipmentKind === 'accessory' || accessoryIndex >= 0)) {
          if (accessoryIndex < 0) {
            report.lines.push(`ℹ ${targetMon.name}没有可以卸下的匹配饰品`)
            markLedger('equipment', directive)
            continue
          }
          const accessory = accessoryList[accessoryIndex]
          if (!accessory.fromInfinite) addPreviewItem({ ...accessory, fromInfinite: undefined })
          replacePreviewMon(identity, (mon) => ({ ...mon, accessories: (mon.accessories ?? []).filter((_, index) => index !== accessoryIndex) }))
          equipmentChanged = true
          report.lines.push(accessory.fromInfinite
            ? `✅ 卸下饰品：${targetMon.name}卸下了${accessory.name}，无限使用的原件仍在背包中`
            : `✅ 卸下饰品：${targetMon.name} → ${accessory.name}已放回背包`)
          markLedger('equipment', directive)
          continue
        }

        if (directive.mode === 'unequip') {
          if (!oldItem) {
            report.lines.push(`ℹ ${targetMon.name}当前没有携带任何道具`)
            markLedger('equipment', directive)
            continue
          }
          if (!targetMon.heldItem?.fromInfinite) addPreviewItem(oldItem)
          replacePreviewMon(identity, (mon) => ({ ...mon, heldItem: null }))
          equipmentChanged = true
          report.lines.push(targetMon.heldItem?.fromInfinite
            ? `✅ 取下携带物：${targetMon.name}取下了${oldItem.name}，无限使用的原件仍在背包中`
            : `✅ 取下携带物：${targetMon.name} → ${oldItem.name}已放回背包`)
          markLedger('equipment', directive)
          continue
        }

        let entry = resolveInventoryItemByName(directive.item, previewInventory) ?? resolveHeldItemByName(directive.item) ?? resolveItemByName(directive.item)
        const canonEquip = Boolean(directive.semantic || directive.canon)
        const wantsAccessory = directive.equipmentKind === 'accessory' || isPokemonAccessoryItem(entry)
        if (!entry && canonEquip) {
          entry = createCustomItemDescriptor(directive.item, wantsAccessory
            ? { category: 'accessory', wearable: true, pokemonAccessory: true, holdable: false }
            : { holdable: true, description: '剧情已确认的装备。' })
        }
        // 叶之石、火之石等仍是原作进化道具。若正文明确写出已制成饰品，模型却仍指向原料，则另拟成品名称，使用饰品栏。
        if (entry && !entry.custom && !isHoldableItem(entry) && !isPokemonAccessoryItem(entry)) {
          const craftCue = /(?:chế|che|làm|lam|tạo|tao|gia\s*công|craft|made|make)[\s\S]{0,160}(?:phụ\s*kiện|phu\s*kien|trang\s*sức|trang\s*suc|bông\s*tai|vòng\s*cổ|mặt\s*dây|vòng\s*tay|earring|necklace|pendant|bracelet|accessor)/i.test(storyText)
            || /(?:phụ\s*kiện|phu\s*kien|trang\s*sức|trang\s*suc|bông\s*tai|vòng\s*cổ|mặt\s*dây|vòng\s*tay|earring|necklace|pendant|bracelet|accessor)[\s\S]{0,160}(?:chế|che|làm|lam|tạo|tao|gia\s*công|craft|made|make)/i.test(storyText)
          if (craftCue) {
            const productName = craftedPokemonAccessoryName(entry, storyText)
            let product = resolveInventoryItemByName(productName, previewInventory)
            if (!product) {
              product = createCustomItemDescriptor(productName, {
                category: 'accessory', wearable: true, pokemonAccessory: true, holdable: false, sourceMaterial: entry.name,
              })
              addPreviewItem(product)
            }
            entry = product
            directive.equipmentKind = 'accessory'
          } else {
            report.lines.push(`⚠ 不能直接佩戴${entry.name}，这是剧情中已有的道具。用它制作的饰品须另取成品名`)
            continue
          }
        }
        if (!entry || (!canonEquip && !isHoldableItem(entry) && !isPokemonAccessoryItem(entry))) {
          report.lines.push(`⚠ 无法更新“${directive.item}”的装备，无法识别携带物或饰品`)
          continue
        }
        // 正文确认的自创携带物可作为有效装备，但该例外不适用于叶之石等原作道具。原作材料必须由上方分支制成另有成品名的饰品。
        if (canonEquip && entry.custom && !isPokemonAccessoryItem(entry) && !isHoldableItem(entry)) {
          entry = { ...entry, category: 'held', holdable: true }
        }
        if (isPokemonAccessoryItem(entry) || directive.equipmentKind === 'accessory') {
          const accessories = Array.isArray(targetMon.accessories) ? targetMon.accessories : []
          if (accessories.some((item) => item?.id === entry.id)) {
            report.lines.push(`ℹ ${targetMon.name}已佩戴${entry.name}`)
            markLedger('equipment', directive)
            continue
          }
          const at = previewInventory.findIndex((it) => it.id === entry.id)
          if (at < 0 || (!previewInventory[at].infinite && (previewInventory[at].qty ?? 0) <= 0)) {
            report.lines.push(`⚠ 无法让${targetMon.name}佩戴${entry.name}，背包中没有此饰品`)
            continue
          }
          const fromInfinite = Boolean(previewInventory[at]?.infinite)
          if (!fromInfinite) {
            const left = (previewInventory[at].qty ?? 1) - 1
            if (left > 0) previewInventory[at] = { ...previewInventory[at], qty: left }
            else previewInventory.splice(at, 1)
          }
          const accessory = { ...entry, category: 'accessory', wearable: true, pokemonAccessory: true, fromInfinite }
          replacePreviewMon(identity, (mon) => ({ ...mon, accessories: [...(mon.accessories ?? []), accessory] }))
          equipmentChanged = true
          report.lines.push(`✅ 饰品：${targetMon.name}佩戴了${entry.name} · 不占用携带物栏位`)
          markLedger('equipment', directive)
          continue
        }

        if (oldItem?.id === entry.id) {
          report.lines.push(`ℹ ${targetMon.name}已携带${entry.name}`)
          markLedger('equipment', directive)
          continue
        }
        const at = previewInventory.findIndex((it) => it.id === entry.id)
        if (!canonEquip && (at < 0 || (!previewInventory[at].infinite && (previewInventory[at].qty ?? 0) <= 0))) {
          report.lines.push(`⚠ 无法让${targetMon.name}携带${entry.name}，背包中没有此道具`)
          continue
        }
        const fromInfinite = at >= 0 && Boolean(previewInventory[at].infinite)
        if (at >= 0 && !fromInfinite) {
          const left = (previewInventory[at].qty ?? 1) - 1
          if (left > 0) previewInventory[at] = { ...previewInventory[at], qty: left }
          else previewInventory.splice(at, 1)
        }
        if (oldItem && !targetMon.heldItem?.fromInfinite) addPreviewItem(oldItem)
        const heldItem = normalizeHeldItem({ ...entry, fromInfinite })
        replacePreviewMon(identity, (mon) => ({ ...mon, heldItem }))
        equipmentChanged = true
        report.lines.push(`✅ 携带物：${targetMon.name}携带了${entry.name}${oldItem && !targetMon.heldItem?.fromInfinite ? ` · ${oldItem.name}已放回背包` : ''}`)
        markLedger('equipment', directive)
      }

      if (equipmentChanged) {
        const finalInventory = syncTraitGrantedItems(previewInventory, playerTraits)
        setInventory(finalInventory)
        setParty(previewParty)
        setPcBox(previewPc)
        setPlayerMon(previewActive)
        latestInventoryRef.current = finalInventory
        latestPartyRef.current = previewParty
        latestPcBoxRef.current = previewPc
        latestPlayerMonRef.current = previewActive
      }

      let movesChanged = false
      const aliases = getBuiltInZhPokemonSpeciesNames().byCanonical
      const moveOptions = { movesDb, zhNames: zhMoveNames }
      for (const directive of parsed.pokemonMoves ?? []) {
        const roster = [previewActive, ...previewParty, ...previewPc]
          .filter((mon, index, all) => mon?.uid && all.findIndex(other => other?.uid === mon.uid) === index)
        const names = mon => [mon.uid, mon.name, mon.nickname, mon.species,
          aliases[normalizeLocalizedPokemonName(mon.species ?? mon.name)]].filter(Boolean)
        const candidates = roster.filter(mon => names(mon).some(name => normalizeMonTarget(name) === normalizeMonTarget(directive.target)))
        if (candidates.length !== 1) continue
        const mon = candidates[0]
        try {
          const sharedSpecies = roster.some(other => other.uid !== mon.uid && other.species === mon.species)
          const evidenceNames = sharedSpecies ? [mon.nickname].filter(Boolean) : names(mon).filter(name => name !== mon.uid)
          if (!verifiedMoveEvidence(directive, storyText, evidenceNames,
            { ...moveOptions, oldMoves: mon.moves })) continue
          const next = patchMoveList(mon, directive, moveOptions)
          if (!next) continue
          const prior = new Set((mon.moves ?? []).map(moveChangeKey))
          const upcoming = new Set(next.moves.map(moveChangeKey))
          const gained = [...upcoming].find(id => !prior.has(id)) ?? ''
          const lost = [...prior].find(id => !upcoming.has(id)) ?? ''
          const key = JSON.stringify([sourceMessageId, directive.operation, gained, lost])
          if ((mon.storyMoveEvents ?? []).includes(key)) continue
          const history = [...(mon.storyMoveEvents ?? []), key].slice(-256)
          replacePreviewMon(mon, current => ({ ...current, moves: next.moves,
            declinedMoves: next.declinedMoves, pendingMoveLearns: next.pendingMoveLearns,
            sandboxMoveSelection: true, storyMoveEvents: history }))
          movesChanged = true
          markLedger('pokemonMoves', { ...directive, target: mon.uid, gained, lost })
          const gainedName = next.moves.find(move => moveChangeKey(move) === gained)
          const lostName = mon.moves.find(move => moveChangeKey(move) === lost)
          report.lines.push('✅ ' + (mon.nickname || mon.name) +
            (gainedName ? '学会了' + getMoveDisplayName(gainedName) : '') + (lostName ? ' · 遗忘了' + getMoveDisplayName(lostName) : ''))
        } catch (error) {
          report.lines.push('⚠ 无法提交招式变化：' + error.message)
        }
      }
      if (movesChanged) {
        setPlayerMon(previewActive)
        setParty(previewParty)
        setPcBox(previewPc)
        latestPlayerMonRef.current = previewActive
        latestPartyRef.current = previewParty
        latestPcBoxRef.current = previewPc
      }

      const trainLv = parsed.training ?? 0
      const trainingEvents = parsed.trainingEvents ?? []
      const daysPassed = parsed.dateAdvance ?? 0
      if (trainLv > 0 || trainingEvents.length || daysPassed > 0) {
        const expMul = trainingExpMultiplier(playerTraits)
        const trainFor = (mon) => trainingEvents.find((event) =>
          (mon.uid && String(mon.uid) === String(event.target)) ||
          (!mon.uid && normalizeMonTarget(mon.name) === normalizeMonTarget(event.target)))
        const grow = (mon) => {
          if (!mon) return mon
          const explicit = trainFor(mon)
          const intensity = explicit?.intensity ?? trainLv
          const amount = Math.round(
            ((intensity > 0 ? expFromTraining(mon, intensity) : 0)
              + (daysPassed > 0 ? expFromDays(mon, daysPassed) : 0)) * expMul,
          )
          let next = amount > 0 ? applyExpGain(mon, amount, movesDb).mon : mon
          if (explicit) next = applyTrainingEvGain(next, explicit).mon
          return next
        }
        // Use identical deterministic transform on all representations of
        // one UID. The caller uses the same input snapshot for party/PC/active.
        setPlayerMon((cur) => (cur ? grow(cur) : cur))
        setParty((cur) => (cur ?? []).map((pm) => grow(pm)))
        setPcBox((cur) => (cur ?? []).map((pm) => grow(pm)))
        previewActive = previewActive ? grow(previewActive) : previewActive
        previewParty = previewParty.map((pm) => grow(pm))
        previewPc = previewPc.map((pm) => grow(pm))
        latestPlayerMonRef.current = previewActive
        latestPartyRef.current = previewParty
        latestPcBoxRef.current = previewPc
        for (const event of trainingEvents) {
          const trained = resolveOwned(event.target)
          if (!trained) {
            report.lines.push(`⚠ 已跳过 TRAIN ${event.target}，队伍和 PC 中都没有这只宝可梦`)
            continue
          }
          const stat = event.stat ?? '主要能力'
          report.lines.push(`✅ 训练 ${trained.name}：获得经验值和努力值（${stat}），单项努力值上限 252，总上限 510`)
          markLedger('trainingEvents', event)
        }
      }

      if ((parsed.dateAdvance ?? 0) > 0 || parsed.datePart) {
        advanceStoryDate(parsed.dateAdvance ?? 0, parsed.datePart)
      }
    } catch (e2) {
      console.warn('[state] ITEM/DATE 出错：', e2.message)
      report.lines.push(`⚠ 应用道具或时间变更时出错：${e2.message}`)
    }

    try {
      const dp = (parsed.hunger ?? []).reduce((acc, h) => {
        acc[h.who === 'mon' ? 'mon' : 'player'] += h.delta
        return acc
      }, { player: 0, mon: 0 })
      if (dp.player || dp.mon) adjustHunger(dp)
    } catch (e2) { console.warn('[state] HUNGER 出错：', e2.message) }

    try {
      for (const n of parsed.npcs ?? []) upsertNpc(n.name, n.fields, turnNow)
      for (const f of parsed.facts ?? []) upsertSemanticFact(f.key, f.text, turnNow)
    } catch (e2) { console.warn('[state] NPC/FACT 出错：', e2.message) }

    try {
      if ((parsed.badges?.length ?? 0) || (parsed.quests?.length ?? 0) || (parsed.reputations?.length ?? 0) || (parsed.wanted?.length ?? 0) || (parsed.legendaryAccess?.length ?? 0)) {
        setWorldProgress((cur) => applyWorldDirectives(cur, parsed, { mode: storyTone, turn: turnNow, date: storyDate }))
        for (const badge of parsed.badges ?? []) report.lines.push(worldProgress.badgeTracking
          ? `🏅 已保存徽章：${badge.name}`
          : `ℹ 已跳过徽章 ${badge.name}，玩家已关闭徽章盒追踪`)
        for (const quest of parsed.quests ?? []) report.lines.push(`📋 任务“${quest.title}”：${quest.status}`)
        for (const access of parsed.legendaryAccess ?? []) report.lines.push(`🌠 已确定遇见${access.species}的条件${access.reason ? ` · ${access.reason}` : ''}`)
        for (const rep of parsed.reputations ?? []) report.lines.push(`⚑ 声望 ${rep.name}: ${rep.delta > 0 ? '+' : ''}${rep.delta}`)
        for (const wanted of parsed.wanted ?? []) report.lines.push(`⚖ 通缉度：${wanted.delta > 0 ? '+' : ''}${wanted.delta}${wanted.reason ? ` · ${wanted.reason}` : ''}`)
      }
      for (const award of parsed.collectionAwards ?? []) {
        const targetMon = resolveOwned(award.target)
        if (!targetMon) {
          deferSemanticState(award, `Pokémon ${award.target} · ${award.kind}`, award.name, 'pokemon')
          report.lines.push((award.semantic || award.canon)
            ? `ℹ 尚未匹配到${award.target}，已将${award.name}保留在动态状态中`
            : `⚠ 无法授予${award.name}，未找到${award.target}`)
          continue
        }
        const identity = { uid: targetMon.uid, name: targetMon.name }
        const apply = (mon) => addCollectionAward(mon, award.kind, award.name)
        setPlayerMon((cur) => (monIdentityMatches(cur, identity) ? apply(cur) : cur))
        setParty((cur) => (cur ?? []).map((mon) => (monIdentityMatches(mon, identity) ? apply(mon) : mon)))
        setPcBox((cur) => (cur ?? []).map((mon) => (monIdentityMatches(mon, identity) ? apply(mon) : mon)))
        replacePreviewMon(identity, apply)
        report.lines.push(`${award.kind === 'mark' ? '✦ Mark' : '🎗 Ribbon'}: ${targetMon.name}获得了${award.name}`)
        markLedger('collectionAwards', award)
      }
    } catch (e2) {
      console.warn('[state] WORLD/COLLECTION 出错：', e2.message)
      report.lines.push(`⚠ 应用世界进度时出错：${e2.message}`)
    }

    // 第 105 版：未纳入核心结构的自创状态也能作为开放变量保存，不再受缺少对应标签的限制。各项单独应用，单项失败不影响其他更新。
    try {
      const updates = [...(parsed.dynamicUpdates ?? []), ...semanticFallbackUpdates]
      if (updates.length) {
        const result = applyDynamicStateUpdates(latestDynamicStateRef.current, updates, { turn: turnNow, sourceMessageId })
        latestDynamicStateRef.current = result.state
        setDynamicState(result.state)
        for (const appliedUpdate of result.applied) {
          markLedger('dynamicUpdates', appliedUpdate)
          report.lines.push(`✅ 动态变量 ${appliedUpdate.target ?? appliedUpdate.key ?? appliedUpdate.kind}: ${JSON.stringify(appliedUpdate.value ?? appliedUpdate.details ?? true).slice(0, 180)}`)
        }
        for (const rejectedUpdate of result.rejected) {
          report.lines.push(`⚠ 未应用动态变量：${rejectedUpdate.reason}`)
        }
      }
    } catch (e2) {
      console.warn('[state] DYNAMIC 出错：', e2.message)
      report.lines.push(`⚠ 应用自定义动态变量时出错：${e2.message}`)
    }

    return report
  }

  async function callAI(nextMessages, scanExtra = '', configOverride = null, runOptions = null) {
    setError(null)
    setLoading(true)
    try {
      const scanText = buildScanText(nextMessages, scanExtra)
      // 重新生成时，依据这里的内容确认玩家或前一分支已经铺垫的重大状态变化。新回复不能把自己刚编造的内容当作开启对战、进入宝可梦中心或获得新宝可梦的依据。
      const rerollPriorContext = runOptions?.reroll
        ? nextMessages.slice(-6).filter((message) => !message?.hidden).map((message) => message?.content ?? '').join('\n')
        : ''
      const usingMainApi = !configOverride
      let history = nextMessages.map((m) => ({ role: m.role, content: m.content }))

      // 第 88 版：混合长期记忆。始终通过全部历史及 IndexedDB 执行原文和词汇检索。向量嵌入仅补充语义联想，未启用也可裁剪上下文窗口。
      const embCfg = memoryApiConfig?.embedding
      const memoryActive = Boolean(embCfg?.baseUrl && embCfg?.model)
      if (nextMessages.length > MEMORY_RECENT_WINDOW + 4) {
        const cutoff = nextMessages.length - MEMORY_RECENT_WINDOW
        const lastUserMsg = [...nextMessages].reverse().find((m) => m.role === 'user')
        let memoryNote = null
        try {
          const queryText = lastUserMsg?.content ?? ''
          const transcriptMemories = recallFromTranscript(nextMessages, queryText, { maxTurn: cutoff, topK: 6 })
          const archivedMemories = await recallArchive({ queryText, maxTurn: cutoff, topK: 6, namespace: trainerId })
          let semanticMemories = []
          if (memoryActive) {
            semanticMemories = await recallRelevant({
              embeddingConfig: embCfg,
              rerankConfig: memoryApiConfig?.rerank,
              queryText,
              maxTurn: cutoff,
              topK: 5,
            })
          }
          const memories = mergeMemoryResults(transcriptMemories, archivedMemories, semanticMemories)
          memoryNote = buildMemoryNote(memories)
        } catch (memErr) {
          console.warn('[memory] 检索记忆失败，已跳过：', memErr.message)
        }
        history = history.slice(cutoff)
        if (memoryNote) history = [{ role: 'user', content: memoryNote }, ...history]
      }

      // 第 30 版：记忆方案二，在历史开头插入已有的完整剧情摘要，确保窗口截短后仍保留整体脉络。方案三，从最近四条消息及输入中查找 NPC、宝可梦、地点、时间等关键词，仅注入世界笔记的相关条目。
      const notebookScan = [
        ...nextMessages.slice(-4).map((m) => m.content),
        scanExtra,
      ].join('\n')
      const notebookNote = buildNotebookNote(findRelevantNotes(notebookScan))
      if (notebookNote) history = [{ role: 'user', content: notebookNote }, ...history]
      // Resolve continuity from active player settings, scan only recent dialogue for names.
      let canonNote = ''
      try {
        canonNote = await buildCanonNote(
          nextMessages.slice(-2).map((m2) => m2.content).join('\n'),
          nextMessages.length,
          { world: [
            ...getActiveWorldbookCollection(worldbook, scanText),
            ...getActiveLoreEntries(character.lorebook ?? [], scanText),
            character.scenario, character.description,
          ].join('\n') },
        ) || ''
      } catch (wikiErr) {
        console.warn('[wiki] 已跳过原作资料：', wikiErr.message)
      }
      const summaryNote = buildSummaryNote()
      if (summaryNote) history = [{ role: 'user', content: summaryNote }, ...history]

      // 第 75 版：每回合向模型发送真实位置。x 和 y 是地区地图中的百分比坐标，单位并非公里。沿用 areaKey 作为游戏位置标识，保证等级、音乐及狩猎地带与旧存档兼容。
      const currentMapLocation = normalizeMapLocation(playerLocation)
      const currentMode = normalizeGameMode(storyTone)
      if (currentMapLocation?.regionKey) {
        const regionInfo = getRegion(currentMapLocation.regionKey)
        const areaInfo = getArea(currentMapLocation.regionKey, currentMapLocation.areaKey)
        const coordText = Number.isFinite(currentMapLocation.x) && Number.isFinite(currentMapLocation.y)
          ? `，地图坐标 X=${currentMapLocation.x}, Y=${currentMapLocation.y}（范围为 0 至 100）`
          : ''
        history = [...history, {
          role: 'user',
          content: `[系统 — 当前位置：${areaInfo?.name ?? currentMapLocation.areaKey ?? '未知'}，所在地区：${regionInfo?.name ?? currentMapLocation.regionKey}${coordText}。正文尚未描述移动时，不要擅自认定角色已前往别处。确实移动时，只需在正文中写清路线和目的地，语义状态引擎会自动同步。不要提及本提示。]`,
        }]

        // 第 86 版：位置除决定等级外，还与栖息环境、时段及天气共同约束野生宝可梦的分布，避免模型在任意草丛中从全国图鉴随意挑选种类。
        if (currentMode === 'realistic') {
          const ecologyNote = buildEcologyNote({
            location: currentMapLocation,
            storyDate,
            weather: getWeather(storyDate, currentMapLocation),
          })
          if (ecologyNote) history = [...history, { role: 'system', content: ecologyNote }]
        } else if (currentMode === 'anime') {
          history = [...history, { role: 'system', content: '[系统 — 动画模式下的栖息环境：自行选择背景宝可梦时，默认参考地区和天气。若玩家主动想安排一次相遇、奇迹或传说宝可梦登场，不要以栖息环境为由拒绝。不要提及本提示。]' }]
        }
      }

      // 第 87 版：模式规则与进度属于系统状态，必须遵守，避免模型在现实模式中将作弊要求写成既成事实。
      history = [...history,
        { role: 'system', content: buildModeRulesNote(storyTone, worldProgress) },
        { role: 'system', content: buildWorldProgressNote(worldProgress, storyTone) },
      ]
      const dynamicPromptState = selectRelevantDynamicState(dynamicStateForPrompt(dynamicState), nextMessages.slice(-3).map((message) => message.content).join('\n'), 24)
      if (Object.keys(dynamicPromptState).length) {
        history = [...history, {
          role: 'system',
          content: `[系统 — 已保存的自定义世界变量：${JSON.stringify(dynamicPromptState)}。这些状态已由此前回合的剧情确立。请自然地写入故事，只有本回合正文确实引发新变化时才能修改。不要提及本提示。]`,
        }]
      }
      const currentVisibleInput = nextMessages.at(-1)?.role === 'user' && !nextMessages.at(-1)?.hidden
        ? nextMessages.at(-1).content
        : ''
      const inputAdjudication = classifyRealisticInput({
        text: currentVisibleInput,
        mode: storyTone,
        adminMode,
        pokedex: pokedexSpecies,
        worldProgress,
        money: playerProfile.money,
        inventory,
        location: playerLocation,
        // 当前输入不能充当其自称头衔或相遇事件的证据。仅考虑本次输入之前的历史。
        recentText: nextMessages.slice(0, -1).slice(-4).map((message) => message.content).join('\n'),
        ownedPokemon: [playerMon, ...(party ?? [])].filter(Boolean),
        searchHistory: nextMessages.slice(0, -1).map((message) => message.realisticSearch).filter(Boolean),
      })
      if (inputAdjudication.note) history = [...history, { role: 'system', content: inputAdjudication.note }]
      if (adminMode) {
        history = [...history, { role: 'system', content: '[系统 — 管理员会话已验证：允许本次输入中的测试指令绕过模式限制及进度要求。语义状态引擎会依据正文自动同步，无需写出状态标签。不要提及解锁码或本提示。]' }]
      }
      const priority = directorPriority(worldProgress)
      if (priority) history = [...history, { role: 'system', content: `[系统 — 导演优先指示：${priority} 不要提及本提示。]` }]

      // 第 31 版：情境导演依据冷却时间和概率，偶尔在历史末尾插入一次性情境建议。该建议不写入 messages，下回合自动消失，避免旧建议持续干扰 AI。大多数回合会自然返回 null。第 63 版加入队伍及性格行为，要求各宝可梦依自身性格行事，避免全都一味听话。第 69 版起，每回合都发送性格和天赋。
      const traitsNote = buildCharacterTraitsNote(playerTraits ?? {}, normalizeGameMode(storyTone))
      if (traitsNote) history = [...history, { role: 'user', content: `[系统 — ${traitsNote} 不要提及本提示。]` }]

      const partyNote = buildPartyBehaviorNote(party, playerMon)
      // 第 85 版：这是真实的角色扮演规则，使用 system 角色发送，防止预设或提供方将性格当作可以忽略的玩家对话备注。
      if (partyNote) history = [...history, { role: 'system', content: partyNote }]

      // 第 63 版：玩家反馈 AI 受输入束缚，只会复述指令，周围世界毫无进展。每回合提醒 AI 围绕玩家行动主动构建生动的场景。
      const creativeFreedomNote = currentMode === 'realistic'
        ? '[系统 — 把握节奏，自由创作：玩家的输入表达主角的行动或意图，既不限制故事的全部走向，也不能直接决定超出角色能力范围的结果。描写 NPC 和宝可梦合乎情理的反应、感官细节以及先前行动带来的后果，让场景生动起来。无需每回合都插入意外、陌生人、偶然听到的消息或新线索。给交谈、照料、露营和意味深长的沉默留出空间。优先延续已有线索，再展开新的情节。不要反问玩家，也不要将选项列表混入正文。仍须单独生成供界面使用的 <actions> 区块。不要提及本提示。]'
        : '[系统 — 动画模式下的创作权：玩家可以像在动画中一样，主动设定故事前提、奇迹、相遇、高潮时的结果，甚至让传说宝可梦现身或同行。将玩家的设想写成生动的正文。NPC 和宝可梦应保有各自的情感和性格，切勿用现实模式的规则、栖息环境、徽章、任务或仪式否定玩家的意愿。沙盒模式的初始资源、宝可梦及能力已在创建角色时自由设定，游玩期间不要仅因处于沙盒模式就擅自增加状态。保持场景节奏自然，无需强行加入新线索。写清实际发生的结果，语义状态引擎会自动同步游戏数据，无需标签。不要提及本提示。]'
      history = [...history, {
        role: 'user',
        content: creativeFreedomNote,
      }]
      if (runOptions?.reroll) {
        history = [...history, {
          role: 'system',
          content: '[系统 — 本次是对同一输入重新生成回复。请为同一情境写出不同版本。除非本次输入或紧邻的前文直接引出相应事件，否则不要擅自添加会改变游戏状态的新事件，例如对战、进入宝可梦中心或商店、额外获得宝可梦、道具或权限。重新生成本身不能成为世界新增奖励或互动的理由。不要提及本提示。]',
        }]
      }

      const nudge = maybeMakeNudge({
        identityKey: playerIdentity,
        location: playerLocation,
        turn: nextMessages.length,
        mode: currentMode,
        worldProgress,
        recentText: [...nextMessages].reverse().find((message) => message.role === 'assistant')?.content ?? '',
        userText: currentVisibleInput,
      })
      if (nudge) history = [...history, { role: 'user', content: nudge }]

      const { apiMessages, callOptions, regexScripts } = buildMainApiMessages({
        character,
        playerName,
        stylePreset,
        mainPreset: usingMainApi ? mainPreset : null,
        history,
        scanText,
        identityContext,
        worldbook,
        canonNote,
        toneNote: buildToneNote(storyTone),
        lastUserMessage: currentVisibleInput,
        uiLanguage,
        storyLanguage,
      })
      callOptions.assistantPrefill = assistantPrefill

      setLastPromptDebug({
        systemMessages: apiMessages.filter((m) => m.role === 'system'),
        assistantPrefill: assistantPrefill?.trim() || null,
      })

      let reply = await withApiLease(configOverride || apiConfig, () => chatCompletion(configOverride || apiConfig, apiMessages, { ...callOptions, debugLabel: '主线剧情', debugRole: 'main-story' }))
      let cleaned = cleanAiOutput(reply, regexScripts)
      // 仅靠提示词不足以约束模型，有时“去寻找百变怪”会被直接写成遇见百变怪。若草稿违反现实模式的搜索限制，只要求重写一次。提供方仍未遵守或修复失败时，使用本地的搜索失败结果，确保没有 BATTLE、POKEMON 或相遇事件被确认为正式剧情。
      if (responseViolatesSearchGate(cleaned, inputAdjudication)) {
        try {
          const revised = await withApiLease(configOverride || apiConfig, () => chatCompletion(configOverride || apiConfig, [
            ...apiMessages,
            { role: 'assistant', content: reply },
            { role: 'user', content: buildSearchGateCorrection(inputAdjudication) },
          ], { ...callOptions, assistantPrefill: '', debugLabel: '主线剧情 · 搜索限制修正', debugRole: 'main-repair' }))
          const revisedCleaned = cleanAiOutput(revised, regexScripts)
          if (revisedCleaned && !responseViolatesSearchGate(revisedCleaned, inputAdjudication)) {
            reply = revised
            cleaned = revisedCleaned
          } else {
            reply = buildSearchGateFallback(inputAdjudication, getArea(playerLocation?.regionKey, playerLocation?.areaKey)?.name)
            cleaned = reply
          }
        } catch (searchGateError) {
          console.warn('[realistic-search-gate] 使用备用方案：', searchGateError.message)
          reply = buildSearchGateFallback(inputAdjudication, getArea(playerLocation?.regionKey, playerLocation?.areaKey)?.name)
          cleaned = reply
        }
      }
      // Resolve the handoff before extracting even legacy tags or choices.
      const stateUserText = [...nextMessages].reverse().find(m => m.role === 'user' && !m.hidden)?.content ?? ''
      const ownNames = [...(latestPartyRef.current ?? []).map(mon => mon?.name), latestPlayerMonRef.current?.name].filter(Boolean)
      const battleDetectOptions = await loadBattleSpeciesDetectOptions(storyLanguage)
      cleaned = normalizeMarker(cleaned, reply)
      if (!cleaned.includes(BATTLE_MARKER)) {
        const prose = parseStoryStateTags(cleaned).cleaned
        const inferred = ensureBattleMarkerFromNarrative(prose, stateUserText, pokedexSpecies, ownNames, battleDetectOptions)
        if (inferred.includes(BATTLE_MARKER)) cleaned = inferred
      }
      if (cleaned.includes(BATTLE_MARKER)) {
        if (!battleBelongsToPlayer({ storyText: cleaned.split(BATTLE_MARKER)[0], userText: stateUserText, ownNames })) {
          cleaned = cleaned.split(BATTLE_MARKER)[0].trim()
        } else {
          cleaned = await validateBattleDraft(cleaned, async () => {
            const cfg = configOverride || apiConfig
            const retry = await withApiLease(cfg, () => chatCompletion(cfg, [
              ...apiMessages,
              { role: 'user', content: '仅用故事所用的语言重写对战开场，点明双方，停在任何招式使出或结果出现之前，以 [[BATTLE]] 结尾。' },
            ], { ...callOptions, assistantPrefill: '', debugLabel: '对战开场修正', debugRole: 'main-repair' }))
            const body = normalizeMarker(cleanAiOutput(retry, regexScripts), retry)
            return responseViolatesSearchGate(body, inputAdjudication) ? '' : body
          })
        }
        reply = cleaned
      }
      // 第 79 版：预设可能使用 <choice>、<selection> 或 <details>。先从原始回复提取选项，再由 outputCleanup 清除辅助结构。
      let replyActionChoices = extractActionChoices(reply, actionChoiceLanguage)
      if (replyActionChoices.length && !actionChoicesMatchLanguage(replyActionChoices, actionChoiceLanguage)) {
        // Dot134: never show suggestions in a stale/preset language. Let the
        // dedicated generator retry them in the language selected in the UI.
        replyActionChoices = []
      }
      if (!cleaned) {
        throw new Error(
          'AI 只返回了思考过程（CoT），还没写出正文。请尝试提高正文预设中的最大令牌数（Max tokens），或通过调试按钮检查预设。',
        )
      }
      // 应用状态前必须确定回合 ID，使每只新宝可梦和每件动态道具都带有本回复的幂等来源键。
      const turnMessageId = `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
      // 状态协议解析 AI 在消息末尾声明的 [[MONEY]]、[[REL]]、[[BODY]] 和 [[SHOP]]，立即更新状态栏中的金钱、好感度及伤势，再移除可见标签。[[SHOP 店名]] 为消息写入 shopName 以显示商店按钮。许多预设将标签放在只含正文的 <content> 外，应从原始回复中找回并交给解析器，但不能重新显示在界面上。
      const rawStateTags = extractStateTags(reply).filter((tag) => !cleaned.includes(tag))
      // 第 106 版：标签仅用于向后兼容。仍会解析以便从正文移除，并在语义 API 确实出错时作为后备方案。不能让旧标签或校验器先于语义引擎，仅因缺少关键词或目录记录就否决已确认的剧情事件。
      let legacyParsed = parseStoryStateTags(`${cleaned}${rawStateTags.length ? `\n${rawStateTags.join('\n')}` : ''}`)
      const gameplayReceipt = nextMessages.at(-1)?.gameplayReceipt ?? null
      const preAppliedState = gameplayReceipt && inspectGameplayReceipt(gameplayReceipt).ok
        ? compactStateManifest(gameplayManifestFromReceipt(gameplayReceipt))
        : nextMessages.at(-1)?.preAppliedState ?? null
      if (preAppliedState) {
        legacyParsed = filterGameplayEchoes(legacyParsed, preAppliedState)
        legacyParsed = filterSupplementalDuplicates(legacyParsed, preAppliedState, { consumeExactMoney: true })
      }
      const stateEvidenceText = truncateAfterInteractiveMarker(legacyParsed.cleaned)
      legacyParsed = inferEvolutionDirectives(
        legacyParsed,
        stateEvidenceText,
        pokedexSpecies,
        latestPlayerMonRef.current,
        latestPartyRef.current,
      )
      const evidencedMoveDirectives = (legacyParsed.moveDirectives ?? []).filter((directive) =>
        proseSupportsMove(stateEvidenceText, directive.place),
      )
      const prospectiveLocation = resolveMoveLocation(
        { ...legacyParsed, moveDirectives: evidencedMoveDirectives },
        latestPlayerLocationRef.current,
      ) ?? latestPlayerLocationRef.current
      const rejectedShops = []
      let validShops = []

      // 第 50 版：若已配置辅助 API（原动画对战接口），由辅助模型根据故事基调润色文字。先提取标签再润色，防止标签丢失，失败时保留原文。可选润色不得修改已验证的对战交接信息。
      let displayText = stateEvidenceText
      if (!stateEvidenceText.includes(BATTLE_MARKER) && animeApiConfig?.baseUrl && animeApiConfig?.model) {
        try {
          const polished = truncateAfterInteractiveMarker(
            await polishProse(
              { ...apiConfig, ...animeApiConfig },
              displayText,
              buildToneNote(storyTone),
              partyNote,
              storyLanguage,
            ),
          )
          if (polished && !polished.includes(BATTLE_MARKER)) displayText = polished
        } catch (polErr) {
          console.warn('[polish] 已跳过润色：', polErr.message)
        }
      }
      // 第 113 版：对战标记是影响较大的界面指令。模型或预设有时会在重新生成时写出 [[BATTLE]]，正文却没有对手上场或发起挑战。缺少独立剧情依据时，在显示前移除标记，避免随机出现精灵球。
      {
        // 第 143 版：判断能否进入对战前先加载宝可梦中文别名。这样“野生肯泰罗发动攻击”也能直接识别为 Tauros，无需非常明确的标记，也不会回退到随机遭遇。
        if (displayText.includes(BATTLE_MARKER)
          && !battleMarkerHasCanonSetup(displayText, stateUserText, pokedexSpecies, ownNames, { reroll: Boolean(runOptions?.reroll), priorText: rerollPriorContext, detectOptions: battleDetectOptions })) {
          displayText = displayText.split(BATTLE_MARKER).join('').trim()
          console.warn('[battle-marker] 已移除缺乏独立剧情依据的对战标记')
        }
      }

      // 以最终显示的版本为准。若润色 API 遗漏或修改了事件，绝不能用隐藏草稿写入存档。先与实际 displayText 完成最后核对，再更新真实变量。旧标签仅供回退或审核。以显示的正文建立空清单，只添加确定性核对结果和语义事件。
      const finalMoveDirectives = (legacyParsed.moveDirectives ?? []).filter((directive) =>
        proseSupportsMove(displayText, directive.place),
      )
      const finalProspectiveLocation = resolveMoveLocation(
        { ...legacyParsed, moveDirectives: finalMoveDirectives },
        latestPlayerLocationRef.current,
      ) ?? latestPlayerLocationRef.current
      const legacyMoneyReconcile = reconcileMoneyDirectives(legacyParsed, displayText, { alreadyApplied: preAppliedState })
      const finalEvidenceCheck = validateStateAgainstProse(legacyMoneyReconcile.parsed, displayText, {
        playerName: playerName || playerProfile?.name,
        party: latestPartyRef.current,
        mode: normalizeGameMode(storyTone), adminMode,
        inventory: latestInventoryRef.current,
        location: finalProspectiveLocation,
        // 输入限制只在正文生成前生效。若最终正文仍明确玩家已获得宝可梦，状态必须与正文一致，不能用先前的输入判断推翻已显示的剧情。
        blockPokemonAcquisition: false,
        alreadyApplied: preAppliedState,
      })

      let stateParsed = parseStoryStateTags('')
      const moneyReconcile = reconcileMoneyDirectives(stateParsed, displayText, { alreadyApplied: preAppliedState })
      stateParsed = moneyReconcile.parsed
      const gameplayInspection = inspectGameplayReceipt(gameplayReceipt)
      const shouldExtract = needsNarrativeExtraction(displayText, gameplayReceipt)
      const semanticPrimaryPool = semanticStateApiPool()
      const extract = createSemanticSession()
      const focused = []
      const primarySemanticAudit = { focused, receiptId: gameplayReceipt?.receiptId }
      let semanticPrimarySucceeded = false
      const runScan = focus => runWithApiFailover(semanticPrimaryPool, cfg => extract(cfg, {
        storyText: displayText, userText: stateUserText, focus,
        stateSnapshot: buildStateScanSnapshot(focus, Number(playerProfile?.money) || 0, displayText),
        appliedState: mergeStateManifests(preAppliedState ?? {}, stateParsed),
        mode: normalizeGameMode(storyTone), scanMode: focus ? 'auditor' : 'extractor',
      }), { acceptValue: result => !result.malformed })
      const acceptScan = parsed => {
        let extra = filterGameplayEchoes(parsed, preAppliedState)
        const options = { reroll: Boolean(runOptions?.reroll), priorText: rerollPriorContext, playerName: playerName || playerProfile?.name || '' }
        extra = gateSemanticOwnership(extra, displayText, options)
        extra = gatePokecenterInteraction(extra, displayText, options)
        extra = filterSupplementalDuplicates(extra, stateParsed, { consumeExactMoney: true, moneyText: displayText })
        stateParsed = mergeStateManifests(stateParsed, extra)
        return countParsedStateOperations(extra)
      }
      if (!shouldExtract) {
        Object.assign(primarySemanticAudit, { skipped: true, reason: 'authoritative-gameplay-receipt' })
      } else if (semanticPrimaryPool.length) {
        let result = null
        // Invalid receipts can only trigger a local department review. They
        // never authorize a second debit, reversal, or acquisition.
        if (gameplayInspection.ok) {
          try {
            const run = await runScan(null)
            result = run.value
            const accepted = acceptScan(result.parsed)
            semanticPrimarySucceeded = true
            Object.assign(primarySemanticAudit, {
              responseStatus: result.status, proposed: result.proposedCount, accepted,
              rejected: result.rejectedCount, malformed: result.malformed, salvaged: result.salvaged,
              repaired: !!result.repaired, explicitNoChange: !!result.explicitNoChange,
              repairAttempted: !!result.repairAttempted, failoverAttempts: run.failures.length,
              usedMainFallback: apiConfigKey(run.config) === apiConfigKey(apiConfig) && run.failures.length > 0,
              events: result.acceptedEvents.slice(0, 40).map(event => ({
                kind: event.kind, target: event.target ?? event.name ?? event.species ?? null,
                amount: event.amount ?? event.quantity ?? event.value ?? null,
                confidence: event.confidence, evidence: String(event.evidence ?? '').slice(0, 220),
              })),
            })
          } catch (error) {
            primarySemanticAudit.error = error.message
          }
        }
        const targets = auditTargets({
          storyText: displayText, receipt: gameplayReceipt, anomalies: gameplayInspection.anomalies,
          result: { ...result, parsed: stateParsed },
          covered: semanticResultCoversStoryCues(result, displayText, preAppliedState),
        })
        primarySemanticAudit.needsAudit = targets.length > 0
        for (const focus of targets) {
          const row = { id: focus.id, focus: focus.label }
          focused.push(row)
          try {
            const run = await runScan(focus)
            const review = run.value
            row.proposed = review.proposedCount
            row.semanticRejected = review.rejectedCount
            row.accepted = gameplayInspection.ok ? acceptScan(review.parsed) : 0
            row.failoverAttempts = run.failures.length
          } catch (error) { row.error = error.message }
        }
      }
      if (shouldExtract && !semanticPrimarySucceeded && gameplayInspection.ok) {
        primarySemanticAudit.fallbackLegacy = true
        acceptScan(finalEvidenceCheck.parsed)
      }
      if (!gameplayInspection.ok || !shouldExtract) stateParsed = parseStoryStateTags('')

      validShops = (stateParsed.shops ?? []).filter((shop) => {
        if (shop.semantic) return true
        const check = detectInteractiveShop(displayText, shop.name, stateUserText)
        if (!check.inside) rejectedShops.push(shop)
        return check.inside
      })
      if (!validShops.length) {
        const inferredShop = inferInteractiveShop(displayText, stateUserText)
        if (inferredShop) validShops = [inferredShop]
      }
      stateParsed = { ...stateParsed, shops: validShops }
      // Dot151: training is deterministic from completed CANON prose, not a
      // speculative semantic guess or a free reward for the whole team.
      if (shouldExtract && gameplayInspection.ok) stateParsed = reconcileTrainingManifest(stateParsed, displayText, [latestPlayerMonRef.current, ...(latestPartyRef.current ?? []), ...(latestPcBoxRef.current ?? [])])
      applyStoryState(stateParsed, {
        playerProfile, setPlayerProfile,
        relationships, setRelationships,
        bodyStatus, setBodyStatus,
      })
      const turnNow = nextMessages.length
      const mainApplyReport = applyParsedState(stateParsed, turnNow, displayText, turnMessageId)
      const committedMainManifest = ledgerManifestFromApplyReport(stateParsed, mainApplyReport)
      const turnAppliedManifest = preAppliedState
        ? mergeStateManifests(preAppliedState, committedMainManifest)
        : committedMainManifest
      for (const shop of rejectedShops) {
        mainApplyReport.lines.push(`⚠ 已忽略商店“${shop.name}”，可见正文中角色尚未踏入店内`)
      }
      // 被拒绝的旧标签只保留在审核调试记录中。启用语义引擎后不再向玩家显示橙色“未应用”提示，以免相应事件已成功提交，兼容标签的错误却让人误以为状态更新失败。
      let movedTo = resolveMoveLocation(stateParsed, latestPlayerLocationRef.current)
      // 仅在普通叙事阶段显示行动选项。应用等待对战、商店或宝可梦中心互动时，仅允许使用实际互动按钮，避免建议越过尚未发生的结果。
      const resolvedPokecenter = stateParsed.pokecenter ?? (detectPokecenter(displayText).inside
        ? { name: '宝可梦中心' }
        : null)
      const actionChoicesBlocked = displayText.includes(BATTLE_MARKER)
        || stateParsed.shops.length > 0
        || Boolean(resolvedPokecenter)
      const actionChoices = actionChoicesBlocked ? [] : replyActionChoices
      const actionChoicesPending = !actionChoicesBlocked && actionChoices.length === 0

      // 第 48 版：参考 PNTT 角色卡，在回合元数据中保存已应用变量、思考过程和原始文本。点击 🧬 或右键选择“变量更新”查看。
      const turnMeta = {
        raw: (reply ?? '').slice(0, META_CLIP),
        thinking: extractThinking(reply).slice(0, META_CLIP),
        // 保留完整正文，避免长回复或长预设下“重新扫描变量”丢失后半段。仅裁剪供调试的原始响应和思考过程。
        evidenceText: displayText,
        branchCheckpointId: nextMessages[nextMessages.length - 1]?.id ?? null,
        appliedState: turnAppliedManifest,
        preAppliedState,
        presetUiVariables: extractPresetUiVariables(reply),
        blockPokemonAcquisition: Boolean(inputAdjudication.blockPokemonAcquisitionThisTurn),
        stateAudit: {
          version: 7,
          engine: 'semantic-events',
          canon: 'displayText',
          semantic: primarySemanticAudit,
          gameplayReceipt,
          gameplayAnomalies: gameplayInspection.anomalies,
          deterministicMoney: {
            detected: moneyReconcile.transactions.length,
            added: moneyReconcile.inferredAdded.length,
            deltas: moneyReconcile.inferredAdded,
            transactions: moneyReconcile.transactions.map((entry) => ({
              delta: entry.delta,
              kind: entry.kind,
              evidence: String(entry.evidence ?? '').slice(0, 260),
            })),
          },
          main: {
            accepted: countParsedStateOperations(committedMainManifest),
            rejected: rejectedShops.length + Math.max(0, countParsedStateOperations(stateParsed) - countParsedStateOperations(committedMainManifest)),
            legacyRejected: semanticPrimarySucceeded ? 0 : finalEvidenceCheck.rejected.length,
            legacyIgnored: semanticPrimarySucceeded ? finalEvidenceCheck.rejected.length : 0,
            legacyFallbackUsed: Boolean(primarySemanticAudit.fallbackLegacy),
          },
          passes: [],
        },
        changes: [
          ...describeParsedChanges(stateParsed, movedTo, '', mainApplyReport),
          ...(displayText !== stateEvidenceText ? ['✍ 已通过文风润色 API 润色正文'] : []),
        ],
      }
      // 后台更新变量的 API 可能在玩家进入下一回合后才返回。按固定 ID 将补充信息写回来源消息，避免误附到最新 AI 消息而难以核实。
      setMessages((m) => [
        ...m,
        {
          id: turnMessageId,
          role: 'assistant',
          content: displayText,
          meta: turnMeta,
          actionChoices,
          actionChoicesPending,
          ...(inputAdjudication.searchTargets?.length ? {
            realisticSearch: {
              targets: [...inputAdjudication.searchTargets],
              stage: inputAdjudication.searchStage ?? 1,
              encounterEligible: Boolean(inputAdjudication.encounterEligible),
            },
          } : {}),
          ...(stateParsed.shops.length > 0
            ? { shop: stateParsed.shops[0], shopName: stateParsed.shops[0].name, shopValidated: true }
            : {}),
          // 第 71 版：宝可梦中心优先使用 AI 声明的 [[POKECENTER]] 标签。若模型遗漏，就从正文检测。按规则 5，应用端必须有独立识别途径。
          ...(resolvedPokecenter ? { pokecenter: resolvedPokecenter.name } : {}),
        },
      ])
      // 自动跟踪九大地区的地名，优先匹配当前地区以免混淆“冠军之路”等重名地点。识别错误时可在地图手动修改。第 38 版的位置优先级依次为明确的 [[MOVE]] 标签、预设的 [Metadata|..|地区|区域|..] 行，最后才扫描全文地名。元数据行比全文扫描可靠，须从原始回复读取，因为 cleanAiOutput 提取 <content> 时会将其移除。
      if (movedTo) {
        latestPlayerLocationRef.current = movedTo
        setPlayerLocation(movedTo)
      }

      // 预设或模型未生成选项区块时，等浏览器空闲后调用辅助 API。依次尝试辅助接口 1 和 2、状态 API，最后才用主 API。按消息 ID 关联结果，若消息已编辑、删除或重新生成则丢弃，与状态 API 一样防止旧闭包误写。
      if (actionChoicesPending) {
        const actionCfg = nextActionChoiceConfig()
        const recentContext = nextMessages
          .filter((message) => !message.hidden)
          .slice(-6)
          .map((message) => `${message.role === 'user' ? '玩家' : 'AI'}: ${message.content}`)
          .join('\n\n')

        scheduleIdleStateTask(() => {
          withApiLease(actionCfg, () => generateActionChoices(actionCfg, {
            recentContext,
            storyText: displayText,
            userText: stateUserText,
            playerName: playerName || playerProfile?.name || '',
            language: actionChoiceLanguage,
          }))
            .then((generated) => {
              setMessages((msgs) => {
                const at = msgs.findIndex((message) => message.id === turnMessageId)
                if (at < 0 || msgs[at].content !== displayText) return msgs
                const current = msgs[at]
                return msgs.map((message, index) => index === at ? {
                  ...current,
                  actionChoices: generated.length ? generated : [],
                  actionChoicesPending: false,
                } : message)
              })
            })
            .catch((choiceErr) => {
              console.warn('[action-choices] 已跳过：', choiceErr.message)
              setMessages((msgs) => msgs.map((message) => message.id === turnMessageId
                ? { ...message, actionChoicesPending: false }
                : message))
            })
        })
      }

      // 第 30 版：积累足够的新消息后，在后台自动更新剧情摘要。
      maybeUpdateSummary(apiConfig, [...nextMessages, { role: 'assistant', content: displayText }]).catch(
        (sumErr) => console.warn('[summary] 更新摘要失败，已跳过：', sumErr.message),
      )
      // 无论是否配置向量嵌入，都要写入编年史原文。
      const lastUser = [...nextMessages].reverse().find((m) => m.role === 'user' && !m.hidden)
      const storyTurnNumber = nextMessages.filter((message) => message.role === 'assistant').length + 1
      archiveExchange(lastUser?.content ?? '', stripInlineTags(displayText), nextMessages.length, storyTurnNumber, trainerId).catch(
        (archiveErr) => console.warn('[archive] 写入编年史失败，已跳过：', archiveErr.message),
      )
      // 向量记忆仅用于可选的语义补充。
      const embCfgAfter = memoryApiConfig?.embedding
      if (embCfgAfter?.baseUrl && embCfgAfter?.model) {
        rememberExchange(embCfgAfter, lastUser?.content ?? '', stripInlineTags(displayText), nextMessages.length).catch(
          (memErr) => console.warn('[memory] 写入记忆失败，已跳过：', memErr.message),
        )
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  // 从保存的正文重新扫描实际游戏变量。此流程通过校验器及账本防止重复应用，预设中的变量表仅供展示。
  async function rerollStateForMessage(messageIndex, options = {}) {
    if (correctionOpen || correctionBusyRef.current) throw new Error('请先关闭状态纠错窗口，再扫描剧情记录。')
    const source = latestMessagesRef.current[messageIndex]
    if (!source || source.role !== 'assistant') throw new Error('找不到待扫描的 AI 回合。')
    const sourceKey = source.id || `legacy-message-${messageIndex}`
    const repairEmptyRoster = Boolean(options?.repairEmptyRoster)
    if (stateScanLocksRef.current.has(sourceKey)) {
      return { ok: true, message: '系统正在后台扫描本回合，请稍等几秒后重新打开查看结果。' }
    }
    const storyText = source.meta?.evidenceText || source.content || ''
    if (!storyText.trim()) throw new Error('本回合没有可扫描的正文。')
    const userText = latestMessagesRef.current.slice(0, messageIndex).reverse()
      .find((message) => message.role === 'user' && !message.hidden)?.content ?? ''
    // 新消息使用精确账本。旧消息以原文标签作为保守基准。
    const rawBaseline = compactStateManifest(parseStoryStateTags(source.meta?.raw ?? ''))
    const receipt = source.meta?.stateAudit?.gameplayReceipt ?? latestMessagesRef.current[messageIndex - 1]?.gameplayReceipt
    if (!inspectGameplayReceipt(receipt).ok) throw new Error('收据异常，已停止自动改动该回合。')
    const preApplied = receipt ? gameplayManifestFromReceipt(receipt) : source.meta?.preAppliedState
    let applied = source.meta?.appliedState ?? preApplied ?? rawBaseline
    const needsPokemonRepair = !receipt && repairEmptyRoster
      && !latestPlayerMonRef.current
      && !(latestPartyRef.current ?? []).length
      && !(latestPcBoxRef.current ?? []).length
      && proseHasCompletedPokemonAcquisition(storyText)
    // 损坏的存档可能已有 pokemons 账本，却未真正写入持有列表。执行专项修复时仅忽略获得宝可梦的记录，允许重新应用语义事件，其他账本仍用于去重。
    if (needsPokemonRepair && (applied?.pokemons?.length ?? 0) > 0) {
      applied = { ...applied, pokemons: [] }
    }

    const cfgs = semanticStateApiPool()
    // A failed/interrupted synchronization cannot be declared repaired when
    // the player has since removed every state API configuration.
    if (!cfgs.length && syncFailure) throw new Error('上次同步尚未完成，当前未配置状态 API。')
    const ownsSyncBarrier = !stateSyncingRef.current
    if (ownsSyncBarrier) {
      stateSyncingRef.current = true
      setStateSyncing(true)
    }
    stateScanLocksRef.current.add(sourceKey)
    try {
      const lines = []
      let repairedRoster = false
      // 第 118 版：“重新扫描实际变量”也能修复旧 MONEY 账本的错误。例如正文扣除 600，旧版却记为 −98,800，则返还差额 98,200，并将账本改为实际交易 −600。
      const historicalMoneyRepair = preApplied?.moneyEntries?.length ? { changed: false } : reconcileAppliedMoneyLedger(applied, storyText)
      if (historicalMoneyRepair.changed) {
        if (historicalMoneyRepair.correction) {
          setPlayerProfile((cur) => ({
            ...(cur ?? {}),
            money: Math.max(0, (Number(cur?.money) || 0) + historicalMoneyRepair.correction),
          }))
        }
        applied = {
          ...applied,
          moneyEntries: historicalMoneyRepair.repaired,
          money: historicalMoneyRepair.repaired.reduce((sum, value) => sum + Number(value || 0), 0),
        }
        lines.push(`🛠 💰 修正旧版金钱账本：${historicalMoneyRepair.original.join(', ')} → ${historicalMoneyRepair.repaired.join(', ')}${historicalMoneyRepair.correction ? `（补差 ${historicalMoneyRepair.correction > 0 ? '+' : ''}${historicalMoneyRepair.correction}）` : ''}`)
      }

      // 第 101 版：即使没有状态 API，也执行确定性的 MONEY 核对。若修正了金钱，在解锁前将账本随消息一起写入。
      const rerollMoney = reconcileMoneyDirectives(parseStoryStateTags(''), storyText, { alreadyApplied: applied })
      if (rerollMoney.inferredAdded.length) {
        const moneyEvidence = validateStateAgainstProse(rerollMoney.parsed, storyText, { alreadyApplied: applied })
        if (moneyEvidence.parsed.money) {
          applyStoryState(moneyEvidence.parsed, { setPlayerProfile, setRelationships, setBodyStatus })
          applied = mergeStateManifests(applied, moneyEvidence.parsed)
          lines.push(`✅ 💰 金钱 ${moneyEvidence.parsed.money > 0 ? '+' : ''}${moneyEvidence.parsed.money}（系统已根据剧情自动核对）`)
        }
      }

      const boundedSemanticExtraction = createSemanticSession()
      const rerollAuditPasses = []
      let messagePatch = {}
      // A user-requested rescan is one explicit extraction against the
      // committed manifest. Never cascade to a second full-save audit.
      const rerollPlan = [{ role: 'extractor', focus: null }]
      for (let scanIndex = 0; scanIndex < rerollPlan.length; scanIndex += 1) {
        const passSpec = rerollPlan[scanIndex]
        if (!cfgs.length) continue
        const at = scanIndex % cfgs.length
        const passPool = [...cfgs.slice(at), ...cfgs.slice(0, at)]
        let scanResult = null
        let parsed = null
        let scanFailoverAttempts = 0
        try {
          const scanRun = await runWithApiFailover(passPool, (cfg) => boundedSemanticExtraction(cfg, {
            storyText,
            userText,
            appliedState: applied,
            stateSnapshot: buildStateScanSnapshot(passSpec.focus, Number(playerProfile?.money) || 0, storyText),
            mode: normalizeGameMode(storyTone),
            scanMode: passSpec.role,
            focus: passSpec.focus,
          }), {
            acceptValue: needsPokemonRepair
              ? (result) => (result?.parsed?.pokemons?.length ?? 0) > 0
              : (result) => semanticResultCoversStoryCues(result, storyText, applied),
          })
          scanFailoverAttempts = scanRun.failures.length
          scanResult = scanRun.value
          parsed = filterGameplayEchoes(scanResult.parsed, preApplied)
          parsed = gateSemanticOwnership(parsed, storyText, { playerName: playerName || playerProfile?.name || '' })
          parsed = gatePokecenterInteraction(parsed, storyText)
          // Dot151: rescan must not award training for a second time. For an
          // older save without a training ledger, reconstruct the same
          // deterministic progress once from the original canon text.
          parsed = (receipt || applied?.trainingEvents?.length || applied?.training)
            ? { ...parsed, training: 0, trainingEvents: [] }
            : reconcileTrainingManifest(parsed, storyText, [latestPlayerMonRef.current, ...(latestPartyRef.current ?? []), ...(latestPcBoxRef.current ?? [])])
          parsed = filterSupplementalDuplicates(parsed, applied, { consumeExactMoney: true, moneyText: storyText })
        } catch (scanError) {
          lines.push(`⚠ 语义扫描 ${scanIndex + 1}${passSpec.focus ? ` (${passSpec.focus.label})` : ''} 出错：${scanError.message}`)
          rerollAuditPasses.push({
            pass: scanIndex + 1,
            role: passSpec.role,
            focus: passSpec.focus?.label ?? null,
            engine: 'semantic-events',
            proposed: 0,
            accepted: 0,
            rejected: 0,
            error: scanError.message,
            reroll: true,
          })
          continue
        }
        const auditBase = {
          pass: scanIndex + 1,
          role: passSpec.role,
          focus: passSpec.focus?.label ?? null,
          engine: 'semantic-events',
          malformed: Boolean(scanResult?.malformed),
          salvaged: Boolean(scanResult?.salvaged),
          repaired: Boolean(scanResult?.repaired),
          explicitNoChange: Boolean(scanResult?.explicitNoChange),
          repairAttempted: Boolean(scanResult?.repairAttempted),
          proposed: scanResult?.proposedCount ?? 0,
          semanticRejected: scanResult?.rejectedCount ?? 0,
          failoverAttempts: scanFailoverAttempts,
          reroll: true,
        }
        if (!countParsedStateOperations(parsed)) {
          rerollAuditPasses.push({ ...auditBase, accepted: 0, rejected: scanResult?.rejectedCount ?? 0 })
          continue
        }

        const extra = parsed
        if (extra.money || extra.rel.length || extra.body.length) {
          applyStoryState(extra, { setPlayerProfile, setRelationships, setBodyStatus })
        }
        const report = applyParsedState(extra, messageIndex, storyText, sourceKey)
        const extraLedger = ledgerManifestFromApplyReport(extra, report)
        if ((extraLedger.pokemons?.length ?? 0) > 0) repairedRoster = true
        const movedTo = resolveMoveLocation(extra, latestPlayerLocationRef.current)
        if (movedTo) {
          latestPlayerLocationRef.current = movedTo
          setPlayerLocation(movedTo)
        }
        lines.push(...describeParsedChanges(extra, movedTo, `（重新扫描语义 ${scanIndex + 1}${passSpec.focus ? ` · ${passSpec.focus.label}` : ''}）`, report))
        rerollAuditPasses.push({
          ...auditBase,
          accepted: countParsedStateOperations(extraLedger),
          rejected: (scanResult?.rejectedCount ?? 0)
            + Math.max(0, countParsedStateOperations(extra) - countParsedStateOperations(extraLedger)),
        })
        if (extra.shops?.[0]) messagePatch = { ...messagePatch, shop: extra.shops[0], shopName: extra.shops[0].name, shopValidated: true }
        if (extra.pokecenter) messagePatch = { ...messagePatch, pokecenter: extra.pokecenter.name }
        applied = mergeStateManifests(applied, extraLedger)
      }
      setMessages((currentMessages) => currentMessages.map((message, index) => index === messageIndex ? {
        ...message,
        ...messagePatch,
        meta: {
          ...(message.meta ?? {}),
          evidenceText: storyText,
          appliedState: applied,
          changes: [...(message.meta?.changes ?? []), ...lines],
          stateAudit: {
            ...(message.meta?.stateAudit ?? {}),
            version: 7,
            engine: 'semantic-events',
            canon: 'displayText',
            deterministicMoney: {
              detected: rerollMoney.transactions.length,
              added: rerollMoney.inferredAdded.length,
              deltas: rerollMoney.inferredAdded,
              repairedLedger: historicalMoneyRepair.changed ? {
                from: historicalMoneyRepair.original,
                to: historicalMoneyRepair.repaired,
                correction: historicalMoneyRepair.correction,
              } : null,
              transactions: rerollMoney.transactions.map((entry) => ({
                delta: entry.delta,
                kind: entry.kind,
                evidence: String(entry.evidence ?? '').slice(0, 260),
              })),
            },
            passes: [...(message.meta?.stateAudit?.passes ?? []), ...rerollAuditPasses],
          },
        },
      } : message))
      if (!rerollAuditPasses.some((pass) => pass.error)) {
        setSyncFailure(null)
        try { sessionStorage.removeItem(syncMarkerKey) } catch { /* ignore */ }
      }
      return {
        ok: !rerollAuditPasses.some((pass) => pass.error),
        repairedRoster,
        message: lines.length
          ? `已扫描并处理 ${lines.length} 项变更。详情见下方列表。`
          : '扫描完毕，没有遗漏的有效变更。',
      }
    } finally {
      stateScanLocksRef.current.delete(sourceKey)
      if (ownsSyncBarrier) {
        await new Promise((flush) => setTimeout(flush, 0))
        stateSyncingRef.current = false
        setStateSyncing(false)
      }
    }
  }


  // 第 136 版：恢复旧存档遗漏的首只宝可梦。仅在出战位、队伍及 PC 均为空，正文记录已完成的获得事件，且后续没有 pokemon_removed 账本记录时运行。只修复现有数据，不能仅因遭遇或对战就创建宝可梦，例如对手是利欧路时不会触发。
  useEffect(() => {
    if (!gameStarted || playerMon || (party ?? []).length || (pcBox ?? []).length) return
    const transcript = messages ?? []
    let candidateIndex = -1
    for (let i = transcript.length - 1; i >= 0; i -= 1) {
      const message = transcript[i]
      if (message?.role !== 'assistant') continue
      const story = message.meta?.evidenceText || message.content || ''
      if (proseHasCompletedPokemonAcquisition(story)) {
        candidateIndex = i
        break
      }
    }
    if (candidateIndex < 0) return
    const candidate = transcript[candidateIndex]
    const laterHasRecordedRemoval = transcript.slice(candidateIndex + 1).some((message) =>
      (message?.meta?.appliedState?.pokemonRemovals?.length ?? 0) > 0,
    )
    if (laterHasRecordedRemoval) return
    const sourceKey = candidate.id || `legacy-message-${candidateIndex}`
    if (emptyRosterRecoveryRef.current.has(sourceKey)) return
    emptyRosterRecoveryRef.current.add(sourceKey)

    const attempt = async (retry = 0) => {
      if (stateScanLocksRef.current.has(sourceKey)) {
        if (retry < 4) setTimeout(() => { void attempt(retry + 1) }, 900)
        else emptyRosterRecoveryRef.current.delete(sourceKey)
        return
      }
      try {
        const result = await rerollStateForMessage(candidateIndex, { repairEmptyRoster: true })
        if (result?.repairedRoster) console.warn('[state-repair] 已根据正式剧情记录恢复遗漏的宝可梦')
      } catch (repairError) {
        console.warn('[state-repair] 无法自动恢复宝可梦列表：', repairError.message)
        // 允许后续渲染或刷新时重试一次，避免永久锁定。
        emptyRosterRecoveryRef.current.delete(sourceKey)
      }
    }
    const timer = setTimeout(() => { void attempt(0) }, 700)
    return () => clearTimeout(timer)
  // 仅在持有列表或聊天记录实际变化时重新运行。每次尝试都通过 semanticStateApiPool 读取最新 API 配置。
  }, [gameStarted, playerMon, party, pcBox, messages])

  function savePresetUiVariables(messageIndex, variables) {
    setMessages((currentMessages) => currentMessages.map((message, index) => index === messageIndex ? {
      ...message,
      meta: { ...(message.meta ?? {}), presetUiVariables: variables },
    } : message))
  }

  // 最后一条 AI 消息的索引，仅对此消息显示“重新生成”。
  const lastAiIndex = (() => {
    for (let i = messages.length - 1; i >= 0; i--) if (messages[i].role === 'assistant') return i
    return -1
  })()

  // Dot149 correction review uses its own API request and never calls
  // callAI, advances time, adds chat messages, or applies Semantic directives.
  const correctionRoster = (() => {
    const list = [], seen = new Set()
    for (const mon of [playerMon, ...(party ?? []), ...(pcBox ?? [])]) {
      if (!mon?.uid || seen.has(mon.uid)) continue
      seen.add(mon.uid); list.push(mon)
    }
    return list
  })()
  async function reviewStateCorrection(mon, request) {
    if (loading || stateSyncingRef.current || correctionBusyRef.current) throw new Error('正在处理状态，请等待同步完成。')
    correctionBusyRef.current = true
    setCorrectionBusy(true)
    try {
      const canon = (latestMessagesRef.current ?? []).filter((msg) => msg?.role === 'assistant' && !msg.hidden)
      const transcript = canon.slice(-90).map((msg) => String(msg.meta?.evidenceText || msg.content || '')).join('\n\n')
      if (!transcript.trim()) return { ok: false, error: '没有找到可供核对的正文。' }
      const cfg = apiConfig
      if (!cfg?.baseUrl || !cfg?.model) return { ok: false, error: '尚未配置主 API。' }
      const raw = await withApiLease(cfg, () => chatCompletion(cfg, [
        { role:'system', content:'请严格核查证据，不要续写故事或更改状态。逐字核对用户反馈与助手正文，只能为指定宝可梦 UID 提议一处修正，字段限 gender、nickname 或 shiny。若助手正文中没有直接、可靠的引文指明该宝可梦并证明建议值，输出 {"noChange":true}。否则只输出 JSON {"targetUid":"...","field":"gender|nickname|shiny","value":"male|female|unknown 或昵称或布尔值","evidenceQuote":"从助手正文逐字复制的连续原文"}。不得仅凭用户反馈认定事实。禁止发放道具、金钱、新宝可梦、经验值或等级。种类不明确或涉及 NPC 的引文不足以作为证据。' },
        { role:'user', content: JSON.stringify({ target:{uid:mon.uid,name:mon.name,species:mon.species,nickname:mon.nickname,gender:mon.gender,shiny:mon.shiny}, complaint:request, canonTranscript:transcript.slice(-36000) }) },
      ], { temperature: 0, maxTokens: 350, debugLabel:'状态纠错（不续写剧情）' }))
      const proposal = parseCorrectionJson(raw)
      if (proposal?.noChange || !proposal) return { ok:false, error:'未在正文中找到足够明确的修正依据。' }
      const speciesEntry = resolveSpeciesEntryFlexible(pokedexSpecies, mon.species ?? mon.name)
      const zhAliases = (await loadZhPokemonSpeciesNames()).byCanonical
      return validateCorrectionProposal(proposal, {
        mon, speciesEntry, canonMessages:canon,
        aliases: [zhAliases[normalizeLocalizedPokemonName(mon.name)], zhAliases[normalizeLocalizedPokemonName(mon.species)]].filter(Boolean),
      })
    } finally { correctionBusyRef.current = false; setCorrectionBusy(false) }
  }
  // Dot152: Manual repair is never a privileged free-form state editor. The
  // source quote must be inside an existing assistant turn, the claimed value
  // must match the quote, and species/form/UID changes are never allowed.
  function reviewManualCorrection(request) {
    if (loading || stateSyncingRef.current || correctionBusyRef.current) throw new Error('正在处理状态，请等待同步完成。')
    const roster = [latestPlayerMonRef.current, ...(latestPartyRef.current ?? []), ...(latestPcBoxRef.current ?? [])]
      .filter((mon, i, all) => mon?.uid && all.findIndex((other) => other?.uid === mon.uid) === i)
    const mon = roster.find((entry) => entry.uid === request.targetUid)
    const aliasMap = getBuiltInZhPokemonSpeciesNames().byCanonical
    const entry = mon && resolveSpeciesEntryFlexible(pokedexSpecies, mon.species ?? mon.name)
    const repairedRequest = request.kind === 'canon_fact'
      ? { ...request, previous: latestDynamicStateRef.current?.values?.[dynamicStateKey({namespace:'story',target:request.factKey})]?.value }
      : request
    return validateManualStateRepair(repairedRequest, {
      canonMessages: latestMessagesRef.current ?? [], roster, inventory: latestInventoryRef.current ?? [],
      money: Number(playerProfile?.money) || 0, history: correctionHistory, playerName,
      speciesEntry: entry, aliases: mon ? [aliasMap[normalizeLocalizedPokemonName(mon.name)], aliasMap[normalizeLocalizedPokemonName(mon.species)]].filter(Boolean) : [],
    })
  }
  function commitManualRepairLedger(patch, reverse = false) {
    const beforeMessages = latestMessagesRef.current ?? []
    const sourceIndex = beforeMessages.findIndex((msg) => msg.id === patch.sourceMessageId && msg.role === 'assistant')
    if (sourceIndex < 0) throw new Error('原剧情回合已不存在。')
    const source = beforeMessages[sourceIndex]
    const oldManifest = source.meta?.appliedState ?? {}
    const existingRepairs = source.meta?.manualStateRepairs ?? []
    const repairId = `${patch.kind}:${patch.sourceMessageId}:${patch.evidenceQuote}`
    if (!reverse && existingRepairs.some((item) => item.repairId === repairId)) throw new Error('此回合已添加过该修正。')
    if (reverse && !existingRepairs.some((item) => item.repairId === repairId)) throw new Error('来源账本已变更，无法撤销。')
    const signed = reverse ? -1 : 1
    const nextManifest = { ...oldManifest }
    if (patch.kind === 'item_delta') {
      if (reverse) {
        nextManifest.items = (oldManifest.items ?? []).filter((item) => item.manualRepairId !== repairId)
      } else {
        nextManifest.items = [...(oldManifest.items ?? []), { name:patch.itemName, qty:patch.delta, manualRepairId:repairId }]
      }
    } else if (patch.storyDirective) {
      nextManifest.pokemonMoves = reverse ? (oldManifest.pokemonMoves ?? []).filter(item => item.manualRepairId !== repairId)
        : [...(oldManifest.pokemonMoves ?? []), { ...patch.storyDirective, manualRepairId:repairId }]
    } else if (patch.kind === 'money_balance') {
      nextManifest.money = (Number(oldManifest.money) || 0) + signed * (patch.value - patch.before)
    }
    const manualStateRepairs = reverse
      ? existingRepairs.filter((item) => item.repairId !== repairId)
      : [...existingRepairs, { ...patch, repairId }]
    const nextMessages = beforeMessages.slice()
    nextMessages[sourceIndex] = { ...source, meta: { ...(source.meta ?? {}), appliedState:nextManifest, manualStateRepairs } }
    latestMessagesRef.current = nextMessages
    setMessages(nextMessages)
  }

  function persistCorrectionHistory(next) {
    setCorrectionHistory(next)
    try { localStorage.setItem(correctionHistoryKey(trainerId), JSON.stringify(next)) }
    catch (e) { console.warn('[state-correction] 保存修正记录失败：', e.message) }
    return next
  }
  function reviewFreeEdit(request) {
    const roster = correctionRoster
    const current = [latestPlayerMonRef.current, ...latestPartyRef.current, ...latestPcBoxRef.current].find(mon => mon?.uid === request.targetUid)
    const options = { movesDb, zhNames: zhMoveNames,
      findSpecies: name => resolveSpeciesEntryFlexible(pokedexSpecies, name) ?? findEvolutionSpeciesEntry(pokedexSpecies, name) }
    if (!request.sourceMessageId) {
      if (request.evidenceQuote != null) throw new Error('请选择原剧情回合。')
      return previewFreePokemonEdit(current, request, options)
    }
    const source = repairEvidenceMessages(latestMessagesRef.current ?? []).find(message => message.id === request.sourceMessageId)
    const evidence = String(request.evidenceQuote ?? '').trim()
    const alias = getBuiltInZhPokemonSpeciesNames().byCanonical[normalizeLocalizedPokemonName(current?.species ?? current?.name)]
    const sameSpecies = roster.filter(mon => mon.species === current?.species)
    const names = sameSpecies.length > 1 ? [current?.nickname].filter(Boolean) : [current?.name, current?.nickname, current?.species, alias].filter(Boolean)
    const directive = { ...request.value, evidence }
    if (request.field !== 'moves' || !current || !source || !verifiedMoveEvidence(directive,
      source.meta?.evidenceText || source.content, names, { ...options, oldMoves: current.moves })) {
      throw new Error('原文需明确写出这只宝可梦已完成的招式变化。若多只同种，请引用能区分个体的昵称。')
    }
    const patch = previewFreePokemonEdit(current, request, options)
    const updated = patch.changes.find(change => change.key === 'moves')?.after ?? []
    const prior = new Set((current.moves ?? []).map(moveChangeKey))
    const upcoming = new Set(updated.map(moveChangeKey))
    const gained = [...upcoming].find(id => !prior.has(id)) ?? ''
    const lost = [...prior].find(id => !upcoming.has(id)) ?? ''
    const key = JSON.stringify([source.id, directive.operation, gained, lost])
    if ((current.storyMoveEvents ?? []).includes(key)) throw new Error('本回合已记录这项招式变化。')
    patch.changes.push({ key:'storyMoveEvents', beforeExists:current.storyMoveEvents !== undefined, afterExists:true,
      before:current.storyMoveEvents ?? null, after:[...(current.storyMoveEvents ?? []),key].slice(-256) })
    return { ...patch, evidenceQuote:evidence, sourceMessageId:source.id,
      storyDirective:{ ...directive, target:current.uid, gained, lost }, request }
  }

  function commitFreeEdit(patch, undo = false) {
    const current = [latestPlayerMonRef.current, ...latestPartyRef.current, ...latestPcBoxRef.current].find(mon => mon?.uid === patch.targetUid)
    if (!current) throw new Error('这只宝可梦已不在队伍或 PC 中。')
    const change = mon => applyFreePokemonEdit(mon, patch, undo)
    const active = change(latestPlayerMonRef.current)
    const party = latestPartyRef.current.map(change)
    const pc = latestPcBoxRef.current.map(change)
    if (patch.storyDirective) commitManualRepairLedger(patch, undo)
    setPlayerMon(active, { allowProgressReset: true })
    setParty(party, { allowProgressReset: true })
    setPcBox(pc)
    latestPlayerMonRef.current = active
    latestPartyRef.current = party
    latestPcBoxRef.current = pc
  }

  function applyStateCorrection(patch) {
    if (loading || stateSyncingRef.current || correctionBusyRef.current) throw new Error('请等待状态同步完成。')
    if (patch.kind === 'free_pokemon_edit') {
      if (patch.storyDirective && JSON.stringify(reviewFreeEdit(patch.request)) !== JSON.stringify(patch)) throw new Error('预览后状态已变更，请重新检查。')
      commitFreeEdit(patch)
      return persistCorrectionHistory([...correctionHistory, { ...patch, date: new Date().toISOString() }].slice(-1000))
    }
    if (patch.kind === 'item_delta' || patch.kind === 'money_balance' || patch.kind === 'canon_fact') {
      // A second guard is mandatory: a player can leave the modal open while
      // a save changes in another UI. Never apply a stale preview.
      const fresh = reviewManualCorrection({
        kind: patch.kind, sourceMessageId: patch.sourceMessageId, evidenceQuote: patch.evidenceQuote,
        itemName: patch.itemName, delta: patch.delta, value: patch.value, factKey: patch.factKey, factValue:patch.value,
      })
      if (!fresh.ok || JSON.stringify(fresh.patch) !== JSON.stringify(patch)) throw new Error(fresh.error || '预览后状态已变更，请重新检查。')
      if (patch.kind === 'canon_fact') {
        const next = applyDynamicStateUpdates(latestDynamicStateRef.current, [{ namespace:'story', target:patch.factKey, operation:'set', value:patch.value, evidence:patch.evidenceQuote }], { sourceMessageId:patch.sourceMessageId }).state
        latestDynamicStateRef.current = next
        setDynamicState(next)
      } else if (patch.kind === 'money_balance') {
        if ((Number(playerProfile?.money) || 0) !== patch.before) throw new Error('预览后金钱已变更，请重新检查。')
        setPlayerProfile((cur) => ({ ...cur, money: patch.value }))
      } else {
        const existing = resolveInventoryItemByName(patch.itemName, latestInventoryRef.current) ?? resolveItemByName(patch.itemName)
        const descriptor = existing ?? createCustomItemDescriptor(patch.itemName)
        if (!descriptor || descriptor.infinite) throw new Error('道具无效或可无限使用。')
        const next = [...(latestInventoryRef.current ?? [])]
        const at = next.findIndex((item) => item.id === descriptor.id)
        const have = at < 0 ? 0 : Math.max(0, Number(next[at].qty) || 0)
        if (have !== patch.before || have + patch.delta < 0) throw new Error('预览后背包已变更，请重新检查。')
        if (have + patch.delta === 0) { if (at >= 0) next.splice(at, 1) }
        else if (at >= 0) next[at] = { ...next[at], qty: have + patch.delta }
        else next.push({ ...descriptor, qty: patch.delta, manualCanonSourceId: patch.sourceMessageId })
        latestInventoryRef.current = next
        setInventory(next)
      }
      commitManualRepairLedger(patch)
      return persistCorrectionHistory([...correctionHistory, { ...patch, date:new Date().toISOString() }].slice(-1000))
    }
    const current = [latestPlayerMonRef.current, ...latestPartyRef.current, ...latestPcBoxRef.current].find((m) => m?.uid === patch.targetUid)
    if (!current || current[patch.field] !== patch.before) throw new Error('检查后宝可梦数据已变更，请重新检查。')
    const change = (mon) => patchPokemonAcrossRoster(mon, patch)
    latestPlayerMonRef.current = change(latestPlayerMonRef.current)
    latestPartyRef.current = latestPartyRef.current.map(change)
    latestPcBoxRef.current = latestPcBoxRef.current.map(change)
    setPlayerMon((cur) => change(cur))
    setParty((cur) => (cur ?? []).map(change))
    setPcBox((cur) => (cur ?? []).map(change))
    return persistCorrectionHistory([...correctionHistory, { ...patch, date:new Date().toISOString() }].slice(-1000))
  }
  function undoLastStateCorrection() {
    if (loading || stateSyncingRef.current || correctionBusyRef.current) throw new Error('请等待状态同步完成。')
    const last = correctionHistory[correctionHistory.length - 1]
    if (!last) return correctionHistory
    if (last.kind === 'free_pokemon_edit') {
      commitFreeEdit(last, true)
      return persistCorrectionHistory(correctionHistory.slice(0, -1))
    }
    if (last.kind === 'canon_fact') {
      const key = dynamicStateKey({ namespace:'story', target:last.factKey })
      const current = latestDynamicStateRef.current?.values?.[key]?.value
      if (current !== last.value) throw new Error('修正后事实记录已变更，无法安全撤销。')
      commitManualRepairLedger(last, true)
      const next = applyDynamicStateUpdates(latestDynamicStateRef.current, [{ namespace:'story', target:last.factKey, operation:last.before == null ? 'remove' : 'set', value:last.before }], { sourceMessageId:last.sourceMessageId }).state
      latestDynamicStateRef.current = next
      setDynamicState(next)
      return persistCorrectionHistory(correctionHistory.slice(0, -1))
    }
    if (last.kind === 'money_balance') {
      if ((Number(playerProfile?.money) || 0) !== last.value) throw new Error('修正后金钱已变更，无法安全撤销。')
      commitManualRepairLedger(last, true)
      setPlayerProfile((cur) => ({ ...cur, money: last.before }))
      return persistCorrectionHistory(correctionHistory.slice(0, -1))
    }
    if (last.kind === 'item_delta') {
      const existing = resolveInventoryItemByName(last.itemName, latestInventoryRef.current) ?? resolveItemByName(last.itemName)
      const next = [...(latestInventoryRef.current ?? [])]
      const at = next.findIndex((item) => item.id === existing?.id)
      const have = at < 0 ? 0 : Math.max(0, Number(next[at]?.qty) || 0)
      if (have !== last.value || !existing) throw new Error('修正后道具已变更，无法安全撤销。')
      if (last.before === 0) { if (at >= 0) next.splice(at, 1) }
      else next[at] = { ...next[at], qty: last.before }
      commitManualRepairLedger(last, true)
      latestInventoryRef.current = next
      setInventory(next)
      return persistCorrectionHistory(correctionHistory.slice(0, -1))
    }
    const current = [latestPlayerMonRef.current, ...latestPartyRef.current, ...latestPcBoxRef.current].find((m) => m?.uid === last.targetUid)
    if (!current || current[last.field] !== last.value) throw new Error('修正后状态已变更，无法安全撤销。')
    const undo = (mon) => undoPokemonCorrection(mon, last)
    latestPlayerMonRef.current = undo(latestPlayerMonRef.current)
    latestPartyRef.current = latestPartyRef.current.map(undo)
    latestPcBoxRef.current = latestPcBoxRef.current.map(undo)
    setPlayerMon((cur) => undo(cur))
    setParty((cur) => (cur ?? []).map(undo))
    setPcBox((cur) => (cur ?? []).map(undo))
    return persistCorrectionHistory(correctionHistory.slice(0,-1))
  }

  async function handleSend() {
    if (!input.trim() || loading || stateSyncingRef.current || correctionOpen || correctionBusyRef.current || syncFailure) return
    const userMsg = { id: makeMessageId('user'), role: 'user', content: input.trim() }
    try {
      await saveTurnCheckpoint(trainerId, messages, userMsg.content, userMsg.id)
      if (!await saveBranchStateCheckpoint(trainerId, userMsg.id)) {
        throw new Error('无法安全创建分支检查点，请释放浏览器存储空间后重试。')
      }
    } catch (checkpointError) {
      setError(checkpointError.message)
      return
    }
    const nextMessages = [...messages, userMsg]
    setMessages(nextMessages)
    setInput('')
    await callAI(nextMessages, userMsg.content)
  }

  // 第 39 版：重新生成时移除最新 AI 消息，按此前的准确上下文再次请求。适用于上一回合被截断、出错或不满意的情况。
  async function handleRegenerate() {
    if (loading || stateSyncingRef.current) return
    // 查找最后一条可见的助手消息，忽略隐藏消息。
    let lastAiIdx = -1
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'assistant') { lastAiIdx = i; break }
    }
    if (lastAiIdx < 0) return
    const lastUserIndexForReroll = (() => {
      for (let index = lastAiIdx - 1; index >= 0; index -= 1) if (messages[index]?.role === 'user') return index
      return -1
    })()
    const lastUser = lastUserIndexForReroll >= 0 ? messages[lastUserIndexForReroll] : null
    let restored = await restoreTurnCheckpoint(trainerId, lastUser?.content ?? '', lastAiIdx - 1)
    if (!restored) {
      const checkpointId = messages[lastAiIdx]?.meta?.branchCheckpointId ?? lastUser?.id
      const restoredMessages = lastUserIndexForReroll >= 0 ? messages.slice(0, lastUserIndexForReroll + 1) : []
      const historical = checkpointId
        ? await restoreBranchStateCheckpoint(trainerId, checkpointId, restoredMessages)
        : null
      if (historical) restored = { ...historical, userText: lastUser?.content ?? '', restoredMessages }
    }
    if (!restored) {
      window.alert('本回合过早，尚无可安全回退的分支检查点。为避免重复添加宝可梦或状态，暂时无法重新生成。请先进行新回合再试。')
      return
    }
    latestMessagesRef.current = restored.restoredMessages
    setMessages(restored.restoredMessages)
    await cleanupMemoryFor([lastAiIdx], restored.restoredMessages.length)
    sessionStorage.setItem('trainer-arena:pending-reroll', JSON.stringify({ trainerId, userText: restored.userText }))
    window.location.reload()
  }

  // 第 50 版：允许右键点击自己的消息重发。此前只能从 AI 消息重新生成，测试玩家常找不到按钮。截去该玩家消息之后的所有消息（通常是一条 AI 回复），再从该位置调用 AI 重写。
  async function handleResendFromUser(idx) {
    if (loading || stateSyncingRef.current) return
    const m = messages[idx]
    if (!m || m.role !== 'user') return
    let restored = await restoreTurnCheckpoint(trainerId, m.content ?? '', idx)
    if (!restored && m.id) {
      const restoredMessages = messages.slice(0, idx + 1)
      const historical = await restoreBranchStateCheckpoint(trainerId, m.id, restoredMessages)
      if (historical) restored = { ...historical, userText: m.content ?? '', restoredMessages }
    }
    if (!restored) {
      window.alert('本回合没有可安全回退的分支检查点。为避免重复添加状态或宝可梦，无法直接重发。')
      return
    }
    latestMessagesRef.current = restored.restoredMessages
    setMessages(restored.restoredMessages)
    await cleanupMemoryFor(messages.slice(idx + 1).map((_, offset) => idx + 1 + offset), restored.restoredMessages.length)
    sessionStorage.setItem('trainer-arena:pending-reroll', JSON.stringify({ trainerId, userText: restored.userText }))
    window.location.reload()
  }

  // 最新可见玩家消息的索引。只有这条消息可以重发，以免从故事中途重发而截断全部后续剧情。
  const lastUserIndex = (() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'user' && !messages[i].hidden) return i
    }
    return -1
  })()

  // 第 39 版：支持单独编辑玩家消息或 AI 正文。
  function handleEditMessage(index, newContent) {
    const target = messages[index]
    if (!target) return
    if (target.role === 'assistant' && (target.meta?.changes?.length ?? 0) > 0) {
      window.alert('这条消息已改变游戏状态。请使用“重新生成”先回退到检查点。单独改写文字会使正文与数据不一致。')
      return
    }
    if (index < messages.length - 1 && target.role === 'user') {
      window.alert('无法直接编辑已有回复的输入。请在最后一回合使用“重发”，以便同时回退状态和记忆。')
      return
    }
    setMessages((msgs) => msgs.map((m2, i) => {
      if (i === index) {
        return m2.role === 'assistant'
          ? { ...m2, content: newContent, actionChoices: [], actionChoicesPending: false }
          : { ...m2, content: newContent }
      }
      // 输入被编辑后，相应回复的行动建议已失去依据。
      if (i === index + 1 && msgs[index]?.role === 'user' && m2.role === 'assistant') {
        return { ...m2, actionChoices: [], actionChoicesPending: false }
      }
      return m2
    }))
  }

  function nextActionChoiceConfig() {
    const actionPool = [outcomeApiConfig?.escaped, outcomeApiConfig?.lose, stateApiConfig, stateApiConfig2]
      .filter((cfg) => cfg?.baseUrl && cfg?.model)
      .map((cfg) => ({ ...apiConfig, ...cfg }))
    if (!actionPool.length) return apiConfig
    const cfg = actionPool[actionChoiceApiRoundRobinRef.current % actionPool.length]
    actionChoiceApiRoundRobinRef.current += 1
    return cfg
  }

  async function handleRefreshActionChoices(messageId) {
    const at = messages.findIndex((message) => message.id === messageId)
    const target = at >= 0 ? messages[at] : null
    if (!target || target.role !== 'assistant' || loading || stateSyncingRef.current) return
    const storyText = target.content || ''
    setMessages((current) => current.map((message) => message.id === messageId
      ? { ...message, actionChoicesPending: true }
      : message))
    try {
      const previous = messages.slice(0, at).filter((message) => !message.hidden)
      const recentContext = previous.slice(-6)
        .map((message) => `${message.role === 'user' ? '玩家' : 'AI'}: ${message.content}`)
        .join('\n\n')
      const userText = [...previous].reverse().find((message) => message.role === 'user')?.content ?? ''
      const actionCfg = nextActionChoiceConfig()
      const generated = await withApiLease(actionCfg, () => generateActionChoices(actionCfg, {
        recentContext,
        storyText,
        userText,
        playerName: playerName || playerProfile?.name || '',
        language: actionChoiceLanguage,
      }))
      setMessages((current) => current.map((message) => (
        message.id === messageId && message.content === storyText
          ? { ...message, actionChoices: generated, actionChoicesPending: false }
          : message
      )))
    } catch (error) {
      console.warn('[action-choices] 重新生成失败：', error.message)
      setMessages((current) => current.map((message) => message.id === messageId
        ? { ...message, actionChoicesPending: false }
        : message))
    }
  }

  function handleChooseAction(choice) {
    if (!choice?.text) return
    setInput(choice.text)
    // 等 React 将值写入文本框后再将光标移至末尾。
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const textarea = inputRef.current
      if (!textarea) return
      textarea.focus()
      textarea.setSelectionRange(textarea.value.length, textarea.value.length)
      textarea.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }))
  }

  function handleKeyDown(e) {
    if (e.key !== 'Enter' || e.isComposing) return
    const newlineMode = chatPreferences?.enterBehavior === 'newline'
    if (newlineMode) {
      // 移动端模式下按 Enter 换行，Ctrl/⌘+Enter 仍可快速发送。
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        handleSend()
      }
      return
    }
    // 桌面端默认按 Enter 发送，Shift+Enter 换行。
    if (!e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  // 完成购物或空手离店后，与 handleBattleEnd 一样，在同一个 messages 数组中锁定商店（shopUsed）并添加结果提示，再让 AI 根据结果续写。现在就记录乐观更新的位置，不能等到点击或 API 调用之后。
  function gameplayAction(index, kind) {
    try {
      const source = gameplaySource(messages[index], index)
      const position = gameplayProgress(source, kind).committedEvents.length
      return ({ events, changes = {}, close = false }) => {
        try {
          const receipt = commitGameplay({ source, kind, position, events, changes, close })
          if (!receipt) return null
          const setters = { playerProfile: setPlayerProfile, party: setParty, pcBox: setPcBox, inventory: setInventory, playerMon: setPlayerMon }
          for (const [key, value] of Object.entries(changes)) setters[key](value)
          return receipt
        } catch (error) {
          setError('结算未完成，请检查存档空间。' + error.message)
          return null
        }
      }
    } catch (error) {
      return () => { setError(error.message); return null }
    }
  }

  async function handleShopFinish(bought, total) {
    // 第 64 版：剧情回合运行期间禁止结算。此前 AI 写作时结束购物会并发执行两次 callAI，争相写入 messages，导致后一个回合覆盖前一个。
    if (loading || stateSyncingRef.current || syncFailure) return
    const idx = shopMsgIndex
    if (idx === null || messages[idx]?.shopUsed) return
    let purchase
    try { purchase = purchaseChanges(bought, total, playerProfile, latestInventoryRef.current ?? []) }
    catch (error) { setError(error.message); return }
    const receipt = gameplayAction(idx, 'shop')({ ...purchase, close: true })
    if (!receipt) return
    setShopMsgIndex(null)
    const shopName = messages[idx]?.shopName ?? '商店'

    let noteContent
    if (bought.length > 0) {
      const newMoney = purchase.changes.playerProfile.money
      const list = bought.map((b) => `${b.name} x${b.qty}`).join(', ')
      const freebies = bought.filter((b) => b.price === 0).map((b) => b.name)
      noteContent = `[系统 — 续写正文] 在${shopName}，玩家选购了${list}。共支付 ₽${total.toLocaleString('zh-CN')}，余额为 ₽${newMoney.toLocaleString('zh-CN')}。${freebies.length ? ` 店主还赠送了${freebies.join('、')}。` : ''} 请用自然的叙事描写购物过程。让角色说出想买什么，与店员交谈并付款。如有折扣或赠品，请明确写出，然后继续故事。不要写成购物清单或收据。游戏已直接更新本次交易的 MONEY 和 ITEM，不要重复声明这些标签。`
    } else {
      noteContent = `[系统] 玩家离开了${shopName}，什么也没买。请继续故事。`
    }

    const note = {
      id: makeMessageId('system-user'),
      role: 'user',
      hidden: true,
      resultLabel: bought.length > 0 ? `已在${shopName}购物` : `离开${shopName}`,
      content: noteContent,
      gameplayReceipt: receipt,
      preAppliedState: compactStateManifest(gameplayManifestFromReceipt(receipt)),
    }
    const markUsed = list => list.map((mm, i) => i === idx ? { ...mm, shopUsed: true } : mm)
    const baseMessages = markUsed(messages)
    setLoading(true)
    setMessages(cur => [...markUsed(cur), note])
    // AI 续写前购物已改变金钱和背包。等更新函数持久化后，在交易完成且尚未处理新标签时记录检查点。
    await new Promise((resolve) => setTimeout(resolve, 0))
    try {
      await saveTurnCheckpoint(trainerId, baseMessages, note.content, note.id, note)
      await saveBranchStateCheckpoint(trainerId, note.id)
    } catch (checkpointError) { setError(checkpointError.message) }
    const nextMessages = [...baseMessages, note]
    await callAI(nextMessages)
  }

  // 第 71 版：离开宝可梦中心时发送隐藏提示，让 AI 续写离开的场景。
  async function handlePokecenterFinish(what) {
    if (loading || stateSyncingRef.current || syncFailure) return
    const idx = pokecenterMsg?.index ?? null
    if (idx === null) return
    const receipt = gameplayAction(idx, 'pokecenter')({
      events: [{ type: 'pc_organize', action: what, target: 'party' }], close: true,
    })
    if (!receipt) return
    setPokecenterMsg(null)
    const note = {
      id: makeMessageId('system-user'),
      role: 'user',
      hidden: true,
      resultLabel: what === 'heal' ? '已在宝可梦中心接受治疗' : '已使用 PC',
      content:
        what === 'heal'
          ? '[系统 — 续写正文] 玩家已把宝可梦交给乔伊护士治疗。恢复机器已停止运转，整个队伍已完全恢复健康。请描写玩家接回宝可梦的那一刻，包括它们康复后的反应和护士的道别，然后让角色离开宝可梦中心，继续故事。'
          : '[系统 — 续写正文] 玩家刚在宝可梦中心用 PC 整理了队伍。请简短描写这一幕，然后让角色离开宝可梦中心，继续故事。',
    }
    note.gameplayReceipt = receipt
    note.preAppliedState = compactStateManifest(gameplayManifestFromReceipt(receipt))
    // 锁定该消息的按钮，避免无限次点击。
    const markUsed = (arr) =>
      idx !== null ? arr.map((mm, i) => (i === idx ? { ...mm, pokecenter: undefined } : mm)) : arr
    const baseMessages = markUsed(messages)
    setLoading(true)
    setMessages(cur => [...markUsed(cur), note])
    await new Promise((resolve) => setTimeout(resolve, 0))
    try {
      await saveTurnCheckpoint(trainerId, baseMessages, note.content, note.id, note)
      await saveBranchStateCheckpoint(trainerId, note.id)
    } catch (checkpointError) { setError(checkpointError.message) }
    await callAI([...baseMessages, note])
  }

  async function handleBattleEnd(outcome, details = null) {
    if (loading || stateSyncingRef.current || syncFailure) {
      setError('状态仍在同步，请稍候再结束对战。')
      return
    }
    const idx = activeBattleMsgIndex
    if (idx === null || messages[idx]?.battleUsed) return
    const changes = details?.team?.length ? { party: details.team } : {}
    if (details?.lead) changes.playerMon = details.lead
    expNoteRef.current = null
    const doubleMode = details?.mode === 'double'
    const battleEnemies = details?.enemies?.length
      ? details.enemies.filter(Boolean)
      : (enemyMon ? [enemyMon] : [])

    if (['win', 'join', 'calm', 'caught'].includes(outcome)) {
      musicManager.playJingle(VICTORY_TRACK_KEYS)
      if (['win', 'caught'].includes(outcome) && battleEnemies.length) {
        const expMul = battleExpMultiplier(playerTraits)
        const baseGain = battleEnemies.reduce(
          (sum, mon) => sum + expGainFrom(mon, { isTrainerMon: Boolean(mon.isTrainerMon) }),
          0,
        )
        const gain = Math.max(1, Math.round(baseGain * expMul))
        const shareExp = sharesBattleExpWithParty(playerTraits)
        const sourceParty = (details?.team?.length ? details.team : latestPartyRef.current) ?? []
        const keyOf = (mon) => mon?.uid ?? `${mon?.name ?? ''}-${mon?.level ?? ''}`
        // 使用对战引擎在结算时返回的精确快照。React 异步更新状态，调用 setState 后立即读取最新引用曾导致结算经验时以旧数据覆盖战后的 HP 和异常状态。
        const activeMon = sourceParty.find((mon) => keyOf(mon) === details?.leadUid)
          ?? latestPlayerMonRef.current
          ?? playerMon
        const participants = new Set(
          details?.participantUids?.length
            ? details.participantUids
            : [activeMon?.uid ?? `${activeMon?.name ?? ''}-${activeMon?.level ?? ''}`],
        )
        // BattleModal 通过不同的设置函数更新出战个体和队伍。相同 uid 优先使用最新的 activeMon，避免结算经验时把队伍中的旧 HP 或异常状态覆盖回来。
        let roster = sourceParty.map((mon) => activeMon && isSameMon(mon, activeMon) ? { ...activeMon } : { ...mon })
        if (activeMon && !roster.some((mon) => isSameMon(mon, activeMon))) roster.unshift({ ...activeMon })
        const levelUps = []
        const updated = roster.map((mon) => {
          const participates = participants.has(keyOf(mon))
          if (!participates && !shareExp) return mon
          let next = mon
          if (participates) {
            for (const foe of battleEnemies) next = applyEvGain(next, foe)
          }
          const result = applyExpGain(next, gain, movesDb)
          if (result.levelsGained > 0) {
            levelUps.push({ uid: result.mon.uid, name: result.mon.name, newLevel: result.newLevel, levels: result.levelsGained })
          }
          return result.mon
        })
        changes.party = updated
        const lead = updated.find((mon) => keyOf(mon) === details?.leadUid)
          ?? updated.find((mon) => activeMon && isSameMon(mon, activeMon))
          ?? updated.find((mon) => mon.hp > 0)
        if (lead) changes.playerMon = lead
        expNoteRef.current = {
          gain, baseGain, multiplier: expMul, shared: shareExp,
          recipients: roster.filter(mon => shareExp || participants.has(keyOf(mon))).map(mon => ({ uid: keyOf(mon), name: mon.name, nickname: mon.nickname })),
          enemyName: battleEnemies.map((mon) => mon.name).join(' + '),
          levelUps,
          doubleMode,
        }
      }
    } else if (outcome === 'lose') {
      musicManager.playJingle(DEFEAT_TRACK_KEYS)
    }

    // 亲密度不随战果自动改变。仅应用正文中有证据的 [[FRIEND]]。


    const info = expNoteRef.current
    const events = [{ type: 'battle_result', outcome, mode: details?.mode ?? 'safari' }]
    if (info) {
      events.push({ type: 'pokemon_exp_awarded', amount: info.gain, participantUids: info.recipients.map(mon => mon.uid), recipients: info.recipients })
      for (const level of info.levelUps) events.push({ type: 'pokemon_level_up', uid: level.uid, target: level.name, level: level.newLevel })
    }
    const gameplayReceipt = gameplayAction(idx, 'battle')({ events, changes, close: true })
    if (!gameplayReceipt) return false
    if (details?.mode === 'single') resetBattle()
    setBattleOpen(false)
    setActiveBattleMsgIndex(null)
    const captures = gameplayReceipt.committedEvents.filter(e => e.type === 'pokemon_captured')
      .map(e => e.species + ' → ' + e.destination).join(', ')
    const captureNote = captures ? ' 已捕获：' + captures + '。游戏已处理精灵球和宝可梦，不要重复增减。' : ''
    const note = {
      id: makeMessageId('system-user'),
      role: 'user',
      hidden: true,
      resultLabel: (() => {
        const base = (OUTCOME_LABEL[outcome] ?? outcome) + (captures ? ' · ' + captures : '')
        const info = expNoteRef.current
        if (!info) return doubleMode ? `${base} · 2v2 双打` : base
        const mul = info.multiplier > 1 ? ` (×${info.multiplier})` : ''
        const shared = info.shared ? ' · 全队获得经验值' : ''
        const lv = info.levelUps?.length
          ? ` · ${info.levelUps.map((entry) => `${entry.name} Lv.${entry.newLevel}!`).join(', ')}`
          : ''
        return `${base}${info.doubleMode ? ' · 2v2' : ''} · +${info.gain} EXP${mul}${shared}${lv}`
      })(),
      content: `[系统：${doubleMode ? '宝可梦 2v2 双打对战' : '宝可梦对战'}刚刚结束，结果为${
        OUTCOME_TEXT[outcome] ?? outcome
      }]${captureNote}${(() => {
        const info = expNoteRef.current
        expNoteRef.current = null
        if (!info) return ''
        const multiplier = info.multiplier > 1
          ? `（已应用天赋倍率 ×${info.multiplier}，基础值为 ${info.baseGain}）`
          : ''
        const shared = info.shared ? ' 队伍中的所有宝可梦也获得了同等经验值。' : ''
        const base = ` 参战宝可梦获得了 ${info.gain} 点经验值${multiplier}，对手是${info.enemyName}。${shared}`
        if (!info.levelUps?.length) return base
        const levels = info.levelUps.map((entry) => `${entry.name} 升至 Lv.${entry.newLevel}`).join('; ')
        return `${base} 特别注意：${levels}。请在正文中自然地描写这一成长时刻。`
      })()} 请根据这一真实结果继续故事，不要编造对战的具体经过。`,
    }
    note.gameplayReceipt = gameplayReceipt
    note.preAppliedState = compactStateManifest(gameplayManifestFromReceipt(gameplayReceipt))
    const markUsed = (arr) => idx !== null
      ? arr.map((message, i) => i === idx ? {
          ...message, battleUsed: true, enemySnapshot: undefined, enemySnapshots: undefined,
          battleRuntime: undefined, doubleBattleRuntime: undefined,
        } : message)
      : arr
    const baseMessages = markUsed(messages)
    setLoading(true)
    setMessages(cur => [...markUsed(cur), note])
    await new Promise((resolve) => setTimeout(resolve, 0))
    try {
      await saveTurnCheckpoint(trainerId, baseMessages, note.content, note.id, note)
      await saveBranchStateCheckpoint(trainerId, note.id)
    } catch (checkpointError) { setError(checkpointError.message) }
    const nextMessages = [...baseMessages, note]
    const override = outcome === 'escaped' ? outcomeApiConfig.escaped : outcome === 'lose' ? outcomeApiConfig.lose : null
    await callAI(nextMessages, '', override)
  }

  return (
    <div>
      <div className="panel tv-episode">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 className="page-title">训练家竞技场</h2>
            <p className="page-subtitle" style={{ marginBottom: 0 }}>
              玩家： {playerName || '（未命名）'}
            </p>
          </div>
          <button
            className="btn"
            onClick={() => {
              // 第 46 版：消息已持久化，删除后无法恢复，操作前须再次确认。
              if (window.confirm('删除全部故事记录并回退此分支产生的状态？被删除回合引起的宝可梦、金钱、道具和剧情变量变化都将恢复到故事开始前的状态。')) void wipeAllMemory()
            }}
          >
            清空聊天记录
          </button>
        </div>
      </div>

      <div className="panel tv-story" style={{ marginTop: 16 }}>
        <div style={{ position: 'relative' }}>
        <div className="tv-scroll"
          ref={scrollRef}
          onScroll={handleChatScroll}
          onWheel={(e) => { if (e.deltaY < 0) detachChatAutoScroll() }}
          onTouchMove={() => {
            // 后续滚动事件会判断方向。提前标记，以免同一帧的后台回调导致移动端画面跳动。
            if (chatDistanceFromBottom() > 12) detachChatAutoScroll()
          }}
          style={{
            maxHeight: '62vh',
            overflowY: 'auto',
            paddingRight: 6,
            // 禁用全局 CSS 平滑滚动。此前状态回调使浏览器连续播放多段动画，看起来像滚动条自行移动。
            overflowAnchor: 'none',
          }}
        >
          {messages.length === 0 && (
            <p style={{ color: 'var(--text-dim)', fontSize: 13 }}>故事尚未开始。</p>
          )}
          {messages.map((m, i) => {
            if (m.hidden) {
              return (
                <div
                  key={i}
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 11,
                    color: 'var(--text-dim)',
                    border: '1px solid var(--line)',
                    borderRadius: 999,
                    padding: '3px 12px',
                    display: 'inline-block',
                    margin: '10px 0',
                  }}
                >
                  ⚔ {m.resultLabel}
                </div>
              )
            }
            if (m.role === 'user') {
              return (
                <p
                  key={i}
                  className="story-text story-text--player"
                  onContextMenu={(e) => openCtxMenu(e, i)}
                  {...touchProps(i)}
                  title="右键（手机长按）可编辑 / 重发 / 删除"
                >
                  » {m.content}
                </p>
              )
            }
            const isLastAi = i === lastAiIndex
            return (
              <React.Fragment key={i}>
              {editingIndex === i ? (
                <div style={{ margin: '8px 0' }}>
                  <textarea className="tv-input"
                    value={editDraft}
                    onChange={(e) => setEditDraft(e.target.value)}
                    style={{ width: '100%', minHeight: 120, fontSize: 13 }}
                  />
                  <div className="btn-row" style={{ gap: 8, marginTop: 6 }}>
                    <button className="btn btn--primary" onClick={() => { handleEditMessage(i, editDraft); setEditingIndex(null) }}>保存</button>
                    <button className="btn" onClick={() => setEditingIndex(null)}>取消</button>
                  </div>
                </div>
              ) : (
              <div onContextMenu={(e) => openCtxMenu(e, i)} {...touchProps(i)} title="右键或长按可编辑、重新生成、复制、查看变量或删除">
              <StoryParagraph
                content={m.content}
                used={Boolean(m.battleUsed)}
                onOpenBattle={async () => {
                  if (turnBusy || stateSyncingRef.current) {
                    setError('正在同步或修正状态，完成后即可进入对战。')
                    return
                  }
                  if (!playerMon) {
                    window.alert('你还没有宝可梦。先通过剧情获得第一只宝可梦吧。')
                    return
                  }
                  if (!m.battleStarted && battleOpening(m.content) !== truncateAfterInteractiveMarker(m.content)) return
                  const roster = (party ?? []).length ? party : [playerMon]
                  const healthy = roster.filter((pm) => pm && (pm.hp ?? 0) > 0)
                  if (healthy.length === 0) {
                    window.alert('队伍中的宝可梦全部失去战斗能力，无法对战。请前往宝可梦中心治疗。')
                    return
                  }

                  // 第 75 版：将紧邻的玩家输入与正文结合。即使模型在 [[BATTLE]] 标记前只回答“好”，也能识别“向道馆馆主请求双打”之类的要求。
                  const previousUserText = messages.slice(0, i).reverse().find(msg => msg.role === 'user' && !msg.hidden)?.content ?? ''
                  const battleSource = `${previousUserText}
${m.content}`
                  const battleOwnNames = [...(party ?? []).flatMap((pm) => [pm?.name, pm?.nickname]), playerMon?.name, playerMon?.nickname].filter(Boolean)
                  if (!battleBelongsToPlayer({ storyText: m.content, userText: previousUserText, ownNames: battleOwnNames })) {
                    window.alert('这是 NPC 或同伴的对战。主角只是在旁观，不会派出你的队伍。')
                    return
                  }
                  const detectedTrainer = detectTrainerBattle(battleSource)
                  const battleDetectOptions = m.battleStarted ? {} : await loadBattleSpeciesDetectOptions(storyLanguage)
                  const doubleCtx = m.battleStarted
                    ? { isDouble: m.battleMode === 'double' }
                    : detectDoubleBattle(m.content, detectedTrainer, {
                      userText: previousUserText, healthy, species: pokedexSpecies, options: battleDetectOptions,
                    })
                  const battleCtx = doubleCtx.reason === 'wild-request' ? detectTrainerBattle('') : detectedTrainer
                  if (!m.battleStarted && doubleCtx.isDouble && healthy.length < 2) {
                    window.alert('2v2 双打至少需要队伍中有 2 只仍可战斗的宝可梦。')
                    return
                  }
                  if ((playerMon.hp ?? 0) <= 0) setPlayerMon(healthy[0])
                  setActiveBattleMsgIndex(i)

                  if (!m.battleStarted) {
                    const ownNames = battleOwnNames
                    const detectOptions = { ...battleDetectOptions, excludeNames: ownNames }
                    const mentionedList = detectMentionedSpeciesList(battleSource, pokedexSpecies, detectOptions)
                    const activeMentionedList = detectBattleOpponentSpeciesList(m.content, pokedexSpecies, detectOptions)
                      .concat(detectBattleOpponentSpeciesList(previousUserText, pokedexSpecies, detectOptions))
                      .filter((entry, index, list) => list.findIndex((other) => other.name === entry.name) === index)
                    // 第 111 版：优先选择有“出战”“上场”或“对手”等提示的宝可梦。不能仅因观众席上的宝可梦在正文中出现得更晚就将它当作参战者。
                    const battleOpponent = doubleCtx.enemies?.[0] || detectBattleOpponentSpecies(m.content, pokedexSpecies, detectOptions)
                      || detectBattleOpponentSpecies(battleSource, pokedexSpecies, detectOptions)
                    let mentioned = battleOpponent || detectMentionedSpecies(m.content, pokedexSpecies, detectOptions)
                    if (!mentioned) {
                      // 第 143 版：训练家对战也可使用 AI 辅助识别。第 140 版只处理野生遭遇，可能无法识别“训练家派出肯泰罗”，转而由 pickEcologicalEncounter 随机选出小约克。若本地化目录未能匹配，同时提供输入和正文，确保模型能看到对手名称。
                      mentioned = await resolveLocalizedBattleOpponent(apiConfig, battleSource, pokedexSpecies, ownNames)
                    }
                    const ecologyOptions = {
                      pokedex: pokedexSpecies,
                      location: playerLocation,
                      storyDate,
                      weather: getWeather(storyDate, playerLocation),
                      kind: battleCtx.isTrainer ? 'trainer' : 'wild',
                      excludeNames: ownNames,
                    }
                    const npcProfile = battleCtx.isTrainer ? findNpcProfileInText(battleSource) : null
                    const persistentRoster = (npcProfile?.team ?? []).map((slot) => ({
                      ...slot,
                      entry: pokedexSpecies.find((entry) => normalizeMonTarget(entry.name) === normalizeMonTarget(slot.species)
                        || normalizeMonTarget(entry.species) === normalizeMonTarget(slot.species)),
                    })).filter((slot) => slot.entry)
                    const persistentStart = persistentRoster.length ? (npcProfile.battles ?? 0) % persistentRoster.length : 0
                    const persistentPick = persistentRoster[persistentStart]?.entry
                    const requestedSpecial = persistentPick || mentioned
                    const encounterAccess = legendaryAccess(requestedSpecial, worldProgress, storyTone, adminMode)
                    if (requestedSpecial && !encounterAccess.allowed) {
                      setActiveBattleMsgIndex(null)
                      window.alert(`进度限制阻止了这次相遇：${requestedSpecial.name}: ${encounterAccess.reason}。正文也不能绕过这条规则。`)
                      return
                    }
                    const speciesEntry = persistentPick
                      || mentioned
                      || pickEcologicalEncounter(ecologyOptions)
                      || pokedexSpecies.find((entry) => !legendaryAccess(entry, {}, storyTone).tier)
                    const leagueSlotBase = nextLeagueTeamSlot(messages, i, battleCtx.tier)
                    const levelFor = (entry, offset = 0) => {
                      if (battleCtx.isTrainer) {
                        const savedSlot = persistentRoster.find((slot) => slot.entry === entry)
                        if (savedSlot) {
                          const cap = getBossTier(entry?.name)?.maxLevel ?? 100
                          return Math.max(1, Math.min(cap, savedSlot.level))
                        }
                        // 联盟使用六个固定等级。四天王为 85/85/90/90/95/95，冠军为 98/98/99/99/100/100。普通训练家沿用旧逻辑，双打第二只仅高 1 级。
                        if (leagueSlotBase != null) {
                          return trainerBattleLevel({
                            tier: battleCtx.tier,
                            location: playerLocation,
                            realTeam: battleCtx.realTeam,
                            slot: leagueSlotBase + offset,
                          })
                        }
                        const base = trainerBattleLevel({
                          tier: battleCtx.tier,
                          location: playerLocation,
                          realTeam: battleCtx.realTeam,
                        })
                        const cap = getBossTier(entry?.name)?.maxLevel ?? 100
                        return Math.max(1, Math.min(cap, base + offset))
                      }
                      const base = wildLevel({ location: playerLocation, entry }).level
                      const cap = getBossTier(entry?.name)?.maxLevel ?? 100
                      return Math.max(1, Math.min(cap, base + offset))
                    }
                    const decorateTrainer = (mon) => {
                      if (!battleCtx.isTrainer) return mon
                      mon.trainerLabel = battleCtx.realTeam ? `${battleCtx.label}（实际队伍）` : battleCtx.label
                      mon.realTeam = battleCtx.realTeam
                      return mon
                    }

                    if (doubleCtx.isDouble) {
                      // 取最后提到的两个种类。若缺一个则补充另一名对手，不得使用我方宝可梦。
                      const picked = doubleCtx.enemies ?? (persistentRoster.length
                        ? [0, 1].map((offset) => persistentRoster[(persistentStart + offset) % persistentRoster.length]?.entry).filter(Boolean)
                        : (activeMentionedList.length ? activeMentionedList.slice(0, 2) : mentionedList.slice(-2)))
                      const lockedEntry = picked.find((entry) => !legendaryAccess(entry, worldProgress, storyTone, adminMode).allowed)
                      if (lockedEntry) {
                        const locked = legendaryAccess(lockedEntry, worldProgress, storyTone, adminMode)
                        setActiveBattleMsgIndex(null)
                        window.alert(`进度限制阻止了这次相遇：${lockedEntry.name}: ${locked.reason}.`)
                        return
                      }
                      if (!picked.length) picked.push(speciesEntry)
                      while (picked.length < 2) {
                        const ecologicalPick = pickEcologicalEncounter({
                          ...ecologyOptions,
                          excludeSpecies: picked.map((chosen) => chosen.species),
                        })
                        const pool = pokedexSpecies.filter((entry) =>
                          !ownNames.some((name) => name?.toLowerCase() === entry.name.toLowerCase())
                          && !picked.some((chosen) => chosen.name === entry.name))
                        picked.push(ecologicalPick ?? pool[Math.floor(Math.random() * pool.length)] ?? speciesEntry)
                      }
                      const isWild = doubleCtx.reason === 'wild-request'
                      const duo = picked.slice(0, 2).map((entry, index) => decorateTrainer(buildDoubleOpponent(
                        entry, levelFor(entry, index === 1 ? 1 : 0), movesDb, playerMon?.types, isWild,
                      )))
                      setEnemyMon(duo[0])
                      if (npcProfile) recordNpcBattle(npcProfile.id, duo)
                      setMessages((msgs) => msgs.map((mm, idx) => idx === i ? {
                        ...mm, battleStarted: true, battleMode: 'double', isWild, doubleReason: doubleCtx.reason,
                        requestedLeads: doubleCtx.allies?.map(mon => mon.uid || mon.name),
                        trainerTier: battleCtx.tier, trainerTeamSlot: leagueSlotBase,
                        trainerTeamCount: doubleCtx.isDouble ? 2 : 1,
                        enemySnapshot: duo[0], enemySnapshots: duo,
                      } : mm))
                    } else {
                      const orderedPersistentTeam = persistentRoster.length
                        ? persistentRoster.map((_, offset) => persistentRoster[(persistentStart + offset) % persistentRoster.length])
                        : []
                      const fullEnemyTeam = orderedPersistentTeam.map((slot) => decorateTrainer(buildMonSmart(
                        slot.entry, Math.max(1, Math.min(getBossTier(slot.entry?.name)?.maxLevel ?? 100, slot.level)), movesDb, playerMon?.types, true,
                      )))
                      const mon = fullEnemyTeam[0] ?? decorateTrainer(buildMonSmart(
                        speciesEntry, levelFor(speciesEntry), movesDb, playerMon?.types, battleCtx.isTrainer,
                      ))
                      const enemyTeam = fullEnemyTeam.length ? fullEnemyTeam : [mon]
                      setEnemyMon(mon)
                      if (npcProfile) recordNpcBattle(npcProfile.id, enemyTeam)
                      setMessages((msgs) => msgs.map((mm, idx) => idx === i ? {
                        ...mm, battleStarted: true, battleMode: 'single',
                        trainerTier: battleCtx.tier, trainerTeamSlot: leagueSlotBase, trainerTeamCount: enemyTeam.length,
                        enemySnapshot: mon, enemySnapshots: enemyTeam,
                      } : mm))
                    }
                  } else if (m.battleMode === 'double' && m.enemySnapshots?.length) {
                    setEnemyMon(m.enemySnapshots[0])
                  } else if (m.enemySnapshot) {
                    setEnemyMon(m.enemySnapshot)
                  }
                  setBattleOpen(true)
                }}
              />
              </div>
              )}
              {editingIndex !== i && m.meta && (
                <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                  <button
                    onClick={() => setTurnInfoIndex(i)}
                    title="查看本回合变量更新 / 思考 / 原始文本"
                    style={{
                      border: '1px solid var(--line)', background: 'transparent',
                      color: 'var(--text-dim)', borderRadius: 999, padding: '1px 10px',
                      fontSize: 11, cursor: 'pointer', fontFamily: 'var(--font-mono)',
                    }}
                  >
                    🧬 {m.meta.changes?.length ? `${m.meta.changes.length} 项变更` : '详情'}
                  </button>
                </div>
              )}
              {editingIndex !== i
                && isLastAi
                && i > lastUserIndex
                && !m.content.includes(BATTLE_MARKER)
                && !m.shopName
                && !m.pokecenter && (
                <ActionChoices
                  choices={m.actionChoices ?? []}
                  pending={Boolean(m.actionChoicesPending)}
                  disabled={turnBusy}
                  onChoose={handleChooseAction}
                  onRefresh={() => handleRefreshActionChoices(m.id)}
                />
              )}
              {m.shopName && (m.shopValidated || detectInteractiveShop(
                m.content,
                m.shopName,
                messages[i - 1]?.role === 'user' ? messages[i - 1].content : '',
              ).inside) && (
                <div>
                  <button
                    onClick={() => setShopMsgIndex(i)}
                    disabled={Boolean(m.shopUsed) || turnBusy}
                    title={m.shopUsed ? '已在此完成购物' : '点击进入商店'}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      border: '1px solid var(--amber)',
                      background: m.shopUsed ? 'transparent' : 'var(--bg-deep)',
                      color: 'var(--amber)',
                      opacity: m.shopUsed ? 0.4 : 1,
                      borderRadius: 999,
                      padding: '6px 16px',
                      margin: '6px 0',
                      cursor: m.shopUsed || turnBusy ? 'default' : 'pointer',
                      fontSize: 13,
                    }}
                  >
                    🛒 {m.shopUsed ? `已购物 — ${m.shopName}` : `进入商店：${m.shopName}`}
                  </button>
                </div>
              )}
              {/* 第 71 版：宝可梦中心提供两个按钮，与原作柜台对应。 */}
              {m.pokecenter && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '6px 0' }}>
                  <button
                    onClick={() => setPokecenterMsg({ index: i, tab: 'menu' })}
                    title="治疗宝可梦"
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 8,
                      border: '1px solid #e05a5a', background: 'var(--bg-deep)',
                      color: '#e05a5a', borderRadius: 999, padding: '6px 16px',
                      cursor: 'pointer', fontSize: 13,
                    }}
                  >
                    <svg width="15" height="15" viewBox="0 0 40 40">
                      <rect x="15" y="4" width="10" height="32" rx="2.5" fill="#e05a5a" />
                      <rect x="4" y="15" width="32" height="10" rx="2.5" fill="#e05a5a" />
                    </svg>
                    治疗
                  </button>
                  <button
                    onClick={() => setPokecenterMsg({ index: i, tab: 'pc' })}
                    title="打开 PC，整理队伍"
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 8,
                      border: '1px solid var(--mint)', background: 'var(--bg-deep)',
                      color: 'var(--mint)', borderRadius: 999, padding: '6px 16px',
                      cursor: 'pointer', fontSize: 13,
                    }}
                  >
                    <svg width="15" height="15" viewBox="0 0 40 40">
                      <rect x="4" y="6" width="32" height="22" rx="3" fill="none" stroke="var(--mint)" strokeWidth="3" />
                      <rect x="15" y="30" width="10" height="3" fill="var(--mint)" />
                      <rect x="10" y="33" width="20" height="3" rx="1.5" fill="var(--mint)" />
                    </svg>
                    电脑（PC）
                  </button>
                </div>
              )}
              </React.Fragment>
            )
          })}
          {loading && !stateSyncing && <p style={{ color: 'var(--text-dim)', fontSize: 12.5 }}>正在续写故事…</p>}
          {stateSyncing && <p role="status" style={{ color: 'var(--amber)', fontSize: 12.5 }}>
            {uiLanguage === 'zh' ? '正在同步世界状态…请等待完成后再发送。' : uiLanguage === 'en' ? 'Synchronizing world state… please wait before sending.' : '正在同步世界状态，请等待完成后再发送下一回合。'}
          </p>}
          {syncFailure && !stateSyncing && <div role="alert" style={{ border:'1px solid var(--amber)', borderRadius:8, marginTop:8, padding:10, fontSize:12 }}>
            <p>{uiLanguage === 'zh' ? '上次状态同步未完成。请重试，再继续剧情。' : uiLanguage === 'en' ? 'The last state sync did not complete. Retry before continuing.' : '上一回合的状态同步尚未完成，请重新扫描后再继续。'}</p>
            <p style={{overflowWrap:'anywhere', opacity:.8}}>{syncFailure.message}</p>
            <button className="btn" disabled={loading || correctionBusy} onClick={async () => {
              const index = latestMessagesRef.current.findIndex((m) => m.id === syncFailure.messageId)
              if (index < 0) { setError('找不到需要修复的回合，请先恢复存档。'); return }
              setStateSyncing(true); stateSyncingRef.current = true
              try {
                const result = await rerollStateForMessage(index)
                if (!result?.ok) setError(result?.message || '状态修复尚未完成。')
              } catch(err) { setError(err.message) }
              finally { await new Promise((flush) => setTimeout(flush, 0)); setStateSyncing(false); stateSyncingRef.current = false }
            }}>{uiLanguage === 'zh' ? '重新扫描状态' : uiLanguage === 'en' ? 'Retry state sync' : '重新扫描状态'}</button>
            <button className="btn" style={{marginLeft:8}} onClick={() => {
              if (!window.confirm(uiLanguage === 'zh' ? '状态可能不完整。仍要继续？' : uiLanguage === 'en' ? 'State may be incomplete. Continue anyway?' : '状态可能尚未完整同步，仍要继续吗？')) return
              setSyncFailure(null)
              try { sessionStorage.removeItem(syncMarkerKey) } catch { /* ignore */ }
            }}>{uiLanguage === 'zh' ? '忽略警告' : uiLanguage === 'en' ? 'Continue with warning' : '忽略警告并继续'}</button>
          </div>}
        </div>
        {showJumpToBottom && (
          <div style={{ position: 'absolute', left: 0, right: 6, bottom: 8, display: 'flex', justifyContent: 'center', pointerEvents: 'none', zIndex: 12 }}>
            <button
              className="btn"
              onClick={() => jumpToChatBottom({ behavior: 'smooth' })}
              style={{ pointerEvents: 'auto', boxShadow: '0 4px 18px rgba(0,0,0,.35)', borderRadius: 999, padding: '6px 14px' }}
              title="回到最新消息"
            >
              ↓ {hasNewBelow ? '新消息' : '跳到底部'}
            </button>
          </div>
        )}
        </div>

        {/* 第 48 版：参考 PNTT 角色卡的消息右键菜单。 */}
        {ctxMenu && (() => {
          const m = messages[ctxMenu.index]
          if (!m) return null
          const isAi = m.role === 'assistant'
          const item = (label, onClick, { disabled = false, danger = false, titleTip = '' } = {}) => (
            <button
              key={label}
              disabled={disabled}
              title={titleTip}
              onClick={() => { setCtxMenu(null); onClick?.() }}
              style={{
                display: 'block', width: '100%', textAlign: 'left', border: 'none',
                background: 'transparent', color: danger ? 'var(--red, #e05a5a)' : 'var(--text-main)',
                opacity: disabled ? 0.4 : 1, padding: '8px 14px', fontSize: 13,
                cursor: disabled ? 'default' : 'pointer',
              }}
              onMouseEnter={(e) => { if (!disabled) e.currentTarget.style.background = 'var(--bg-deep)' }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
            >
              {label}
            </button>
          )
          return (
            <>
              <div onClick={() => setCtxMenu(null)} onContextMenu={(e) => { e.preventDefault(); setCtxMenu(null) }} style={{ position: 'fixed', inset: 0, zIndex: 95 }} />
              <div
                className="panel"
                style={{ position: 'fixed', left: ctxMenu.x, top: ctxMenu.y, zIndex: 96, padding: '6px 0', minWidth: 210, boxShadow: '0 8px 30px rgba(0,0,0,0.5)' }}
              >
                {item('✎ 编辑消息', () => { setEditingIndex(ctxMenu.index); setEditDraft(m.content) })}
                {!isAi && item('↻ 重发（重写回复）', () => handleResendFromUser(ctxMenu.index), {
                  disabled: turnBusy || ctxMenu.index !== lastUserIndex,
                  titleTip: ctxMenu.index !== lastUserIndex ? '只能重发玩家最新的一条消息' : '删除 AI 回复并重写',
                })}
                {isAi && item('↻ 重新生成', handleRegenerate, {
                  disabled: turnBusy || ctxMenu.index !== lastAiIndex,
                  titleTip: ctxMenu.index !== lastAiIndex ? '只能重新生成最新一条 AI 回复' : '重写本回合',
                })}
                {item('⧉ 复制消息', () => {
                  try { navigator.clipboard.writeText(m.content) } catch { /* 旧版 HTTP 环境没有剪贴板 API。 */ }
                })}
                {isAi && item('🧬 变量更新', () => setTurnInfoIndex(ctxMenu.index), {
                  disabled: !m.meta,
                  titleTip: m.meta ? '查看本回合变量 / 思考 / 原始文本' : '旧消息（第 48 版之前）未保存元数据',
                })}
                {item('🗑 删除消息', () => handleDeleteMessage(ctxMenu.index), { danger: true })}
              </div>
            </>
          )
        })()}

        {turnInfoIndex !== null && messages[turnInfoIndex] && (
          <TurnInfoModal
          uiLanguage={uiLanguage}
            message={messages[turnInfoIndex]}
            onClose={() => setTurnInfoIndex(null)}
            onRerollState={() => rerollStateForMessage(turnInfoIndex)}
            onSavePresetVariables={(variables) => savePresetUiVariables(turnInfoIndex, variables)}
          />
        )}

        {/* 第 61 版：输入框右键菜单。 */}
        {inputMenu && (
          <>
            <div onClick={() => setInputMenu(null)} onContextMenu={(e) => { e.preventDefault(); setInputMenu(null) }} style={{ position: 'fixed', inset: 0, zIndex: 95 }} />
            <div className="panel" style={{ position: 'fixed', left: inputMenu.x, top: inputMenu.y, zIndex: 96, padding: '6px 0', minWidth: 200, boxShadow: '0 8px 30px rgba(0,0,0,0.5)' }}>
              {[
                {
                  label: '⌫ 清空当前输入',
                  disabled: !input,
                  onClick: () => setInput(''),
                },
                {
                  label: '↩ 删除最近一轮回复',
                  disabled: turnBusy || lastAiIndex < 0,
                  onClick: () => {
                    const ai = lastAiIndex
                    if (ai < 0) return
                    const triggerIndex = findTurnTriggerIndex(ai)
                    if (triggerIndex < 0) return
                    if (!window.confirm('删除最近一轮（你 + AI）并回滚该回合的全部状态吗？')) return
                    void rollbackAndCutBranch(triggerIndex, { keepTrigger: false })
                  },
                },
                {
                  label: '🗑 删除全部故事历史',
                  danger: true,
                  disabled: turnBusy || messages.length === 0,
                  onClick: () => {
                    if (window.confirm('删除全部故事记录并回退此分支产生的状态？被删除回合引起的宝可梦、金钱、道具和剧情变量变化都将恢复到故事开始前的状态。')) {
                      void wipeAllMemory()
                    }
                  },
                },
              ].map((it) => (
                <button
                  key={it.label}
                  disabled={it.disabled}
                  onClick={() => { setInputMenu(null); it.onClick?.() }}
                  style={{
                    display: 'block', width: '100%', textAlign: 'left', border: 'none',
                    background: 'transparent', color: it.danger ? 'var(--red, #e05a5a)' : 'var(--text-main)',
                    opacity: it.disabled ? 0.4 : 1, padding: '8px 14px', fontSize: 13,
                    cursor: it.disabled ? 'default' : 'pointer',
                  }}
                  onMouseEnter={(e) => { if (!it.disabled) e.currentTarget.style.background = 'var(--bg-deep)' }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
                >
                  {it.label}
                </button>
              ))}
            </div>
          </>
        )}

        {error && (
          <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <div className="status-pill status-pill--error">{error}</div>
            {/* 第 51 版：在错误横幅直接显示“重试”。以前遇到代理 502 等错误，玩家需要重新输入消息，导致剧情重复。现在只需点击一次即可从最后一条消息重新调用。 */}
            {lastUserIndex >= 0 && lastUserIndex === messages.length - 1 && (
              <button
                className="btn"
                disabled={turnBusy}
                onClick={() => {
                  setError(null)
                  callAI(messages, messages[lastUserIndex]?.content ?? '')
                }}
              >
                ↻ 重试本回合
              </button>
            )}
          </div>
        )}

        {lastPromptDebug && (
          <div style={{ marginTop: 10 }}>
            <button className="btn" style={{ fontSize: 11, padding: '4px 10px' }} onClick={() => setDebugOpen((v) => !v)}>
              {debugOpen ? '隐藏' : '调试：查看刚发送的提示词'}
            </button>
            {debugOpen && (
              <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {lastPromptDebug.systemMessages.map((m, i) => (
                  <div key={i} style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 10 }}>
                    <div style={{ fontSize: 11, color: 'var(--text-dim)', marginBottom: 6 }}>
                      系统消息 #{i + 1}（{m.content.length} 个字符）
                    </div>
                    <pre
                      style={{
                        fontSize: 11,
                        color: 'var(--text-mid)',
                        whiteSpace: 'pre-wrap',
                        maxHeight: 220,
                        overflowY: 'auto',
                        fontFamily: 'var(--font-mono)',
                        margin: 0,
                      }}
                    >
                      {m.content || '（空）'}
                    </pre>
                  </div>
                ))}
                {lastPromptDebug.assistantPrefill && (
                  <div style={{ border: '1px solid var(--mint-dim)', borderRadius: 8, padding: 10 }}>
                    <div style={{ fontSize: 11, color: 'var(--mint)', marginBottom: 6 }}>
                      助手回复预填内容
                    </div>
                    <pre
                      style={{
                        fontSize: 11,
                        color: 'var(--text-mid)',
                        whiteSpace: 'pre-wrap',
                        maxHeight: 150,
                        overflowY: 'auto',
                        fontFamily: 'var(--font-mono)',
                        margin: 0,
                      }}
                    >
                      {lastPromptDebug.assistantPrefill}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* 第 64 版：浏览器存储空间已满时发出警告。此时剧情无法继续保存，刷新会丢失进度。以前此错误会被静默忽略。 */}
        {storageFull && (
          <div className="status-pill status-pill--error" style={{ marginTop: 12, display: 'block', lineHeight: 1.6 }}>
            ⚠ 系统已清理缓存并精简调试数据，但浏览器存储空间仍然不足，新内容尚未保存。请先将一个存档位导出为文件，再删除旧存档位，或移除占用空间较大的头像。
          </div>
        )}

        <div style={{ display:'flex', justifyContent:'flex-end', marginTop:12 }}>
          <button className="btn" disabled={loading || stateSyncing || correctionBusy} onClick={() => setCorrectionOpen(true)}>
            {uiLanguage === 'zh' ? '🛠 状态纠错' : uiLanguage === 'en' ? '🛠 State correction' : '🛠 状态纠错'}
          </button>
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            onContextMenu={(e) => {
              // 输入框中已有选中文本时，将复制、粘贴等操作交给浏览器。
              const ta = e.currentTarget
              if (ta.selectionStart !== ta.selectionEnd) return
              e.preventDefault()
              const MENU_W = 220, MENU_H = 140
              setInputMenu({
                x: Math.max(8, Math.min(e.clientX, window.innerWidth - MENU_W - 8)),
                y: Math.max(8, Math.min(e.clientY, window.innerHeight - MENU_H - 8)),
              })
            }}
            placeholder={chatPreferences?.enterBehavior === 'newline'
              ? '接下来你想做什么或说什么？（Enter 换行，Ctrl/⌘+Enter 发送）'
              : '接下来你想做什么或说什么？（Enter 发送，Shift+Enter 换行）'}
            style={{
              flex: 1,
              minHeight: 44,
              maxHeight: 120,
              background: 'var(--bg-deep)',
              border: '1px solid var(--line)',
              borderRadius: 8,
              color: 'var(--text-hi)',
              padding: '10px 12px',
              fontFamily: 'var(--font-body)',
              fontSize: 13.5,
            }}
          />
          <button className="btn btn--primary" onClick={handleSend} disabled={turnBusy}>
            {uiLanguage === 'zh' ? '发送' : uiLanguage === 'en' ? 'Send' : '发送'}
          </button>
        </div>
      </div>

      {correctionOpen && <StateCorrectionModal
        language={uiLanguage} roster={correctionRoster} busy={loading || stateSyncing}
        initialHistory={correctionHistory} onReview={reviewStateCorrection}
        onReviewManual={reviewManualCorrection} onReviewFree={reviewFreeEdit}
        evidenceMessages={repairEvidenceMessages(latestMessagesRef.current ?? [])}
        money={Number(playerProfile?.money) || 0} inventory={inventory ?? []} facts={dynamicState?.values ?? {}}
        onApply={applyStateCorrection} onUndo={undoLastStateCorrection}
        onClose={() => { if (!correctionBusy) setCorrectionOpen(false) }}
      />}

      {shopMsgIndex !== null && messages[shopMsgIndex] && (
        <ShopModal
          shop={messages[shopMsgIndex].shop ?? { name: messages[shopMsgIndex].shopName, type: '', size: '' }}
          shopName={messages[shopMsgIndex].shopName}
          money={Number(playerProfile.money)}
          onFinish={handleShopFinish}
          onClose={() => setShopMsgIndex(null)}
        />
      )}

      {pokecenterMsg !== null && (
        <PokecenterModal
          onGameplay={gameplayAction(pokecenterMsg.index, 'pokecenter')}
          centerName={messages[pokecenterMsg.index]?.pokecenter}
          initialTab={pokecenterMsg.tab}
          onClose={() => setPokecenterMsg(null)}
          onFinish={handlePokecenterFinish}
        />
      )}

      {battleOpen
        && messages[activeBattleMsgIndex]?.battleMode !== 'double'
        && enemyMon
        && isSafariArea(playerLocation) && (
        <SafariModal
          onGameplay={gameplayAction(activeBattleMsgIndex, 'battle')}
          onClose={() => setBattleOpen(false)}
          onSafariEnd={handleBattleEnd}
        />
      )}

      {battleOpen && messages[activeBattleMsgIndex]?.battleMode === 'double' && (
        <DoubleBattleModal
          onGameplay={gameplayAction(activeBattleMsgIndex, 'battle')}
          isWild={isWildDouble(messages[activeBattleMsgIndex])}
          initialEnemies={messages[activeBattleMsgIndex]?.enemySnapshots
            ?? [messages[activeBattleMsgIndex]?.enemySnapshot ?? enemyMon].filter(Boolean)}
          requestedLeads={messages[activeBattleMsgIndex]?.requestedLeads}
          initialBattleState={messages[activeBattleMsgIndex]?.doubleBattleRuntime ?? null}
          environment={envFromWeather(getWeather(storyDate, playerLocation).legacyLabel)}
          onSnapshot={(snapshots, runtime) => {
            const idx = activeBattleMsgIndex
            if (idx === null) return
            setMessages((msgs) => msgs.map((mm, i) => i === idx ? {
              ...mm, enemySnapshots: snapshots, enemySnapshot: snapshots[0], doubleBattleRuntime: runtime,
            } : mm))
            if (snapshots[0]) setEnemyMon(snapshots[0])
          }}
          onClose={(runtime) => {
            // 双打必须保存完整运行状态，包括双方队伍、场上位置、能力等级、日志及天气，仅保存两名对手的 HP 并不足够。
            const idx = activeBattleMsgIndex
            if (idx !== null) {
              const snapshots = runtime?.enemies ?? []
              setMessages((msgs) => msgs.map((mm, i) => i === idx ? {
                ...mm, enemySnapshots: snapshots, enemySnapshot: snapshots[0],
                doubleBattleRuntime: runtime,
              } : mm))
              if (snapshots[0]) setEnemyMon(snapshots[0])
            }
            setBattleOpen(false)
          }}
          onBattleEnd={handleBattleEnd}
        />
      )}

      {battleOpen
        && messages[activeBattleMsgIndex]?.battleMode !== 'double'
        && !isSafariArea(playerLocation) && (
        <BattleModal
          onGameplay={gameplayAction(activeBattleMsgIndex, 'battle')}
          onSnapshot={(runtime) => {
            const idx = activeBattleMsgIndex
            setMessages(msgs => msgs.map((message, i) => i !== idx || message.battleUsed ? message : {
              ...message, battleRuntime: runtime, enemySnapshot: runtime.enemy,
              enemySnapshots: [runtime.enemy, ...runtime.enemyReserves].filter(Boolean),
            }))
          }}
          devUnlockGimmicks={adminMode}
          // 第 71 版：与其他训练家的宝可梦对战时，无法捕获、逃跑或说服其加入。
          isWild={!enemyMon?.isTrainerMon}
          initialEnemyTeam={messages[activeBattleMsgIndex]?.enemySnapshots
            ?? [messages[activeBattleMsgIndex]?.enemySnapshot ?? enemyMon].filter(Boolean)}
          initialBattleState={messages[activeBattleMsgIndex]?.battleRuntime ?? null}
          environment={envFromWeather(getWeather(storyDate, playerLocation).legacyLabel)}
          onClose={(runtime) => {
            // 点击“隐藏”时，将当前对手的 HP 和灼伤、麻痹、睡眠等状态准确写入当前消息的快照。即使期间打开过另一颗精灵球，再次进入时仍可继续与原对手对战，保留相同的 HP 及异常状态。
            const idx = activeBattleMsgIndex
            if (idx !== null) {
              const snap = runtime?.enemy ?? enemyMon
              const remainingTeam = runtime
                ? [runtime.enemy, ...(runtime.enemyReserves ?? [])].filter(Boolean)
                : [snap].filter(Boolean)
              setMessages((msgs) =>
                msgs.map((mm, i) => (i === idx ? { ...mm, enemySnapshot: snap, enemySnapshots: remainingTeam, battleRuntime: runtime } : mm)),
              )
              if (snap) setEnemyMon(snap)
            }
            setBattleOpen(false)
          }}
          onBattleEnd={handleBattleEnd}
        />
      )}
    </div>
  )
}
