import React, { useState } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { testConnection, listModels } from '../services/aiClient.js'

const PRESETS = [
  { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
  { label: 'LM Studio（本地）', baseUrl: 'http://localhost:1234/v1', model: 'local-model' },
]

export default function ApiSetup() {
  const { apiConfig, setApiConfig } = useGame()
  const [form, setForm] = useState({
    temperature: 0.9,
    maxTokens: 8192, // 第 55 版，推理模型的思考令牌也计入此限额。
    ...apiConfig,
  })
  const [status, setStatus] = useState(null) // null | 'testing' | 'ok' | 'error'
  const [statusMsg, setStatusMsg] = useState('')
  const [modelList, setModelList] = useState([])
  const [modelListState, setModelListState] = useState(null) // null | 'loading' | 'ok' | 'error'
  const [modelListMsg, setModelListMsg] = useState('')
  const [advancedOpen, setAdvancedOpen] = useState(false)

  function updateField(key, val) {
    setForm((f) => ({ ...f, [key]: val }))
    setStatus(null)
  }

  function applyPreset(preset) {
    setForm((f) => ({ ...f, baseUrl: preset.baseUrl, model: preset.model }))
    setStatus(null)
    setModelList([])
    setModelListState(null)
  }

  function handleSave() {
    setApiConfig(form)
    setStatusMsg('配置已保存。')
    setStatus('ok')
  }

  async function handleTest() {
    setStatus('testing')
    setStatusMsg('正在测试连接……')
    try {
      await testConnection(form)
      setStatus('ok')
      setStatusMsg('连接成功！')
    } catch (err) {
      setStatus('error')
      setStatusMsg(err.message)
    }
  }

  async function handleLoadModels() {
    setModelListState('loading')
    setModelListMsg('正在加载模型列表……')
    try {
      const ids = await listModels(form)
      setModelList(ids)
      setModelListState('ok')
      setModelListMsg(`找到 ${ids.length} 个模型。`)
    } catch (err) {
      setModelListState('error')
      setModelListMsg(err.message)
    }
  }

  return (
    <div className="panel">
      <h2 className="page-title">API 设置</h2>
      <p className="page-subtitle">
        请输入兼容 OpenAI 的 API 信息，可使用 OpenAI、OpenRouter 或本地服务器及代理。密钥保存在浏览器中，只会发送给你选择的服务商。
      </p>

      <div className="btn-row" style={{ marginBottom: 18 }}>
        {PRESETS.map((p) => (
          <button key={p.label} className="btn" onClick={() => applyPreset(p)}>
            {p.label}
          </button>
        ))}
      </div>

      <div className="field">
        <label>基础地址（Base URL）</label>
        <input
          value={form.baseUrl}
          onChange={(e) => updateField('baseUrl', e.target.value)}
          placeholder="https://api.openai.com/v1"
        />
        <small>
          填写基础地址，例如 https://.../v1 或 http://.../v1，末尾不要加 /chat/completions。HTTPS 请求会直接发送。在 HTTPS 网页上，公网 HTTP 请求会经服务器中转，以免浏览器拦截混合内容。浏览器始终直连 localhost、127.0.0.1 和局域网，不经过服务器中转。HTTP 无法加密从中转服务器到服务商的通信，请优先使用 HTTPS。
        </small>
      </div>

      <div className="field">
        <label>API 密钥</label>
        <input
          type="password"
          value={form.apiKey}
          onChange={(e) => updateField('apiKey', e.target.value)}
          placeholder="sk-..."
        />
      </div>

      <div className="field">
        <label>模型</label>
        <input
          value={form.model}
          onChange={(e) => updateField('model', e.target.value)}
          placeholder="gpt-4o-mini"
        />
      </div>

      <div className="btn-row" style={{ marginBottom: 8 }}>
        <button className="btn" onClick={handleLoadModels} disabled={modelListState === 'loading'}>
          加载模型列表
        </button>
        {modelListState && modelListState !== 'loading' && (
          <span className={`status-pill ${modelListState === 'ok' ? 'status-pill--ok' : 'status-pill--error'}`}>
            {modelListMsg}
          </span>
        )}
        {modelListState === 'loading' && <span className="status-pill">{modelListMsg}</span>}
      </div>

      {modelList.length > 0 && (
        <div className="field">
          <label>从刚加载的列表中选择</label>
          <select
            value={form.model}
            onChange={(e) => updateField('model', e.target.value)}
          >
            {modelList.map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
          <small>选择完成后记得点击下方“保存配置”。</small>
        </div>
      )}

      <button
        className="btn"
        style={{ marginBottom: advancedOpen ? 14 : 18 }}
        onClick={() => setAdvancedOpen((v) => !v)}
      >
        {advancedOpen ? '隐藏高级设置' : '高级设置（温度 / 最大令牌数）'}
      </button>

      {advancedOpen && (
        <>
          <div className="field">
            <label>温度 ({form.temperature})</label>
            <input
              type="range"
              min="0"
              max="2"
              step="0.1"
              value={form.temperature}
              onChange={(e) => updateField('temperature', parseFloat(e.target.value))}
            />
            <small>数值越高越随机/更有创造性。角色扮演通常适合 0.8–1.1。</small>
          </div>
          <div className="field">
            <label>最大令牌数（Max tokens）</label>
            <input
              type="number"
              min="100"
              step="100"
              value={form.maxTokens}
              onChange={(e) => updateField('maxTokens', parseInt(e.target.value, 10) || 8192)}
            />
            <small>
              推理模型（如 Gemini 2.5/3.x Pro、o 系列和启用思考的 Claude）会将内部推理计入上限。数值过低可能导致回复为空。默认值为 8192。若仍提示“回复为空（finish_reason: length）”，请尝试设为 30000–60000。
            </small>
          </div>
        </>
      )}

      <div className="btn-row">
        <button className="btn btn--primary" onClick={handleSave}>
          保存配置
        </button>
        <button className="btn" onClick={handleTest} disabled={status === 'testing'}>
          测试连接
        </button>
        {status && status !== 'testing' && (
          <span className={`status-pill status-pill--${status === 'ok' ? 'ok' : 'error'}`}>
            {statusMsg}
          </span>
        )}
        {status === 'testing' && <span className="status-pill">{statusMsg}</span>}
      </div>
    </div>
  )
}
