import React, { useRef, useState } from 'react'
import { fileToAvatarDataUrl, dataUrlSizeKb, AVATAR_ACCEPT } from '../utils/imageUpload.js'

// 第 54 版，选择头像
// 角色档案和状态栏共用头像选择器，支持本地压缩上传或粘贴图片链接。

export default function AvatarPicker({ value, onChange, fallbackLetter = '?', size = 120, compact = false }) {
  const inputRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [urlMode, setUrlMode] = useState(false)
  const [urlDraft, setUrlDraft] = useState('')

  async function handleFile(file) {
    setError(null)
    setBusy(true)
    try {
      const dataUrl = await fileToAvatarDataUrl(file)
      onChange(dataUrl)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: compact ? 'column' : 'row', gap: 12, alignItems: compact ? 'stretch' : 'flex-start' }}>
      {/* 点击打开文件选择器，也可直接拖入图片。 */}
      <div
        onClick={() => !busy && inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          const f = e.dataTransfer.files?.[0]
          if (f) handleFile(f)
        }}
        title="点击上传图片（或将图片拖放到这里）"
        style={{
          width: compact ? '100%' : size,
          aspectRatio: '1',
          flexShrink: 0,
          border: '1px dashed var(--line)',
          borderRadius: 10,
          background: 'var(--bg-deep)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          cursor: busy ? 'wait' : 'pointer',
          position: 'relative',
        }}
      >
        {value ? (
          <img src={value} alt="头像" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        ) : (
          <span style={{ fontSize: Math.round(size / 3), color: 'var(--text-dim)' }}>{fallbackLetter}</span>
        )}
        {busy && (
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, color: 'var(--text-hi)' }}>
            正在处理…
          </div>
        )}
      </div>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="btn-row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button className="btn" style={{ fontSize: 12 }} disabled={busy} onClick={() => inputRef.current?.click()}>
            🖼 上传图片
          </button>
          <button className="btn" style={{ fontSize: 12 }} onClick={() => { setUrlMode((v) => !v); setUrlDraft('') }}>
            🔗 粘贴链接
          </button>
          {value && (
            <button className="btn" style={{ fontSize: 12 }} onClick={() => { onChange(''); setError(null) }}>
              ✕ 删除图片
            </button>
          )}
        </div>

        {urlMode && (
          <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
            <input
              className="input"
              style={{ flex: 1, minWidth: 0 }}
              placeholder="https://...（图片直链）"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
            />
            <button
              className="btn"
              style={{ fontSize: 12 }}
              onClick={() => {
                const u = urlDraft.trim()
                if (!u) return
                onChange(u)
                setUrlMode(false)
              }}
            >
              使用
            </button>
          </div>
        )}

        <div style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 8, lineHeight: 1.6 }}>
          上传图片会先裁成正方形并压缩到约 320px，然后保存在你的浏览器中
          {value?.startsWith('data:') ? ` （当前约${dataUrlSizeKb(value)}KB）` : ''}。图片不会上传到服务器。
        </div>

        {error && (
          <div className="status-pill status-pill--error" style={{ marginTop: 8 }}>{error}</div>
        )}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={AVATAR_ACCEPT}
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) handleFile(f)
          e.target.value = '' // 允许再次选择同一文件。
        }}
      />
    </div>
  )
}
