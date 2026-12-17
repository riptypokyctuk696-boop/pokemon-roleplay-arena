import { startLlmDebugRecord, finishLlmDebugRecord, failLlmDebugRecord } from './llmDebug.js'
import { buildSameLanguageInstruction, storyLanguageInfo } from '../i18n/storyLanguage.js'
// 兼容 OpenAI /chat/completions 格式的接口，包括 OpenAI、OpenRouter、Groq、本地 LM Studio、text-generation-webui 以及兼容该格式的 Gemini 或 Claude 代理。
//
// 浏览器直连需服务端允许跨域。自建服务器或代理可能需要显式启用 CORS。

/**
 * @param {{baseUrl: string, apiKey: string, model: string, temperature?: number, maxTokens?: number}} config
 * @param {Array<{role: 'system'|'user'|'assistant', content: string}>} messages
 * @param {{temperature?: number, maxTokens?: number, signal?: AbortSignal, assistantPrefill?: string}} options
 */

// 端点选择（第 53 版）。接口地址漏填 /v1 时，无跨域响应头的 404 也可能显示为网络错误。只在网络错误、跨域失败或 404 时尝试候选路径，并记住成功的地址。

// 服务器转发（第 56 版）。默认先直接访问。代理未提供跨域响应头或网络失败时，再经部署的 /api-bridge 转发，记住成功路径。
const BRIDGE_PATH = '/api-bridge'

function isLocalOrPrivateHttpHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '')
  return (
    h === 'localhost' ||
    h === 'localhost.' ||
    h === '0.0.0.0' ||
    /^0\./.test(h) ||
    /^127\./.test(h) ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    /^10\./.test(h) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h) ||
    /^192\.168\./.test(h) ||
    /^169\.254\./.test(h) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
    /^(?:fc|fd)[0-9a-f]{2}:/i.test(h) ||
    /^fe[89ab][0-9a-f]:/i.test(h) ||
    /^::ffff:(?:0\.|127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/i.test(h)
  )
}

function isLocalOrPrivateEndpoint(targetUrl) {
  try {
    return isLocalOrPrivateHttpHost(new URL(targetUrl).hostname)
  } catch {
    return false
  }
}

