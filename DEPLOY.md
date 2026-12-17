# 部署 Trainer Arena

应用由 Vite 构建为单页站点。先确认玩家使用的模型接口能否从浏览器直接访问，再选择部署方式。只有需要中转时才要部署 `/api-bridge`。

| 方式 | 发布内容 | 仓库中对应的中转实现 |
| --- | --- | --- |
| Cloudflare Workers | `dist/` 与 Worker | `wrangler.jsonc`、`worker/index.js`、`functions/api-bridge.js` |
| Cloudflare Pages | `dist/` 与 Pages Functions | 仓库根目录下的 `functions/api-bridge.js` |
| Netlify | `dist/` 与 Edge Function | `netlify.toml`、`netlify/edge-functions/api-bridge.ts` |
| Vercel 静态部署、GitHub Pages 或普通静态服务器 | `dist/` 中的文件 | 仓库没有为这些方式配置中转，模型服务需支持浏览器直连 |

## 发布前准备

1. 在项目根目录安装与锁文件一致的依赖，执行静态检查、回归测试和生产构建。

   ```bash
   npm ci
   npm run lint
   node --test tests/*.test.mjs
   node test-dot70.mjs
   npm run build
   ```

2. 运行 `npm run preview`，按终端提示访问本地预览。Vite 开发与预览服务器不会执行本仓库的云端中转函数。
3. 核对 `dist/` 内的页面、脚本、[地区地图](public/maps/README.txt)和[背景音乐](public/music/README.txt)。请确认公开发布的素材已获授权。图鉴、招式数据和精灵图还可能访问 Pokémon Showdown。
4. 检查待发布的文件。不要将私人密钥、存档或调试日志提交到仓库。每位玩家在「API 设置」中自行填入接口、模型和必要的密钥。

## 方式一　Cloudflare Workers

项目已提供带静态资源的 Worker 配置。需要同源中转时可以直接复用。

1. 将源码连同 `wrangler.jsonc`、`worker/` 和 `functions/` 放入部署仓库。核对 `wrangler.jsonc` 中的项目名 `pokemon-roleplay-arena` 是否与目标一致。
2. 在 [Cloudflare 控制台](https://dash.cloudflare.com/) 中选择 Workers 项目，关联该仓库和要发布的分支。将构建命令设为 `npm run build`，部署命令设为 `npx wrangler deploy`。
3. 也可在已登录目标账号的本地环境中先构建，再执行 `npx wrangler deploy`。核对输出中的站点域名。
4. 保留 `assets.directory` 指向 `./dist`，绑定名为 `ASSETS`。`worker/index.js` 对 `/api-bridge` 调用共用函数，其余请求交给静态资源服务。保留 `run_worker_first` 中的 `/api-bridge`，避免单页回退把健康检查变成游戏首页。

## 方式二　Cloudflare Pages

如果使用 Pages 项目，将项目根目录指向含 `package.json` 与 `functions/` 的仓库目录。构建命令为 `npm run build`，输出目录为 `dist`。确认发布流程处理了 `functions/api-bridge.js`。只复制 `dist/` 的静态文件不会带上函数。若项目使用 Workers 的部署流程，请按上一节配置。

## 方式三　Netlify

在 [Netlify](https://app.netlify.com/) 导入仓库并保留根目录的 `netlify.toml`。其中已经配置构建命令 `npm run build`、发布目录 `dist`，并把 `/api-bridge` 映射到 `netlify/edge-functions/api-bridge.ts`。发布后核对函数和路由是否生效。只需静态页面时也可以上传构建后的 `dist/`。

历史测试曾出现长篇回复迟迟没有响应头，导致中转超时。客户端在预先判定需要中转时会为聊天请求开启流式传输。上游是否及时返回首段数据仍会影响结果。旧版记录中的超时、价格和配额只反映当时环境，部署前请按实际账户核对。

## 方式四　Vercel 或其他静态托管

在 [Vercel](https://vercel.com/) 新建项目并选择代码仓库。按 Vite 项目设置构建命令 `npm run build` 和输出目录 `dist`。使用其他静态服务器时，把 `dist/` 的内容放在站点根目录，并用能从该域名直接访问的模型接口测试一轮剧情。

## 方式五　GitHub Pages

若站点位于 `https://用户名.github.io/pokemon-roleplay-arena/`，在 `vite.config.js` 的 `defineConfig` 对象中加入 `base: '/pokemon-roleplay-arena/',`。请按实际仓库名替换路径。使用根域名时保留默认值。

可用现有工作流发布 `dist/`，也可在确认远端仓库和发布分支后使用下面的命令。第二条会更新远端 Pages 分支。

```bash
npm run build
npx gh-pages -d dist
```

在仓库的 Pages 设置中核对所选分支或工作流。检查脚本、地图和音乐路径是否包含正确的仓库名前缀。

## 验证中转和模型连接

在启用了中转的站点打开 `https://你的域名/api-bridge`。把「你的域名」换成实际主机名，路径从站点根目录开始。

| 观察结果 | 下一步 |
| --- | --- |
| JSON 包含 `"ok":true` 和 `"bridge":"online"` | 路由已响应。回到游戏测试实际模型连接并生成一轮正文。 |
| 返回游戏首页或 HTML | 检查单页回退规则、Workers 的 `run_worker_first` 和函数路径。 |
| 返回 404 | 确认发布中包含所选平台的函数与配置文件。仅静态部署时使用支持直连的接口。 |
| 能连通但生成失败 | 检查基础地址是否需要 `/v1`、聊天模型权限、响应格式、输出长度和上游耗时。只列出模型无法验证正文生成。 |

- 公网接口通常先直连。发生网络或跨域错误时客户端可能尝试中转，并在浏览器中记住需要中转的地址。HTTPS 页面访问公网 HTTP 接口时会优先尝试中转。此时中转到上游的链路没有 HTTPS 加密，请优先使用可信的 HTTPS 服务。
- 本机与局域网地址只从玩家设备直连。远端 Worker 无法代替玩家连接其电脑上的 `127.0.0.1`。请在本地模型服务上核对允许访问的站点来源。
- 站点中转会接收要转发的请求、故事内容和鉴权信息。健康检查仅说明路由可达。公开部署时应另行评估访问控制、流量和日志留存。

## 更新与存档迁移

存档保存在玩家浏览器的 `localStorage` 与 IndexedDB。发布前请提醒玩家导出备份。更换域名、协议、端口、浏览器或用户配置后，需用备份迁移。更新后强制刷新，依次检查开局、继续旅程、单打与双打、物品结算、暂停恢复和存档导入。旧版指引中的 `?dev=1` 已不再启用开发页。

更多排查方法见[项目交接说明](BAN_GIAO_DU_AN.md)。
