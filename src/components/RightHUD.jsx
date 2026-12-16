import { calendarLabel } from '../i18n/calendar.js'
import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import SaveModal from './SaveModal.jsx'
import { useGame } from '../context/GameContext.jsx'
import { getArea, getRegion } from '../data/regions.js'
import RegionMap from './RegionMap.jsx'
import MusicWidget from './MusicWidget.jsx'
import NotebookModal from './NotebookModal.jsx'
import { getWeather } from '../data/weather.js'
import PokedexModal from './PokedexModal.jsx'
import { pokedexProgress } from '../data/pokedexProgress.js'
import WorldProgressModal from './WorldProgressModal.jsx'
import PokemonLifeModal from './PokemonLifeModal.jsx'
import TradeModal from './TradeModal.jsx'
import { modeAllowsTrading } from '../data/gameModes.js'
import StoryTagsModal from './StoryTagsModal.jsx'
import LlmDebugModal from './LlmDebugModal.jsx'
import { isLlmDebugEnabled, subscribeLlmDebug } from '../services/llmDebug.js'
import { translateUiText } from '../i18n/uiLanguage.js'

// 第 26 版，右侧状态栏
// 顶部小地图可打开标出当前位置的完整地图，下方提供设置和返回主界面等操作。

export default function RightHUD({ onOpenSettings, onHome, mobile = false }) {
  const [saveOpen, setSaveOpen] = useState(false)
  // 第 132 版，从当前上下文安全读取 uiLanguage，防止旧版本因变量未定义而在挂载前崩溃。
  const game = useGame()
  const { adminMode, playerLocation, setPlayerLocation, storyDate, pokedexRecords, pokedexSpecies, worldProgress, pokemonLife, storyTone } = game
  const hudLanguage = game?.uiLanguage || 'zh'
  const [mapOpen, setMapOpen] = useState(false)
  const [notebookOpen, setNotebookOpen] = useState(false)
  const [pokedexOpen, setPokedexOpen] = useState(false)
  const [progressOpen, setProgressOpen] = useState(false)
  const [lifeOpen, setLifeOpen] = useState(false)
  const [tradeOpen, setTradeOpen] = useState(false)
  const [storyTagsOpen, setStoryTagsOpen] = useState(false)
  const [llmDebugOpen, setLlmDebugOpen] = useState(false)
  const [llmDebugEnabled, setLlmDebugEnabledState] = useState(() => isLlmDebugEnabled())
  useEffect(() => subscribeLlmDebug(() => setLlmDebugEnabledState(isLlmDebugEnabled())), [])

  const region = playerLocation ? getRegion(playerLocation.regionKey) : null
  const area = playerLocation ? getArea(playerLocation.regionKey, playerLocation.areaKey) : null
  const areaIndex = region && area ? region.areas.findIndex((a) => a.key === area.key) : -1
  const dexProgress = pokedexProgress(pokedexRecords, pokedexSpecies)

  return (
    <>
    <aside className="tv-rail tv-right"
      style={{
        // 第 53 版，移动端面板横向铺满并采用自然高度，取消固定定位和全屏高度限制。
        width: mobile ? '100%' : 200,
        flexShrink: 0,
        borderLeft: mobile ? 'none' : '1px solid var(--line)',
        borderBottom: mobile ? '1px solid var(--line)' : undefined,
        background: 'var(--bg-panel)',
        padding: '14px 14px 18px',
        position: mobile ? 'static' : 'sticky',
        top: 0,
        alignSelf: 'flex-start',
        height: mobile ? 'auto' : '100vh',
        overflowY: 'auto',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      {/* 点击右上角小地图查看完整地图。 */}
      <button className="tv-map"
        onClick={() => setMapOpen(true)}
        title="点击打开完整地图"
        style={{
          border: '1px solid var(--line)',
          borderRadius: 10,
          background: 'var(--bg-deep)',
          padding: 10,
          cursor: 'pointer',
          textAlign: 'left',
          color: 'var(--text-hi)',
        }}
      >
        <div style={{ fontSize: 10, letterSpacing: '0.1em', fontWeight: 700, color: 'var(--amber)', marginBottom: 6 }}>
          🗺 地图
        </div>
        {area ? (
          <>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--mint)' }}>{area.name}</div>
            <div style={{ fontSize: 10, color: 'var(--text-dim)', marginBottom: 8 }}>
              {region.name} （第 {region.gen} 世代） · 野生 Lv{area.level[0]}-{area.level[1]}
            </div>
            {/* 每个区域用一个点表示，当前区域高亮显示。 */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 3, flexWrap: 'wrap' }}>
              {region.areas.map((a, i) => (
                <React.Fragment key={a.key}>
                  {i > 0 && <span style={{ width: 6, height: 1, background: 'var(--line)' }} />}
                  <span
                    title={a.name}
                    style={{
                      width: i === areaIndex ? 9 : 6,
                      height: i === areaIndex ? 9 : 6,
                      borderRadius: '50%',
                      background: i === areaIndex ? 'var(--mint)' : i < areaIndex ? 'var(--text-mid)' : 'var(--line)',
                      boxShadow: i === areaIndex ? '0 0 6px var(--mint)' : 'none',
                    }}
                  />
                </React.Fragment>
              ))}
            </div>
          </>
        ) : (
          <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>位置尚未确定——点击可在地图上选择。</div>
        )}
      </button>

      {/* 第 28 版，背景音乐控件 */}
      <MusicWidget compact />

      {/* 第 32 版，剧情日期和时间 */}
      <div style={{ fontSize: 10.5, color: 'var(--text-mid)', fontFamily: 'var(--font-mono)', textAlign: 'center', border: '1px solid var(--line)', borderRadius: 8, padding: '5px 8px' }}>
        📅 {translateUiText(`时段 ${calendarLabel(storyDate.part)} · ${storyDate.day}/${storyDate.month}/${storyDate.year}`, hudLanguage)}
        <div style={{ marginTop: 3, color: 'var(--text-dim)' }} title={translateUiText(getWeather(storyDate, playerLocation).label, hudLanguage)}>
          {getWeather(storyDate, playerLocation).icon} {translateUiText(`季节 ${calendarLabel(getWeather(storyDate, playerLocation).season)} · ${getWeather(storyDate, playerLocation).label.split(',')[0].split(' — ')[0]}`, hudLanguage)}
        </div>
      </div>

      <button
        className="btn"
        style={{ width: '100%', borderColor: storyTone.genres?.length ? '#9a7bd4' : 'var(--line)' }}
        onClick={() => setStoryTagsOpen(true)}
        title="更改后续叙事使用的风格标签"
      >
        🎭 故事标签 · {storyTone.genres?.length ?? 0}
      </button>

      {/* 第 30 版，剧情笔记包含摘要、NPC 和事实记录。 */}
      <button className="btn" style={{ width: '100%' }} onClick={() => setNotebookOpen(true)}>
        📓 剧情笔记
      </button>

      <button className="btn" style={{ width: '100%' }} onClick={() => setPokedexOpen(true)}>
        📘 图鉴 · 已见 {dexProgress.seen} / 捕获 {dexProgress.caught}
      </button>

      <button className="btn" style={{ width: '100%' }} onClick={() => setProgressOpen(true)}>
        🏅 日志 · {worldProgress.badges.length} 徽章 / {worldProgress.quests.filter((q) => q.status === 'active').length} 任务
      </button>

      <button className="btn" style={{ width: '100%' }} onClick={() => setLifeOpen(true)}>
        ⛺ 生活 · {pokemonLife.eggs.length} 蛋
      </button>

      {modeAllowsTrading(storyTone, adminMode) && <button className="btn" style={{ width: '100%', borderColor: 'var(--amber)' }} onClick={() => setTradeOpen(true)}>
        {adminMode && !modeAllowsTrading(storyTone) ? '⇄ 交换（管理员测试）' : '⇄ 交换（现实模式）'}
      </button>}

      <div style={{ flex: 1 }} />

      {/* 系统按钮 */}
      {llmDebugEnabled && <button className="btn" style={{ width: '100%', borderColor: '#c66cff' }} onClick={() => setLlmDebugOpen(true)} title="查看本次调试会话中的大模型请求和响应">
        🐞 LLM 调试
      </button>}
      <button className="btn" style={{ width: '100%' }} onClick={onOpenSettings}>
        ⚙ 设置
      </button>
      {/* 第 69 版，存档和读档 */}
      <button className="btn" style={{ width: '100%', marginBottom: 8 }} onClick={() => setSaveOpen(true)}>
        💾 保存 / 读取游戏
      </button>

      <button className="btn" style={{ width: '100%' }} onClick={onHome}>
        ⌂ 主界面
      </button>
    </aside>

    {/* 将弹窗挂载到 document.body，脱离固定状态栏的层叠上下文，防止正文和行动选项遮挡。 */}
    {typeof document !== 'undefined' && createPortal(<>
      {saveOpen && <SaveModal onClose={() => setSaveOpen(false)} />}
      {notebookOpen && <NotebookModal onClose={() => setNotebookOpen(false)} />}
      {pokedexOpen && <PokedexModal onClose={() => setPokedexOpen(false)} />}
      {progressOpen && <WorldProgressModal onClose={() => setProgressOpen(false)} />}
      {lifeOpen && <PokemonLifeModal onClose={() => setLifeOpen(false)} />}
      {tradeOpen && <TradeModal onClose={() => setTradeOpen(false)} />}
      {storyTagsOpen && <StoryTagsModal onClose={() => setStoryTagsOpen(false)} />}
      {llmDebugOpen && <LlmDebugModal onClose={() => setLlmDebugOpen(false)} />}

      {/* 完整地图弹窗 */}
      {mapOpen && (
        <div
          onClick={() => setMapOpen(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 80, padding: 16,
            display: 'grid', placeItems: 'center',
            background: 'radial-gradient(circle at 50% 15%, rgba(120,200,170,.13), transparent 40%), rgba(2,7,11,.80)',
            backdropFilter: 'blur(8px)',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="panel"
            style={{
              width: 'min(1120px, 97vw)', maxHeight: '94vh', overflowY: 'auto',
              padding: 0, borderRadius: 16, boxShadow: '0 30px 100px rgba(0,0,0,.55)',
            }}
          >
            <div
              style={{
                position: 'sticky', top: 0, zIndex: 3,
                display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12,
                padding: '14px 16px', borderBottom: '1px solid var(--line)',
                background: 'color-mix(in srgb, var(--bg-panel) 92%, transparent)', backdropFilter: 'blur(10px)',
              }}
            >
              <div>
                <div style={{ fontSize: 9.5, color: 'var(--amber)', fontWeight: 800, letterSpacing: '.14em' }}>世界导航</div>
                <span className="page-title" style={{ margin: '2px 0 0', display: 'block' }}>地区地图</span>
              </div>
              <button className="btn" style={{ padding: '7px 12px' }} onClick={() => setMapOpen(false)}>
                ✕ 关闭
              </button>
            </div>
            <div style={{ padding: 16 }}>
              <RegionMap location={playerLocation} onSetLocation={setPlayerLocation} fixedRegion />
            </div>
          </div>
        </div>
      )}
    </>, document.body)}
    </>
  )
}
