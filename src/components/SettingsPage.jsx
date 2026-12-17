import React, { useEffect, useState } from 'react'
import { useGame } from '../context/GameContext.jsx'
import ApiSetup from './ApiSetup.jsx'
import OutcomeApiSection from './OutcomeApiSection.jsx'
import { testConnection } from '../services/aiClient.js'
import { importMainPreset } from '../utils/presetImport.js'
import MusicWidget from './MusicWidget.jsx'
import MemoryApiSection from './MemoryApiSection.jsx'
import DirectorSection from './DirectorSection.jsx'
import WikiSection from './WikiSection.jsx'
import StateApiSection from './StateApiSection.jsx'
import WorldbookSection from './WorldbookSection.jsx'
import PokemonToggle from './PokemonToggle.jsx'
import { isLlmDebugEnabled, setLlmDebugEnabled, subscribeLlmDebug } from '../services/llmDebug.js'
import { translateUiText } from '../i18n/uiLanguage.js'

const PRESET_PAGE_SIZE = 8

function MainPresetManager({ mainPreset, setMainPreset, onPresetPrefill }) {
  const { uiLanguage } = useGame()
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [expanded, setExpanded] = useState(() => new Set())
  const [importError, setImportError] = useState(null)
  const [importing, setImporting] = useState(false)

  async function handleFile(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setImportError(null)
    setImporting(true)
    try {
      const preset = await importMainPreset(file)
      setMainPreset(preset)
      if (preset.meta?.assistantPrefill) {
        onPresetPrefill(preset.meta.assistantPrefill)
      }
      setPage(0)
      setSearch('')
    } catch (err) {
      setImportError(err.message)
    } finally {
      setImporting(false)
    }
  }

  function toggleBlock(identifier) {
    setMainPreset({
      ...mainPreset,
      blocks: mainPreset.blocks.map((b) => (b.identifier === identifier ? { ...b, enabled: !b.enabled } : b)),
    })
  }

  function toggleExpanded(identifier) {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(identifier)) next.delete(identifier)
      else next.add(identifier)
      return next
    })
  }

  if (!mainPreset) {
    return (
      <div className="panel">
        <h2 className="page-title">正文预设（JSON）</h2>
        <p className="page-subtitle">
          导入 SillyTavern 导出的“聊天补全预设”（Chat Completion Preset，.json），将它用作主 API 的系统提示词，替换应用默认指令。辅助 API（战败或逃跑分支）仍使用下方的纯文本文风预设。
        </p>
        <label className="btn" style={{ display: 'inline-block', cursor: 'pointer' }}>
          {importing ? '正在加载……' : '导入正文预设（.json）'}
          <input type="file" accept=".json" onChange={handleFile} style={{ display: 'none' }} />
        </label>
        {importError && (
          <div className="status-pill status-pill--error" style={{ marginTop: 10 }}>
            {importError}
          </div>
        )}
        <p style={{ fontSize: 11.5, color: 'var(--text-dim)', marginTop: 14 }}>
          目前引擎只处理以下宏： <code>{'{{setvar}}'}</code>/<code>{'{{getvar}}'}</code>/
          <code>{'{{trim}}'}</code> 。预设中的其他 STscript 指令（如 if、random、pick）会保留原文，部分段落的行为可能与 SillyTavern 中不同。
        </p>
      </div>
    )
  }

  const q = search.trim().toLowerCase()
  const filtered = mainPreset.blocks
    .map((block, i) => ({ block, i }))
    .filter(({ block }) => {
      if (!q) return true
      return block.name.toLowerCase().includes(q) || block.content.toLowerCase().includes(q)
    })
  const totalPages = Math.max(1, Math.ceil(filtered.length / PRESET_PAGE_SIZE))
  const safePage = Math.min(page, totalPages - 1)
  const pageItems = filtered.slice(safePage * PRESET_PAGE_SIZE, safePage * PRESET_PAGE_SIZE + PRESET_PAGE_SIZE)
  const enabledCount = mainPreset.blocks.filter((b) => b.enabled).length

  return (
    <div className="panel">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h2 className="page-title">正文预设（JSON）</h2>
          <p className="page-subtitle" style={{ marginBottom: 4 }}>
            {mainPreset.fileName} — {enabledCount}/{mainPreset.blocks.length} 个区块已启用
            {mainPreset.meta?.promptOrderCharacterId != null ? ` · SillyTavern 排序 ${mainPreset.meta.promptOrderCharacterId}` : ''}
          </p>
          {mainPreset.meta?.promptOrderCharacterId == null && (
            <div className="status-pill status-pill--error" style={{ marginTop: 8, display: 'inline-block' }}>
              {translateUiText('此预设是由旧版导入引擎载入的。请重新导入一次 JSON，以正确应用 SillyTavern 的 Prompt Manager / prompt_order。', uiLanguage)}
            </div>
          )}
        </div>
        <button className="btn" onClick={() => setMainPreset(null)}>
          移除预设
        </button>
      </div>

      <input
        value={search}
        onChange={(e) => {
          setSearch(e.target.value)
          setPage(0)
        }}
        placeholder="按名称或区块内容搜索……"
        style={{ margin: '10px 0' }}
      />

      {pageItems.map(({ block }) => {
        const isOpen = expanded.has(block.identifier)
        return (
          <div
            key={block.identifier}
            style={{
              border: '1px solid var(--line)',
              borderRadius: 8,
              padding: '8px 10px',
              marginTop: 6,
              opacity: block.enabled ? 1 : 0.5,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div style={{ flex: 1 }}>
                <PokemonToggle
                  compact
                  checked={block.enabled}
                  onChange={() => toggleBlock(block.identifier)}
                  label={<span translate="no" data-ui-no-translate="true">{block.name}</span>}
                />
              </div>
              {block.marker && <span className="status-pill">标记</span>}
              {!block.marker && (
                <button className="btn" style={{ padding: '3px 8px', fontSize: 11 }} onClick={() => toggleExpanded(block.identifier)}>
                  {translateUiText(isOpen ? '隐藏' : '查看', uiLanguage)}
                </button>
              )}
            </div>
            {isOpen && !block.marker && (
              <pre
                style={{
                  marginTop: 8,
                  fontSize: 11,
                  color: 'var(--text-mid)',
                  whiteSpace: 'pre-wrap',
                  maxHeight: 200,
                  overflowY: 'auto',
                  fontFamily: 'var(--font-mono)',
                }}
              >
                {block.content || '（空）'}
              </pre>
            )}
          </div>
        )
      })}

      {filtered.length > PRESET_PAGE_SIZE && (
        <div className="btn-row" style={{ marginTop: 10, justifyContent: 'center' }}>
          <button className="btn" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>
            {translateUiText('← 上一页', uiLanguage)}
          </button>
          <span style={{ fontSize: 12, color: 'var(--text-dim)' }}>
            {translateUiText(`页码 ${safePage + 1} / ${totalPages}`, uiLanguage)}
          </span>
          <button className="btn" disabled={safePage >= totalPages - 1} onClick={() => setPage(safePage + 1)}>
            {translateUiText('下一页 →', uiLanguage)}
          </button>
        </div>
      )}

      <label className="btn" style={{ display: 'inline-block', cursor: 'pointer', marginTop: 12 }}>
        {translateUiText('载入其他预设（替换当前预设）', uiLanguage)}
        <input type="file" accept=".json" onChange={handleFile} style={{ display: 'none' }} />
      </label>

      {mainPreset.regexScripts?.length > 0 && (
        <RegexScriptsManager mainPreset={mainPreset} setMainPreset={setMainPreset} uiLanguage={uiLanguage} />
      )}
    </div>
  )
}

function RegexScriptsManager({ mainPreset, setMainPreset, uiLanguage }) {
  function toggle(id) {
    setMainPreset({
      ...mainPreset,
      regexScripts: mainPreset.regexScripts.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)),
    })
  }

  return (
    <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
      <label>
        {translateUiText(`正则脚本预设：提示词和显示内容（${mainPreset.regexScripts.filter((s) => s.enabled).length}/${mainPreset.regexScripts.length} 已启用）`, uiLanguage)}
      </label>
      <p style={{ fontSize: 11.5, color: 'var(--text-dim)', margin: '4px 0 10px' }}>
        应用遵循 SillyTavern 的 placement、promptOnly、markdownOnly 和深度上下限设置。清理历史记录的正则表达式不会再误用于新正文。“HTML”脚本仍默认关闭，剧情界面只安全显示文本，不执行预设中的 HTML 或 CSS。
      </p>
      <div style={{ maxHeight: 320, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
        {mainPreset.regexScripts.map((s) => (
          <div
            key={s.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 12.5,
              padding: '6px 8px',
              border: '1px solid var(--line)',
              borderRadius: 6,
              opacity: s.enabled ? 1 : 0.55,
            }}
          >
            <div style={{ flex: 1 }}>
              <PokemonToggle compact checked={s.enabled} onChange={() => toggle(s.id)} label={<span translate="no" data-ui-no-translate="true">{s.scriptName}</span>} />
            </div>
            {s.isDecorative && <span className="status-pill">HTML</span>}
            {s.promptOnly && <span className="status-pill">提示词</span>}
            {s.markdownOnly && <span className="status-pill">{translateUiText('显示', uiLanguage)}</span>}
            {(s.minDepth !== null || s.maxDepth !== null) && (
              <span className="status-pill">D{s.minDepth ?? 0}–{s.maxDepth ?? '∞'}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

function CheckAllApis({ apiConfig, outcomeApiConfig, animeApiConfig }) {
  const [results, setResults] = useState(null)
  const [checking, setChecking] = useState(false)

  async function handleCheckAll() {
    setChecking(true)
    const targets = [
      { label: '主 API', config: apiConfig },
      { label: '辅助 API 1 — 逃跑路线', config: outcomeApiConfig.escaped },
      { label: '辅助 API 2 — 失败路线', config: outcomeApiConfig.lose },
      { label: '文风润色 API', config: animeApiConfig },
    ].filter((t) => t.config && t.config.baseUrl)

    const out = []
    for (const t of targets) {
      try {
        await testConnection(t.config)
        out.push({ label: t.label, ok: true, msg: '连接成功' })
      } catch (err) {
        out.push({ label: t.label, ok: false, msg: err.message })
      }
    }
    setResults(out)
    setChecking(false)
  }

  return (
    <div className="panel">
      <h2 className="page-title">检查全部 API</h2>
      <p className="page-subtitle">一次点击测试所有已配置 API（主 API + 已设置的辅助 API）。</p>
      <button className="btn btn--primary" onClick={handleCheckAll} disabled={checking}>
        {checking ? '正在检查……' : '检查全部 API'}
      </button>
      {results && (
        <div style={{ marginTop: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {results.map((r) => (
            <div key={r.label} className={`status-pill ${r.ok ? 'status-pill--ok' : 'status-pill--error'}`}>
              {r.label}: {r.msg}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function SettingsPage({ onBack }) {
  const [llmDebugEnabled, setLlmDebugEnabledState] = useState(() => isLlmDebugEnabled())
  useEffect(() => subscribeLlmDebug(() => setLlmDebugEnabledState(isLlmDebugEnabled())), [])

  const {
    apiConfig,
    stylePreset,
    setStylePreset,
    mainPreset,
    setMainPreset,
    assistantPrefill,
    updateAssistantPrefill,
    outcomeApiConfig,
    animeApiConfig,
    setAnimeApiConfig,
    setOutcomeApiConfig,
    memoryApiConfig,
    setMemoryApiConfig,
    chatPreferences,
    setChatPreferences,
    uiLanguage,
    moveNameMode,
    setMoveNameMode,
    moveNameTranslationStatus,
    moveNameTranslationError,
  } = useGame()

  return (
    <div style={{ maxWidth: 760, margin: '0 auto', padding: '24px 20px' }}>
      <button className="btn" style={{ marginBottom: 16 }} onClick={onBack}>
        ← 返回
      </button>

      <div className="panel" style={{ marginBottom: 16 }}>
        <h2 className="page-title">聊天与键盘</h2>
        <p className="page-subtitle">
          调整故事窗口的滚动方式与 Enter 键行为。这些设置属于当前设备，载入其他存档时不会改变。
        </p>
        <div style={{ display: 'grid', gap: 12 }}>
          <PokemonToggle
            checked={chatPreferences?.autoScroll !== false}
            onChange={(checked) => setChatPreferences((cur) => ({ ...cur, autoScroll: checked }))}
            label="当你正在阅读聊天底部时自动跟随到底部"
          />
          <div>
            <label style={{ display: 'block', marginBottom: 6 }}>输入框中的 Enter 键</label>
            <select
              value={chatPreferences?.enterBehavior === 'newline' ? 'newline' : 'send'}
              onChange={(e) => setChatPreferences((cur) => ({ ...cur, enterBehavior: e.target.value }))}
              style={{ width: '100%' }}
            >
              <option value="send">Enter = 发送 · Shift+Enter = 换行</option>
              <option value="newline">Enter = 换行 · Ctrl/⌘+Enter = 发送</option>
            </select>
            <p style={{ fontSize: 11.5, color: 'var(--text-dim)', margin: '6px 0 0' }}>
              换行模式更适合手机：输入完成后点击“发送”。电脑上仍可使用 Ctrl/⌘+Enter 快速发送。
            </p>
          </div>
          <div>
            <label style={{ display: 'block', marginBottom: 6 }}>{translateUiText('屏幕布局', uiLanguage)}</label>
            <select
              value={chatPreferences?.layoutMode === 'wide' ? 'wide' : 'standard'}
              onChange={(event) => setChatPreferences((cur) => ({ ...cur, layoutMode: event.target.value }))}
              style={{ width: '100%' }}
            >
              <option value="standard">{translateUiText('标准 · 紧凑故事栏', uiLanguage)}</option>
              <option value="wide">{translateUiText('宽屏 / 超宽屏 · 扩展故事栏', uiLanguage)}</option>
            </select>
            <p style={{ fontSize: 11.5, color: 'var(--text-dim)', margin: '6px 0 0' }}>
              {translateUiText('宽屏模式会把左右 HUD 与故事栏集中到屏幕中央的大区域，并扩大正文宽度，减少 21:9 / 32:9 屏幕上的大片空白。', uiLanguage)}
            </p>
          </div>
        </div>
      </div>

      <div className="panel" style={{ marginBottom: 16 }}>
        <h2 className="page-title">{translateUiText('宝可梦招式名称', uiLanguage)}</h2>
        <p className="page-subtitle">
          {translateUiText('仅改变显示名称。战斗与存档中的招式数据始终保留标准英文名称，避免影响机制与兼容性。', uiLanguage)}
        </p>
        <label style={{ display: 'block', marginBottom: 6 }}>{translateUiText('招式名称显示方式', uiLanguage)}</label>
        <select
          value={moveNameMode === 'en' ? 'en' : 'ui'}
          onChange={(event) => setMoveNameMode(event.target.value)}
          style={{ width: '100%' }}
        >
          <option value="ui">{translateUiText('跟随界面语言', uiLanguage)}</option>
          <option value="en">{translateUiText('始终保留英文招式名', uiLanguage)}</option>
        </select>
        <p style={{ fontSize: 11.5, color: 'var(--text-dim)', margin: '7px 0 0' }}>
          {translateUiText('选择“跟随界面语言”时，招式优先显示目录中的简体中文名，缺少译名时保留英文。', uiLanguage)}
        </p>
        {uiLanguage === 'zh' && moveNameMode !== 'en' && moveNameTranslationStatus === 'loading' && (
          <div className="status-pill" style={{ marginTop: 8 }}>{translateUiText('正在加载中文招式名称…', uiLanguage)}</div>
        )}
        {uiLanguage === 'zh' && moveNameMode !== 'en' && moveNameTranslationStatus === 'error' && (
          <div className="status-pill status-pill--error" style={{ marginTop: 8 }} title={moveNameTranslationError || ''}>
            {translateUiText('无法加载中文招式名称——暂时保留英文。', uiLanguage)}
          </div>
        )}
      </div>


      <div className="panel" style={{ marginBottom: 16 }}>
        <h2 className="page-title">开发者 · 模型调试</h2>
        <p className="page-subtitle">
          适合排查难以复现的问题。启用后，状态栏会出现 🐞 按钮，可查看大模型请求数据、原始响应、模型与接口、耗时、重试和错误。日志不会记录 API 密钥。
        </p>
        <PokemonToggle
          checked={llmDebugEnabled}
          onChange={(checked) => setLlmDebugEnabled(checked)}
          label="启用 LLM 调试窗口"
        />
        <p style={{ fontSize: 11.5, color: 'var(--text-dim)', margin: '7px 0 0' }}>
          日志仅用于当前调试会话，并会自动限制请求数量以避免占用过多内存。关闭调试会清除当前日志。
        </p>
      </div>

      <ApiSetup />

      <div className="panel" style={{ marginTop: 16 }}>
        <OutcomeApiSection outcomeApiConfig={outcomeApiConfig} setOutcomeApiConfig={setOutcomeApiConfig} animeApiConfig={animeApiConfig} setAnimeApiConfig={setAnimeApiConfig} />
      </div>

      {/* 第 29 版，长期记忆 */}
      <div className="panel" style={{ marginTop: 16 }}>
        <MemoryApiSection memoryApiConfig={memoryApiConfig} setMemoryApiConfig={setMemoryApiConfig} />
      </div>

      {/* 第 41 版，世界书 */}
      <div className="panel" style={{ marginTop: 16 }}>
        <WorldbookSection />
      </div>

      {/* 第 31 版，情境导演 */}
      <div className="panel" style={{ marginTop: 16 }}>
        <DirectorSection />
      </div>

      {/* 第 36 版，状态更新 API */}
      <div className="panel" style={{ marginTop: 16 }}>
        <StateApiSection />
      </div>

      {/* 第 33 版，Bulbapedia 原作资料 */}
      <div className="panel" style={{ marginTop: 16 }}>
        <WikiSection />
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <label>预设 / 文风指令（用于辅助 API，以及尚未载入 JSON 预设时的主 API）</label>
        <textarea
          value={stylePreset}
          onChange={(e) => setStylePreset(e.target.value)}
          placeholder="留空 = 使用系统默认指令。"
          style={{ minHeight: 90, marginTop: 8 }}
        />
      </div>

      <div className="panel" style={{ marginTop: 16 }}>
        <label>回答前缀（Assistant Prefill）</label>
        <p style={{ fontSize: 12, color: 'var(--text-dim)', margin: '4px 0 8px' }}>
          这段文字会作为 AI 回复的开头发送，模型将从此处续写，可减少模型一开始就拒答的情况。导入预设时会自动读取字段 <code>assistant_prefill</code>，之后仍可手动修改。实际效果取决于服务商，部分模型无法正确处理此功能。
        </p>
        <textarea
          value={assistantPrefill}
          onChange={(e) => updateAssistantPrefill(e.target.value)}
          placeholder="留空表示不使用回答前缀。"
          style={{ minHeight: 70 }}
        />
      </div>

      <div style={{ marginTop: 16 }}>
        <MainPresetManager mainPreset={mainPreset} setMainPreset={setMainPreset} onPresetPrefill={updateAssistantPrefill} />
      </div>

      <div style={{ marginTop: 16 }}>
        <CheckAllApis apiConfig={apiConfig} outcomeApiConfig={outcomeApiConfig} animeApiConfig={animeApiConfig} />
      </div>

      {/* 第 28 版，背景音乐 */}
      <div className="panel" style={{ marginTop: 16 }}>
        <h2 className="page-title">背景音乐</h2>
        <p style={{ fontSize: 13, color: 'var(--text-mid)', lineHeight: 1.6 }}>
          应用会根据场景自动播放音乐。请将 <b>.mp3</b> （或 .ogg）文件放入目录{' '}
          <code>public/music/</code> ，并按下列名称命名。文件缺失时会自动选择更通用的曲目，不会报错。详细说明见{' '}
          <code>public/music/README.txt</code>.
        </p>
        <ul style={{ fontSize: 12.5, color: 'var(--text-mid)', lineHeight: 1.7, paddingLeft: 18 }}>
          <li><code>title.mp3</code> — 开场界面 · <code>exploration.mp3</code> — 通用探索音乐（最终备用曲目）</li>
          <li><code>region-kanto.mp3</code> … <code>region-paldea.mp3</code> — 每个地区独立主题（9 个地区）</li>
          <li><code>area-town / area-city / area-forest / area-cave / area-sea / area-volcano / area-ice / area-tower / area-victory-road / area-endgame</code> — 根据地点氛围覆盖（洞穴、森林、海洋等）</li>
          <li><code>battle.mp3</code> — 通用战斗音乐 · <code>battle-wild</code> / <code>battle-boss</code> / <code>battle-legendary</code> / <code>battle-legendary-high</code> — 根据对手规模/气势选择</li>
          <li><code>victory.mp3</code> / <code>defeat.mp3</code> — 胜利或失败时播放一次的短曲 · <code>shop.mp3</code> — 商店内音乐</li>
        </ul>
        <MusicWidget />
        <p style={{ fontSize: 11.5, color: 'var(--text-dim)', marginTop: 8 }}>
          浏览器会在首次点击前阻止自动播放。进入页面后，点击任意位置即可播放音乐。宝可梦原版音乐受版权保护，如需内部使用，请自行准备音乐文件。公开发布时可使用授权允许的同人音乐或免版税音乐。
        </p>
      </div>
    </div>
  )
}
