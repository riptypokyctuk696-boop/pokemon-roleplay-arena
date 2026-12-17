// 背景音乐管理器（第 28 次更新）。全局单例独立于 React，可从开发页或弹窗直接调用。|MusicController 设置标题或地图区域的基础曲目。对战、商店等场景按 ID 临时入栈或出栈，重复调用无副作用，兼容 StrictMode 和每回合的 HP 变动。|依次尝试 MP3、OGG 和下一候选曲目，缺失时静音。首次交互解除自动播放限制，切歌时用两个音频元素交叉淡入淡出约 700 毫秒。|胜负短曲只播放一次，结束后恢复背景音乐。开关和音量持久化到 localStorage，React 可通过 subscribe() 订阅。

const SETTINGS_KEY = 'trainer-arena:music-settings'
const FADE_MS = 700
const FADE_STEP_MS = 50

function loadSettings() {
  try {
    const saved = localStorage.getItem(SETTINGS_KEY)
    if (saved) {
      const parsed = JSON.parse(saved)
      return {
        enabled: parsed.enabled !== false,
        volume: Math.min(1, Math.max(0, Number(parsed.volume ?? 0.5) || 0)),
      }
    }
  } catch { /** 忽略错误 */ }
  return { enabled: true, volume: 0.5 }
}

/** 按 Vite 基础路径拼接音乐文件地址，支持部署在子路径下。第 71 次更新起用 encodeURIComponent 编码文件名，以免空格或带音标的字符在部分服务器和代理上触发 404。 */
function trackUrl(key, ext) {
  const base = (import.meta.env?.BASE_URL ?? '/').replace(/\/+$/, '')
  return `${base}/music/${encodeURIComponent(key)}.${ext}`
}

class MusicManager {
  constructor() {
    this.settings = loadSettings()
    this.baseKeys = null // string[] 或 null，基础背景音乐
    this.overrides = [] // [{id, keys: string[]}]，末项优先
    this.current = null // {key, audio}，正在播放的背景音乐
    this.jingle = null // {audio}，当前优先播放的短曲
    this.probeCache = new Map() // 从曲目键映射到可播放的地址，全部尝试失败则为 null
    this.playSeq = 0 // 只应用最新一次 playList 请求，避免竞态
    this.unlockAttached = false
    this.unlocked = false
    this.listeners = new Set()
    this.fadeTimers = new Set()
  }

  // React 组件的订阅与通知
  subscribe(fn) {
    this.listeners.add(fn)
    return () => this.listeners.delete(fn)
  }
  _notify() {
    for (const fn of this.listeners) {
      try { fn() } catch { /** 忽略错误 */ }
    }
  }
  /** 供界面读取的状态 {enabled, volume, currentKey, locked}。 */
  getState() {
    return {
      enabled: this.settings.enabled,
      volume: this.settings.volume,
      currentKey: this.jingle ? this.jingle.key : this.current?.key ?? null,
      locked: !this.unlocked && this.settings.enabled && Boolean(this._activeKeys()),
    }
  }

