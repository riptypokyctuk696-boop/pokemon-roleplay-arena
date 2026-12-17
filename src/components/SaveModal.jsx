import React, { useEffect, useState } from 'react'
import {
  listSaves, saveToSlot, loadFromSlot, deleteSlot, exportSaveFile, importSaveFile, MAX_SLOTS,
} from '../utils/saveManager.js'

// 第 69 版，存档和读档界面
// 三个存档槽位各自显示玩家姓名、宝可梦数量、最高等级、资金、剧情日期和回合数。
//
// React 上下文在页面启动时读取 localStorage，因此覆盖存档后需要重新加载页面，才能显示新状态。

function fmtTime(ts) {
  try {
    return new Date(ts).toLocaleString('zh-CN', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    })
  } catch { return '' }
}

export default function SaveModal({ onClose }) {
  const [saves, setSaves] = useState(() => Array(MAX_SLOTS).fill(null))
  const [msg, setMsg] = useState(null)
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(true)

  useEffect(() => {
    let cancelled = false
    listSaves()
      .then((list) => { if (!cancelled) setSaves(list) })
      .catch((e) => { if (!cancelled) setErr(e.message) })
      .finally(() => { if (!cancelled) setBusy(false) })
    return () => { cancelled = true }
  }, [])

  async function doSave(slot) {
    setErr(null)
    try {
      if (saves[slot] && !window.confirm(`确定覆盖存档槽 ${slot + 1}吗？该槽位的旧数据将丢失。`)) return
      setBusy(true)
      // 点击保存时请求持久存储权限，降低设备空间不足时浏览器自动清理数据的风险。
      try { await navigator.storage?.persist?.() } catch { /* 浏览器不支持时仍可正常保存。 */ }
      setSaves(await saveToSlot(slot))
      setMsg(`已保存到存档槽 ${slot + 1}.`)
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function doLoad(slot) {
    if (!window.confirm(
      `确定读取存档槽 ${slot + 1}吗？当前游戏进度将被替换 ` +
      '（如需保留，请先保存。）页面会自动重新加载。',
    )) return
    setBusy(true)
    try {
      const loaded = await loadFromSlot(slot)
      if (loaded) {
        window.location.reload()
        return
      }
      setErr('该存档槽已没有可读取的数据。')
    } catch (e) {
      setErr(e.message)
    }
    setBusy(false)
  }

  async function doDelete(slot) {
    if (!window.confirm(`确定删除存档槽 ${slot + 1}吗？此操作无法撤销。`)) return
    setBusy(true)
    try {
      setSaves(await deleteSlot(slot))
      setMsg(`已删除存档槽 ${slot + 1}.`)
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function doImport(file) {
    setErr(null)
    if (!window.confirm('读取此存档文件？当前游戏会被替换，页面将自动重新加载。')) return
    setBusy(true)
    try {
      await importSaveFile(file)
      window.location.reload()
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  async function doExport() {
    setErr(null)
    setBusy(true)
    try {
      await exportSaveFile()
      setMsg('已导出包含完整编年史的存档文件。')
    } catch (e) {
      setErr(e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 95, padding: 20 }}
    >
      <div onClick={(e) => e.stopPropagation()} className="panel" style={{ width: 'min(560px, 96vw)', maxHeight: '88vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <span className="page-title" style={{ margin: 0 }}>💾 保存 / 读取游戏</span>
          <button className="btn" style={{ padding: '4px 10px' }} onClick={onClose}>关闭</button>
        </div>

        <p style={{ fontSize: 11.5, color: 'var(--text-dim)', margin: '0 0 12px', lineHeight: 1.6 }}>
          存档保存在浏览器的大容量存储区。清除浏览数据仍会删除存档。对于重要进度，建议点击 <b>导出文件</b> 将副本保存到外部。存档文件不包含 API 密钥。
        </p>

        {Array.from({ length: MAX_SLOTS }, (_, i) => {
          const s = saves[i]
          return (
            <div
              key={i}
              style={{
                border: `1px solid ${s ? 'var(--line)' : 'var(--line)'}`,
                borderRadius: 10, padding: 10, marginBottom: 8,
                background: s ? 'var(--bg-deep)' : 'transparent',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-hi)' }}>
                    槽位 {i + 1}
                    {!s && <span style={{ color: 'var(--text-dim)', fontWeight: 400 }}> — 空</span>}
                  </div>
                  {s && (
                    <>
                      <div style={{ fontSize: 12, color: 'var(--text-main)', marginTop: 3 }}>
                        {s.info.playerName} · {s.info.partyCount} 只宝可梦
                        {s.info.topLevel > 0 && ` · 最高 Lv.${s.info.topLevel}`}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--text-dim)', fontFamily: 'var(--font-mono)', marginTop: 2 }}>
                        ₽{Number(s.info.money).toLocaleString('zh-CN')}
                        {s.info.date && ` · 日期 ${s.info.date}`}
                        {` · ${s.info.turns} 回合`}
                      </div>
                      <div style={{ fontSize: 10.5, color: 'var(--text-dim)', marginTop: 2 }}>
                        保存于 {fmtTime(s.savedAt)}
                      </div>
                    </>
                  )}
                </div>
              </div>
              <div className="btn-row" style={{ gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                <button className="btn" style={{ fontSize: 12 }} onClick={() => doSave(i)} disabled={busy}>
                  {s ? '💾 覆盖保存' : '💾 保存到此槽位'}
                </button>
                {s && (
                  <>
                    <button className="btn btn--primary" style={{ fontSize: 12 }} onClick={() => doLoad(i)} disabled={busy}>
                      ▶ 读取此存档
                    </button>
                    <button className="btn" style={{ fontSize: 12 }} onClick={() => doDelete(i)} disabled={busy}>✕ 删除</button>
                  </>
                )}
              </div>
            </div>
          )
        })}

        <div className="btn-row" style={{ gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          <button className="btn" style={{ fontSize: 12 }} onClick={doExport} disabled={busy}>
            ⬇ 导出文件
          </button>
          <label className="btn" style={{ fontSize: 12, cursor: 'pointer' }}>
            ⬆ 从文件导入
            <input
              type="file"
              accept="application/json,.json"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) doImport(f)
                e.target.value = ''
              }}
            />
          </label>
        </div>

        {busy && <div className="status-pill" style={{ marginTop: 10 }}>正在读取/写入存档数据……</div>}
        {msg && <div className="status-pill status-pill--ok" style={{ marginTop: 10 }}>{msg}</div>}
        {err && <div className="status-pill status-pill--error" style={{ marginTop: 10, display: 'block' }}>{err}</div>}
      </div>
    </div>
  )
}
