import React, { useEffect, useState } from 'react'
import { musicManager } from '../utils/musicManager.js'

// 第 28 版，背景音乐控件
// 开关、音量滑块和当前曲目。
// 右侧状态栏使用紧凑布局，设置页附带说明。直接订阅 musicManager，以便开发者页面复用。

export default function MusicWidget({ compact = false }) {
  const [state, setState] = useState(() => musicManager.getState())

  useEffect(() => {
    const unsub = musicManager.subscribe(() => setState(musicManager.getState()))
    setState(musicManager.getState())
    return unsub
  }, [])

  return (
    <div
      style={{
        border: '1px solid var(--line)',
        borderRadius: 10,
        background: 'var(--bg-deep)',
        padding: compact ? 10 : 12,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ fontSize: 10, letterSpacing: '0.1em', fontWeight: 700, color: 'var(--amber)' }}>
          🎵 背景音乐
        </span>
        <button
          className="btn"
          style={{ padding: '2px 8px', fontSize: 12 }}
          title={state.enabled ? '关闭音乐' : '开启音乐'}
          onClick={() => musicManager.setEnabled(!state.enabled)}
        >
          {state.enabled ? '🔊' : '🔇'}
        </button>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(state.volume * 100)}
        onChange={(e) => musicManager.setVolume(Number(e.target.value) / 100)}
        disabled={!state.enabled}
        style={{ width: '100%' }}
        title={`音量： ${Math.round(state.volume * 100)}%`}
      />
      <div style={{ fontSize: 10, color: 'var(--text-dim)', marginTop: 4, minHeight: 13 }}>
        {!state.enabled
          ? '已关闭'
          : state.currentKey
            ? `正在播放： ${state.currentKey}${state.locked ? ' （点击页面开始播放）' : ''}`
            : '未找到匹配的音乐文件——请查看 public/music/README.txt'}
      </div>
    </div>
  )
}