// 加载时清理旧版误缓存的本机和私网转发记录，避免刷新后一直请求错误的转发地址。
const BRIDGE_MEMO_KEY = 'trainer-arena:bridge-needed'
function persistBridgeMemo(set) {
  try { localStorage.setItem(BRIDGE_MEMO_KEY, JSON.stringify([...set])) } catch { /* ignore */ }
}
function loadBridgeMemo() {
  try {
    const raw = localStorage.getItem(BRIDGE_MEMO_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    const all = Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : []
    const cleaned = all.filter((baseUrl) => !isLocalOrPrivateEndpoint(baseUrl))
    if (cleaned.length !== all.length) persistBridgeMemo(new Set(cleaned))
    return new Set(cleaned)
  } catch { return new Set() }
}
const bridgeNeeded = loadBridgeMemo() // 只含可以转发的公网端点。
function forgetBridgeNeeded(baseUrl) {
  if (!bridgeNeeded.delete(baseUrl)) return
  persistBridgeMemo(bridgeNeeded)
}
function rememberBridgeNeeded(baseUrl) {
  // 远程服务器无法访问玩家设备的回环地址或局域网。
  if (isLocalOrPrivateEndpoint(baseUrl)) {
    forgetBridgeNeeded(baseUrl)
    return
  }
  bridgeNeeded.add(baseUrl)
  persistBridgeMemo(bridgeNeeded)
}

// null 表示未知，false 表示当前站点未部署转发服务。
let bridgeDeployed = null

function bridgeAvailable() {
  // 本地 npm run dev 不运行边缘函数，仅部署后可用。
  return typeof window !== 'undefined' && /^https?:/.test(window.location.origin)
}

// HTTPS 页面直连公网 HTTP 会在跨域校验前触发混合内容拦截，直接使用服务器转发。本机和私网地址禁止转发，避免越权访问。
function shouldForceServerBridge(targetUrl) {
  if (typeof window === 'undefined' || window.location?.protocol !== 'https:') return false
  try {
    const url = new URL(targetUrl)
    return url.protocol === 'http:' && !isLocalOrPrivateHttpHost(url.hostname)
  } catch {
    return false
  }
}

async function fetchViaBridge(targetUrl, init) {
  const headers = new Headers(init.headers || {})
  headers.set('x-target-url', targetUrl)
  return fetch(BRIDGE_PATH, { ...init, headers })
}

const endpointMemo = new Map()

function endpointCandidates(baseUrl, path) {
  const base = baseUrl.replace(/\/+$/, '')
  const list = [`${base}/${path}`]
  // 未包含 /v1 或 /v1beta 等版本号时，尝试附加 /v1。
  if (!/\/v\d[\w.]*$/i.test(base)) list.push(`${base}/v1/${path}`)
  return list
}

/** 依次请求候选地址并返回 { res, url }。 */
async function fetchWithEndpointFallback(baseUrl, path, init) {
  const memoKey = `${baseUrl}|${path}`
  const memo = endpointMemo.get(memoKey)
  const candidates = memo ? [memo] : endpointCandidates(baseUrl, path)
  let lastErr = null
  for (let i = 0; i < candidates.length; i++) {
    const url = candidates[i]
    const isLast = i === candidates.length - 1
    try {
      // 已知受 CORS 限制的地址及 HTTPS 页面上的公网 HTTP 接口直接转发，避免混合内容拦截。
      const localOrPrivate = isLocalOrPrivateEndpoint(url)
      if (localOrPrivate) forgetBridgeNeeded(baseUrl)
      const forceBridge = shouldForceServerBridge(url)
      const useBridge = !localOrPrivate && (bridgeNeeded.has(baseUrl) || forceBridge) && bridgeAvailable()
      const res = useBridge ? await fetchViaBridge(url, init) : await fetch(url, init)
      if (useBridge && res.ok) rememberBridgeNeeded(baseUrl)
      // 路由不存在时尝试其他路径，不产生推理费用。
      if (res.status === 404 && !isLast) continue
      endpointMemo.set(memoKey, url)
      return { res, url }
    } catch (netErr) {
      // 直连遇到网络或 CORS 错误时再试服务器转发。公网 HTTP 已在前面处理。
      const localOrPrivate = isLocalOrPrivateEndpoint(url)
      if (localOrPrivate) forgetBridgeNeeded(baseUrl)
      if (!localOrPrivate && bridgeAvailable() && !bridgeNeeded.has(baseUrl) && !shouldForceServerBridge(url)) {
        try {
          const res = await fetchViaBridge(url, init)
          // 若收到单页应用的 HTML 或非 JSON 的 404，提示转发服务尚未部署。
          const ctype = res.headers?.get?.('content-type') ?? ''
          const bridgeMissing = res.status === 404 && !ctype.includes('application/json')
          if (bridgeMissing) {
            bridgeDeployed = false
          } else if (res.status !== 404 || isLast) {
            // 缓存可用的转发路径，后续请求直接复用。
            rememberBridgeNeeded(baseUrl)
            endpointMemo.set(memoKey, url)
            return { res, url }
          }
        } catch { /** 转发也失败时进入后面的错误处理。 */ }
      }
      // 网络错误可能源于路径错误。候选地址全部失败后抛出异常。
      lastErr = netErr
      if (!isLast) continue
      const origin = typeof window !== 'undefined' ? window.location.origin : '当前网站'
      if (localOrPrivate) {
        throw new Error(
          `无法直连本机或局域网 API，原因是 ${netErr.message}. ` +
          `Endpoint ${url} 仅在你的设备或局域网中可用，Trainer Arena 不会通过服务器转发此地址。 ` +
          `请确认代理在正确的设备上运行，允许以下来源跨域访问（CORS）： ${origin}，并已在浏览器中允许访问本地网络。 ` +
          `如果其他浏览器能访问同一地址，请刷新页面。第 139 版起会自动清理第 138 版留下的错误转发缓存。`
        )
      }
      throw new Error(
        `无法访问 API（网络或跨域错误）： ${netErr.message}. ` +
        `请检查接口地址是否符合 http(s)://…/v1 格式， ` +
        `并确认代理允许浏览器从以下来源跨域调用： ${origin} 。 ` +
        `部分代理在 SillyTavern 中由服务器访问，可以正常使用。缺少 Access-Control-Allow-Origin 响应头时，浏览器会拦截网页直连请求。 ` +
        (bridgeDeployed === false
          ? `站点管理员请注意，转发服务 /api-bridge 尚未部署。请上传 functions 目录（Cloudflare Pages）或 netlify 目录及 netlify.toml（Netlify）后重新部署。`
          : `（服务器转发也未成功。请核对接口地址和 API 密钥，或更换代理。）`),
      )
    }
  }
  throw lastErr ?? new Error('无法访问 API。')
}

// 模型推理耗尽输出额度时使用的重试上限（第 55 版）。

// SSE 读取（第 58 版）。边缘函数等待首个响应头的时间有限。经转发时启用流式传输，以便首个数据块到达后即可返回响应头。
async function readSseText(res) {
  const reader = res.body?.getReader?.()
  if (!reader) return null
  const decoder = new TextDecoder()
  let buffer = ''
  let out = ''
  let sawData = false
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? '' // 保留可能未收齐的末行。
    for (const raw of lines) {
      const line = raw.trim()
      if (!line.startsWith('data:')) continue
      const payload = line.slice(5).trim()
      if (!payload || payload === '[DONE]') continue
      sawData = true
      try {
        const j = JSON.parse(payload)
        const d = j?.choices?.[0]?.delta
        let piece = d?.content ?? j?.choices?.[0]?.message?.content ?? ''
        if (Array.isArray(piece)) piece = piece.map((p) => (typeof p === 'string' ? p : p?.text || '')).join('')
        if (typeof piece === 'string') out += piece
      } catch { /** 忽略格式损坏的数据块，继续处理其他块。 */ }
    }
  }
  return sawData ? out : null
}

