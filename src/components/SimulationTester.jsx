import React, { useState } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { chatCompletion } from '../services/aiClient.js'
import { buildMainApiMessages } from '../utils/buildMainMessages.js'
import { buildToneNote } from '../data/storyTones.js'
import { cleanAiOutput } from '../utils/outputCleanup.js'
import { extractSemanticStateEvents } from '../services/semanticStateEngine.js'
import { buildMonSmart } from '../data/pokemonSpecies.js'
import { buildCustomSpeciesEntry, resolveSpeciesEntryFlexible } from '../data/customPokemon.js'
import { createCustomItemDescriptor, resolveInventoryItemByName } from '../data/shopItems.js'
import { REGIONS, getRegion, getArea, detectMentionedArea, detectLocationFromMetadata } from '../data/regions.js'
import { normalizeMapLocation } from '../data/mapPins.js'
import { IDENTITIES_V2, getIdentityV2 } from '../data/identities.js'
import { clearMemory } from '../utils/storyMemory.js'
import { clearNotebook } from '../utils/storyNotebook.js'
import { clearSummary } from '../utils/storySummary.js'
import { resetDirectorState } from '../data/storyDirector.js'
import PokeballSpinner from './PokeballSpinner.jsx'

// 第 44 版，模拟游玩
// 跳过角色创建，用输入的情境走完整的世界书、百科、情境导演和语义状态流程，初始化后进入正式游戏。可快速装备道具，连续测试变量、对战、商店和记忆。

// 第 46 版，逐项设置 qty，确保实际发放数量与名称一致。
const QUICK_ITEMS = [
  { id: 'key-stone', name: '钥石（测试超级进化）', qty: 1 },
  { id: 'mega-stone-generic', name: '超级石（测试超级进化）', qty: 1 },
  { id: 'z-ring', name: 'Ｚ手环（测试Ｚ招式）', qty: 1 },
  { id: 'z-crystal-generic', name: 'Ｚ纯晶（测试Ｚ招式）', qty: 1 },
  { id: 'dynamax-band', name: '极巨腕带（测试极巨化）', qty: 1 },
  { id: 'tera-orb', name: '太晶珠（测试太晶化）', qty: 1 },
  { id: 'potion', name: '伤药 ×5', qty: 5 },
  { id: 'pokeball', name: '精灵球 ×10', qty: 10 },
]

