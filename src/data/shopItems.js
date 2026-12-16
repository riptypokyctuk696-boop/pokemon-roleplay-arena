import { localizeShopItem, SHOP_CATEGORY_LABELS } from '../i18n/shopLocalization.js'
import { ALL_EQUIPMENT_ITEMS, resolveHeldItemByName } from './pokemonHeldItems.js'

// 剧情通过 [[SHOP 店名]] 打开商店。背包也使用此目录，非卖品保留在目录中。
export const SHOP_ITEMS = [
  // 精灵球
  { id: 'pokeball', price: 200, category: 'ball' },
  { id: 'greatball', price: 600, category: 'ball' },
  { id: 'ultraball', price: 1200, category: 'ball' },
  { id: 'masterball', price: 0, category: 'ball', noShop: true },
  // 未鉴定的球无法用于捕获。剧情确认种类后消耗一个球，再创建宝可梦。
  { id: 'unknown-pokemon-ball', price: 0, category: 'special', noShop: true },
  // 回复道具
  { id: 'potion', price: 300, category: 'heal' },
  { id: 'superpotion', price: 700, category: 'heal' },
  { id: 'hyperpotion', price: 1500, category: 'heal' },
  { id: 'fullrestore', price: 3000, category: 'heal' },
  { id: 'revive', price: 2000, category: 'heal' },
  // PP 补剂和营养品需要归入可见的背包分类。
  { id: 'ether', price: 0, category: 'heal', noShop: true },
  { id: 'maxether', price: 0, category: 'heal', noShop: true },
  { id: 'elixir', price: 0, category: 'heal', noShop: true },
  { id: 'maxelixir', price: 0, category: 'heal', noShop: true },
  { id: 'hpup', price: 0, category: 'special', noShop: true },
  { id: 'protein', price: 0, category: 'special', noShop: true },
  { id: 'iron', price: 0, category: 'special', noShop: true },
  { id: 'calcium', price: 0, category: 'special', noShop: true },
  { id: 'zinc', price: 0, category: 'special', noShop: true },
  { id: 'carbos', price: 0, category: 'special', noShop: true },
  { id: 'ppup', price: 0, category: 'special', noShop: true },
  { id: 'ppmax', price: 0, category: 'special', noShop: true },
  // 解除异常状态
  { id: 'antidote', price: 200, category: 'status' },
  { id: 'paralyzeheal', price: 300, category: 'status' },
  { id: 'awakening', price: 250, category: 'status' },
  { id: 'burnheal', price: 300, category: 'status' },
  { id: 'iceheal', price: 100, category: 'status' },
  { id: 'fullheal', price: 600, category: 'status' },
  // 人用医疗用品
  { id: 'bandage', price: 150, category: 'human' },
  { id: 'medkit', price: 800, category: 'human' },
  { id: 'painkillers', price: 400, category: 'human' },
  // 便利道具
  { id: 'escaperope', price: 600, category: 'misc' },
  { id: 'repel', price: 400, category: 'misc' },
  { id: 'freshwater', price: 200, category: 'misc', hungerPlayer: 8 },
  // 进化道具和剧情道具供 ITEM、管理面板与进化检查使用。
  ...[
    'fire-stone', 'water-stone', 'thunder-stone', 'leaf-stone', 'moon-stone',
    'sun-stone', 'shiny-stone', 'dusk-stone', 'dawn-stone', 'ice-stone',
    'sweet-apple', 'tart-apple', 'cracked-pot', 'chipped-pot', 'auspicious-armor',
    'malicious-armor', 'galarica-cuff', 'galarica-wreath', 'black-augurite', 'peat-block',
    'linking-cord', 'syrupy-apple', 'unremarkable-teacup', 'masterpiece-teacup', 'metal-alloy',
    'scroll-of-darkness', 'scroll-of-waters', 'light-stone', 'white-stone', 'dark-stone',
    'azure-flute', 'reveal-glass',
  ].map((id) => ({ id, price: 0, category: 'special', noShop: true })),
  // 所有商店均禁止出售神奇糖果，剧情或自定义能力可通过 [[ITEM]] 发放。
  { id: 'rarecandy', price: 0, category: 'special', noShop: true },
  // 携带道具和训练家设备默认不在普通商店出售。
  ...ALL_EQUIPMENT_ITEMS,
]

