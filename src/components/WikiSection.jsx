import React, { useEffect, useState } from 'react'
import { useGame } from '../context/GameContext.jsx'
import {
  getWikiSettings, setWikiEnabled, setWikiOnline, subscribeWiki, getWikiCacheCount,
  clearWikiCache, testWikiConnection, localProfileCount,
} from '../services/wikiLookup.js'
import PokemonToggle from './PokemonToggle.jsx'

const labels = {
  zh: {
    title: '原作人物资料', local: '离线可用', missing: '无本地档案', enabled: '自动补充人物资料',
    online: '本地缺失时查询 Bulbapedia', cache: '在线缓存（7 天）', clear: '清空缓存',
    test: '测试在线连接', idle: '在线连接未测试', busy: '正在连接…', ok: '在线查询成功',
    empty: '未返回有效摘要', fail: '在线查询失败',
  },
}

export default function WikiSection() {
  const { uiLanguage } = useGame()
  const t = labels[uiLanguage] || labels.zh
  const [cfg, setCfg] = useState(getWikiSettings)
  const [count, setCount] = useState(getWikiCacheCount)
  const [test, setTest] = useState({ status: 'idle' })

  useEffect(() => subscribeWiki(() => {
    setCfg(getWikiSettings())
    setCount(getWikiCacheCount())
  }), [])

  async function handleTest() {
    setTest({ status: 'busy' })
    try {
      const text = await testWikiConnection()
      setTest({ status: text ? 'ok' : 'empty' })
    } catch (err) {
      setTest({ status: 'fail', error: err.message })
    }
  }

  return (
    <div className="field">
      <label>{t.title}</label>
      <small>{localProfileCount ? t.local + ' · ' + localProfileCount : t.missing}</small>
      <PokemonToggle checked={cfg.enabled} onChange={setWikiEnabled} label={t.enabled} />
      <PokemonToggle checked={cfg.online} onChange={setWikiOnline} label={t.online} disabled={!cfg.enabled} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn" onClick={handleTest} disabled={test.status === 'busy'}>{t.test}</button>
        <small role="status">{t[test.status]} {test.error}</small>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8 }}>
        <small>{t.cache} · {count}</small>
        <button type="button" className="btn" onClick={clearWikiCache}>{t.clear}</button>
      </div>
    </div>
  )
}