export default function SimulationTester({ onEnterGame }) {
  const {
    apiConfig, character, stylePreset, mainPreset, assistantPrefill, worldbook, uiLanguage,
    setPlayerName, setPlayerMon, setParty, setMessages, setGameStarted,
    setPlayerLocation, setPlayerIdentity, setPlayerCharacter, setStoryDate,
    setInventory, setPlayerProfile, setPcBox, pokedexSpecies, movesDb,
    setRelationships, setBodyStatus, setHunger, storyTone,
  } = useGame()

  const [scenario, setScenario] = useState('')
  const [name, setName] = useState('测试员')
  const [identityKey, setIdentityKey] = useState('wanderer')
  const [regionKey, setRegionKey] = useState('kanto')
  const [areaKey, setAreaKey] = useState('pallet')
  const [starterName, setStarterName] = useState('')
  const [giveItems, setGiveItems] = useState(true)
  const [money, setMoney] = useState(50000)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)

  const region = getRegion(regionKey)
  const starterEntry = starterName.trim()
    ? pokedexSpecies.find((e) => e.name.toLowerCase() === starterName.trim().toLowerCase())
    : null

  async function runSimulation() {
    if (loading) return
    setError(null)
    if (!apiConfig.baseUrl || !apiConfig.model) {
      setError('尚未配置 API，请先打开 API 设置。')
      return
    }
    if (!scenario.trim()) {
      setError('请输入情境或提示词，让 AI 生成故事章节。')
      return
    }
    if (starterName.trim() && !starterEntry) {
      setError(`找不到宝可梦“${starterName.trim()}”。如果不需要初始宝可梦，请留空。`)
      return
    }

    setLoading(true)
    try {
      const identity = getIdentityV2(identityKey)
      const area = getArea(regionKey, areaKey)

      // 设置正式游戏所需的最小状态。
      setPlayerName(name.trim() || '测试员')
      setPlayerIdentity(identityKey)
      setPlayerCharacter({ gender: '', age: '', appearance: '', originRegionKey: regionKey, originAreaKey: areaKey, customIdentity: null })
      setStoryDate({ day: 1, month: 4, year: 2000, part: 'sáng' })
      setPlayerLocation({ regionKey, areaKey })
      setPlayerProfile((p) => ({ ...p, money: Number(money) || 0 }))

      // 快速装备道具以测试特殊机制。
      if (giveItems) {
        setInventory(QUICK_ITEMS.map((it) => ({ id: it.id, name: it.name, qty: it.qty })))
      } else {
        setInventory([])
      }

      // 可选初始宝可梦，便于立即测试对战。
      if (starterEntry) {
        const mon = buildMonSmart(starterEntry, 12, movesDb)
        setPlayerMon(mon)
        setParty([mon])
      } else {
        setPlayerMon(null)
        setParty([])
      }

      // 第 46 版，清空旧记忆，重置关系、伤势和饱食度等持久状态。
      clearMemory(); clearNotebook(); clearSummary(); resetDirectorState()
      setRelationships([])
      setBodyStatus({ head: 0, torso: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0 })
      setHunger({ player: 100, mon: 100 })

      // 按主流程生成，采用用户提供的情境。
      const directive = [
        `[系统指令 · 模拟测试] 请根据下方用户提供的情境，撰写故事的开篇章节。采用写实风格，用多个段落完整展开叙事。`,
        `主角： ${name.trim() || '测试员'} — 身份： ${identity.name}。当前位于 ${area?.name ?? region?.name}，所属地区为 ${region?.name}，时间为 2000 年 4 月 1 日早晨。`,
        starterEntry ? `玩家已拥有： ${starterEntry.name} (Lv12).` : `玩家尚未拥有宝可梦。`,
        `用户提供的情境（务必紧扣，这是本章的核心）：\n"${scenario.trim()}"`,
        `直接开始讲述，无需询问玩家。`,
      ].join('\n')

      const { apiMessages, callOptions, regexScripts } = buildMainApiMessages({
        character, playerName: name.trim() || '测试员', stylePreset, mainPreset,
        history: [{ role: 'user', content: directive }],
        scanText: `${directive}\n${area?.name ?? ''} ${region?.name ?? ''}`,
        identityContext: `主角身份： ${identity.name} — ${identity.desc}`,
        worldbook,
        toneNote: buildToneNote(storyTone),
        lastUserMessage: directive,
        uiLanguage,
      })
      callOptions.assistantPrefill = assistantPrefill

      const reply = await chatCompletion(apiConfig, apiMessages, callOptions)
      const cleaned = cleanAiOutput(reply, regexScripts)
      if (!cleaned) throw new Error('AI 只返回了思考内容，未生成正文。请重试或提高最大令牌数。')

      // 第 106 版，模拟与正式游戏共用语义状态引擎，不再要求模型输出 [[TAG]]。
      let parsed = null
      try {
        const semantic = await extractSemanticStateEvents(apiConfig, {
          storyText: cleaned,
          userText: scenario.trim(),
          stateSnapshot: {
            money: Number(money) || 0,
            location: { regionKey, areaKey, region: region?.name, area: area?.name },
            party: starterEntry ? [{ name: starterEntry.name, level: 12 }] : [],
            inventory: giveItems ? QUICK_ITEMS : [],
          },
          appliedState: null,
          mode: storyTone,
          scanMode: 'extractor',
        })
        parsed = semantic.parsed
      } catch (semanticError) {
        console.warn('[simulation] 语义状态引擎出错，保留本章，不根据标签推测状态：', semanticError.message)
      }
      setMessages([
        { role: 'user', hidden: true, resultLabel: '模拟： ' + scenario.trim().slice(0, 40), content: directive },
        { role: 'assistant', content: cleaned },
      ])

      if (parsed) {
        if (parsed.money) setPlayerProfile((cur) => ({ ...(cur ?? {}), money: Math.max(0, (Number(cur?.money) || 0) + Number(parsed.money || 0)) }))
        if ((parsed.rel ?? []).length) setRelationships((cur) => {
          const next = [...(cur ?? [])]
          for (const rel of parsed.rel) {
            const at = next.findIndex((entry) => String(entry.name).toLowerCase() === String(rel.name).toLowerCase())
            if (at >= 0) next[at] = { ...next[at], affinity: Math.max(-100, Math.min(100, (Number(next[at].affinity) || 0) + Number(rel.delta || 0))), note: rel.note ?? next[at].note }
            else next.push({ id: `sim-${Date.now()}-${next.length}`, name: rel.name, affinity: Math.max(-100, Math.min(100, Number(rel.delta) || 0)), note: rel.note ?? '' })
          }
          return next
        })
        if ((parsed.body ?? []).length) setBodyStatus((cur) => {
          const next = { ...(cur ?? {}) }
          for (const body of parsed.body) next[body.part] = Math.max(0, Math.min(100, (Number(next[body.part]) || 0) + Number(body.delta || 0)))
          return next
        })
        if ((parsed.hunger ?? []).length) {
          const delta = (parsed.hunger ?? []).reduce((acc, entry) => {
            acc[entry.who === 'mon' ? 'mon' : 'player'] += Number(entry.delta) || 0
            return acc
          }, { player: 0, mon: 0 })
          setHunger((cur) => ({
            player: Math.max(0, Math.min(100, (Number(cur?.player) || 100) + delta.player)),
            mon: Math.max(0, Math.min(100, (Number(cur?.mon) || 100) + delta.mon)),
          }))
        }

        setInventory((cur) => {
          const next = [...(cur ?? [])]
          for (const item of parsed.items ?? []) {
            let entry = resolveInventoryItemByName(item.name, next)
            if (!entry && Number(item.qty) > 0) entry = createCustomItemDescriptor(item.name, item)
            if (!entry) continue
            const at = next.findIndex((owned) => owned.id === entry.id)
            if (Number(item.qty) > 0) {
              if (at < 0) next.push({ ...entry, qty: Number(item.qty) })
              else next[at] = { ...next[at], qty: (Number(next[at].qty) || 0) + Number(item.qty) }
            } else if (at >= 0 && !next[at].infinite) {
              const left = Math.max(0, (Number(next[at].qty) || 0) + Number(item.qty))
              if (left) next[at] = { ...next[at], qty: left }
              else next.splice(at, 1)
            }
          }
          return next
        })

        // 语义获取不依赖图鉴，自创种类也可以加入队伍或 PC，与正式玩法一致。
        for (const pk of parsed.pokemons ?? []) {
          const entry = resolveSpeciesEntryFlexible(pokedexSpecies, pk.species)
            ?? buildCustomSpeciesEntry(pk.species, pk.details ?? pk)
          const mon = buildMonSmart(entry, Math.max(1, Number(pk.level) || 1), movesDb)
          setParty((cur) => {
            const next = [...(cur ?? [])]
            if (next.length < 6) return [...next, mon]
            setPcBox((pc) => [...(pc ?? []), mon])
            return next
          })
          setPlayerMon((cur) => cur ?? mon)
        }
      }

      // 优先采用语义解析的地点，保留元数据作为兼容方案。
      let movedTo = null
      if ((parsed?.moveDirectives ?? []).length) {
        const moveDirective = parsed.moveDirectives[parsed.moveDirectives.length - 1]
        const named = detectMentionedArea(moveDirective.place, { regionKey, areaKey })
        const base = named ?? { regionKey, areaKey }
        movedTo = normalizeMapLocation({
          ...base,
          x: moveDirective.x ?? (named ? undefined : null),
          y: moveDirective.y ?? (named ? undefined : null),
          source: 'simulation-semantic-move',
        })
      }
      if (!movedTo) movedTo = detectLocationFromMetadata(reply, { regionKey, areaKey })
      if (movedTo) setPlayerLocation(normalizeMapLocation(movedTo))

      // 进入正式游戏，此后按正常流程继续。
      setGameStarted(true)
      // 第 45 版，应用优先展示开发者页，进入游戏前必须关闭该页，以免卡在模拟界面。
      onEnterGame?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return (
      <div className="panel" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, padding: 40 }}>
        <PokeballSpinner size={64} />
        <div style={{ color: 'var(--text-mid)' }}>AI 正根据你提供的情境创作章节……</div>
      </div>
    )
  }

  return (
    <div className="panel">
      <h2 className="page-title">模拟游玩</h2>
      <p className="page-subtitle">
        输入情境后，AI 会通过正式游戏的完整流程生成章节，包括世界书、情境导演、语义状态引擎、对战、商店和摘要等。随后直接进入游戏，跳过角色创建，方便连续测试。
      </p>

      <div className="field">
        <label>初始情境 / 提示词</label>
        <textarea
          value={scenario}
          onChange={(e) => setScenario(e.target.value)}
          placeholder="例如，角色刚走进华蓝市一家百货商店，准备购买旅途用品。店主是位风趣的老太太。也可以写一场在暗巷中与宝可梦小偷突然爆发的对战……"
          style={{ minHeight: 90 }}
        />
        <small style={{ color: 'var(--text-dim)' }}>
          测试商店时可描写进店场景。测试对战时可描写遇到宝可梦或对手。测试变量时可描写交易、饮食或移动。语义状态引擎会从正文中识别变化，无需标签。
        </small>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div className="field">
          <label>姓名</label>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label>身份</label>
          <select value={identityKey} onChange={(e) => setIdentityKey(e.target.value)}>
            {IDENTITIES_V2.map((i) => <option key={i.key} value={i.key}>{i.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label>地区</label>
          <select value={regionKey} onChange={(e) => { setRegionKey(e.target.value); setAreaKey(getRegion(e.target.value).areas[0].key) }}>
            {REGIONS.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label>区域</label>
          <select value={areaKey} onChange={(e) => setAreaKey(e.target.value)}>
            {region.areas.map((a) => <option key={a.key} value={a.key}>{a.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label>初始宝可梦（可选，方便立即测试对战）</label>
          <input value={starterName} onChange={(e) => setStarterName(e.target.value)} placeholder="例如 Blastoise，留空则不带宝可梦" />
          <small style={{ color: starterName.trim() && !starterEntry ? '#d94f4f' : 'var(--text-dim)' }}>
            {starterName.trim() ? (starterEntry ? `✓ ${starterEntry.name} Lv.12` : '未匹配到对应种类') : '不需要时留空'}
          </small>
        </div>
        <div className="field">
          <label>初始资金</label>
          <input type="number" value={money} onChange={(e) => setMoney(e.target.value)} />
        </div>
      </div>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, marginTop: 4 }}>
        <input type="checkbox" checked={giveItems} onChange={(e) => setGiveItems(e.target.checked)} />
        快速装备钥石、Ｚ手环、极巨腕带、太晶珠、伤药和精灵球，用于测试特殊机制及道具
      </label>

      {error && <div className="status-pill status-pill--error" style={{ marginTop: 10 }}>{error}</div>}

      <div className="btn-row" style={{ marginTop: 14 }}>
        <button className="btn btn--primary" onClick={runSimulation}>
          ▶ 模拟并进入游戏
        </button>
      </div>
    </div>
  )
}
