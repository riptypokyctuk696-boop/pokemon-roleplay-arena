import React, { useEffect, useState } from 'react'
import { useGame } from '../context/GameContext.jsx'
import {
  IDENTITIES, getIdentity, getDirectorSettings, setDirectorSettings, subscribeDirector,
} from '../data/storyDirector.js'

// 第 31 版，情境导演设置
// 调节事件节奏。早期版本还可调整恋爱情节和角色身份，中途更改身份会被视作秘密逐渐揭晓。

export default function DirectorSection() {
  const { playerIdentity, setPlayerIdentity } = useGame()
  const [cfg, setCfg] = useState(() => getDirectorSettings())

  useEffect(() => {
    const unsub = subscribeDirector(() => setCfg(getDirectorSettings()))
    return unsub
  }, [])

  return (
    <div className="field">
      <label>情境导演（推动剧情）</label>
      <small>
        偶尔给 AI 提供剧情灵感，包括日常生活、社交、恋爱、机遇、小麻烦、当地反派组织的蛛丝马迹，以及与角色身份有关的事件。故事始终遵守公平原则，既不把玩家逼入绝境，也不刻意讨好玩家。
      </small>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 10 }}>
        <div>
          <label style={{ fontSize: 11.5 }}>节奏</label>
          <select value={cfg.intensity} onChange={(e) => setDirectorSettings({ intensity: e.target.value })}>
            <option value="off">完全关闭</option>
            <option value="sparse">稀疏（平静）</option>
            <option value="normal">中等（推荐）</option>
            <option value="dense">频繁（更多事件）</option>
          </select>
        </div>
        <div>
          <label style={{ fontSize: 11.5 }}>当前身份</label>
          <select value={playerIdentity} onChange={(e) => setPlayerIdentity(e.target.value)}>
            {IDENTITIES.map((i) => (
              <option key={i.key} value={i.key}>{i.name}</option>
            ))}
          </select>
        </div>
      </div>
      <small style={{ display: 'block', color: 'var(--text-dim)', marginTop: 4 }}>
        {getIdentity(playerIdentity).desc}
      </small>

      {/* 第 50 版起，恋爱作为故事风格在创建角色时选择，导演会按风格酌情采用相关素材。 */}
    </div>
  )
}
