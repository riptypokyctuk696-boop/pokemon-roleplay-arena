import React, { useState } from 'react'
import { listModels } from '../services/aiClient.js'
import PokemonToggle from './PokemonToggle.jsx'

function OutcomeApiField({ label, value, onChange }) {
  const enabled = Boolean(value)
  const [models, setModels] = useState(null)
  const [loadingModels, setLoadingModels] = useState(false)
  const [modelsError, setModelsError] = useState(null)

  async function handleLoadModels() {
    if (!value?.baseUrl) {
      setModelsError('请先填写基础地址。')
      return
    }
    setLoadingModels(true)
    setModelsError(null)
    try {
      const ids = await listModels({ baseUrl: value.baseUrl, apiKey: value.apiKey })
      setModels(ids)
      if (ids.length === 0) setModelsError('服务商返回了空列表。')
    } catch (err) {
      setModelsError(`${err.message} （仍可手动输入模型名称）`)
      setModels(null)
    } finally {
      setLoadingModels(false)
    }
  }

  return (
    <div style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 12, marginTop: 10, background: 'rgba(255,255,255,0.01)' }}>
      <PokemonToggle
        checked={enabled}
        onChange={(next) => onChange(next ? { baseUrl: '', apiKey: '', model: '' } : null)}
        label={label}
        hint={enabled ? '当前正在使用此分支的独立配置。' : '关闭后，此分支恢复使用主 API。'}
      />
      {enabled && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <input
            value={value.baseUrl}
            onChange={(e) => onChange({ ...value, baseUrl: e.target.value })}
            placeholder="基础地址（Base URL）"
          />
          <input
            value={value.apiKey}
            onChange={(e) => onChange({ ...value, apiKey: e.target.value })}
            placeholder="API 密钥"
            type="password"
          />
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              value={value.model}
              onChange={(e) => onChange({ ...value, model: e.target.value })}
              placeholder="模型"
              style={{ flex: 1 }}
            />
            <button className="btn" onClick={handleLoadModels} disabled={loadingModels} style={{ whiteSpace: 'nowrap' }}>
              {loadingModels ? '正在加载…' : '加载模型'}
            </button>
          </div>
          {models && models.length > 0 && (
            <select value={value.model} onChange={(e) => onChange({ ...value, model: e.target.value })}>
              <option value="">— 从 {models.length} 个模型中选择 —</option>
              {models.map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
          )}
          {modelsError && <small style={{ color: '#d94f4f' }}>{modelsError}</small>}
        </div>
      )}
    </div>
  )
}

// 逃跑和战败分支分别使用辅助 API 1 和 2，未配置时沿用主 API。
export default function OutcomeApiSection({ outcomeApiConfig, animeApiConfig, setOutcomeApiConfig, setAnimeApiConfig }) {
  return (
    <div className="field">
      <label>战斗结果分支辅助 API（可选）</label>
      <small>留空则所有分支都使用主 API。若要为该分支使用独立模型/端点，请填写。</small>
      <OutcomeApiField
        label="辅助 API 1：逃跑分支"
        value={outcomeApiConfig.escaped}
        onChange={(v) => setOutcomeApiConfig({ ...outcomeApiConfig, escaped: v })}
      />
      <OutcomeApiField
        label="辅助 API 2：失败分支"
        value={outcomeApiConfig.lose}
        onChange={(v) => setOutcomeApiConfig({ ...outcomeApiConfig, lose: v })}
      />
      <OutcomeApiField
        label="文风润色 API——按故事基调优化措辞（可选）"
        value={animeApiConfig}
        onChange={setAnimeApiConfig}
      />
    </div>
  )
}
