import React, { useState } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { listModels } from '../services/aiClient.js'
import { extractSemanticStateEvents } from '../services/semanticStateEngine.js'
import PokemonToggle from './PokemonToggle.jsx'

const EMPTY_CONFIG = { baseUrl: '', apiKey: '', model: '' }

function StateApiSlot({ number, config, setConfig }) {
  const enabled = Boolean(config)
  const cfg = config ?? EMPTY_CONFIG
  const [models, setModels] = useState(null)
  const [loadingModels, setLoadingModels] = useState(false)
  const [modelsError, setModelsError] = useState(null)
  const [test, setTest] = useState(null)
  const [testing, setTesting] = useState(false)

  function update(patch) {
    setConfig({ ...cfg, ...patch })
  }

  async function handleLoadModels() {
    if (!cfg.baseUrl) {
      setModelsError('请先填写基础地址。')
      return
    }
    setLoadingModels(true)
    setModelsError(null)
    try {
      const ids = await listModels({ baseUrl: cfg.baseUrl, apiKey: cfg.apiKey })
      setModels(ids)
      if (!ids.length) setModelsError('服务商返回了空列表。')
    } catch (err) {
      setModelsError(`${err.message} （仍可手动输入模型名称）`)
      setModels(null)
    } finally {
      setLoadingModels(false)
    }
  }

  async function handleTest() {
    if (!cfg.baseUrl || !cfg.model) {
      setTest({ ok: false, msg: '请先填写基础地址和模型名称。' })
      return
    }
    setTesting(true)
    setTest(null)
    try {
      const result = await extractSemanticStateEvents(cfg, {
        storyText: '你付给女店主 300 宝可元，拿到 2 个精灵球和一张店主手写的贵宾车票。随后你吃饱了饭，把剩下的食物给了卡蒂狗。',
        userText: '我买了点东西，然后歇了歇脚。',
        appliedState: {},
        stateSnapshot: { money: 1000, inventory: [], party: [{ name: 'Growlithe', level: 10, friendship: 70 }] },
        mode: 'anime',
        scanMode: number === 1 ? 'extractor' : 'auditor',
      })
      setTest(result.acceptedCount > 0
        ? { ok: true, msg: `成功，语义引擎识别出 ${result.acceptedCount}/${result.proposedCount} 个事件（包括自创道具）。` }
        : { ok: false, msg: '模型已回复，但没有从测试文本中识别出状态事件。' })
    } catch (err) {
      setTest({ ok: false, msg: err.message })
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="panel" style={{ padding: 10, marginTop: 8 }}>
      <PokemonToggle
        checked={enabled}
        onChange={(next) => setConfig(next ? { ...EMPTY_CONFIG } : null)}
        label={`启用 AI 变量检查 ${number}`}
        hint={enabled
          ? `语义引擎 ${number} 直接读取自然语言正文，无需标签或逐字引文，支持自创实体。`
          : number === 1 ? '关闭：系统使用备用/默认 API 路线。' : '关闭：只使用一个 AI 检查变量。'}
      />
      {enabled && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <input value={cfg.baseUrl} onChange={(e) => update({ baseUrl: e.target.value })} placeholder="基础地址，例如 https://api.openai.com/v1" />
          <input value={cfg.apiKey} onChange={(e) => update({ apiKey: e.target.value })} placeholder="API 密钥" type="password" />
          <div style={{ display: 'flex', gap: 6 }}>
            <input value={cfg.model} onChange={(e) => update({ model: e.target.value })} placeholder="模型" style={{ flex: 1 }} />
            <button className="btn" onClick={handleLoadModels} disabled={loadingModels} style={{ whiteSpace: 'nowrap' }}>
              {loadingModels ? '正在加载…' : '加载模型'}
            </button>
          </div>
          {models?.length > 0 && (
            <select value={cfg.model} onChange={(e) => update({ model: e.target.value })}>
              <option value="">— 从 {models.length} 个模型中选择 —</option>
              {models.map((id) => <option key={id} value={id}>{id}</option>)}
            </select>
          )}
          {modelsError && <small style={{ color: '#d94f4f' }}>{modelsError}</small>}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn" onClick={handleTest} disabled={testing} style={{ whiteSpace: 'nowrap' }}>
              {testing ? '正在测试…' : '测试提取'}
            </button>
            {test && <small style={{ color: test.ok ? 'var(--mint)' : '#d94f4f' }}>{test.msg}</small>}
          </div>
        </div>
      )}
    </div>
  )
}

export default function StateApiSection() {
  const { stateApiConfig, setStateApiConfig, stateApiConfig2, setStateApiConfig2 } = useGame()
  return (
    <div className="field">
      <label>语义状态引擎</label>
      <small>
        主更新流程直接读取屏幕上显示的正文，提取有意义的事件，无需模型生成 [[TAG]]。引擎支持跨句理解和自创实体、道具，并独立提交每个事件。第二个接口会核查最新的事件记录，补回遗漏。
      </small>
      <StateApiSlot number={1} config={stateApiConfig} setConfig={setStateApiConfig} />
      <StateApiSlot number={2} config={stateApiConfig2} setConfig={setStateApiConfig2} />
    </div>
  )
}
