import { normalizeGameMode } from './gameModes.js'

export const DEFAULT_WORLD_PROGRESS = {
  badgeTracking: true,
  badges: [],
  quests: [],
  factions: [],
  wanted: { level: 0, bounty: 0, regions: [], history: [] },
  legendaryPermits: [],
}

const idPart = (value) => String(value ?? '').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || 0))

export function normalizeWorldProgress(value) {
  const raw = value ?? {}
  return {
    ...DEFAULT_WORLD_PROGRESS,
    ...raw,
    badgeTracking: raw.badgeTracking !== false,
    badges: Array.isArray(raw.badges) ? raw.badges.map((item) => ({ ...item })) : [],
    quests: Array.isArray(raw.quests) ? raw.quests.map((item) => ({ ...item })) : [],
    factions: Array.isArray(raw.factions) ? raw.factions.map((item) => ({ ...item })) : [],
    wanted: {
      ...DEFAULT_WORLD_PROGRESS.wanted,
      ...(raw.wanted ?? {}),
      regions: [...(raw.wanted?.regions ?? [])],
      history: (raw.wanted?.history ?? []).map((item) => ({ ...item })),
    },
    legendaryPermits: Array.isArray(raw.legendaryPermits) ? [...raw.legendaryPermits] : [],
  }
}

function parseFields(fields) {
  const out = {}
  for (const segment of String(fields ?? '').split('|')) {
    const at = segment.indexOf('=')
    if (at <= 0) continue
    out[segment.slice(0, at).trim().toLowerCase()] = segment.slice(at + 1).trim()
  }
  return out
}

export function parseBadgeDirective(name, fields = '') {
  const data = parseFields(fields)
  return { id: `badge-${idPart(data.region)}-${idPart(name)}`, name: String(name).trim(), region: data.region ?? '', gym: data.gym ?? '', leader: data.leader ?? '' }
}

export function parseQuestDirective(id, fields = '') {
  const data = parseFields(fields)
  return {
    id: idPart(id) || `quest-${Date.now().toString(36)}`,
    status: ['active', 'completed', 'failed', 'paused'].includes(data.status) ? data.status : 'active',
    title: data.title ?? String(id).trim(),
    giver: data.giver ?? '',
    objective: data.objective ?? '',
    reward: data.reward ?? '',
    region: data.region ?? '',
  }
}

export function applyWorldDirectives(current, parsed, options = {}) {
  const next = normalizeWorldProgress(current)
  const mode = normalizeGameMode(options.mode)
  const turn = Number(options.turn) || 0
  const date = options.date ? { ...options.date } : null

  if (next.badgeTracking) {
    for (const badge of parsed.badges ?? []) {
      const at = next.badges.findIndex((item) => item.id === badge.id || item.name.toLowerCase() === badge.name.toLowerCase())
      const record = { ...badge, earnedTurn: turn, earnedDate: date }
      if (at >= 0) next.badges[at] = { ...next.badges[at], ...record }
      else next.badges.push(record)
    }
  }

  for (const quest of parsed.quests ?? []) {
    const at = next.quests.findIndex((item) => item.id === quest.id)
    const record = { ...(at >= 0 ? next.quests[at] : {}), ...quest, updatedTurn: turn, updatedDate: date }
    if (at >= 0) next.quests[at] = record
    else next.quests.push(record)
  }

  for (const rep of parsed.reputations ?? []) {
    const at = next.factions.findIndex((item) => item.name.toLowerCase() === rep.name.toLowerCase())
    const delta = Number(rep.delta) || 0
    if (at >= 0) next.factions[at] = { ...next.factions[at], reputation: clamp(next.factions[at].reputation + delta, -100, 100), note: rep.note || next.factions[at].note, updatedTurn: turn }
    else next.factions.push({ id: `faction-${idPart(rep.name)}`, name: rep.name, reputation: delta, note: rep.note ?? '', updatedTurn: turn })
  }

  for (const wanted of parsed.wanted ?? []) {
    const delta = Number(wanted.delta) || 0
    next.wanted.level = clamp(next.wanted.level + delta, 0, mode === 'realistic' ? 5 : 3)
    next.wanted.bounty = Math.max(0, next.wanted.bounty + clamp(wanted.bounty, -9999999, 9999999))
    if (wanted.region && !next.wanted.regions.includes(wanted.region)) next.wanted.regions.push(wanted.region)
    if (wanted.reason) next.wanted.history = [...next.wanted.history, { delta, reason: wanted.reason, region: wanted.region, turn, date }]
  }
  if (mode === 'realistic') {
    for (const access of parsed.legendaryAccess ?? []) {
      const species = String(access.species ?? '').trim().toLowerCase()
      if (!species) continue
      const record = { species, reason: access.reason ?? '', grantedTurn: turn, grantedDate: date }
      const at = next.legendaryPermits.findIndex((permit) => (typeof permit === 'string' ? permit : permit?.species) === species)
      if (at >= 0) next.legendaryPermits[at] = record
      else next.legendaryPermits.push(record)
    }
  }
  if (next.wanted.level === 0) {
    next.wanted.bounty = 0
    next.wanted.regions = []
  }
  return next
}

export function buildWorldProgressNote(progress, modeValue) {
  const state = normalizeWorldProgress(progress)
  const mode = normalizeGameMode(modeValue)
  const active = state.quests.filter((q) => q.status === 'active')
  const factions = state.factions.filter((f) => Math.abs(f.reputation) >= 10)
  return [
    '[系统：世界日志记录了已确认的事实。保持前后一致，不要提到本条注释。]',
    `模式： ${mode}。徽章数： ${state.badges.length}${state.badgeTracking ? '' : '（玩家已关闭追踪）'}。`,
    active.length ? `当前任务： ${active.map((q) => `${q.title}${q.objective ? ` — ${q.objective}` : ''}`).join('、')}。` : '当前没有进行中的任务。',
    factions.length ? `重要阵营声望： ${factions.map((f) => `${f.name} ${f.reputation > 0 ? '+' : ''}${f.reputation}`).join('、')}。` : '',
    state.wanted.level > 0 ? `通缉等级 ${state.wanted.level}/5，悬赏 ${state.wanted.bounty}，适用地区： ${state.wanted.regions.join(', ') || '未知'}。警方和相关组织应作出相应反应。` : '目前未被通缉。',
  ].filter(Boolean).join('\n')
}

export function directorPriority(progress) {
  const state = normalizeWorldProgress(progress)
  if (state.wanted.level >= 3) return `优先呈现通缉等级 ${state.wanted.level} 带来的后果，如证件检查、巡逻、居民警惕或赏金猎人出现。避免插入无关的随机事件。`
  const urgent = state.quests.find((q) => q.status === 'active' && /khẩn|gấp|deadline|trước/i.test(`${q.title} ${q.objective}`))
  if (urgent) return `优先推进紧急任务“${urgent.title}”，给出具体迹象或后果，不替玩家解决问题。`
  const active = state.quests.find((q) => q.status === 'active')
  if (active) return `若需要推动剧情，优先为任务“${active.title}”提供一条小线索，避免无关的随机事件。`
  return ''
}
