import { parseBadgeDirective, parseQuestDirective } from '../data/worldProgress.js'
import { normalizePokemonGender } from '../data/pokemonGender.js'
import { getBossTier } from '../data/bossTiers.js'

// 正文中的状态协议（第 24 次更新）。兼容旧版消息末尾的状态标签。应用解析这些标签，更新游戏面板并从正文隐藏标签。[[MONEY +500]] 表示收款，负数表示付款。[[REL Misty=-15 | 在道馆争吵]] 记录好感度和可选备注。[[BODY leftArm=+25]] 表示伤势加重，负数表示恢复，部位由 BODY_PART_KEYS 定义。[[SHOP 华蓝市商店]] 表示已经进店，可开启购物界面。[[EVOLVE Froakie | Frogadier]] 仅更新原个体，[[FRIEND Froakie | +5 | 更加信任]] 调整亲密度，范围为 0 至 255。

export const BODY_PART_KEYS = ['head', 'torso', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg']

export const STORY_STATE_INSTRUCTION = `语义引擎与状态同步
- 用自然清晰的文字描述实际发生的事情。写明谁获得或失去了什么、钱款是否已经收付、哪只宝可梦发生了变化、角色身在何处，以及任务或 NPC 有何变动。
- 不要在叙述中自行添加 [[MONEY]]、[[ITEM]]、[[POKEMON]]、[[REL]] 等标签。正文显示后，应用会通过语义状态引擎读取正文并自动更新状态。
- 只要正文已经确认，玩家自创的物品、票券、设备、头衔、资产、NPC 和概念都有效。不要擅自改用数据库中名称相近的对象。
- 区分已完成的事件与计划、标价或承诺。交易完成时写清总金额或余额。收到物品时写明名称和已知数量。
- 为兼容旧版预设，应用仍可读取它们自动生成的旧标签。无需自行生成。
- [[BATTLE]] 等专用交互标记仍须遵守相应的对战说明。`

// 第 47 次更新。模型也会在句中插入标签，尤其是在泄漏思考内容时。用成对的双中括号匹配，去掉行首行尾限制，以免遗漏状态变化或将标签显示在界面上。
const MONEY_RE = /\[\[\s*MONEY\s*([+-]?\d+)\s*\]\]/gi
const POKEMON_RE = /\[\[\s*POKEMON\s+([^\]|]+?)\s*\|\s*Lv\.?\s*(\d+)\s*(?:\|\s*(?:giới\s*tính|gioi\s*tinh|gender|性别|性別)\s*=\s*([^\]|]+?))?\s*\]\]/gi
// 第 76 次更新。进化须替换对应个体，不能新增另一只宝可梦。
const EVOLVE_RE = /\[\[\s*(?:EVOLVE|EVOLUTION|TIẾN\s*(?:H[ÓO]A|HO[ÁA])|TIEN\s*HOA)\s+([^\]|]+?)\s*\|\s*([^\]]+?)\s*\]\]/gi
// 第 73 次更新。修改所持宝可梦的等级。以往重复使用 POKEMON 标签会被误认为重复获得同种个体，导致升级失效。
const LEVEL_RE = /\[\[\s*(?:LEVEL|LV|CẤP|CAP)\s+([^\]|]+?)\s*\|\s*(?:Lv\.?\s*)?([+-]?\d+)\s*\]\]/gi
const EQUIP_RE = /\[\[\s*(?:EQUIP|HOLD|TRANG\s*BỊ|TRANG\s*BI)\s+([^\]|]+?)\s*\|\s*([^\]]+?)\s*\]\]/gi
const UNEQUIP_RE = /\[\[\s*(?:UNEQUIP|UNHOLD|THÁO\s*TRANG\s*BỊ|THAO\s*TRANG\s*BI)\s+([^\]]+?)\s*\]\]/gi
const FRIEND_RE = /\[\[\s*(?:FRIEND|FRIENDSHIP|BOND|THÂN\s*MẬT|THAN\s*MAT)\s+([^\]|]+?)\s*\|\s*([+-]?\d+)\s*(?:\|\s*([^\]]*?))?\s*\]\]/gi
const DATE_ADV_RE = /\[\[\s*DATE\s*\+\s*(\d+)\s*\]\]/gi
// 第 67 次更新。主动训练会让宝可梦获得经验值，强度为 1 至 3。
const TRAIN_RE = /\[\[\s*TRAIN(?:\s+([^\]]*))?\s*\]\]/gi
const DATE_PART_RE = /\[\[\s*DATE\s+buổi\s*=\s*(sáng|trưa|chiều|tối|đêm)\s*\]\]/gi
const MOVE_RE = /\[\[\s*MOVE\s+([^\]]+?)\s*\]\]/gi
const HUNGER_RE = /\[\[\s*HUNGER\s+(người|nguoi|player|pokemon|pokémon)\s*([+-]\d+)\s*\]\]/gi
const NPC_RE = /\[\[\s*NPC\s+([^\]|]+?)\s*(?:\|\s*([^\]]*?)\s*)?\]\]/gi
const FACT_RE = /\[\[\s*FACT\s+([^\]|]+?)\s*\|\s*([^\]]+?)\s*\]\]/gi
const REL_RE = /\[\[\s*REL\s+([^=\]|]+?)\s*=\s*([+-]?\d+)\s*(?:\|\s*([^\]]*?)\s*)?\]\]/gi
const BODY_RE = /\[\[\s*BODY\s+(head|torso|leftArm|rightArm|leftLeg|rightLeg)\s*=\s*([+-]?\d+)\s*\]\]/gi
const SHOP_RE = /\[\[\s*SHOP\s+([^\]|]+?)(?:\s*\|\s*([^\]]*?))?\s*\]\]/gi
const LOOT_RE = /\[\[\s*LOOT\s+([^\]]+?)\s*\]\]/gi
// 第 71 至 72 次更新。角色进入宝可梦中心后可治疗或使用 PC。[[POKECENTER]] 后可附中心名称。物品标签负责增减背包中的物品，使自定义能力在剧情中产生实际效果。
const ITEM_RE = /\[\[\s*ITEM\s+([^\]|]+?)(?:\s*\|\s*([+-]?\d+))?\s*\]\]/gi
const POKECENTER_RE = /\[\[\s*POKECENTER(?:\s+([^\]]+?))?\s*\]\]/gi
const BADGE_RE = /\[\[\s*BADGE\s+([^\]|]+?)(?:\s*\|\s*([^\]]*?))?\s*\]\]/gi
const QUEST_RE = /\[\[\s*QUEST\s+([^\]|]+?)(?:\s*\|\s*([^\]]*?))?\s*\]\]/gi
const REP_RE = /\[\[\s*REP\s+([^=\]|]+?)\s*=\s*([+-]?\d+)\s*(?:\|\s*([^\]]*?))?\s*\]\]/gi
const WANTED_RE = /\[\[\s*WANTED\s+([+-]?\d+)\s*(?:\|\s*([^\]]*?))?\s*\]\]/gi
const RIBBON_RE = /\[\[\s*RIBBON\s+([^\]|]+?)\s*\|\s*([^\]]+?)\s*\]\]/gi
const MARK_RE = /\[\[\s*MARK\s+([^\]|]+?)\s*\|\s*([^\]]+?)\s*\]\]/gi
const LEGENDARY_ACCESS_RE = /\[\[\s*LEGENDARY_ACCESS\s+([^\]|]+?)(?:\s*\|\s*reason\s*=\s*([^\]]+?))?\s*\]\]/gi

