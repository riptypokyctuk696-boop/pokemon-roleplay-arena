import React, { useEffect, useMemo, useState } from 'react'
import { extractPresetUiVariables } from '../utils/outputCleanup.js'

// 第 74 版，AI 回合详情
// ✅ 表示找到目标并提交更新，⚠ 表示未能应用，ℹ 表示指令合法但未改变数值，例如已达 6 级却要求升至 5 级。

const TABS = [
  { key: 'changes', icon: '🧬', label: '变量更新', note: '状态应用结果' },
  { key: 'preset', icon: '🎛', label: '预设变量', note: '界面层' },
  { key: 'thinking', icon: '🧠', label: '思考', note: '模型推理内容' },
  { key: 'raw', icon: '📝', label: '原始文本', note: '清理前' },
]

function changeKind(line) {
  const text = String(line ?? '')
  if (text.startsWith('⚠')) return 'warning'
  if (text.startsWith('ℹ')) return 'info'
  if (text.startsWith('✅')) return 'success'
  return 'normal'
}

function ChangeCard({ line }) {
  const kind = changeKind(line)
  const palette = {
    success: { border: 'var(--mint)', bg: 'rgba(120,200,170,.07)', label: '已应用' },
    warning: { border: '#e09058', bg: 'rgba(224,144,88,.08)', label: '未应用' },
    info: { border: 'var(--line)', bg: 'rgba(255,255,255,.025)', label: '未变化' },
    normal: { border: 'var(--line)', bg: 'var(--bg-deep)', label: '已处理' },
  }[kind]

  return (
    <div
      style={{
        display: 'grid', gridTemplateColumns: '82px minmax(0,1fr)', gap: 10, alignItems: 'start',
        padding: '10px 11px', borderRadius: 10, border: `1px solid ${palette.border}`,
        background: palette.bg,
      }}
    >
      <span
        style={{
          width: 'fit-content', padding: '3px 6px', borderRadius: 6,
          border: `1px solid ${palette.border}`, color: palette.border,
          fontSize: 8.5, fontWeight: 850, letterSpacing: '.08em',
        }}
      >
        {palette.label}
      </span>
      <span style={{ color: kind === 'warning' ? '#efb083' : 'var(--text-hi)', fontFamily: 'var(--font-mono)', fontSize: 11.5, lineHeight: 1.65 }}>
        {line}
      </span>
    </div>
  )
}

