import { TYPE_LABELS } from './pokemonTypes.js'
import { calendarLabel } from '../i18n/calendar.js'
import { getArea, getRegion } from './regions.js'
import { getBossTier } from './bossTiers.js'

// 正文未明确物种时，依据栖息地、天气、时间和地区筛选遭遇。保留剧情明确指定的物种，此处只作近似筛选，不替代各道路的原作遇敌表。

const HABITATS = [
  { key: 'water', label: '江河湖泊 / 沿海', words: ['sea', 'island', 'lake', 'river', 'brook', 'whirl', 'seafloor', 'sootopolis', 'hulbury', 'port', 'canal', 'beach'], types: ['water', 'flying', 'ice', 'electric', 'poison'] },
  { key: 'snow', label: '雪山 / 寒冷地带', words: ['snow', 'ice', 'frost', 'tundra', 'glaseado', 'acui', 'lanakila', 'circhester'], types: ['ice', 'water', 'steel', 'rock', 'flying'] },
  { key: 'volcano', label: '火山 / 地热区', words: ['volcano', 'chimney', 'lavaridge', 'stark', 'jagged', 'cinnabar'], types: ['fire', 'rock', 'ground', 'steel', 'poison'] },
  { key: 'desert', label: '沙漠 / 旱地', words: ['desert', 'badland', 'asado', 'relic', 'route 111'], types: ['ground', 'rock', 'fire', 'steel', 'dark'] },
  { key: 'cave', label: '洞穴 / 山腹', words: ['cave', 'tunnel', 'mine', 'cavern', 'grotto', 'coronet', 'mount', 'mt.', 'rock', 'iron island', 'victory road'], types: ['rock', 'ground', 'steel', 'dark', 'ghost', 'poison'] },
  { key: 'haunted', label: '遗迹 / 灵异之地', words: ['tower', 'ruins', 'burned', 'pyre', 'grave', 'cemet', 'ultra space', 'turnback', 'zero lab'], types: ['ghost', 'dark', 'psychic', 'fairy', 'poison'] },
  { key: 'forest', label: '森林 / 沼泽', words: ['forest', 'woods', 'jungle', 'grove', 'weald', 'marsh', 'safari', 'park', 'lush', 'ilex', 'pinwheel', 'petalburg'], types: ['grass', 'bug', 'poison', 'fairy', 'flying', 'water'] },
  { key: 'urban', label: '城市 / 居民区', words: ['city', 'town', 'village', 'factory', 'mart', 'mall', 'academy', 'school', 'lab', 'saffron', 'lumiose', 'mesagoza'], types: ['normal', 'electric', 'steel', 'poison', 'psychic', 'dark'] },
]

const DEFAULT_HABITAT = {
  key: 'grassland',
  label: '草原 / 小径',
  types: ['normal', 'flying', 'grass', 'bug', 'ground', 'fairy'],
}

function textId(value) {
  return String(value ?? '').toLowerCase()
}

export function habitatForLocation(location) {
  const area = location ? getArea(location.regionKey, location.areaKey) : null
  const text = textId(`${area?.key ?? ''} ${area?.name ?? ''} ${(area?.keys ?? []).join(' ')}`)
  return HABITATS.find((habitat) => habitat.words.some((word) => text.includes(word))) ?? DEFAULT_HABITAT
}

function weatherTypes(weather) {
  const text = textId(`${weather?.legacyLabel ?? weather?.label ?? ''} ${weather?.key ?? ''}`)
  if (/mưa|rain|giông|storm|ẩm/.test(text)) return ['water', 'electric', 'grass', 'poison']
  if (/tuyết|snow|băng|rét|frost/.test(text)) return ['ice', 'water', 'steel']
  if (/nắng|sun|nóng|oi/.test(text)) return ['fire', 'grass', 'ground']
  if (/sương|fog|âm u|cloud/.test(text)) return ['ghost', 'dark', 'psychic', 'flying']
  if (/gió|wind/.test(text)) return ['flying', 'dragon', 'normal']
  return []
}

function timeTypes(part) {
  const text = textId(part)
  if (/đêm|tối|night/.test(text)) return ['ghost', 'dark', 'psychic', 'poison']
  if (/sáng|morning/.test(text)) return ['normal', 'flying', 'bug', 'grass']
  if (/trưa|chiều|day|afternoon/.test(text)) return ['grass', 'fire', 'flying', 'ground']
  return []
}