/** 解析所有状态标签，返回金钱净变化、关系列表、伤势变化、商店和去除标签的正文等信息。各类标签单独处理，支持句中标签，保留 [[BATTLE]] 和 [[DMG]]。 */
export function parseStoryStateTags(text) {
  if (!text) return { money: 0, moneyEntries: [], rel: [], body: [], shops: [], loots: [], npcs: [], facts: [], pokemons: [], levels: [], evolutions: [], friendships: [], equipment: [], hunger: [], moves: [], moveDirectives: [], items: [], badges: [], quests: [], reputations: [], wanted: [], legendaryAccess: [], collectionAwards: [], dateAdvance: 0, training: 0, datePart: null, pokecenter: null, cleaned: text ?? '' }
  let money = 0
  const moneyEntries = []
  const rel = []
  const body = []
  const shops = []
  const loots = []
  const npcs = []
  const facts = []
  const pokemons = []
  const levels = []
  const evolutions = []
  const friendships = []
  const hunger = []
  const moves = []
  const moveDirectives = []
  let dateAdvance = 0
  let training = 0
  let datePart = null
  let pokecenter = null
  const items = []
  const badges = []
  const quests = []
  const reputations = []
  const wanted = []
  const legendaryAccess = []
  const collectionAwards = []

  for (const m of text.matchAll(MONEY_RE)) {
    const value = parseInt(m[1], 10)
    if (Number.isFinite(value) && value !== 0) {
      moneyEntries.push(value)
      money += value
    }
  }
  for (const m of text.matchAll(REL_RE)) {
    rel.push({ name: m[1].trim(), delta: parseInt(m[2], 10), note: (m[3] ?? '').trim() || null })
  }
  for (const m of text.matchAll(BODY_RE)) body.push({ part: m[1], delta: parseInt(m[2], 10) })
  // 第 37 次更新。[[SHOP 名称 | 类型=… | 规模=…]] 返回 {name, type, size} 对象。
  for (const m of text.matchAll(SHOP_RE)) {
    const shop = { name: m[1].trim(), type: '', size: '' }
    if (m[2]) {
      for (const seg of m[2].split('|')) {
        const part = seg.trim()
        const eq = part.indexOf('=')
        if (eq > 0) {
          const k = part.slice(0, eq).trim().toLowerCase()
          const v = part.slice(eq + 1).trim()
          if (k.startsWith('loại') || k.startsWith('loai') || k === 'type' || k === '类型' || k === '類型') shop.type = v
          else if (k.startsWith('quy') || k === 'size' || k === '规模' || k === '規模') shop.size = v
        }
      }
    }
    shops.push(shop)
  }
  for (const m of text.matchAll(LOOT_RE)) {
    const loot = { type: 'tổng hợp', size: 'vừa' }
    for (const segment of String(m[1] ?? '').split('|')) {
      const part = segment.trim()
      const at = part.indexOf('=')
      if (at < 0) {
        if (part) loot.type = part
        continue
      }
      const key = part.slice(0, at).trim().toLowerCase()
      const value = part.slice(at + 1).trim()
      if (!value) continue
      if (key === 'type' || key === '类型' || key === '類型' || key.startsWith('loại') || key.startsWith('loai')) loot.type = value
      else if (key === 'size' || key === '规模' || key === '規模' || key.startsWith('quy')) loot.size = value
    }
    loots.push(loot)
  }
  // [[NPC 名称 | 键=值 | 键=值]] 中各字段用竖线分隔，缺少等号的片段合并为备注。
  for (const m of text.matchAll(NPC_RE)) {
    const name = m[1].trim()
    const fields = {}
    if (m[2]) {
      for (const seg of m[2].split('|')) {
        const part = seg.trim()
        if (!part) continue
        const eq = part.indexOf('=')
        if (eq > 0) {
          const k = part.slice(0, eq).trim()
          const v = part.slice(eq + 1).trim()
          if (k && v) fields[k] = v
        } else {
          fields['ghi chú'] = fields['ghi chú'] ? `${fields['ghi chú']}; ${part}` : part
        }
      }
    }
    if (name) npcs.push({ name, fields })
  }
  for (const m of text.matchAll(FACT_RE)) {
    facts.push({ key: m[1].trim(), text: m[2].trim() })
  }
  // 第 32 次更新。[[POKEMON 物种 | Lv7]] 表示玩家获得新的宝可梦。
  for (const m of text.matchAll(POKEMON_RE)) {
    const pokemon = {
      species: m[1].trim(),
      level: Math.max(1, Math.min(getBossTier(m[1].trim())?.maxLevel ?? 100, parseInt(m[2], 10))),
    }
    const gender = normalizePokemonGender(m[3])
    if (gender) pokemon.gender = gender
    pokemons.push(pokemon)
  }
  for (const m of text.matchAll(EVOLVE_RE)) {
    const from = m[1].trim()
    const to = m[2].trim()
    if (from && to) evolutions.push({ from, to })
  }
  for (const m of text.matchAll(LEVEL_RE)) {
    const raw = m[2].trim()
    const value = parseInt(raw, 10)
    if (Number.isFinite(value) && value !== 0) {
      levels.push({
        target: m[1].trim(),
        mode: /^[+-]/.test(raw) ? 'delta' : 'absolute',
        value: /^[+-]/.test(raw) ? value : Math.max(1, Math.min(getBossTier(m[1].trim())?.maxLevel ?? 100, value)),
      })
    }
  }
  for (const m of text.matchAll(FRIEND_RE)) {
    const delta = parseInt(m[2], 10)
    if (Number.isFinite(delta) && delta !== 0) friendships.push({
      target: m[1].trim(), delta, note: (m[3] ?? '').trim() || null,
    })
  }
  const equipment = []
  for (const m of text.matchAll(EQUIP_RE)) {
    const target = m[1].trim()
    const item = m[2].trim()
    if (target && item) equipment.push({ target, item, mode: 'equip' })
  }
  for (const m of text.matchAll(UNEQUIP_RE)) {
    const target = m[1].trim()
    if (target) equipment.push({ target, item: null, mode: 'unequip' })
  }
  for (const m of text.matchAll(DATE_ADV_RE)) dateAdvance += parseInt(m[1], 10)
  for (const m of text.matchAll(TRAIN_RE)) {
    const n = parseInt((m[1] ?? '').trim(), 10)
    training += Number.isFinite(n) ? Math.max(1, n) : 1
  }
  for (const m of text.matchAll(DATE_PART_RE)) datePart = m[1]
  for (const m of text.matchAll(ITEM_RE)) {
    const qty = m[2] ? Number(m[2]) : 1
    if (Number.isFinite(qty) && qty !== 0) items.push({ name: m[1].trim(), qty })
  }
  for (const m of text.matchAll(POKECENTER_RE)) pokecenter = { name: (m[1] ?? '').trim() || '宝可梦中心' }
  // 第 75 次更新。[[MOVE 地点 | x=… | y=…]] 通过 moves 返回旧版地点字符串，并在 moveDirectives 中提供坐标。
  for (const m of text.matchAll(MOVE_RE)) {
    const segments = m[1].split('|').map((part) => part.trim()).filter(Boolean)
    const place = segments.shift() ?? ''
    let x = null
    let y = null
    for (const segment of segments) {
      const hit = segment.match(/^([xy])\s*=\s*(-?\d+(?:\.\d+)?)$/i)
      if (!hit) continue
      const value = Math.max(0, Math.min(100, Number(hit[2])))
      if (hit[1].toLowerCase() === 'x') x = value
      else y = value
    }
    if (place) {
      moves.push(place)
      moveDirectives.push({ place, x, y })
    }
  }
  for (const m of text.matchAll(HUNGER_RE)) {
    const who = /^p(okemon|okémon)$/i.test(m[1]) || m[1].toLowerCase().startsWith('pok') ? 'mon' : 'player'
    hunger.push({ who, delta: parseInt(m[2], 10) })
  }
  for (const m of text.matchAll(BADGE_RE)) badges.push(parseBadgeDirective(m[1], m[2]))
  for (const m of text.matchAll(QUEST_RE)) quests.push(parseQuestDirective(m[1], m[2]))
  for (const m of text.matchAll(REP_RE)) reputations.push({ name: m[1].trim(), delta: parseInt(m[2], 10), note: (m[3] ?? '').trim() })
  for (const m of text.matchAll(WANTED_RE)) {
    const fields = {}
    for (const segment of String(m[2] ?? '').split('|')) {
      const at = segment.indexOf('=')
      if (at > 0) fields[segment.slice(0, at).trim().toLowerCase()] = segment.slice(at + 1).trim()
    }
    wanted.push({ delta: parseInt(m[1], 10), region: fields.region ?? '', reason: fields.reason ?? '', bounty: parseInt(fields.bounty ?? '0', 10) || 0 })
  }
  for (const m of text.matchAll(RIBBON_RE)) collectionAwards.push({ kind: 'ribbon', target: m[1].trim(), name: m[2].trim() })
  for (const m of text.matchAll(MARK_RE)) collectionAwards.push({ kind: 'mark', target: m[1].trim(), name: m[2].trim() })
  for (const m of text.matchAll(LEGENDARY_ACCESS_RE)) legendaryAccess.push({ species: m[1].trim(), reason: (m[2] ?? '').trim() })

  const cleaned = text
    .replace(MONEY_RE, '')
    .replace(REL_RE, '')
    .replace(BODY_RE, '')
    .replace(SHOP_RE, '')
    .replace(LOOT_RE, '')
    .replace(POKECENTER_RE, '')
    .replace(ITEM_RE, '')
    .replace(NPC_RE, '')
    .replace(FACT_RE, '')
    .replace(POKEMON_RE, '')
    .replace(EVOLVE_RE, '')
    .replace(LEVEL_RE, '')
    .replace(FRIEND_RE, '')
    .replace(EQUIP_RE, '')
    .replace(UNEQUIP_RE, '')
    .replace(DATE_ADV_RE, '')
    .replace(TRAIN_RE, '')
    .replace(DATE_PART_RE, '')
    .replace(MOVE_RE, '')
    .replace(HUNGER_RE, '')
    .replace(BADGE_RE, '')
    .replace(QUEST_RE, '')
    .replace(REP_RE, '')
    .replace(WANTED_RE, '')
    .replace(RIBBON_RE, '')
    .replace(MARK_RE, '')
    .replace(LEGENDARY_ACCESS_RE, '')
    // 清理移除句中标签后遗留的重复标点、空括号及多余空格。
    .replace(/\(\s*\)/g, '')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([,;])\s*(?=[,;])/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/^[ \t]*[,.;]+[ \t]*$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  return { money, moneyEntries, rel, body, shops, loots, npcs, facts, pokemons, levels, evolutions, friendships, equipment, hunger, moves, moveDirectives, items, badges, quests, reputations, wanted, legendaryAccess, collectionAwards, dateAdvance,
    training, datePart, pokecenter, cleaned }
}