const RETRY_MIN_TOKENS = 16384

async function chatCompletionCore(config, messages, options = {}) {
  const { baseUrl, apiKey, model } = config
  if (!baseUrl || !model) {
    throw new Error('缺少接口地址或模型。请先打开 API 设置完成配置。')
  }

  // 实际地址由 fetchWithEndpointFallback 选择，包含补齐 /v1 的尝试。
  const temperature = options.temperature ?? config.temperature ?? 0.9
  // 第 55 版把默认上限从 1024 提高到 8192。部分推理模型将内部推理计入 max_tokens，额度耗尽时会返回空正文及 length 结束原因。
  const maxTokens = options.maxTokens ?? config.maxTokens ?? 8192

  // 预填内容作为末尾的 assistant 消息，模型可从此继续。部分 Gemini、Claude 兼容服务支持，要求最后一条为 user 的服务可能忽略或拒绝。
  const prefill = options.assistantPrefill?.trim()
  const finalMessages = prefill ? [...messages, { role: 'assistant', content: prefill }] : messages

  // 仅转发时启用流式传输，保留不支持流式响应的直连代理兼容性。
  const firstCandidate = endpointCandidates(baseUrl, 'chat/completions')[0]
  const willUseBridge = (bridgeNeeded.has(baseUrl) || shouldForceServerBridge(firstCandidate)) && bridgeAvailable()
  const { res, url } = await fetchWithEndpointFallback(baseUrl, 'chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
    },
    body: JSON.stringify({
      model,
      messages: finalMessages,
      temperature,
      max_tokens: maxTokens,
      ...(willUseBridge ? { stream: true } : {}),
    }),
    signal: options.signal,
  })
  if (options._debugCapture) {
    options._debugCapture.endpoint = url
    options._debugCapture.httpStatus = res.status
    options._debugCapture.responseType = res.headers?.get?.('content-type') ?? ''
    options._debugCapture.usedBridge = willUseBridge
  }

  if (!res.ok) {
    // 504 和 524 表示上游超时，应与密钥或路径错误分开提示。
    if (res.status === 524 || res.status === 504) {
      throw new Error(
        `AI 服务器响应超时，连接已中断 (错误 ${res.status}). ` +
        `模型所需时间可能超过网关限制。可在 API 设置中降低最大输出 token 数 ` +
        `（如 8000 至 16000），改用响应更快的 flash 或 mini 模型， ` +
        `或重试本回合。流式响应有助于缩短等待首批数据的时间。`,
      )
    }
    let detail = ''
    try {
      const errJson = await res.json()
      if (options._debugCapture) options._debugCapture.rawResponse = errJson
      detail = errJson?.error?.message || JSON.stringify(errJson)
    } catch {
      detail = await res.text()
      if (options._debugCapture) options._debugCapture.rawResponse = detail
    }
    throw new Error(`API 错误 (${res.status}): ${detail || res.statusText}`)
  }

  // 将 SSE 数据块拼接成正文。
  const respType = res.headers?.get?.('content-type') ?? ''
  if (respType.includes('text/event-stream')) {
    const streamed = await readSseText(res)
    if (options._debugCapture) options._debugCapture.rawResponse = streamed
    if (streamed && streamed.trim()) {
      const t = streamed.trim()
      if (prefill && t.startsWith(prefill)) return `${prefill}${t.slice(prefill.length)}`
      return prefill ? `${prefill}${t}` : t
    }
    // 流结束后仍无文本时给出空响应提示。
    if (options.inspectSemantic) return ''
    if (!options._retried) {
      return chatCompletionCore(config, messages, {
        ...options,
        maxTokens: Math.max(RETRY_MIN_TOKENS, maxTokens * 4),
        _retried: true,
      })
    }
    throw new Error('接口返回了空的流式响应。请在 API 设置中提高最大输出 token 数，或更换模型。')
  }

  const data = await res.json()
  if (options._debugCapture) {
    options._debugCapture.rawResponse = data
    options._debugCapture.finishReason = data?.choices?.[0]?.finish_reason ?? null
    options._debugCapture.usage = data?.usage ?? null
  }
  const choice = data?.choices?.[0]

  // 兼容 message.content 字符串、分段数组及早期接口的 text 字段。
  let text = choice?.message?.content
  if (Array.isArray(text)) {
    text = text.map((p) => (typeof p === 'string' ? p : p?.text || '')).join('')
  }
  if (!text && typeof choice?.text === 'string') {
    text = choice.text
  }
  // reasoning_content 仅用于判断模型是否运行，严禁将推理内容当作正文。
  const hadReasoningOnly = !text && Boolean(choice?.message?.reasoning_content || choice?.message?.reasoning)

  if (!text || !text.trim()) {
    if (options.inspectSemantic) return ''
    const finish = choice?.finish_reason
    // 若推理占满额度导致空正文且原因是 length，允许提高上限再试一次，防止无限重试。
    const canRetry = !options._retried && (finish === 'length' || finish === 'MAX_TOKENS' || hadReasoningOnly)
    if (canRetry) {
      const bumped = Math.max(RETRY_MIN_TOKENS, maxTokens * 4)
      return chatCompletionCore(config, messages, { ...options, maxTokens: bumped, _retried: true })
    }
    const reason = finish ? ` (finish_reason: ${finish})` : ''
    const modelHint = /search/i.test(model)
      ? '提示：名称以 -search 结尾的模型常返回带元数据的搜索结果。需要纯文本时请尝试不带该后缀的版本。'
      : ''
    throw new Error(
      `API 返回空响应${reason}。该模型可能把推理消耗的 token ` +
        `计入输出上限。请前往 API 设置 → 高级，将最大输出 token 数调整到 30000 至 60000， ` +
        `或改用其他模型。${modelHint}`,
    )
  }

  // 部分服务返回的续文包含预填内容，仅当开头完全匹配才去除重复前缀。
  let finalText = text.trim()
  if (prefill && finalText.startsWith(prefill)) {
    finalText = finalText.slice(prefill.length)
  }
  return prefill ? `${prefill}${finalText}` : finalText
}

