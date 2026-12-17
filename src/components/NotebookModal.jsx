import React, { useEffect, useState } from 'react'
import {
  getNotebook, removeNpc, removeFact, subscribeNotebook, formatNpcLine,
} from '../utils/storyNotebook.js'
import {
  getSummary, setSummaryText, clearSummary, subscribeSummary, isSummaryUpdating,
  forceUpdateSummary,
} from '../utils/storySummary.js'
import { useGame } from '../context/GameContext.jsx'
import { getMemoryCount, subscribeMemory, listMemories } from '../utils/storyMemory.js'
import { getArchiveSnapshot } from '../utils/storyArchive.js'

// 第 30 版，剧情笔记
// 支持手动纠正剧情摘要、管理 NPC 档案和关键词事实，并可逐项删除错误记录。

export default function NotebookModal({ onClose }) {
  const { apiConfig, messages, memoryApiConfig, trainerId } = useGame()
  const [tab, setTab] = useState('summary') // 'summary' | 'npc' | 'fact' | 'archive' | 'vector'
  const embCfg = memoryApiConfig?.embedding
  const vectorOn = Boolean(embCfg?.baseUrl && embCfg?.model)
  const [sumError, setSumError] = useState(null)
  const [nb, setNb] = useState(() => getNotebook())
  const [sum, setSum] = useState(() => getSummary())
  const [memCount, setMemCount] = useState(() => getMemoryCount())
  const [archive, setArchive] = useState({ count: 0, entries: [] })
  const [draft, setDraft] = useState(sum.text)
  const [updating, setUpdating] = useState(() => isSummaryUpdating())

  useEffect(() => {
    getArchiveSnapshot(200, trainerId).then(setArchive).catch(() => {})
    const u1 = subscribeNotebook(() => setNb(getNotebook()))
    const u2 = subscribeSummary(() => {
      const s = getSummary()
      setSum(s)
      setDraft((d) => (d === '' || d === sum.text ? s.text : d))
      setUpdating(isSummaryUpdating())
    })
    const u3 = subscribeMemory(() => setMemCount(getMemoryCount()))
    return () => { u1(); u2(); u3() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const tabBtn = (key, label) => (
    <button
      className="btn"
      onClick={() => setTab(key)}
      style={tab === key ? { borderColor: 'var(--amber)', color: 'var(--amber)' } : undefined}
    >
      {label}
    </button>
  )

  return (
    <div
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 80, padding: 20 }}
    >
      <div onClick={(e) => e.stopPropagation()} className="panel" style={{ width: 'min(640px, 96vw)', maxHeight: '88vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <span className="page-title" style={{ margin: 0 }}>📓 剧情笔记</span>
          <button className="btn" style={{ padding: '4px 10px' }} onClick={onClose}>关闭</button>
        </div>
        <div style={{ fontSize: 11, color: 'var(--text-dim)', marginBottom: 10 }}>
          4 层记忆：精确编年史 [{archive.count} 回合，不自动删除] · 向量 [{vectorOn ? `已启用 · ${memCount} 条` : '可选'}] · 摘要 · 关键词笔记（{nb.npcs.length} 个 NPC、 {nb.facts.length} 条事实）
        </div>
        <div className="btn-row" style={{ gap: 8, marginBottom: 12 }}>
          {tabBtn('summary', '摘要')}
          {tabBtn('npc', `NPC (${nb.npcs.length})`)}
          {tabBtn('fact', `事实 (${nb.facts.length})`)}
          {tabBtn('archive', `编年史 (${archive.count})`)}
          {tabBtn('vector', `向量 (${memCount})`)}
        </div>

        {tab === 'summary' && (
          <div>
            <p style={{ fontSize: 11.5, color: 'var(--text-dim)', margin: '0 0 8px' }}>
              使用主 API（API 设置），每约 12 条消息自动更新{updating ? ' — 正在更新……' : ''}。也可点击“立即摘要”提前生成。你可以手动编辑摘要，系统会始终将它插在提示词开头，保持剧情连贯。
            </p>
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="暂无摘要——故事足够长时会自动生成（也可以自行填写）。"
              style={{ width: '100%', minHeight: 180, fontSize: 12.5 }}
            />
            {sumError && (
              <div className="status-pill status-pill--error" style={{ marginTop: 6 }}>{sumError}</div>
            )}
            <div className="btn-row" style={{ gap: 8, marginTop: 8 }}>
              <button className="btn btn--primary" onClick={() => setSummaryText(draft)} disabled={draft === sum.text}>
                保存摘要
              </button>
              <button
                className="btn"
                disabled={updating || messages.length === 0}
                onClick={() => {
                  // 第 47 版，调用主 API 立即生成摘要，不受约 12 条消息的阈值限制。
                  setSumError(null)
                  forceUpdateSummary(apiConfig, messages)
                    .then((t) => { if (t !== null && t !== undefined) setDraft(t) })
                    .catch((e) => setSumError(e.message))
                }}
              >
                {updating ? '⟳ 正在摘要……' : '⟳ 立即摘要'}
              </button>
              <button
                className="btn"
                onClick={() => {
                  if (window.confirm('删除摘要？（之后的新消息会再次自动生成。）')) {
                    clearSummary()
                    setDraft('')
                  }
                }}
              >
                删除
              </button>
            </div>
          </div>
        )}

        {tab === 'npc' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {nb.npcs.length === 0 && (
              <p style={{ fontSize: 12, color: 'var(--text-dim)' }}>
                暂无 NPC——当正文出现有名字的角色时，系统会自动记录 NPC。
              </p>
            )}
            {nb.npcs.map((n) => (
              <div key={n.name} style={{ border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ fontSize: 12 }}>{formatNpcLine(n)}</span>
                <button className="btn" style={{ padding: '2px 8px', fontSize: 10, alignSelf: 'flex-start' }} onClick={() => removeNpc(n.name)}>
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}

        {tab === 'fact' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {nb.facts.length === 0 && (
              <p style={{ fontSize: 12, color: 'var(--text-dim)' }}>
                暂无事实记录——重要事件出现时系统会自动记录。
              </p>
            )}
            {[...nb.facts].reverse().map((f, i) => (
              <div key={`${f.key}-${i}`} style={{ border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px', display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ fontSize: 12 }}>
                  <b style={{ color: 'var(--mint)' }}>{f.key}</b>: {f.text}
                </span>
                <button className="btn" style={{ padding: '2px 8px', fontSize: 10, alignSelf: 'flex-start' }} onClick={() => removeFact(f)}>
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}

        {tab === 'vector' && (
          <div>
            <div
              style={{
                display: 'inline-block', fontSize: 11.5, fontWeight: 700, borderRadius: 999,
                padding: '3px 12px', marginBottom: 10,
                border: `1px solid ${vectorOn ? 'var(--mint)' : 'var(--line)'}`,
                color: vectorOn ? 'var(--mint)' : 'var(--text-dim)',
              }}
            >
              {vectorOn ? '● 向量记忆正在运行' : '○ 向量记忆已关闭'}
            </div>
            <p style={{ fontSize: 11.5, color: 'var(--text-dim)', margin: '0 0 10px', lineHeight: 1.6 }}>
              {vectorOn
                ? `每个剧情回合都会存为一条记忆。剧情变长时，应用会自动检索最相关的过往情节，帮助 AI 回忆。当前共 ${memCount} 条。`
                : '尚未启用。请前往 API 设置，在“嵌入 API”中填写 /embeddings 端点，启用长期记忆，帮助 AI 在长篇故事中记住早期剧情。'}
            </p>
            {vectorOn && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {listMemories().length === 0 && (
                  <p style={{ fontSize: 12, color: 'var(--text-dim)' }}>暂无记忆——游玩过程中会自动积累。</p>
                )}
                {[...listMemories()].reverse().map((m) => (
                  <div key={m.id} style={{ border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px' }}>
                    <div style={{ fontSize: 10, color: 'var(--text-dim)', marginBottom: 3, fontFamily: 'var(--font-mono)' }}>
                      回合 #{m.turn}
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-mid)', lineHeight: 1.5 }}>{m.text}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'archive' && (
          <div>
            <p style={{ fontSize: 11.5, color: 'var(--text-dim)', margin: '0 0 10px', lineHeight: 1.6 }}>
              IndexedDB 会保留每个回合的精确记录，不会在 400 回合处截断旧内容。当你提到名字、物证、承诺、“第 5 回合”、“第 1 章”或“第一次”时，应用会在调用 AI 前检索相关记录。下方列表最多只显示最新 200 回合，以保持界面流畅。
            </p>
            {archive.entries.length === 0 ? <p style={{ color: 'var(--text-dim)', fontSize: 12 }}>暂无记录——从下一次叙事开始自动积累。</p> : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {[...archive.entries].reverse().map((entry) => (
                  <div key={entry.id} style={{ border: '1px solid var(--line)', borderRadius: 8, padding: '8px 10px' }}>
                    <div style={{ fontSize: 10, color: 'var(--text-dim)', marginBottom: 3, fontFamily: 'var(--font-mono)' }}>回合 {entry.storyTurn} · 章节 {entry.chapter}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-mid)', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{entry.text}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
