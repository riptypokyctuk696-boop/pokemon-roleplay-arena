import { calendarLabel } from '../i18n/calendar.js'
import React, { useState } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { chatCompletion } from '../services/aiClient.js'
import { buildMainApiMessages } from '../utils/buildMainMessages.js'
import { cleanAiOutput } from '../utils/outputCleanup.js'
import { buildWildMon, buildBossMon, buildMonSmart } from '../data/pokemonSpecies.js'
import { BOSS_TIERS, getBossTier } from '../data/bossTiers.js'
import MonAvatar from './MonAvatar.jsx'
import SidePicker from './SidePicker.jsx'
import AnimeBattleTester from './AnimeBattleTester.jsx'
import UiTester from './UiTester.jsx'
import TypeBadge from './TypeBadge.jsx'
import BattleModal from './BattleModal.jsx'
import ShopModal from './ShopModal.jsx'
import SafariModal from './SafariModal.jsx'
import SimulationTester from './SimulationTester.jsx'
import RegionMap from './RegionMap.jsx'
import MusicWidget from './MusicWidget.jsx'
import { musicManager } from '../utils/musicManager.js'
import { BATTLE_ENVS, getBattleEnv } from '../data/battleEnvironments.js'
import { wildLevel, trainerMonLevel, WILD_ROLES, TRAINER_TIERS } from '../data/levelLogic.js'
import { REGIONS, getArea } from '../data/regions.js'
import { getWeather } from '../data/weather.js'
import { REGION_VILLAINS } from '../data/storyDirector.js'

