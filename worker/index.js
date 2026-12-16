// Cloudflare Workers 入口（第 59 版）。已有 Pages 项目仍可沿用原部署方式。
//
// /api-bridge 复用 Pages 转发实现，其他请求交给静态资源服务。

import { onRequest as bridgeHandler } from '../functions/api-bridge.js'

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    if (url.pathname === '/api-bridge') {
      return bridgeHandler({ request, env, ctx })
    }
    return env.ASSETS.fetch(request)
  },
}