function isRandomEncounterAllowed(entry, location) {
  if (!entry?.name || !Array.isArray(entry.types) || !entry.types.length) return false
  if (Number.isFinite(entry.num) && entry.num <= 0) return false
  if (entry.battleOnly) return false
  if (/(?:mega|gmax|gigantamax|primal|eternamax)/i.test(`${entry.forme ?? ''} ${entry.name} ${entry.spriteId ?? ''}`)) return false
  // 首领分级表收录传说和幻之宝可梦，即使旧版 Showdown 缓存缺少 tags，也能可靠排除它们。
  if (getBossTier(entry.name)) return false

  const tags = (entry.tags ?? []).join(' ')
  if (/legendary|mythical/i.test(tags)) return false
  if (/ultra beast/i.test(tags) && location?.areaKey !== 'ultra-space') return false
  if (/paradox/i.test(tags) && location?.areaKey !== 'great-crater') return false
  return true
}

export function encounterSpeciesScore(entry, options = {}) {
  const { location = null, storyDate = null, weather = null, kind = 'wild' } = options
  if (!isRandomEncounterAllowed(entry, location)) return 0

  const region = location ? getRegion(location.regionKey) : null
  const area = location ? getArea(location.regionKey, location.areaKey) : null
  const habitat = habitatForLocation(location)
  const types = (entry.types ?? []).map(textId)
  let score = 1

  const gen = Number(entry.gen)
  if (region && Number.isFinite(gen)) {
    if (gen === region.gen) score += kind === 'trainer' ? 5 : 7
    else if (gen < region.gen) score += 2
    else score *= 0.35
  }

  const habitatMatches = types.filter((type) => habitat.types.includes(type)).length
  score += habitatMatches * (kind === 'trainer' ? 1.5 : 4)
  score += types.filter((type) => weatherTypes(weather).includes(type)).length * 1.6
  score += types.filter((type) => timeTypes(storyDate?.part).includes(type)).length * 1.2

  const maxLevel = area?.level?.[1] ?? 20
  if (maxLevel <= 20) {
    if (entry.hasEvo && !entry.hasPrevo) score += 3
    if (entry.hasPrevo) score *= 0.32
  } else if (maxLevel >= 45 && entry.hasPrevo) {
    score += 2
  }

  const bst = Number(entry.bst)
  if (Number.isFinite(bst) && bst >= 600) score *= 0.08
  else if (Number.isFinite(bst) && bst >= 550) score *= 0.35
  return Math.max(0, score)
}

export function pickEcologicalEncounter(options = {}) {
  const {
    pokedex = [], excludeNames = [], excludeSpecies = [], random = Math.random,
  } = options
  const excludedNames = new Set(excludeNames.map(textId))
  const excludedSpecies = new Set(excludeSpecies.map(textId))
  const candidates = []
  let total = 0

  for (const entry of pokedex ?? []) {
    if (excludedNames.has(textId(entry?.name)) || excludedSpecies.has(textId(entry?.species))) continue
    const score = encounterSpeciesScore(entry, options)
    if (!(score > 0)) continue
    total += score
    candidates.push({ entry, ceiling: total })
  }
  if (!candidates.length || !(total > 0)) return null
  const roll = Math.max(0, Math.min(0.999999999, Number(random()) || 0)) * total
  return candidates.find((candidate) => roll < candidate.ceiling)?.entry ?? candidates.at(-1).entry
}

export function buildEcologyNote({ location = null, storyDate = null, weather = null } = {}) {
  if (!location) return ''
  const region = getRegion(location.regionKey)
  const area = getArea(location.regionKey, location.areaKey)
  const habitat = habitatForLocation(location)
  return [
    '宝可梦生态（场景规则）',
    `当前位置：${area?.name ?? location.areaKey}，所属地区：${region?.name ?? location.regionKey}，主要栖息地：${habitat.label}。`,
    `时段：${calendarLabel(storyDate?.part) ?? '未知'}，天气：${weather?.label ?? '未知'}。`,
    `正文中出现的野生宝可梦必须符合地区、栖息地、时段和天气，优先考虑以下属性：${habitat.types.map((type) => TYPE_LABELS[type] ?? type).join('/')}。外地物种、过于强大的进化形态、传说和幻之宝可梦，以及超级进化或超极巨化形态，仅在剧情有明确理由时才能出现，不可作为随机遭遇。训练家持有的宝可梦不受栖息地的硬性限制。不要在正文中提及这条系统说明。`,
  ].join('\n')
}