/** 将解析结果应用到游戏状态。金钱最低为 0，好感度限制在 −100 至 100，伤势限制在 0 至 100。 */
// 第 45 次更新。三个状态设置函数都使用函数式更新，以最新状态为准，避免后台回调缺少状态导致静默失败，或主流程与辅助 API 先后写入时旧闭包覆盖新值。为兼容旧调用，保留原状态参数但不再使用。
export function applyStoryState(parsed, { setPlayerProfile, setRelationships, setBodyStatus }) {
  if (parsed.money !== 0) {
    setPlayerProfile((cur) => {
      const current = Number(cur?.money)
      const safeCurrent = Number.isFinite(current) ? current : 0
      return { ...(cur ?? {}), money: Math.max(0, safeCurrent + Number(parsed.money || 0)) }
    })
  }
  if (parsed.rel.length > 0) {
    setRelationships((cur) => {
      const next = [...(cur ?? [])]
      for (const r of parsed.rel) {
        const delta = Number(r.delta) || 0
        const idx = next.findIndex((x) => x.name.toLowerCase() === r.name.toLowerCase())
        if (idx >= 0) {
          next[idx] = {
            ...next[idx],
            affinity: Math.max(-100, Math.min(100, (Number(next[idx].affinity) || 0) + delta)),
            note: r.note ?? next[idx].note,
          }
        } else {
          next.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: r.name,
            affinity: Math.max(-100, Math.min(100, delta)),
            note: r.note ?? '',
          })
        }
      }
      return next
    })
  }
  if (parsed.body.length > 0) {
    setBodyStatus((cur) => {
      const next = { ...(cur ?? {}) }
      for (const b of parsed.body) {
        next[b.part] = Math.max(0, Math.min(100, (next[b.part] ?? 0) + b.delta))
      }
      return next
    })
  }
}