// 日用商品
SHOP_ITEMS.push(
  // 食品和饮料
  { id: 'ricemeal', price: 120, category: 'food', hungerPlayer: 35 },
  { id: 'sandwich', price: 80, category: 'food', hungerPlayer: 20 },
  { id: 'lemonade', price: 35, category: 'food', hungerPlayer: 8 },
  { id: 'instantnoodle', price: 25, category: 'food', hungerPlayer: 15 },
  { id: 'driedration', price: 150, category: 'food', hungerPlayer: 30 },
  // 宝可梦食物
  { id: 'pokefood', price: 100, category: 'pokefood', hungerMon: 30 },
  { id: 'pokefood-premium', price: 250, category: 'pokefood', hungerMon: 45 },
  { id: 'pokepuff', price: 60, category: 'pokefood', hungerMon: 10, friendship: 1 },
  // 生活用品
  { id: 'raincoat', price: 180, category: 'daily' },
  { id: 'flashlight', price: 220, category: 'daily' },
  { id: 'sleepingbag', price: 600, category: 'daily' },
  { id: 'phonecard', price: 50, category: 'daily' },
  { id: 'firstaidkit', price: 350, category: 'human' },
  { id: 'mapbook', price: 90, category: 'daily' },
  { id: 'repelspray', price: 70, category: 'daily' },
)

export { SHOP_CATEGORY_LABELS }

// 只在战利品池中出现，按名称查找时也能识别，避免再次取得时创建同名自定义物品。
const LOOT_ITEMS = {
  'loot-rough-ruby': { price: 2400, category: 'treasure' },
  'loot-sapphire': { price: 2600, category: 'treasure' },
  'loot-pearl': { price: 1400, category: 'treasure' },
  'loot-big-pearl': { price: 4000, category: 'treasure' },
  'loot-stardust': { price: 1000, category: 'treasure' },
  'loot-star-piece': { price: 6000, category: 'treasure' },
  'loot-nugget': { price: 5000, category: 'treasure' },
  'loot-data-drive': { price: 1800, category: 'daily' },
  'loot-circuit-board': { price: 900, category: 'daily' },
  'loot-lab-notes': { price: 0, category: 'special' },
  'loot-travel-coat': { price: 500, category: 'clothes' },
  'loot-leather-gloves': { price: 220, category: 'clothes' },
}

export function lootItem(id) {
  return Object.hasOwn(LOOT_ITEMS, id) ? { id, ...LOOT_ITEMS[id], ...localizeShopItem({ id }, 'zh') } : null
}

for (const item of SHOP_ITEMS) {
  if (!item.name) Object.assign(item, localizeShopItem(item, 'zh'))
}

// 旧存档和自定义物品可能有未知类别，统一放入杂物栏，防止背包漏显。
export function displayInventoryCategory(item) {
  if (!item) return 'misc'
  const catalogItem = SHOP_ITEMS.find((entry) => entry.id === item.id)
  const raw = catalogItem?.category ?? resolveHeldItemByName(item)?.category ?? item.category ?? 'misc'
  return Object.prototype.hasOwnProperty.call(SHOP_CATEGORY_LABELS, raw) ? raw : 'misc'
}

