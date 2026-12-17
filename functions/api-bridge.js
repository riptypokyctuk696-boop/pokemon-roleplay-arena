// Cloudflare Pages 的 /api-bridge 转发入口（第 57 版），与 Workers 共用。
//
// 浏览器会拦截缺少 Access-Control-Allow-Origin 的响应。这里与 SillyTavern 类似，通过服务器转发。
//
// 仅转发本站到公网 HTTP 或 HTTPS 的请求。拒绝内部地址，不记录密钥。

const ALLOWED_METHODS = 'POST, GET, OPTIONS'

function corsHeaders(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': ALLOWED_METHODS,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-target-url, x-api-key',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

function json(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
  })
}

function isPrivateHost(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '')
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

function targetError(targetUrl) {
  if (!['http:', 'https:'].includes(targetUrl.protocol)) return '仅支持 HTTP 或 HTTPS 地址。'
  if (targetUrl.username || targetUrl.password) return '网址中不能直接包含登录信息。'
  if (isPrivateHost(targetUrl.hostname)) return '禁止通过转发服务访问本机或内网地址。'
  return ''
}

async function fetchPublicTarget(startUrl, init, maxRedirects = 4) {
  let current = startUrl
  let requestInit = { ...init }
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const problem = targetError(current)
    if (problem) throw new Error(problem)

    const upstream = await fetch(current.toString(), { ...requestInit, redirect: 'manual' })
    if (![301, 302, 303, 307, 308].includes(upstream.status)) return upstream

    const location = upstream.headers.get('location')
    if (!location) return upstream
    if (hop === maxRedirects) throw new Error('目标地址重定向次数过多。')

    const next = new URL(location, current)
    const redirectProblem = targetError(next)
    if (redirectProblem) throw new Error(`已拦截重定向： ${redirectProblem}`)

    // 重定向到其他主机时不转发密钥。
    if (next.origin !== current.origin) {
      const headers = new Headers(requestInit.headers || {})
      headers.delete('authorization')
      headers.delete('x-api-key')
      requestInit = { ...requestInit, headers }
    }

    // 按浏览器惯例处理重定向。303 和 POST 后的 301、302 改用 GET，307 和 308 保留原方法和正文。
    const method = String(requestInit.method || 'GET').toUpperCase()
    if (upstream.status === 303 || ((upstream.status === 301 || upstream.status === 302) && method === 'POST')) {
      const headers = new Headers(requestInit.headers || {})
      headers.delete('content-type')
      requestInit = { ...requestInit, method: 'GET', body: undefined, headers }
    }
    current = next
  }
  throw new Error('目标地址重定向次数过多。')
}

export async function onRequest(context) {
  const { request } = context
  const selfOrigin = new URL(request.url).origin
  const origin = request.headers.get('origin') || ''

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(origin || selfOrigin) })
  }

  // 校验来源，防止成为对外开放的代理。
  if (origin && origin !== selfOrigin) {
    return json({ error: { message: '当前来源无权使用转发服务。' } }, 403, origin)
  }

  const target = request.headers.get('x-target-url')
  // 直接打开且未指定目标时返回部署检查信息。
  if (!target) {
    return json(
      { ok: true, bridge: 'online', message: '跨域转发服务正常。缺少 x-target-url 请求头，直接打开时属于正常现象。' },
      200,
      origin || selfOrigin,
    )
  }

  let targetUrl
  try {
    targetUrl = new URL(target)
  } catch {
    return json({ error: { message: 'x-target-url 不是有效的网址。' } }, 400, origin || selfOrigin)
  }
  const problem = targetError(targetUrl)
  if (problem) {
    return json({ error: { message: problem } }, 400, origin || selfOrigin)
  }

  const forwardHeaders = new Headers()
  const auth = request.headers.get('authorization')
  if (auth) forwardHeaders.set('authorization', auth)
  const apiKey = request.headers.get('x-api-key')
  if (apiKey) forwardHeaders.set('x-api-key', apiKey)
  const ct = request.headers.get('content-type')
  if (ct) forwardHeaders.set('content-type', ct)
  forwardHeaders.set('accept', 'application/json')

  try {
    const upstream = await fetchPublicTarget(targetUrl, {
      method: request.method,
      headers: forwardHeaders,
      body: request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer(),
    })
    const outHeaders = new Headers(corsHeaders(origin || selfOrigin))
    outHeaders.set('content-type', upstream.headers.get('content-type') || 'application/json')
    return new Response(upstream.body, { status: upstream.status, headers: outHeaders })
  } catch (err) {
    return json(
      { error: { message: `服务器无法访问目标地址： ${err.message}` } },
      502,
      origin || selfOrigin,
    )
  }
}