// 单独测试一次主 API 请求，无需重建角色，也不影响真实剧情和历史记录。
// 正文和 NSFW 测试共用主 API 与预设，只有输入内容不同。
function SinglePromptTester({ placeholder }) {
  const { apiConfig, character, playerName, stylePreset, mainPreset, assistantPrefill, uiLanguage } = useGame()
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)
  const [showRaw, setShowRaw] = useState(false)

  async function handleTest() {
    if (!input.trim() || loading) return
    setLoading(true)
    setError(null)
    setResult(null)
    try {
      const { apiMessages, callOptions, regexScripts } = buildMainApiMessages({
        character,
        playerName,
        stylePreset,
        mainPreset,
        history: [{ role: 'user', content: input.trim() }],
        scanText: input.trim(),
        uiLanguage,
      })
      callOptions.assistantPrefill = assistantPrefill

      const raw = await chatCompletion(apiConfig, apiMessages, callOptions)
      const cleaned = cleanAiOutput(raw, regexScripts)
      setResult({
        systemMessages: apiMessages.filter((m) => m.role === 'system'),
        raw,
        cleaned,
        charCount: cleaned.length,
      })
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="panel">
      <div className="field">
        <label>测试消息</label>
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={placeholder}
          style={{ minHeight: 90 }}
        />
      </div>
      <button className="btn btn--primary" onClick={handleTest} disabled={loading}>
        {loading ? '正在调用 API……' : '发送测试'}
      </button>

      {error && (
        <div className="status-pill status-pill--error" style={{ marginTop: 12 }}>
          {error}
        </div>
      )}

      {result && (
        <div style={{ marginTop: 16 }}>
          <label>结果（已过滤 <code>{'<thinking>'}</code>和辅助标签）— {result.charCount} 个字符</label>
          <div
            style={{
              border: '1px solid var(--line)',
              borderRadius: 8,
              padding: 12,
              marginTop: 6,
              fontSize: 13.5,
              lineHeight: 1.6,
              whiteSpace: 'pre-wrap',
              maxHeight: 320,
              overflowY: 'auto',
            }}
          >
            {result.cleaned || '（过滤后为空）'}
          </div>

          <button className="btn" style={{ marginTop: 10, fontSize: 11, padding: '4px 10px' }} onClick={() => setShowRaw((v) => !v)}>
            {showRaw ? '隐藏' : '查看原始输出和已发送的提示词'}
          </button>

          {showRaw && (
            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 10 }}>
                <div style={{ fontSize: 11, color: 'var(--text-dim)', marginBottom: 6 }}>
                  原始输出（过滤前）— {result.raw.length} 个字符
                </div>
                <pre style={{ fontSize: 11, whiteSpace: 'pre-wrap', maxHeight: 200, overflowY: 'auto', margin: 0, fontFamily: 'var(--font-mono)', color: 'var(--text-mid)' }}>
                  {result.raw}
                </pre>
              </div>
              {result.systemMessages.map((m, i) => (
                <div key={i} style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 10 }}>
                  <div style={{ fontSize: 11, color: 'var(--text-dim)', marginBottom: 6 }}>
                    系统消息 #{i + 1} ({m.content.length} 个字符）
                  </div>
                  <pre style={{ fontSize: 11, whiteSpace: 'pre-wrap', maxHeight: 200, overflowY: 'auto', margin: 0, fontFamily: 'var(--font-mono)', color: 'var(--text-mid)' }}>
                    {m.content || '（空）'}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function BattleTester() {
  const { setPlayerMon, setEnemyMon, pokedexSpecies, movesDb } = useGame()
  const [open, setOpen] = useState(false)
  const [safariOpen, setSafariOpen] = useState(false) // 第 37 版
  const [lastOutcome, setLastOutcome] = useState(null)
  const [playerSpecies, setPlayerSpecies] = useState(null)
  const [enemySpecies, setEnemySpecies] = useState(null)
  const [playerLevel, setPlayerLevel] = useState(12)
  const [enemyLevel, setEnemyLevel] = useState(12)
  const [envKey, setEnvKey] = useState('none') // 对战环境（第 35 版添加，第 42 版恢复）

  const ready = playerSpecies && enemySpecies

  function startBattle() {
    if (!ready) return
    setPlayerMon(buildMonSmart(playerSpecies, playerLevel, movesDb))
    setEnemyMon(buildMonSmart(enemySpecies, enemyLevel, movesDb))
    setLastOutcome(null)
    setOpen(true)
  }
  function startSafari() {
    // 狩猎地带只需设置待捕获的敌方宝可梦，我方可选。
    if (!enemySpecies) return
    setEnemyMon(buildMonSmart(enemySpecies, enemyLevel, movesDb))
    setLastOutcome(null)
    setSafariOpen(true)
  }

  return (
    <div className="panel">
      <h2 className="page-title">对战测试</h2>
      <p className="page-subtitle">
        从完整图鉴中为双方各选一只宝可梦，并设置各自的等级。无需进入剧情。
      </p>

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

      {/* 第 35 版，对战环境用于测试天气和地形对伤害的影响。正式对战按故事日历读取天气。 */}
      <div className="field">
        <label>对战环境</label>
        <select value={envKey} onChange={(e) => setEnvKey(e.target.value)}>
          {BATTLE_ENVS.map((en) => (
            <option key={en.key} value={en.key}>{en.label}</option>
          ))}
        </select>
        <small style={{ color: 'var(--text-dim)' }}>{getBattleEnv(envKey).desc}</small>
      </div>

      <div className="btn-row" style={{ gap: 8 }}>
        <button className="btn btn--primary" onClick={startBattle} disabled={!ready}>
          开始对战
        </button>
        <button className="btn" onClick={startSafari} disabled={!enemySpecies} title="用敌方宝可梦测试狩猎地带">
          🌿 测试狩猎地带（捕获敌方宝可梦）
        </button>
      </div>

      {lastOutcome && (
        <div className="status-pill status-pill--ok" style={{ marginTop: 12 }}>
          上一场对战结果： {lastOutcome}
        </div>
      )}
      {open && (
        <BattleModal
          environment={envKey !== 'none' ? getBattleEnv(envKey) : null}
          devUnlockGimmicks
          onClose={() => setOpen(false)}
          onBattleEnd={(outcome) => {
            setLastOutcome(outcome)
            setOpen(false)
          }}
        />
      )}
      {safariOpen && (
        <SafariModal
          onClose={() => setSafariOpen(false)}
          onSafariEnd={(outcome) => {
            setLastOutcome('狩猎地带： ' + outcome)
            setSafariOpen(false)
          }}
        />
      )}
    </div>
  )
}

// 第 35 版，背景音乐测试
// 可直接试听各曲目。播放时覆盖 dev-music，短曲只播放一次，停止时撤销覆盖。
const DEV_TRACK_KEYS = [
  'title', 'exploration', 'shop', 'battle', 'battle-wild', 'battle-boss', 'battle-legendary', 'battle-legendary-high',
  'region-kanto', 'region-johto', 'region-hoenn', 'region-sinnoh', 'region-unova', 'region-kalos', 'region-alola', 'region-galar', 'region-paldea',
  'area-town', 'area-city', 'area-forest', 'area-cave', 'area-sea', 'area-volcano', 'area-ice', 'area-tower', 'area-victory-road', 'area-endgame',
]
function MusicTester() {
  const [current, setCurrent] = useState(null)
  function play(key) {
    musicManager.pushOverride('dev-music', [key])
    setCurrent(key)
  }
  function stop() {
    musicManager.popOverride('dev-music')
    setCurrent(null)
  }
  return (
    <div className="panel">
      <h2 className="page-title">背景音乐测试</h2>
      <p className="page-subtitle">
        点击曲目试听 <code>public/music/</code> 中的文件。文件缺失时不会播放声音，可以在音乐控件中查看曲目名。短曲播放一次后，会继续播放当前测试曲目。
      </p>
      <MusicWidget />
      <div className="btn-row" style={{ flexWrap: 'wrap', gap: 6, marginTop: 12 }}>
        {DEV_TRACK_KEYS.map((k) => (
          <button
            key={k}
            className="btn"
            style={{ fontSize: 11, ...(current === k ? { borderColor: 'var(--amber)', color: 'var(--amber)' } : {}) }}
            onClick={() => play(k)}
          >
            {k}
          </button>
        ))}
      </div>
      <div className="btn-row" style={{ marginTop: 12, gap: 8 }}>
        <button className="btn" onClick={() => musicManager.playJingle(['victory'])}>▶ 胜利短曲</button>
        <button className="btn" onClick={() => musicManager.playJingle(['defeat'])}>▶ 失败短曲</button>
        <button className="btn" onClick={stop}>■ 停止测试</button>
      </div>
      <small style={{ display: 'block', marginTop: 10, color: 'var(--text-dim)' }}>
        标准文件名和备用曲目请参阅 public/music/README.txt。如果浏览器阻止自动播放，请先点击页面任意位置。
      </small>
    </div>
  )
}

// 第 40 版，等级规则测试
// 直接查看区域、个体角色和训练家身份等因素如何影响等级。
function LevelTester() {
  const { pokedexSpecies } = useGame()
  const [regionKey, setRegionKey] = useState('kanto')
  const [areaKey, setAreaKey] = useState('pallet')
  const [role, setRole] = useState('normal')
  const [speciesName, setSpeciesName] = useState('Charmander')
  const [tier, setTier] = useState('rookie')
  const [age, setAge] = useState(16)
  const region = REGIONS.find((r) => r.key === regionKey) ?? REGIONS[0]
  const entry = pokedexSpecies.find((e) => e.name.toLowerCase() === speciesName.trim().toLowerCase()) ?? null
  const loc = { regionKey, areaKey }
  function sample(fn, n = 400) {
    const a = []
    for (let i = 0; i < n; i++) a.push(fn())
    a.sort((x, y) => x - y)
    return `${a[0]}–${a[n >> 1]}–${a[n - 1]} （最小值–中位数–最大值）`
  }
  return (
    <div className="panel">
      <h2 className="page-title">等级规则测试</h2>
      <p className="page-subtitle">
        等级取决于世界环境，和玩家的实力无关。野生宝可梦的等级受区域危险程度、有无冠军守护、幼崽或首领身份及进化阶段影响。NPC 训练家的队伍等级取决于其身份、年龄和经验。
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div className="field">
          <label>地区</label>
          <select value={regionKey} onChange={(e) => { setRegionKey(e.target.value); setAreaKey(REGIONS.find((r) => r.key === e.target.value).areas[0].key) }}>
            {REGIONS.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label>区域</label>
          <select value={areaKey} onChange={(e) => setAreaKey(e.target.value)}>
            {region.areas.map((a) => <option key={a.key} value={a.key}>{a.name} (基础等级 {a.level?.[0]}-{a.level?.[1]})</option>)}
          </select>
        </div>
        <div className="field">
          <label>野生宝可梦种类</label>
          <input value={speciesName} onChange={(e) => setSpeciesName(e.target.value)} placeholder="例如 Charmander" />
        </div>
        <div className="field">
          <label>个体角色</label>
          <select value={role} onChange={(e) => setRole(e.target.value)}>
            {Object.entries(WILD_ROLES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </div>
      </div>
      <div className="status-pill status-pill--ok" style={{ marginTop: 8 }}>
        野生 {speciesName} @ {getArea(regionKey, areaKey)?.name} ({WILD_ROLES[role].label}):{' '}
        {entry ? sample(() => wildLevel({ location: loc, entry, role }).level) : '⚠ 图鉴中没有匹配的种类'}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 12 }}>
        <div className="field">
          <label>NPC 训练家身份</label>
          <select value={tier} onChange={(e) => setTier(e.target.value)}>
            {Object.entries(TRAINER_TIERS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </div>
        <div className="field">
          <label>训练家年龄</label>
          <input type="number" value={age} onChange={(e) => setAge(Number(e.target.value))} />
        </div>
      </div>
      <div className="status-pill status-pill--ok">
        NPC 队伍 {TRAINER_TIERS[tier].label} ({age}岁) @ {region.name}：首发 Lv
        {trainerMonLevel({ tier, age, slot: 0, teamSize: 6, location: loc })} → 主力 Lv
        {trainerMonLevel({ tier, age, slot: 5, teamSize: 6, location: loc })}
      </div>
    </div>
  )
}

// 第 36 版，商店测试
// 直接打开 [[SHOP]] 对应购物车，涵盖训练家道具和日用品。试购会实际更新玩家的钱包和背包。
function ShopTester() {
  const { playerProfile, setPlayerProfile, setInventory } = useGame()
  const [open, setOpen] = useState(false)
  const [lastBuy, setLastBuy] = useState(null)
  const [shopName, setShopName] = useState('阳光百货商店')
  const [shopType, setShopType] = useState('百货')
  const [shopSize, setShopSize] = useState('中型')
  return (
    <div className="panel">
      <h2 className="page-title">商店测试</h2>
      <p className="page-subtitle">
        更换店铺类型和规模，查看自动生成的库存。训练家商店出售精灵球和药品，普通商店生成 30–300 件带品牌的商品。可在窗口中询价或砍价。当前余额 ₽{playerProfile.money.toLocaleString('zh-CN')} （试购会实际扣款）。
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 8, marginBottom: 10 }}>
        <input value={shopName} onChange={(e) => setShopName(e.target.value)} placeholder="商店名称" />
        <select value={shopType} onChange={(e) => setShopType(e.target.value)}>
          {['友好商店', '杂货', '服装', '户外', '登山', '百货'].map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select value={shopSize} onChange={(e) => setShopSize(e.target.value)}>
          {['小型', '中型', '大型'].map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>
      <button className="btn btn--primary" onClick={() => setOpen(true)}>🛒 打开测试商店</button>
      {lastBuy && (
        <div className="status-pill status-pill--ok" style={{ marginTop: 12 }}>{lastBuy}</div>
      )}
      {open && (
        <ShopModal
          shop={{ name: shopName, type: shopType, size: shopSize }}
          shopName={shopName}
          money={playerProfile.money}
          onClose={() => setOpen(false)}
          onFinish={(bought, total) => {
            setOpen(false)
            if (!bought.length) return
            setPlayerProfile((prof) => ({ ...prof, money: prof.money - total }))
            setInventory((inv) => {
              const next = [...inv]
              for (const b of bought) {
                const i = next.findIndex((it) => it.id === b.id)
                if (i >= 0) next[i] = { ...next[i], qty: next[i].qty + b.qty }
                else next.push({ id: b.id, name: b.name, qty: b.qty })
              }
              return next
            })
            setLastBuy(`已购买 ${bought.map((b) => b.name + ' x' + b.qty).join(', ')} — 合计 ₽${total.toLocaleString('zh-CN')}`)
          }}
        />
      )}
    </div>
  )
}

// 第 35 版，地图测试
// 可预览九个地区、public/maps/ 图片和各地当日天气。点击“设为玩家位置”前，选择仅在本地生效。
function MapTester() {
  const { playerLocation, setPlayerLocation, storyDate } = useGame()
  const [loc, setLoc] = useState(playerLocation ?? { regionKey: 'kanto', areaKey: 'pallet' })
  const w = getWeather(storyDate, loc)
  return (
    <div className="panel">
      <h2 className="page-title">地图测试</h2>
      <p className="page-subtitle">
        浏览 9 个地区，查看地图（请先将图片放入 <code>public/maps/</code>）、今日天气（{storyDate.day}/{storyDate.month}/{storyDate.year}）和当地反派组织。
      </p>
      <RegionMap location={loc} onSetLocation={setLoc} />
      <div style={{ marginTop: 10, fontSize: 12, color: 'var(--text-mid)', display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span>{w.icon} 当前区域今日天气（季节 {calendarLabel(w.season)}): {w.label}</span>
        <span>🕵️ 当地反派组织： {REGION_VILLAINS[loc.regionKey] ?? '—'}</span>
      </div>
      <div className="btn-row" style={{ marginTop: 10 }}>
        <button className="btn" onClick={() => setPlayerLocation(loc)}>
          设为玩家位置（影响剧情和区域音乐）
        </button>
      </div>
    </div>
  )
}

// 按名称筛选，检查 Pokémon Showdown 各种类正面和背面精灵图能否加载。
function SpeciesTester() {
  const { pokedexSpecies, pokedexStatus, pokedexError } = useGame()
  const [search, setSearch] = useState('')
  const q = search.trim().toLowerCase()
  const filtered = q
    ? pokedexSpecies.filter((s) => s.name.toLowerCase().includes(q) || s.species.includes(q))
    : pokedexSpecies

  return (
    <div className="panel">
      <h2 className="page-title">宝可梦精灵图测试</h2>
      <p className="page-subtitle">
        检查 Showdown 精灵图，共有 {pokedexSpecies.length} 个种类及形态，涵盖各世代、超级进化和超极巨化。图片加载失败时会显示带首字母的圆形图标。
      </p>
      {pokedexStatus === 'loading' && (
        <div className="status-pill" style={{ display: 'block', width: 'fit-content', marginBottom: 12 }}>
          正在从 Showdown 加载完整图鉴……
        </div>
      )}
      {pokedexStatus === 'error' && (
        <div className="status-pill status-pill--error" style={{ display: 'block', width: 'fit-content', marginBottom: 12 }}>
          完整图鉴加载失败（{pokedexError}），已改用第一世代 151 种宝可梦的备用列表。
        </div>
      )}
      {pokedexStatus === 'ready' && (
        <div className="status-pill status-pill--ok" style={{ display: 'block', width: 'fit-content', marginBottom: 12 }}>
          已从 Showdown 加载 {pokedexSpecies.length} 种宝可梦。
        </div>
      )}
      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="按名称搜索（如 char、pika、dragon 等）"
        style={{ display: 'block', marginBottom: 14 }}
      />
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))',
          gap: 12,
          maxHeight: 480,
          overflowY: 'auto',
        }}
      >
        {filtered.map((s) => {
          const mon = buildWildMon(s, 10)
          return (
            <div
              key={s.species}
              style={{
                border: '1px solid var(--line)',
                borderRadius: 8,
                padding: 8,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <div style={{ display: 'flex', gap: 4 }}>
                <MonAvatar mon={mon} side="player" />
                <MonAvatar mon={mon} side="enemy" />
              </div>
              <span style={{ fontSize: 11.5, textAlign: 'center' }}>{s.name}</span>
              <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap', justifyContent: 'center' }}>
                {s.types.map((t) => (
                  <TypeBadge key={t} type={t} />
                ))}
              </div>
            </div>
          )
        })}
      </div>
      {filtered.length === 0 && <p style={{ color: 'var(--text-dim)', fontSize: 13 }}>没有匹配的宝可梦。</p>}
    </div>
  )
}

// 首领测试按级别选择种类和等级，再配置我方。首领的等级上限及体力槽数量由级别决定。
function BossTester() {
  const { setPlayerMon, setEnemyMon, pokedexSpecies, movesDb } = useGame()
  const [tierKey, setTierKey] = useState('low')
  const [bossSpeciesName, setBossSpeciesName] = useState('')
  const [bossLevel, setBossLevel] = useState(BOSS_TIERS.low.maxLevel)
  const [playerSpecies, setPlayerSpecies] = useState(null)
  const [playerLevel, setPlayerLevel] = useState(50)
  const [open, setOpen] = useState(false)
  const [lastOutcome, setLastOutcome] = useState(null)
  const [notFoundWarning, setNotFoundWarning] = useState(null)

  const tier = BOSS_TIERS[tierKey]

  function handleTierChange(key) {
    setTierKey(key)
    setBossSpeciesName('')
    setBossLevel(BOSS_TIERS[key].maxLevel)
  }

  function startBoss() {
    if (!bossSpeciesName || !playerSpecies) return
    const entry = pokedexSpecies.find((s) => s.name === bossSpeciesName)
    if (!entry) {
      setNotFoundWarning(
        `找不到“${bossSpeciesName}”，请核对名称是否与 Showdown 图鉴一致。`,
      )
      return
    }
    setNotFoundWarning(null)
    setPlayerMon(buildMonSmart(playerSpecies, playerLevel, movesDb))
    setEnemyMon(buildBossMon(entry, bossLevel, tier, movesDb))
    setLastOutcome(null)
    setOpen(true)
  }

  return (
    <div className="panel">
      <h2 className="page-title">首领测试</h2>
      <p className="page-subtitle">
        选择首领级别，再从该级别中选择传说的宝可梦或幻之宝可梦。首领拥有多条体力槽，等级上限也高于普通宝可梦。
      </p>

      <div className="field">
        <label>首领级别</label>
        <div className="btn-row">
          {Object.values(BOSS_TIERS).map((t) => (
            <button
              key={t.key}
              className="btn"
              style={tierKey === t.key ? { borderColor: 'var(--amber)', color: 'var(--amber)' } : undefined}
              onClick={() => handleTierChange(t.key)}
            >
              {t.label} (Lv≤{t.maxLevel}, {t.hpBars} 条体力槽)
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <label>选择种类 (级别 "{tier.label}")</label>
        <select value={bossSpeciesName} onChange={(e) => setBossSpeciesName(e.target.value)}>
          <option value="">— 选择种类 —</option>
          {tier.species.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <div style={{ marginTop: 8 }}>
          <label style={{ fontSize: 11.5 }}>
            首领等级： {bossLevel} （最多 {tier.maxLevel})
          </label>
          <input
            type="range"
            min="1"
            max={tier.maxLevel}
            value={bossLevel}
            onChange={(e) => setBossLevel(Number(e.target.value))}
          />
        </div>
      </div>

      <SidePicker
        label="我方宝可梦"
        species={playerSpecies}
        onChangeSpecies={setPlayerSpecies}
        level={playerLevel}
        onChangeLevel={setPlayerLevel}
        pokedexSpecies={pokedexSpecies}
      />

      {notFoundWarning && (
        <div className="status-pill status-pill--error" style={{ marginBottom: 12, display: 'block', width: 'fit-content' }}>
          {notFoundWarning}
        </div>
      )}

      <button className="btn btn--primary" onClick={startBoss} disabled={!bossSpeciesName || !playerSpecies}>
        召唤首领
      </button>

      {lastOutcome && (
        <div className="status-pill status-pill--ok" style={{ marginTop: 12 }}>
          上一场对战结果： {lastOutcome}
        </div>
      )}
      {open && (
        <BattleModal
          onClose={() => setOpen(false)}
          onBattleEnd={(outcome) => {
            setLastOutcome(outcome)
            setOpen(false)
          }}
        />
      )}
    </div>
  )
}

const TABS = [
  { id: 'text', label: '正文测试' },
  { id: 'nsfw', label: 'NSFW 测试' },
  { id: 'battle', label: '对战测试' },
  { id: 'boss', label: '首领测试' },
  { id: 'anime', label: '动画式对战测试（测试版）' },
  { id: 'ui', label: '界面测试' },
  { id: 'species', label: '宝可梦精灵图测试' },
  { id: 'music', label: '音乐测试' },
  { id: 'map', label: '地图测试' },
  { id: 'shop', label: '商店测试' },
  { id: 'level', label: '等级测试' },
  { id: 'sim', label: '🎮 模拟游玩' },
]

export default function DevPage({ onBack, onEnterGame }) {
  const [tab, setTab] = useState('text')
  const { pokedexStatus, movesDbStatus, movesDbError } = useGame()

  return (
    <div style={{ maxWidth: 900, margin: '0 auto', padding: '24px 20px' }}>
      <button className="btn" style={{ marginBottom: 16 }} onClick={onBack}>
        ← 返回
      </button>

      <div className="panel" style={{ marginBottom: 16 }}>
        <h2 className="page-title">开发者模式</h2>
        <p className="page-subtitle" style={{ marginBottom: 14 }}>
          无需重复创建角色，即可单独测试各项功能。测试沿用当前的 API 配置、预设和角色卡。
        </p>
        <div className="btn-row" style={{ marginBottom: 14 }}>
          <span className={`status-pill ${pokedexStatus === 'ready' ? 'status-pill--ok' : ''}`}>
            图鉴： {pokedexStatus === 'ready' ? '已加载' : pokedexStatus === 'loading' ? '加载中……' : pokedexStatus === 'error' ? '加载出错，已改用备用数据' : '尚未加载'}
          </span>
          <span className={`status-pill ${movesDbStatus === 'ready' ? 'status-pill--ok' : movesDbStatus === 'error' ? 'status-pill--error' : ''}`}>
            原版招式：{' '}
            {movesDbStatus === 'ready'
              ? '已加载'
              : movesDbStatus === 'loading'
                ? '加载中……'
                : movesDbStatus === 'error'
                  ? `加载出错（${movesDbError}），改用默认的属性一致招式`
                  : '尚未加载'}
          </span>
        </div>
        <div className="btn-row">
          {TABS.map((t) => (
            <button
              key={t.id}
              className="btn"
              style={tab === t.id ? { borderColor: 'var(--mint)', color: 'var(--mint)' } : undefined}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'text' && (
        <SinglePromptTester placeholder="输入任意消息，测试主 API 的正文生成效果。例如“Elira 带我在休息站附近散步”。" />
      )}
      {tab === 'nsfw' && (
        <SinglePromptTester placeholder="在这里输入自己的 NSFW 测试内容，处理流程与正文测试相同。" />
      )}
      {tab === 'battle' && <BattleTester />}
      {tab === 'boss' && <BossTester />}
      {tab === 'anime' && (
        <>
          <div className="status-pill" style={{ marginBottom: 12, background: 'rgba(232,184,74,0.12)', border: '1px solid var(--amber)', color: 'var(--amber)' }}>
            ⚠ 动画式对战仍在测试中，仅限开发者模式体验。正式游玩时使用原版回合制对战。
          </div>
          <AnimeBattleTester />
        </>
      )}
      {tab === 'ui' && <UiTester />}
      {tab === 'species' && <SpeciesTester />}
      {tab === 'music' && <MusicTester />}
      {tab === 'map' && <MapTester />}
      {tab === 'shop' && <ShopTester />}
      {tab === 'level' && <LevelTester />}
      {tab === 'sim' && <SimulationTester onEnterGame={onEnterGame} />}
    </div>
  )
}