// 兼容历史物品名、英文名和剧情标签中的别名，首项为原名。
export const ITEM_ALIASES = {
  'pokeball': ['Poké Ball', 'poke ball', 'bong poke', 'bong pokemon', '精灵球', '精靈球', '宝可梦球', '寶可夢球'],
  'greatball': ['Great Ball', 'great ball', 'bong lon', '超级球', '超級球'],
  'ultraball': ['Ultra Ball', 'ultra ball', 'sieu bong', '高级球', '高級球'],
  'masterball': ['Master Ball', 'master ball', 'bong bac thay', '大师球', '大師球'],
  'unknown-pokemon-ball': ['Poké Ball chưa xác định', 'poke ball chua xac dinh', 'pokeball chua xac dinh', 'qua bong chua xac dinh', 'poke ball niem phong', '未知精灵球', '未鉴定精灵球', '未确认的精灵球', '装有未知宝可梦的精灵球', '未鉴定的精灵球'],
  'potion': ['Potion', 'thuoc hoi mau', 'binh thuoc', '伤药', '傷藥'],
  'superpotion': ['Super Potion', '好伤药'],
  'hyperpotion': ['Hyper Potion', '厉害伤药'],
  'fullrestore': ['Full Restore', 'full restore', 'hoi phuc toan phan', '全回复药', '全复药'],
  'revive': ['Revive', 'hoi sinh', 'thuoc hoi sinh', '复活药', '活力碎片'],
  'ether': ['Ether', 'PP单项小补剂'],
  'maxether': ['Max Ether', 'PP单项全补剂'],
  'elixir': ['Elixir', 'PP多项小补剂'],
  'maxelixir': ['Max Elixir', 'PP多项全补剂'],
  'hpup': ['HP Up', 'HP增强剂'],
  'protein': ['Protein', '攻击增强剂'],
  'iron': ['Iron', '防御增强剂'],
  'calcium': ['Calcium', '特攻增强剂'],
  'zinc': ['Zinc', '特防增强剂'],
  'carbos': ['Carbos', '速度增强剂'],
  'ppup': ['PP Up', 'PP提升剂'],
  'ppmax': ['PP Max', 'PP极限提升剂'],
  'antidote': ['Antidote', '解毒药'],
  'paralyzeheal': ['Paralyze Heal', '解麻药'],
  'awakening': ['Awakening', '解眠药'],
  'burnheal': ['Burn Heal', '灼伤药'],
  'iceheal': ['Ice Heal', 'ice heal', 'thuoc tan bang', '解冻药'],
  'fullheal': ['Full Heal', 'full heal', 'chua moi trang thai', '万灵药'],
  'bandage': ['Băng gạc', '纱布', '绷带'],
  'medkit': ['Túi cứu thương', '急救包'],
  'painkillers': ['Thuốc giảm đau', '止痛药'],
  'escaperope': ['Escape Rope', 'escape rope', 'day thoat hiem', '离洞绳'],
  'repel': ['Repel', '除虫喷雾'],
  'freshwater': ['Nước khoáng', '矿泉水', '美味之水'],
  'fire-stone': ['Fire Stone', 'da lua', '火石', '火之石'],
  'water-stone': ['Water Stone', 'da nuoc', '水石', '水之石'],
  'thunder-stone': ['Thunder Stone', 'da set', 'da dien', '雷石', '雷之石'],
  'leaf-stone': ['Leaf Stone', 'da la', '叶石', '叶之石'],
  'moon-stone': ['Moon Stone', 'da mat trang', '月之石'],
  'sun-stone': ['Sun Stone', 'da mat troi', '日之石'],
  'shiny-stone': ['Shiny Stone', 'da sang', '光之石'],
  'dusk-stone': ['Dusk Stone', 'da bong toi', 'da hoang hon', '暗之石'],
  'dawn-stone': ['Dawn Stone', 'da binh minh', '觉醒石', '觉醒之石'],
  'ice-stone': ['Ice Stone', 'da bang', '冰之石'],
  'sweet-apple': ['Sweet Apple', '甜甜苹果'],
  'tart-apple': ['Tart Apple', '酸酸苹果'],
  'cracked-pot': ['Cracked Pot', '破裂的茶壶'],
  'chipped-pot': ['Chipped Pot', '缺损的茶壶'],
  'auspicious-armor': ['Auspicious Armor', '庆祝之铠'],
  'malicious-armor': ['Malicious Armor', '咒术之铠'],
  'galarica-cuff': ['Galarica Cuff', '伽勒豆蔻手环'],
  'galarica-wreath': ['Galarica Wreath', '伽勒豆蔻花圈'],
  'black-augurite': ['Black Augurite', '黑奇石'],
  'peat-block': ['Peat Block', '泥炭块'],
  'linking-cord': ['Linking Cord', '联系绳'],
  'syrupy-apple': ['Syrupy Apple', '蜜汁苹果'],
  'unremarkable-teacup': ['Unremarkable Teacup', '凡作茶碗'],
  'masterpiece-teacup': ['Masterpiece Teacup', '杰作茶碗'],
  'metal-alloy': ['Metal Alloy', '复合金属'],
  'scroll-of-darkness': ['Scroll of Darkness', '恶之挂轴'],
  'scroll-of-waters': ['Scroll of Waters', '水之挂轴'],
  'light-stone': ['Light Stone', 'white stone', 'bach thach', 'da trang', '光明之石', '光明石'],
  'white-stone': ['White Stone', '白石'],
  'dark-stone': ['Dark Stone', 'black stone', 'hac thach', 'da den', '黑暗之石', '黑石', '黑暗石'],
  'azure-flute': ['Azure Flute', '天界之笛'],
  'reveal-glass': ['Reveal Glass', '现形镜'],
  'rarecandy': ['Kẹo Hiếm', 'rare candy', 'keo hiem', 'keo qui', 'keo hiem co', 'candy hiem', '稀有糖果', '神奇糖果'],
  'ricemeal': ['Suất cơm nóng', '热饭套餐'],
  'sandwich': ['Sandwich', '三明治'],
  'lemonade': ['Nước chanh', '柠檬水'],
  'instantnoodle': ['Mì gói', '方便面'],
  'driedration': ['Lương khô dã ngoại', '野外口粮'],
  'pokefood': ['Thức ăn Pokémon (túi)', '宝可梦口粮', '宝可梦食品', '宝可梦食物', '宝可梦食品（袋装）'],
  'pokefood-premium': ['Thức ăn Pokémon cao cấp', '高级宝可梦食品'],
  'pokepuff': ['Poké Puff', '宝芙蕾', '宝可梦泡芙'],
  'raincoat': ['Áo mưa', '雨衣'],
  'flashlight': ['Đèn pin', '手电筒'],
  'sleepingbag': ['Túi ngủ', '睡袋'],
  'phonecard': ['Thẻ điện thoại', '电话卡'],
  'firstaidkit': ['Túi sơ cứu (người)', '人用急救包'],
  'mapbook': ['Bản đồ vùng (giấy)', '地区地图（纸质）'],
  'repelspray': ['Xịt chống côn trùng', '驱虫喷雾'],
  'loot-rough-ruby': ['Hồng ngọc thô', '红宝石原石'],
  'loot-sapphire': ['Lam ngọc', '蓝宝石'],
  'loot-pearl': ['Ngọc trai', '珍珠'],
  'loot-big-pearl': ['Ngọc trai lớn', '大珍珠'],
  'loot-stardust': ['Stardust', '星星沙子'],
  'loot-star-piece': ['Star Piece', '星星碎片'],
  'loot-nugget': ['Nugget', '金珠'],
  'loot-data-drive': ['Ổ dữ liệu mã hoá', '加密存储器'],
  'loot-circuit-board': ['Bo mạch Silph', '西尔佛电路板'],
  'loot-lab-notes': ['Tập ghi chép phòng thí nghiệm', '实验室笔记'],
  'loot-travel-coat': ['Áo khoác du hành', '旅行外套'],
  'loot-leather-gloves': ['Găng tay da', '皮手套'],
}