  // 设置
  _persist() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)) } catch { /** 忽略错误 */ }
  }
  setEnabled(enabled) {
    this.settings = { ...this.settings, enabled: Boolean(enabled) }
    this._persist()
    if (!enabled) {
      this._stopJingle()
      this._stopCurrent(true)
    } else {
      // 重新启用时清除探测缓存，以便发现用户新增的文件。
      this.probeCache.clear()
      this.refresh()
    }
    this._notify()
  }
  setVolume(volume) {
    const v = Math.min(1, Math.max(0, Number(volume) || 0))
    this.settings = { ...this.settings, volume: v }
    this._persist()
    if (this.current?.audio) this.current.audio.volume = v
    if (this.jingle?.audio) this.jingle.audio.volume = v
    this._notify()
  }

  // 播放场景
  setBase(keys) {
    if (sameKeys(this.baseKeys, keys)) return
    this.baseKeys = keys ? [...keys] : null
    this.refresh()
  }
  pushOverride(id, keys) {
    const existing = this.overrides.find((o) => o.id === id)
    if (existing && sameKeys(existing.keys, keys)) return // 重复操作无副作用
    this.overrides = [...this.overrides.filter((o) => o.id !== id), { id, keys: [...keys] }]
    this.refresh()
  }
  popOverride(id) {
    if (!this.overrides.some((o) => o.id === id)) return
    this.overrides = this.overrides.filter((o) => o.id !== id)
    this.refresh()
  }
  _activeKeys() {
    if (this.overrides.length) return this.overrides[this.overrides.length - 1].keys
    return this.baseKeys
  }

  /** 让当前曲目与场景保持同步。 */
  refresh() {
    if (!this.settings.enabled) return
    if (this.jingle) return // 短曲结束后由 onended 自动刷新
    const keys = this._activeKeys()
    if (!keys?.length) {
      this._stopCurrent(true)
      this._notify()
      return
    }
    // 若当前曲目仍是新列表中第一首可播放的音乐，则继续播放，避免在音乐相同的区域间切换时中断。
    const seq = ++this.playSeq
    this._resolveFirstPlayable(keys).then((resolved) => {
      if (seq !== this.playSeq) return // 有更新的请求
      if (!this.settings.enabled || this.jingle) return
      if (!resolved) {
        this._stopCurrent(true)
        this._notify()
        return
      }
      if (this.current?.key === resolved.key) return // 已在播放目标曲目
      this._crossfadeTo(resolved.key, resolved.url, true)
    })
  }

  /** 播放一次胜负等短曲后自动恢复背景音乐。 */
  playJingle(keys) {
    if (!this.settings.enabled) return
    const seq = ++this.playSeq
    this._resolveFirstPlayable(keys).then((resolved) => {
      if (seq !== this.playSeq) return
      if (!resolved || !this.settings.enabled) return
      this._stopJingle()
      this._stopCurrent(false) // 快速淡出背景音乐
      const audio = new Audio(resolved.url)
      audio.loop = false
      audio.volume = this.settings.volume
      this.jingle = { key: resolved.key, audio }
      const done = () => {
        if (this.jingle?.audio === audio) {
          this.jingle = null
          this.refresh()
          this._notify()
        }
      }
      audio.addEventListener('ended', done)
      audio.addEventListener('error', done)
      this._tryPlay(audio)
      this._notify()
    })
  }

  /** 停止全部播放，供退出应用等场景使用。 */
  stopAll() {
    this._stopJingle()
    this._stopCurrent(true)
    this._notify()
  }

  // 内部方法，检测文件是否可播放
  /** 按序尝试各曲目键，返回首个可用的 {key, url}，全部失败返回 null。 */
  async _resolveFirstPlayable(keys) {
    for (const key of keys) {
      if (this.probeCache.has(key)) {
        const cached = this.probeCache.get(key)
        if (cached) return { key, url: cached }
        continue // 已确认文件不存在，尝试下一首
      }
      for (const ext of ['mp3', 'ogg']) {
        const url = trackUrl(key, ext)
        // eslint-disable-next-line no-await-in-loop
        const ok = await probeAudio(url)
        if (ok) {
          this.probeCache.set(key, url)
          return { key, url }
        }
      }
      this.probeCache.set(key, null)
    }
    return null
  }

  // 内部方法，播放与音量渐变
  _crossfadeTo(key, url, loop) {
    const old = this.current
    const audio = new Audio(url)
    audio.loop = loop
    audio.volume = 0
    this.current = { key, audio }
    this._tryPlay(audio)
    this._fade(audio, 0, this.settings.volume)
    if (old?.audio) this._fadeOutAndStop(old.audio)
    this._notify()
  }
  _stopCurrent(immediate) {
    const old = this.current
    this.current = null
    if (!old?.audio) return
    if (immediate) {
      old.audio.pause()
      old.audio.src = ''
    } else {
      this._fadeOutAndStop(old.audio)
    }
  }
  _stopJingle() {
    const j = this.jingle
    this.jingle = null
    if (j?.audio) {
      j.audio.pause()
      j.audio.src = ''
    }
  }
  _fadeOutAndStop(audio) {
    this._fade(audio, audio.volume, 0, () => {
      audio.pause()
      audio.src = ''
    })
  }
  _fade(audio, from, to, onDone) {
    const steps = Math.max(1, Math.round(FADE_MS / FADE_STEP_MS))
    let i = 0
    audio.volume = clamp01(from)
    const timer = setInterval(() => {
      i += 1
      const t = i / steps
      audio.volume = clamp01(from + (to - from) * t)
      if (i >= steps) {
        clearInterval(timer)
        this.fadeTimers.delete(timer)
        if (onDone) onDone()
      }
    }, FADE_STEP_MS)
    this.fadeTimers.add(timer)
  }

  // 内部方法，解除自动播放限制
  _tryPlay(audio) {
    const p = audio.play()
    if (p?.catch) {
      p.then(() => {
        this.unlocked = true
        this._notify()
      }).catch(() => {
        // 浏览器阻止自动播放时，等待首次交互再重试。
        this._attachUnlock()
        this._notify()
      })
    }
  }
  _attachUnlock() {
    if (this.unlockAttached) return
    this.unlockAttached = true
    const unlock = () => {
      document.removeEventListener('pointerdown', unlock)
      document.removeEventListener('keydown', unlock)
      this.unlockAttached = false
      this.unlocked = true
      // 恢复等待中的音频，短曲优先于背景音乐。
      const target = this.jingle?.audio ?? this.current?.audio
      if (target && this.settings.enabled) {
        const p = target.play()
        if (p?.catch) p.catch(() => { /** 仍被拦截，停止重试 */ })
      }
      this._notify()
    }
    document.addEventListener('pointerdown', unlock)
    document.addEventListener('keydown', unlock)
  }
}

function clamp01(v) {
  return Math.min(1, Math.max(0, v))
}

function sameKeys(a, b) {
  if (a === b) return true
  if (!a || !b) return false
  return a.length === b.length && a.every((k, i) => k === b[i])
}

/** 静音检查音频地址是否存在且可解码。只预加载元数据，遇到 404、文件损坏或单页应用重写返回 HTML 时触发 error。8 秒后超时，避免阻塞后续曲目。 */
function probeAudio(url) {
  return new Promise((resolve) => {
    const a = new Audio()
    a.preload = 'metadata'
    let settled = false
    const finish = (ok) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      a.src = ''
      resolve(ok)
    }
    const timer = setTimeout(() => finish(false), 8000)
    a.addEventListener('loadedmetadata', () => finish(true))
    a.addEventListener('canplay', () => finish(true))
    a.addEventListener('error', () => finish(false))
    a.src = url
  })
}

/** 全应用共用的单例。 */
export const musicManager = new MusicManager()
