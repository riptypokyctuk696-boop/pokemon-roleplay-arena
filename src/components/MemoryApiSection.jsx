import React, { useEffect, useState } from 'react'
import { listModels, embedTexts, rerankDocs } from '../services/aiClient.js'
import { getMemoryCount, clearMemory, subscribeMemory } from '../utils/storyMemory.js'
import PokemonToggle from './PokemonToggle.jsx'

// 第 29 版，长期记忆配置
// 正文的检索增强生成使用两个接口。启用记忆需提供兼容 OpenAI 的 POST /embeddings，将各回合转为向量并保存。
// 可选的 POST /rerank 兼容 Jina、Cohere 和 vLLM，对检索到的记忆再次评分。
// 每个接口都可通过 GET /models 加载模型列表，并发起实际请求测试连接。

function MemoryApiField({ label, hint, value, onChange, onTest, testLabel }) {
  const enabled = Boolean(value)
  const [models, setModels] = useState(null)
  const [loadingModels, setLoadingModels] = useState(false)
  const [modelsError, setModelsError] = useState(null)
  const [testState, setTestState] = useState(null) // {ok, msg}
  const [testing, setTesting] = useState(false)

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
      // 部分重排序服务（如 Jina）不提供 GET /models，可手动填写模型名。
      setModelsError(`${err.message} （仍可手动输入模型名称）`)
      setModels(null)
    } finally {
      setLoadingModels(false)
    }
  }

  async function handleTest() {
    if (!value?.baseUrl || !value?.model) {
      setTestState({ ok: false, msg: '请先填写基础地址和模型名称。' })
      return
    }
    setTesting(true)
    setTestState(null)
    try {
      const msg = await onTest(value)
      setTestState({ ok: true, msg })
    } catch (err) {
      setTestState({ ok: false, msg: err.message })
    } finally {
      setTesting(false)
    }
  }

  return (
    <div style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 12, marginTop: 10, background: 'rgba(255,255,255,0.01)' }}>
      <PokemonToggle
        checked={enabled}
        onChange={(next) => onChange(next ? { baseUrl: '', apiKey: '', model: '' } : null)}
        label={label}
        hint={hint}
      />
      {enabled && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <input
            value={value.baseUrl}
            onChange={(e) => onChange({ ...value, baseUrl: e.target.value })}
            placeholder="基础地址，例如 https://api.openai.com/v1"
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button className="btn" onClick={handleTest} disabled={testing} style={{ whiteSpace: 'nowrap' }}>
              {testing ? '正在测试…' : testLabel}
            </button>
            {testState && (
              <small style={{ color: testState.ok ? 'var(--mint)' : '#d94f4f' }}>{testState.msg}</small>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default function MemoryApiSection({ memoryApiConfig, setMemoryApiConfig }) {
  const [count, setCount] = useState(() => getMemoryCount())
  useEffect(() => {
    const unsub = subscribeMemory(() => setCount(getMemoryCount()))
    setCount(getMemoryCount())
    return unsub
  }, [])

  return (
    <div className="field">
      <label>正文长期记忆（Embedding + Rerank）</label>
      <small>
        开启嵌入服务（Embedding）后，每个剧情回合都会存为一条记忆。剧情变长时，应用只发送近期消息，并自动检索相关的过往情节，帮助 AI 记住故事脉络。还可使用重排序（Rerank）提高检索准确性。
      </small>
      <MemoryApiField
        label="嵌入 API（Embedding）— 启用长期记忆"
        hint="使用兼容 OpenAI 的 POST /embeddings 接口，例如 OpenAI text-embedding-3-small、vLLM、Ollama /v1、LM Studio 或 Infinity。"
        value={memoryApiConfig.embedding}
        onChange={(v) => setMemoryApiConfig({ ...memoryApiConfig, embedding: v })}
        testLabel="测试嵌入服务"
        onTest={async (cfg) => {
          const [vec] = await embedTexts(cfg, ['你好，这是一条记忆测试句。'])
          return `成功，向量为 ${vec.length} 维。`
        }}
      />
      <MemoryApiField
        label="重排序 API（Rerank）— 重新评估相关度（可选）"
        hint="使用 Jina、Cohere、vLLM 或 Infinity 风格的 POST /rerank 接口。未配置时仅使用余弦相似度。"
        value={memoryApiConfig.rerank}
        onChange={(v) => setMemoryApiConfig({ ...memoryApiConfig, rerank: v })}
        testLabel="测试重排序"
        onTest={async (cfg) => {
          const ranked = await rerankDocs(cfg, '皮卡丘用了什么招式？', [
            '皮卡丘朝对手使出了十万伏特。',
            '今天天气很好，适合散步。',
          ], 2)
          const top = ranked[0]
          return `成功，已对 ${ranked.length} 个片段进行排序（最高分 ${top.score.toFixed(3)}).`
        }}
      />
      <div
        style={{
          border: '1px solid var(--line)', borderRadius: 8, padding: 10, marginTop: 8,
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
        }}
      >
        <small style={{ color: 'var(--text-mid)' }}>
          已保存记忆： <b style={{ color: 'var(--mint)' }}>{count}</b>
          {' '}（开始新故事时自动清空；上限 400，满后删除最旧记忆）
        </small>
        <button
          className="btn"
          style={{ whiteSpace: 'nowrap' }}
          onClick={() => {
            if (window.confirm('删除全部长期记忆？（不会影响当前显示的故事内容。）')) {
              clearMemory()
            }
          }}
        >
          🗑 删除记忆
        </button>
      </div>
    </div>
  )
}