// 忽略重音符号、大小写和多余空格。
function normalizeName(str) {
  return String(str ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

// 优先按名称和 ID 精确匹配。
export function resolveItemByName(rawName) {
  const q = normalizeName(rawName)
  if (!q) return null
  for (const it of SHOP_ITEMS) {
    if (normalizeName(it.name) === q || normalizeName(it.id) === q) return it
  }
  for (const [id, names] of Object.entries(ITEM_ALIASES)) {
    if (names.some((n) => normalizeName(n) === q)) {
      const found = SHOP_ITEMS.find((it) => it.id === id) ?? lootItem(id)
      if (found) return found
    }
  }
  // 专属超级石和 Z 纯晶可能不在静态目录中。
  const dynamicHeld = resolveHeldItemByName(rawName)
  if (dynamicHeld) return dynamicHeld
  // 旧名称允许部分匹配，优先选择最长名称，避免不同等级的伤药混淆。
  if (/\p{Script=Han}/u.test(q)) return null
  const legacyName = it => normalizeName(ITEM_ALIASES[it.id]?.[0] ?? it.name)
  return SHOP_ITEMS.filter(it => {
    const n = legacyName(it)
    return n.length > 2 && (q.includes(n) || n.includes(q))
  }).sort((a, b) => legacyName(b).length - legacyName(a).length)[0] ?? null
}

// 自定义物品按原名生成稳定 ID，存档和账本依此识别同一物品。
const CUSTOM_ITEM_ATTRIBUTE_KEYS = [
  'effect', 'effects', 'charges', 'durability', 'rarity', 'usage', 'tags', 'ownerBinding', 'compatibleWith',
  'appearance', 'appearanceNote', 'visualTraits', 'access', 'permissions', 'state', 'status', 'properties',
  'sourceMaterial', 'material', 'accessorySlot', 'wearable', 'pokemonAccessory',
]

function collectCustomItemAttributes(meta = {}) {
  const out = { ...(meta.customAttributes && typeof meta.customAttributes === 'object' ? meta.customAttributes : {}) }
  for (const key of CUSTOM_ITEM_ATTRIBUTE_KEYS) {
    if (meta[key] !== undefined) out[key] = meta[key]
  }
  return out
}

export function createCustomItemDescriptor(rawName, meta = {}) {
  const name = String(rawName ?? '').trim()
  if (!name) return null
  const slug = normalizeName(name).replace(/\s+/g, '-') || 'custom-item'
  const trustedDescription = meta.descriptionTrusted === true || meta.descriptionSource === 'ai-canon-v1'
  const explicitDescription = String(meta.description ?? meta.desc ?? '').trim()
  const customAttributes = collectCustomItemAttributes(meta)
  return {
    id: `custom-${slug}`,
    name,
    price: Number.isFinite(Number(meta.price)) ? Number(meta.price) : 0,
    // 默认使用背包可显示的杂物类别。
    category: String(meta.category ?? (meta.keyItem ? 'special' : 'misc')).trim() || 'misc',
    // 仅采用经过确认的说明。否则等待描述接口根据剧情补全。
    desc: trustedDescription && explicitDescription
      ? explicitDescription
      : `${name}已在剧情中出现，正在根据上下文补全说明……`,
    descriptionStatus: trustedDescription && explicitDescription ? 'ready' : 'pending',
    descriptionSource: trustedDescription && explicitDescription ? (meta.descriptionSource ?? 'trusted') : 'pending',
    noShop: true,
    custom: true,
    ...(Object.keys(customAttributes).length ? { customAttributes } : {}),
    ...(meta.holdable ? { holdable: true } : {}),
    ...(meta.wearable ? { wearable: true } : {}),
    ...(meta.pokemonAccessory ? { pokemonAccessory: true } : {}),
    ...(meta.accessorySlot ? { accessorySlot: String(meta.accessorySlot) } : {}),
    ...(meta.sourceMaterial ? { sourceMaterial: String(meta.sourceMaterial) } : {}),
    ...(meta.keyItem ? { keyItem: true } : {}),
    ...(meta.infinite ? { infinite: true } : {}),
  }
}

// 更新自定义物品的状态、权限和耐久度等属性，数量不变，说明需重新补全。
export function applyCustomItemStatePatch(item, patch = {}, { sourceMessageId = '', evidence = '', semanticEventId = '' } = {}) {
  if (!item) return item
  const fields = patch?.fields && typeof patch.fields === 'object' ? patch.fields : patch
  const next = { ...item, custom: item.custom !== false }
  const attrs = { ...(item.customAttributes ?? {}), ...collectCustomItemAttributes(fields) }
  if (Object.keys(attrs).length) next.customAttributes = attrs
  if (fields.category) next.category = String(fields.category)
  if (fields.price !== undefined && Number.isFinite(Number(fields.price))) next.price = Number(fields.price)
  if (fields.holdable !== undefined) {
    if (fields.holdable) next.holdable = true
    else delete next.holdable
  }
  if (fields.wearable !== undefined) {
    if (fields.wearable) next.wearable = true
    else delete next.wearable
  }
  if (fields.pokemonAccessory !== undefined) {
    if (fields.pokemonAccessory) next.pokemonAccessory = true
    else delete next.pokemonAccessory
  }
  if (fields.accessorySlot !== undefined) {
    if (fields.accessorySlot) next.accessorySlot = String(fields.accessorySlot)
    else delete next.accessorySlot
  }
  if (fields.sourceMaterial !== undefined) {
    if (fields.sourceMaterial) next.sourceMaterial = String(fields.sourceMaterial)
    else delete next.sourceMaterial
  }
  if (fields.keyItem !== undefined) {
    if (fields.keyItem) next.keyItem = true
    else delete next.keyItem
  }
  if (fields.infinite !== undefined) next.infinite = Boolean(fields.infinite)
  // 语义说明只用作证据，不覆盖正式说明。
  const descriptionNote = String(fields.description ?? fields.desc ?? '').trim()
  if (descriptionNote) next.customAttributes = { ...(next.customAttributes ?? {}), canonDescriptionNote: descriptionNote }
  const patchSources = [...new Set([...(item.statePatchSourceIds ?? []), ...(sourceMessageId ? [sourceMessageId] : [])])]
  if (patchSources.length) next.statePatchSourceIds = patchSources
  if (evidence) next.lastCanonEvidence = String(evidence)
  if (semanticEventId) next.lastSemanticEventId = String(semanticEventId)
  next.descriptionStatus = 'needs-enrichment'
  if (next.descriptionSource !== 'ai-canon-v1') next.descriptionSource = 'pending'
  return next
}

// 饰品不占用对战携带道具栏。
export function isPokemonAccessoryItem(item) {
  if (!item) return false
  const raw = typeof item === 'object' ? item : resolveItemByName(item)
  if (!raw) return false
  if (raw.pokemonAccessory === true || raw.wearable === true || raw.category === 'accessory') return true
  const attrs = raw.customAttributes ?? {}
  return attrs.pokemonAccessory === true || attrs.wearable === true || attrs.category === 'accessory'
}

const ACCESSORY_MATERIAL_LABELS = {
  'leaf-stone': '绿叶',
  'fire-stone': '赤焰',
  'water-stone': '水蓝',
  'thunder-stone': '雷光',
  'moon-stone': '月华',
  'sun-stone': '日光',
  'shiny-stone': '星光',
  'dusk-stone': '黄昏',
  'dawn-stone': '黎明',
  'ice-stone': '冰晶',
}

// 加工后的饰品使用独立名称，避免误将进化石当作可穿戴物。
export function craftedPokemonAccessoryName(material, accessoryType = '') {
  const source = material && typeof material === 'object' ? material : resolveItemByName(material)
  const id = String(source?.id ?? material ?? '').toLowerCase()
  const label = ACCESSORY_MATERIAL_LABELS[id] ?? (String(source?.name ?? material ?? '特制').replace(/\s+Stone$/i, '').trim() || '特制')
  const kind = String(accessoryType ?? '').toLowerCase()
  if (/耳环|耳饰|耳坠|bông tai|earring/.test(kind)) return label + '耳环'
  if (/项链|项圈|颈圈|vòng cổ|necklace|collar/.test(kind)) return label + '项链'
  if (/吊坠|挂坠|mặt dây|pendant/.test(kind)) return label + '吊坠'
  if (/手链|手镯|腕带|vòng tay|bracelet/.test(kind)) return label + '手链'
  if (/蝴蝶结|丝带|缎带|nơ|bow|ribbon/.test(kind)) return label + '蝴蝶结'
  return label + '饰品'
}

// 优先精确匹配已持有物品，避免将自定义名称误识别为普通商品。
export function resolveInventoryItemByName(rawName, inventory = []) {
  const q = normalizeName(rawName)
  if (!q) return null
  for (const item of inventory ?? []) {
    if (!item) continue
    const names = [item.name, item.id]
    if (item.generatedShopItem) names.push(localizeShopItem(item, 'zh').name)
    if (names.some(name => normalizeName(name) === q)) {
      return SHOP_ITEMS.find(entry => entry.id === item.id) ?? { ...item }
    }
  }
  return resolveItemByName(rawName)
}