export async function chatCompletion(config, messages, options = {}) {
  const temperature = options.temperature ?? config?.temperature ?? 0.9
  const maxTokens = options.maxTokens ?? config?.maxTokens ?? 8192
  const prefill = options.assistantPrefill?.trim() || ''
  const debugCapture = {}
  const debugId = startLlmDebugRecord({
    config,
    label: options.debugLabel || (options._retried ? 'LLM retry' : 'LLM request'),
    request: {
      model: config?.model ?? '',
      messages: prefill ? [...(messages ?? []), { role: 'assistant', content: prefill }] : (messages ?? []),
      temperature,
      max_tokens: maxTokens,
      assistantPrefill: prefill || null,
    },
    meta: {
      retried: Boolean(options._retried || options.semanticAttempt > 1),
      debugRole: options.debugRole ?? null,
    },
  })
  try {
    const response = await chatCompletionCore(config, messages, { ...options, _debugCapture: debugCapture })
    const semantic = options.inspectSemantic?.(response)
    if (semantic) {
      debugCapture.semantic = semantic
      if (['malformed', 'noncompliant'].includes(semantic.semanticStatus)) {
        throw new Error('需要完整的状态事件列表')
      }
    }
    finishLlmDebugRecord(debugId, {
      ...(semantic ? { status: semantic.localRepair ? 'repaired · ' + semantic.semanticStatus : semantic.semanticStatus } : {}),
      response,
      rawResponse: debugCapture.rawResponse ?? response,
      meta: {
        retried: Boolean(options._retried || semantic?.attempt > 1),
        debugRole: options.debugRole ?? null,
        ...semantic,
        endpoint: debugCapture.endpoint ?? null,
        httpStatus: debugCapture.httpStatus ?? null,
        responseType: debugCapture.responseType ?? null,
        usedBridge: Boolean(debugCapture.usedBridge),
        finishReason: debugCapture.finishReason ?? null,
        usage: debugCapture.usage ?? null,
      },
    })
    return response
  } catch (error) {
    if (options.inspectSemantic) {
      const semanticStatus = debugCapture.semantic?.semanticStatus
        ?? (options.signal?.aborted ? 'timeout' : debugCapture.httpStatus >= 200 && debugCapture.httpStatus < 300 ? 'malformed' : 'http_error')
      debugCapture.semantic = { ...debugCapture.semantic, semanticStatus, attempt: options.semanticAttempt }
      error = Object.assign(new Error('Semantic ' + semanticStatus + ': ' + error.message), { semanticStatus })
    }
    failLlmDebugRecord(debugId, error, {
      ...(debugCapture.semantic ? { label: options.debugLabel + ' · ' + debugCapture.semantic.semanticStatus } : {}),
      rawResponse: debugCapture.rawResponse ?? null,
      meta: {
        ...debugCapture.semantic,
        retried: Boolean(options._retried || options.semanticAttempt > 1),
        debugRole: options.debugRole ?? null,
        endpoint: debugCapture.endpoint ?? null,
        httpStatus: debugCapture.httpStatus ?? null,
        responseType: debugCapture.responseType ?? null,
        usedBridge: Boolean(debugCapture.usedBridge),
        finishReason: debugCapture.finishReason ?? null,
        usage: debugCapture.usage ?? null,
      },
    })
    throw error
  }
}