function GameplayLedger({ audit, language }) {
  const receipt = audit?.gameplayReceipt
  if (!receipt) return null
  const rows = Array.isArray(receipt.committedEvents) ? receipt.committedEvents.filter(Boolean) : []
  const issues = audit.gameplayAnomalies ?? []
  const focused = audit.semantic?.focused ?? []
  const status = issues.length ? '收据异常'
    : audit.semantic?.skipped ? '已结算，跳过语义提取'
    : focused.length ? '定向审核' + ' · ' + focused.map(row => row.id).join(', ')
    : audit.semantic?.error ? '提取失败'
    : '已检查新增剧情'
  const location = key => key === 'party' ? '队伍' : 'PC'
  const signed = n => (n > 0 ? '+' : '') + n
  function label(e) {
    switch (e.type) {
      case 'item_delta': return e.itemName + ' ' + signed(e.delta) + (e.gift ? '（赠品）' : '')
      case 'item_used': return e.itemName + ' · ∞'
      case 'money_delta': return '₽ ' + signed(e.delta)
      case 'shop_closed': return '余额' + ' ₽ ' + e.balance
      case 'pokemon_captured': return (e.nickname || e.species) + ' → ' + location(e.destination)
      case 'pokemon_level_up': return e.target + ' → Lv.' + e.level
      case 'pokemon_exp_awarded': return 'EXP +' + e.amount + ' × ' + (e.participantUids?.length || 1)
      case 'pokemon_healed': return e.target + ' · HP ' + e.beforeHp + ' → ' + e.afterHp
      case 'pc_transfer': return (e.nickname || e.species) + ' · ' + location(e.from) + ' ' + (e.fromIndex + 1) + ' → ' + location(e.to) + ' ' + (e.toIndex + 1)
      case 'pc_organize': return '离开中心'
      case 'battle_result': return '战斗结果' + ' · ' + e.outcome
      default: return String(e.type)
    }
  }
  return (
    <section style={{ padding: 12, marginBottom: 12, border: '1px solid var(--line)', borderRadius: 9, fontSize: 12 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
        <strong>{'事件账本'} · {rows.length}</strong>
        <span style={{ color: issues.length || audit.semantic?.error ? 'var(--amber)' : 'var(--mint)', fontSize: 11 }}>{status}</span>
      </div>
      {issues.length > 0 && <p role="alert">{issues.join(', ')}</p>}
      {rows.map((event, i) => (
        <details key={i} style={{ marginTop: 8, overflowWrap: 'anywhere' }}>
          <summary style={{ cursor: 'pointer' }}>{label(event)}</summary>
          <code style={{ color: 'var(--text-dim)', fontSize: 10 }}>{String(event.eventId)} {event.uid || ''}</code>
        </details>
      ))}
    </section>
  )
}

export default function TurnInfoModal({ uiLanguage, message, onClose, onRerollState, onSavePresetVariables }) {
  const [tab, setTab] = useState('changes')
  const [rerolling, setRerolling] = useState(false)
  const [scanStatus, setScanStatus] = useState('')
  const meta = message?.meta ?? {}
  const stateAudit = meta.stateAudit ?? null
  const auditPasses = Array.isArray(stateAudit?.passes) ? stateAudit.passes : []
  const [presetVariables, setPresetVariables] = useState(meta.presetUiVariables ?? [])
  useEffect(() => {
    setPresetVariables(message?.meta?.presetUiVariables ?? extractPresetUiVariables(message?.meta?.raw ?? ''))
    setScanStatus('')
  }, [message?.id])
  const changes = meta.changes ?? []
  const counts = useMemo(() => changes.reduce((acc, line) => {
    acc[changeKind(line)] += 1
    return acc
  }, { success: 0, warning: 0, info: 0, normal: 0 }), [changes])

  async function handleRerollState() {
    if (!onRerollState || rerolling) return
    setRerolling(true)
    setScanStatus('')
    try {
      const result = await onRerollState()
      setScanStatus(result?.message || '已重新扫描变量。')
    } catch (error) {
      setScanStatus(`重新扫描失败： ${error.message}`)
    } finally {
      setRerolling(false)
    }
  }

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: 90, padding: 16,
        display: 'grid', placeItems: 'center',
        background: 'radial-gradient(circle at 50% 12%, rgba(120,200,170,.12), transparent 36%), rgba(2,7,11,.80)',
        backdropFilter: 'blur(8px)',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="panel"
        style={{
          width: 'min(900px, 97vw)', maxHeight: '92vh', overflow: 'hidden', padding: 0,
          borderRadius: 16, boxShadow: '0 28px 95px rgba(0,0,0,.55)',
        }}
      >
        <style>{`
          .turn-info-layout { display:grid; grid-template-columns:190px minmax(0,1fr); min-height:460px; }
          @media (max-width: 680px) {
            .turn-info-layout { grid-template-columns:1fr; min-height:0; }
            .turn-info-tabs { display:grid !important; grid-template-columns:repeat(2,1fr); border-right:0 !important; border-bottom:1px solid var(--line); }
            .turn-info-tab-note { display:none; }
          }
        `}</style>

        <div
          style={{
            display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12,
            padding: '15px 17px', borderBottom: '1px solid var(--line)',
            background: 'linear-gradient(135deg, rgba(120,200,170,.08), rgba(232,184,74,.055))',
          }}
        >
          <div>
            <div style={{ color: 'var(--amber)', fontSize: 9.5, fontWeight: 850, letterSpacing: '.14em' }}>检查 AI 回合</div>
            <div className="page-title" style={{ margin: '3px 0 0' }}>本回合详情</div>
          </div>
          <button className="btn" style={{ padding: '7px 12px' }} onClick={onClose}>✕ 关闭</button>
        </div>

        <div className="turn-info-layout">
          <nav className="turn-info-tabs" style={{ padding: 10, borderRight: '1px solid var(--line)', background: 'var(--bg-deep)' }}>
            {TABS.map((t) => {
              const active = tab === t.key
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  style={{
                    width: '100%', textAlign: 'left', padding: '10px 11px', marginBottom: 7,
                    borderRadius: 10, cursor: 'pointer',
                    border: `1px solid ${active ? 'var(--mint)' : 'transparent'}`,
                    background: active ? 'rgba(120,200,170,.08)' : 'transparent', color: 'inherit',
                  }}
                >
                  <div style={{ color: active ? 'var(--mint)' : 'var(--text-hi)', fontSize: 11.5, fontWeight: 750 }}>
                    {t.icon} {t.label}
                  </div>
                  <div className="turn-info-tab-note" style={{ color: 'var(--text-dim)', fontSize: 9.5, marginTop: 3 }}>{t.note}</div>
                </button>
              )
            })}
          </nav>

          <main style={{ padding: 16, overflowY: 'auto', maxHeight: 'calc(92vh - 76px)' }}>
            {tab === 'changes' && (
              <div>
                <div
                  style={{
                    display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start', flexWrap: 'wrap',
                    paddingBottom: 12, marginBottom: 12, borderBottom: '1px solid var(--line)',
                  }}
                >
                  <div style={{ maxWidth: 520 }}>
                    <div style={{ color: 'var(--text-hi)', fontSize: 13, fontWeight: 750 }}>状态同步结果</div>
                    <div style={{ color: 'var(--text-dim)', fontSize: 10.5, lineHeight: 1.65, marginTop: 4 }}>
                      语义状态引擎 v8 以屏幕上显示的正文为准。仅当语义 API 出错时才使用 [[TAG]] 作为备用。旧目录或图鉴不能否决正文已经确认的事件。自创实体、道具、地点和宝可梦可动态解析或保存到动态状态中。
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    <button className="btn btn--primary" onClick={handleRerollState} disabled={rerolling}>
                      {rerolling ? '正在扫描……' : '↻ 重新扫描真实变量'}
                    </button>
                    {counts.success > 0 && <span style={{ color: 'var(--mint)', fontSize: 10, border: '1px solid var(--mint)', borderRadius: 999, padding: '4px 8px' }}>✓ {counts.success} 已应用</span>}
                    {counts.warning > 0 && <span style={{ color: '#e9a06b', fontSize: 10, border: '1px solid #e9a06b', borderRadius: 999, padding: '4px 8px' }}>! {counts.warning} 错误</span>}
                  </div>
                </div>

                {scanStatus && (
                  <div style={{ marginBottom: 12, padding: '9px 11px', border: '1px solid var(--mint)', borderRadius: 9, color: 'var(--mint)', fontSize: 11.5 }}>
                    {scanStatus}
                  </div>
                )}

                <GameplayLedger audit={stateAudit} language={uiLanguage} />
                {stateAudit && (
                  <div style={{ marginBottom: 12, padding: 11, border: '1px solid var(--line)', borderRadius: 10, background: 'rgba(95,215,232,.035)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                      <div style={{ color: 'var(--mint)', fontWeight: 800, fontSize: 11.5 }}>🔎 状态审核 v{stateAudit.version ?? 1}{stateAudit.engine === 'semantic-events' ? ' · 语义' : ''}</div>
                      <div style={{ color: 'var(--text-dim)', fontSize: 9.5 }}>事实依据： {stateAudit.canon === 'displayText' ? '显示的正文' : (stateAudit.canon ?? '未知')}</div>
                    </div>
                    {stateAudit.main && (
                      <div style={{ marginTop: 7, color: 'var(--text-mid)', fontSize: 10.5 }}>
                        主模型： <b style={{ color: 'var(--mint)' }}>{stateAudit.main.accepted ?? 0}</b> 个有效候选
                        {(stateAudit.main.rejected ?? 0) > 0 ? <> · <b style={{ color: '#e9a06b' }}>{stateAudit.main.rejected}</b> 尚未提交</> : ''}
                        {(stateAudit.main.legacyFallbackUsed && (stateAudit.main.legacyRejected ?? 0) > 0) ? <span style={{ color: 'var(--text-dim)' }}> · 旧版备用解析忽略了 {stateAudit.main.legacyRejected}</span> : null}
                        {(!stateAudit.main.legacyFallbackUsed && (stateAudit.main.legacyIgnored ?? 0) > 0) ? <span style={{ color: 'var(--text-dim)' }}> · 旧版标签仅供调试（{stateAudit.main.legacyIgnored})</span> : null}
                      </div>
                    )}
                    {stateAudit.semantic && !stateAudit.semantic.skipped && (
                      <div style={{ marginTop: 7, color: 'var(--text-mid)', fontSize: 10.5 }}>
                        语义主扫描：提议 <b>{stateAudit.semantic.proposed ?? 0}</b> · 接受 <b style={{ color: 'var(--mint)' }}>{stateAudit.semantic.accepted ?? 0}</b>
                        {(stateAudit.semantic.rejected ?? 0) > 0 ? <> · 丢弃 <b style={{ color: '#e9a06b' }}>{stateAudit.semantic.rejected}</b></> : ''}
                        {stateAudit.semantic.repaired ? <span style={{ color: '#e9c46a' }}> · 已自动修复格式</span> : null}
                        {stateAudit.semantic.explicitNoChange ? <span style={{ color: 'var(--mint)' }}> · 已检查，无新事件</span> : null}
                        {stateAudit.semantic.error ? <span style={{ color: '#e9a06b' }}> · 错误： {stateAudit.semantic.error}</span> : null}
                        {stateAudit.semantic.auditor ? (
                          <div style={{ marginTop: 5, color: 'var(--text-dim)' }}>
                            同步审计器：提议 <b>{stateAudit.semantic.auditor.proposed ?? 0}</b> · 补充 <b style={{ color: 'var(--mint)' }}>{stateAudit.semantic.auditor.accepted ?? 0}</b>
                            {(stateAudit.semantic.auditor.semanticRejected ?? 0) > 0 ? <> · 丢弃 <b style={{ color: '#e9a06b' }}>{stateAudit.semantic.auditor.semanticRejected}</b></> : ''}
                            {stateAudit.semantic.auditor.error ? <span style={{ color: '#e9a06b' }}> · 错误： {stateAudit.semantic.auditor.error}</span> : null}
                          </div>
                        ) : null}
                        {(stateAudit.semantic.focused ?? []).length > 0 ? (
                          <div style={{ marginTop: 6, display: 'grid', gap: 4 }}>
                            {(stateAudit.semantic.focused ?? []).map((focus, index) => (
                              <div key={`focus-sync-${index}`} style={{ color: 'var(--text-dim)' }}>
                                定向检查 {focus.focus ?? index + 1}：提议 <b>{focus.proposed ?? 0}</b> · 补充 <b style={{ color: 'var(--mint)' }}>{focus.accepted ?? 0}</b>
                                {focus.error ? <span style={{ color: '#e9a06b' }}> · 错误： {focus.error}</span> : null}
                              </div>
                            ))}
                          </div>
                        ) : null}
                        {(stateAudit.semantic.events ?? []).slice(0, 8).map((event, index) => (
                          <div key={`semantic-${index}-${event.kind}`} style={{ marginTop: 4, paddingLeft: 9, borderLeft: '2px solid var(--line)', color: 'var(--text-dim)', lineHeight: 1.45 }}>
                            <b style={{ color: 'var(--mint)' }}>{event.kind}</b>{event.target ? ` · ${event.target}` : ''}{event.amount !== null && event.amount !== undefined ? ` · ${event.amount}` : ''}{event.evidence ? ` · “${event.evidence}”` : ''}
                          </div>
                        ))}
                      </div>
                    )}
                    {stateAudit.deterministicMoney && (
                      <div style={{ marginTop: 6, color: 'var(--text-mid)', fontSize: 10.5 }}>
                        <div>
                          💰 金额核对：识别到 <b style={{ color: 'var(--mint)' }}>{stateAudit.deterministicMoney.detected ?? 0}</b> 笔正文确认的交易
                          {(stateAudit.deterministicMoney.added ?? 0) > 0 ? <> · 应用自动补充 <b style={{ color: 'var(--mint)' }}>{stateAudit.deterministicMoney.added}</b> 变动 ({(stateAudit.deterministicMoney.deltas ?? []).map((value) => `${value > 0 ? '+' : ''}${value}`).join(', ')})</> : ' · 无需补充'}
                        </div>
                        {(stateAudit.deterministicMoney.transactions ?? []).map((tx, index) => (
                          <div key={`money-${index}-${tx.delta}`} style={{ marginTop: 4, paddingLeft: 9, borderLeft: '2px solid var(--line)', color: 'var(--text-dim)', lineHeight: 1.45 }}>
                            <b style={{ color: tx.delta >= 0 ? 'var(--mint)' : '#e9a06b' }}>{tx.delta > 0 ? '+' : ''}{tx.delta}</b>
                            {' · '}{tx.kind === 'balance' ? '余额核对' : tx.kind === 'linked' ? '总额 + 支付' : tx.kind === 'incoming' ? '资金收入' : '直接交易'}
                            {tx.evidence ? <> · “{tx.evidence}”</> : ''}
                          </div>
                        ))}
                      </div>
                    )}
                    {auditPasses.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
                        {auditPasses.map((pass, index) => (
                          <div key={`${index}-${pass.pass}-${pass.role}`} style={{ padding: '7px 9px', borderRadius: 8, background: 'var(--bg-deep)', border: '1px solid var(--line)', fontSize: 10.5, lineHeight: 1.55 }}>
                            <span style={{ color: 'var(--text-hi)', fontWeight: 750 }}>AI {pass.pass} · {pass.role === 'auditor' ? '审核器' : '提取器'}{pass.focus ? ` · ${pass.focus}` : ''}{pass.reroll ? ' · 重新扫描' : ''}</span>
                            <span style={{ color: 'var(--text-dim)' }}> · {pass.engine === 'semantic-events' ? '语义事件' : pass.evidenceAnchored ? '原文证据' : '旧版'}</span>
                            {pass.salvaged ? <span style={{ color: '#e9c46a' }}> · 已从损坏 JSON 中恢复</span> : null}
                            {pass.repaired ? <span style={{ color: '#e9c46a' }}> · 已自动修复格式</span> : null}
                            {pass.explicitNoChange && !pass.error ? <span style={{ color: 'var(--mint)' }}> · 有效：无需更新</span> : null}
                            {pass.error ? (
                              <span style={{ color: '#e9a06b' }}> · 错误： {pass.error}</span>
                            ) : (
                              <span style={{ color: 'var(--text-mid)' }}> · 提议 {pass.proposed ?? 0} → 接受 {pass.accepted ?? 0}{(pass.rejected ?? 0) > 0 ? ` · 驳回 ${pass.rejected}` : ''}</span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {changes.length === 0 ? (
                  <div style={{ padding: 22, border: '1px dashed var(--line)', borderRadius: 11, textAlign: 'center' }}>
                    <div style={{ fontSize: 24 }}>○</div>
                    <div style={{ color: 'var(--text-mid)', fontSize: 12, marginTop: 5 }}>本回合没有变量变化</div>
                    <div style={{ color: 'var(--text-dim)', fontSize: 10.5, marginTop: 4 }}>对于纯对话或纯描述回合，这是正常情况。</div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {changes.map((line, index) => <ChangeCard key={`${index}-${line}`} line={line} />)}
                  </div>
                )}
              </div>
            )}

            {tab === 'preset' && (
              <div>
                <div style={{ padding: 12, borderRadius: 10, border: '1px solid #9a7bd4', background: 'rgba(154,123,212,.07)', marginBottom: 12 }}>
                  <div style={{ color: '#c5a9f2', fontWeight: 800, fontSize: 12 }}>预设的展示变量</div>
                  <div style={{ color: 'var(--text-dim)', fontSize: 10.5, lineHeight: 1.65, marginTop: 4 }}>
                    你可以修改这些字段让表格显示更符合需要。这些内容只保存在本回合界面中，不能修改真实的金钱、宝可梦、道具或存档。若要修复真实状态，请使用“重新扫描真实变量”。
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                  <button className="btn" onClick={() => setPresetVariables(extractPresetUiVariables(meta.raw ?? ''))}>⟳ 从原文自动填入</button>
                  <button className="btn" onClick={() => setPresetVariables((current) => [...current, { key: '新变量', value: '', group: '自定义' }])}>+ 添加字段</button>
                  <button className="btn btn--primary" onClick={() => onSavePresetVariables?.(presetVariables)}>保存界面</button>
                </div>
                {presetVariables.length === 0 ? (
                  <div style={{ padding: 22, border: '1px dashed var(--line)', borderRadius: 11, textAlign: 'center', color: 'var(--text-dim)', fontSize: 11.5 }}>
                    本回合预设没有输出独立变量表。这不会影响系统自动更新状态。
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                    {presetVariables.map((entry, index) => (
                      <div key={`${index}-${entry.key}`} style={{ display: 'grid', gridTemplateColumns: 'minmax(110px,.7fr) minmax(150px,1.3fr) auto', gap: 7 }}>
                        <input value={entry.key} onChange={(event) => setPresetVariables((current) => current.map((item, at) => at === index ? { ...item, key: event.target.value } : item))} />
                        <input value={entry.value} onChange={(event) => setPresetVariables((current) => current.map((item, at) => at === index ? { ...item, value: event.target.value } : item))} />
                        <button className="btn" title="删除界面字段" onClick={() => setPresetVariables((current) => current.filter((_, at) => at !== index))}>×</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === 'thinking' && (
              <pre style={{ margin: 0, padding: 13, borderRadius: 11, border: '1px solid var(--line)', background: 'var(--bg-deep)', color: 'var(--text-mid)', whiteSpace: 'pre-wrap', fontFamily: 'var(--font-mono)', fontSize: 11.5, lineHeight: 1.7, minHeight: 240 }}>
                {meta.thinking || '（本回合无法提取思考内容——模型没有输出 thinking，或预设未使用对应标签。）'}
              </pre>
            )}

            {tab === 'raw' && (
              <pre style={{ margin: 0, padding: 13, borderRadius: 11, border: '1px solid var(--line)', background: 'var(--bg-deep)', color: 'var(--text-mid)', whiteSpace: 'pre-wrap', fontFamily: 'var(--font-mono)', fontSize: 11.5, lineHeight: 1.7, minHeight: 240 }}>
                {meta.raw || '（该消息未保存原始文本——它创建于第 48 轮更新之前。）'}
              </pre>
            )}
          </main>
        </div>
      </div>
    </div>
  )
}