/** 连接测试使用与剧情相同的端点，获取模型列表则单独调用 /models。 */
export async function testConnection(config) {
  // 第 53 版改用极短的 POST chat/completions 测试请求，避免 GET /models 正常而实际对话被跨域限制或路由错误拦截。
  if (!config?.model) {
    throw new Error('请先填写或选择模型，再重试。')
  }
  await chatCompletion(config, [{ role: 'user', content: 'ping' }], { maxTokens: 1, temperature: 0 })
  return true
}

/** GET /models 获取并排序模型 ID。端点不可用或响应格式有误时抛错。 */
export async function listModels(config) {
  const { baseUrl, apiKey } = config
  const { res } = await fetchWithEndpointFallback(baseUrl, 'models', {
    headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
  })
  if (!res.ok) {
    throw new Error(`无法获取模型列表 (${res.status} ${res.statusText})`)
  }
  const data = await res.json()
  const list = data?.data ?? data?.models ?? data
  if (!Array.isArray(list)) {
    throw new Error('服务商返回的模型列表不符合 OpenAI 兼容格式。')
  }
  const ids = list.map((m) => m.id || m.name || m).filter(Boolean)
  return [...new Set(ids)].sort()
}

/** 长期记忆调用 OpenAI 兼容的 /embeddings，返回顺序与输入对应。支持兼容代理、vLLM、LM Studio、Ollama /v1、Infinity 及 TEI 等。
 * @param {{baseUrl: string, apiKey?: string, model: string}} config
 * @param {string[]} texts
 * @returns {Promise<number[][]>} */
export async function embedTexts(config, texts) {
  const { baseUrl, apiKey, model } = config ?? {}
  if (!baseUrl || !model) throw new Error('向量嵌入 API 缺少接口地址或模型。')
  if (!texts?.length) return []
  let res
  try {
    ;({ res } = await fetchWithEndpointFallback(baseUrl, 'embeddings', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({ model, input: texts }),
    }))
  } catch (networkErr) {
    throw new Error(`无法调用向量嵌入 API（网络或跨域错误）： ${networkErr.message}`)
  }
  if (!res.ok) {
    // 上游网关超时单独提示。
    if (res.status === 524 || res.status === 504) {
      throw new Error(
        `AI 服务器响应超时，连接已中断 (错误 ${res.status}). ` +
        `模型所需时间可能超过网关限制。可在 API 设置中降低最大输出 token 数 ` +
        `（如 8000 至 16000），改用响应更快的 flash 或 mini 模型， ` +
        `或重试本回合。流式响应有助于缩短等待首批数据的时间。`,
      )
    }
    let detail = ''
    try {
      const j = await res.json()
      detail = j?.error?.message || JSON.stringify(j)
    } catch {
      detail = await res.text()
    }
    throw new Error(`向量嵌入 API 错误 (${res.status}): ${detail || res.statusText}`)
  }
  const data = await res.json()
  const rows = data?.data
  if (!Array.isArray(rows)) throw new Error('向量嵌入接口返回格式错误，缺少 data 数组。')
  // 按 OpenAI 的 index 字段恢复输入顺序。
  const sorted = [...rows].sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
  const vectors = sorted.map((r) => r.embedding)
  if (vectors.some((v) => !Array.isArray(v) || !v.length)) {
    throw new Error('接口返回的向量为空或格式错误。')
  }
  return vectors
}

/** 重排接口兼容 Jina、Cohere、vLLM、Infinity 和 TEI，统一 results/data 与 relevance_score/score 两组响应字段，并按得分降序返回。
 * @param {{baseUrl: string, apiKey?: string, model: string}} config
 * @param {string} query
 * @param {string[]} documents
 * @param {number} topN
 * @returns {Promise<Array<{index: number, score: number}>>} 按分数降序 */
export async function rerankDocs(config, query, documents, topN) {
  const { baseUrl, apiKey, model } = config ?? {}
  if (!baseUrl || !model) throw new Error('重排 API 缺少接口地址或模型。')
  if (!documents?.length) return []
  let res
  try {
    ;({ res } = await fetchWithEndpointFallback(baseUrl, 'rerank', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model,
        query,
        documents,
        top_n: Math.min(topN ?? documents.length, documents.length),
      }),
    }))
  } catch (networkErr) {
    throw new Error(`无法调用重排 API（网络或跨域错误）： ${networkErr.message}`)
  }
  if (!res.ok) {
    // 上游网关超时单独提示。
    if (res.status === 524 || res.status === 504) {
      throw new Error(
        `AI 服务器响应超时，连接已中断 (错误 ${res.status}). ` +
        `模型所需时间可能超过网关限制。可在 API 设置中降低最大输出 token 数 ` +
        `（如 8000 至 16000），改用响应更快的 flash 或 mini 模型， ` +
        `或重试本回合。流式响应有助于缩短等待首批数据的时间。`,
      )
    }
    let detail = ''
    try {
      const j = await res.json()
      detail = j?.error?.message || j?.detail || JSON.stringify(j)
    } catch {
      detail = await res.text()
    }
    throw new Error(
      `重排 API 错误 (${res.status}): ${detail || res.statusText}. ` +
        `请使用 Jina、Cohere 或 vLLM 风格的 {baseUrl}/rerank 端点。`,
    )
  }
  const data = await res.json()
  const rows = data?.results ?? data?.data
  if (!Array.isArray(rows)) {
    throw new Error('重排接口返回格式错误，缺少 results 数组。')
  }
  return rows
    .map((r) => ({
      index: r.index ?? r.document_index ?? 0,
      score: Number(r.relevance_score ?? r.score ?? 0),
    }))
    .sort((a, b) => b.score - a.score)
}


// 第 50 版引入辅助润色，复用原流派战斗模型槽位。保持事实、顺序和对白不变，异常时直接采用原文，避免阻塞剧情。
export async function polishProse(cfg, text, toneNote, pokemonBehaviorNote = '', language = 'zh') {
  if (!cfg?.baseUrl || !cfg?.model || !text?.trim()) return text
  const reply = await chatCompletion(cfg, [
    {
      role: 'system',
      content: [
        `你是宝可梦角色扮演游戏的文字编辑。唯一任务是润色给定正文，使其流畅、自然，符合故事基调。返回润色后的全文。语言不明时使用 ${storyLanguageInfo(language).label}.`,
        buildSameLanguageInstruction(language),
        '必须遵守以下规则。①保留全部内容、事件、信息、专名和数字。②不增删情节与对白，只能在原意不变的前提下调整措辞。③保留原有段落结构。④仅在原文语言内润色，禁止翻译成其他语言。⑤只返回正文，不写引言，不加 Markdown 代码围栏。',
        toneNote ? `遵循以下故事基调： ${toneNote}` : '',
        pokemonBehaviorNote
          ? `保留宝可梦的角色表现。不得删去、反转或淡化已有的性格与亲密度相关行为。参考资料如下。\n${pokemonBehaviorNote}`
          : '',
      ].filter(Boolean).join('\n'),
    },
    { role: 'user', content: text },
  ], { temperature: 0.4, maxTokens: 4000 })
  const out = (reply ?? '').trim()
  // 空回复或长度低于原文一半时保留原文。
  if (!out || out.length < text.length * 0.5) return text
  return out
}
