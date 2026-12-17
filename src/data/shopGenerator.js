// 店名决定随机种子。保持品牌、系列与规格的排列顺序，确保旧商店的货号和价格不变。
import { localizeShopItem } from '../i18n/shopLocalization.js'
import { lootItem, SHOP_ITEMS } from './shopItems.js'

function hashStr(s) {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0
  return h
}
function mulberry32(seed) {
  let a = seed >>> 0
  return function rng() {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export const BRANDS = [
  { name: '西尔佛公司', tier: 1.6, blurb: '金黄市名牌，品质与价格相称' },
  { name: '得文公司', tier: 1.7, blurb: '卡那兹技术产品，以耐用闻名' },
  { name: '马洛科蒙集团', tier: 1.5, blurb: '伽勒尔集团产品，外观精致' },
  { name: '绿岭装备', tier: 1.15, blurb: '丰缘海岛用品' },
  { name: '映雪纺织', tier: 1.2, blurb: '卡洛斯雪乡保暖织物' },
  { name: '水舟海事', tier: 1.1, blurb: '伽勒尔海滨用品' },
  { name: '玻瓶商贸', tier: 1.0, blurb: '帕底亚沙漠商行' },
  { name: '祝庆日用', tier: 0.85, blurb: '平价实用' },
  { name: '老杉木工坊', tier: 0.8, blurb: '家庭工坊，朴实耐用' },
  { name: '维拉工坊', tier: 0.9, blurb: '火山地区耐热用品' },
  { name: '桧皮手作', tier: 0.95, blurb: '城都手工制品' },
  { name: '９号道路特卖', tier: 0.7, blurb: '清仓货，品质看运气' },
]

const FAMILIES = {
  clothes: [
    { base: '防风外套', price: 900, cat: 'clothes', variants: ['苔绿色', '灰色', '砖红色', '黑色'], sizes: ['S', 'M', 'L'], desc: '适合长途旅行，能够挡风。' },
    { base: '训练家T恤', price: 250, cat: 'clothes', variants: ['白色', '黑色', '海蓝色', '黄色'], sizes: ['S', 'M', 'L'], desc: '透气棉料，印有宝可梦图案。' },
    { base: '徒步长裤', price: 700, cat: 'clothes', variants: ['米色', '灰色', '深蓝色'], sizes: ['S', 'M', 'L'], desc: '耐磨面料，多口袋设计。' },
    { base: '雨披', price: 350, cat: 'clothes', variants: ['黄色', '蓝色', '透明'], desc: '可以连背包一起遮住。' },
    { base: '鸭舌帽', price: 200, cat: 'clothes', variants: ['红白色', '黑色', '蓝色', '卡其色'], desc: '经典训练家款式。' },
    { base: '手套', price: 180, cat: 'clothes', variants: ['皮革', '羊毛', '防水'], desc: '寒冷天气里保持双手温暖。' },
    { base: '围巾', price: 220, cat: 'clothes', variants: ['红色羊毛', '灰色羊毛', '蓝色丝绸'], desc: '保暖又好搭配。' },
    { base: '徒步鞋', price: 1100, cat: 'clothes', variants: ['棕色', '黑色', '蓝灰色'], sizes: ['38', '40', '42'], desc: '抓地力好，适合全天步行。' },
    { base: '厚袜', price: 60, cat: 'clothes', variants: ['白色', '黑色', '条纹'], desc: '两双装。' },
    { base: '毛衣', price: 650, cat: 'clothes', variants: ['奶油色', '棕色', '苔绿色'], sizes: ['S', 'M', 'L'], desc: '手工针织，保暖扎实。' },
  ],
  outdoor: [
    { base: '帐篷', price: 2500, cat: 'outdoor', variants: ['2人', '4人'], desc: '防雨，搭建迅速。' },
    { base: '睡袋', price: 800, cat: 'outdoor', variants: ['三季', '冬季'], desc: '可卷起固定在背包后方。' },
    { base: '露营炉', price: 950, cat: 'outdoor', variants: ['迷你燃气', '折叠柴炉'], desc: '旅途中也能做一顿热饭。' },
    { base: '手电筒', price: 300, cat: 'outdoor', variants: ['手持式', '头戴式'], desc: '续航持久，具备基础防水。' },
    { base: '背包', price: 1400, cat: 'outdoor', variants: ['30L', '45L', '60L'], desc: '带支撑架与腰带。' },
    { base: '水壶', price: 220, cat: 'outdoor', variants: ['保温', '折叠式'], desc: '长途旅行必备用品。' },
    { base: '多功能刀', price: 550, cat: 'outdoor', variants: ['8件套', '12件套'], desc: '开罐、割绳等多用途。' },
    { base: '隔热垫', price: 280, cat: 'outdoor', desc: '隔绝地面湿冷。' },
    { base: '露营锅具', price: 700, cat: 'outdoor', desc: '可套叠收纳。' },
    { base: '旅行吊床', price: 450, cat: 'outdoor', variants: ['单人', '带蚊帐'], desc: '可系在两棵树之间。' },
  ],
  climbing: [
    { base: '登山绳', price: 1800, cat: 'climbing', variants: ['30米', '50米'], desc: '承重达到检验标准。' },
    { base: '登山扣', price: 250, cat: 'climbing', variants: ['普通', '自动锁'], desc: '按个出售。' },
    { base: '安全带', price: 1200, cat: 'climbing', sizes: ['S', 'M', 'L'], desc: '贴合腰部并均匀分散受力。' },
    { base: '安全头盔', price: 900, cat: 'climbing', variants: ['白色', '橙色', '蓝色'], desc: '为落石环境提供头部保护。' },
    { base: '攀岩鞋', price: 1600, cat: 'climbing', sizes: ['38', '40', '42'], desc: '鞋头坚固，鞋底摩擦力高。' },
    { base: '防滑粉', price: 120, cat: 'climbing', desc: '附粉袋与收纳盒。' },
    { base: '冰镐', price: 2200, cat: 'climbing', desc: '适用于冰壁与雪坡。' },
    { base: '冰爪', price: 1300, cat: 'climbing', variants: ['10齿', '12齿'], desc: '安装在鞋底用于冰面行走。' },
  ],
  grocery: [
    { base: '大米', price: 90, cat: 'grocery', variants: ['1公斤', '5公斤'], hungerPlayer: 25, desc: '当地大米，可煮成一份正餐。' },
    { base: '方便面', price: 25, cat: 'grocery', variants: ['牛肉', '鸡肉', '素食'], hungerPlayer: 15, desc: '经典应急充饥食品。' },
    { base: '罐头', price: 85, cat: 'grocery', variants: ['鱼肉', '炖肉', '豆类'], hungerPlayer: 18, desc: '便于长期保存。' },
    { base: '面包', price: 40, cat: 'grocery', variants: ['普通', '全麦'], hungerPlayer: 12, desc: '清晨新鲜出炉。' },
    { base: '鸡蛋', price: 70, cat: 'grocery', variants: ['6枚装', '10枚装'], hungerPlayer: 16, desc: '当地农场鸡蛋，可做成一份餐食。' },
    { base: '新鲜树果', price: 110, cat: 'grocery', variants: ['橙橙果', '文柚果', '桃桃果', '樱子果'], hungerPlayer: 8, desc: '人可以吃，宝可梦更喜欢。' },
    { base: '袋装茶', price: 95, cat: 'grocery', variants: ['蓝色', '黑色', '菊花'], hungerPlayer: 5, desc: '晚上喝一杯很暖胃。' },
    { base: '大奶罐鲜奶', price: 130, cat: 'grocery', variants: ['鲜奶', '灭菌'], hungerPlayer: 10, desc: '正宗城都来源。' },
    { base: '盐与调味料', price: 45, cat: 'grocery', variants: ['盐', '胡椒', '调味粉'], desc: '露营做饭常用调味料。' },
    { base: '宝可梦食品', price: 120, cat: 'pokefood', variants: ['普通袋', '大袋', '高级'], hungerMon: 30, desc: '营养均衡的宝可梦口粮。' },
    { base: '宝可梦零食', price: 55, cat: 'pokefood', variants: ['酥脆', '软质'], hungerMon: 10, friendship: 1, desc: '适合作为乖巧表现的奖励。' },
  ],
  daily: [
    { base: '肥皂', price: 35, cat: 'daily', variants: ['固体', '液体'], desc: '洗去旅途灰尘。' },
    { base: '毛巾', price: 120, cat: 'daily', variants: ['小号', '大号'], desc: '速干材质。' },
    { base: '牙刷牙膏旅行装', price: 60, cat: 'daily', desc: '旅行装。' },
    { base: '电池', price: 80, cat: 'daily', variants: ['AA 4节装', 'AAA 4节装'], desc: '可用于手电筒和收音机。' },
    { base: '火柴与打火机', price: 30, cat: 'daily', variants: ['火柴', '打火机'], desc: '野外生火的基础用品。' },
    { base: '针线包', price: 25, cat: 'daily', desc: '旅途中可用于缝补衣物。' },
    { base: '人用急救包', price: 380, cat: 'human', humanHeal: 18, desc: '包含绷带与消毒用品，可降低一个部位18点伤势。' },
    { base: '折叠伞', price: 160, cat: 'daily', variants: ['黑色', '蓝色', '波点'], desc: '折叠后便于放进背包。' },
  ],
}

const TYPE_FAMILIES = {
  clothes: ['clothes'],
  outdoor: ['outdoor', 'climbing'],
  climbing: ['climbing', 'outdoor'],
  grocery: ['grocery', 'daily'],
  general: ['grocery', 'daily', 'clothes', 'outdoor'],
}

export const GENERATED_CATEGORY_LABELS = {
  clothes: '服装与配饰', outdoor: '户外用品', climbing: '登山用品', grocery: '食品与杂货', daily: '日用品',
}

const LOOT_POOLS = {
  treasure: [
    lootItem('loot-rough-ruby'),
    lootItem('loot-sapphire'),
    lootItem('loot-pearl'),
    lootItem('loot-big-pearl'),
    lootItem('loot-stardust'),
    lootItem('loot-star-piece'),
    lootItem('loot-nugget'),
  ],
  medicine: [
    { id: 'potion', category: 'heal' },
    { id: 'superpotion', category: 'heal' },
    { id: 'antidote', category: 'status' },
    { id: 'paralyzeheal', category: 'status' },
    { id: 'bandage', category: 'human', humanHeal: 10 },
  ],
  trainer: [
    { id: 'pokeball', category: 'ball' },
    { id: 'greatball', category: 'ball' },
    { id: 'repel', category: 'misc' },
    { id: 'escaperope', category: 'misc' },
  ],
  food: [
    { id: 'sandwich', category: 'food', hungerPlayer: 20 },
    { id: 'driedration', category: 'food', hungerPlayer: 30 },
    { id: 'pokefood', category: 'pokefood', hungerMon: 30 },
    { id: 'pokepuff', category: 'pokefood', hungerMon: 10, friendship: 1 },
  ],
  technology: [
    lootItem('loot-data-drive'),
    lootItem('loot-circuit-board'),
    lootItem('loot-lab-notes'),
    { id: 'flashlight', category: 'daily' },
  ],
  clothing: [
    lootItem('loot-travel-coat'),
    lootItem('loot-leather-gloves'),
    { id: 'raincoat', category: 'daily' },
  ],
}

function detectLootType(raw) {
  const type = String(raw ?? '').toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (/đá\s*quý|da\s*quy|ngọc|jewel|gem|kho\s*báu|treasure|宝石|珠宝|宝藏|财宝|贵重|珍珠/.test(type)) return 'treasure'
  if (/thuốc|y\s*tế|medical|pharmacy|bệnh\s*viện|药|医疗|医院|医用/.test(type)) return 'medicine'
  if (/trainer|pok[eé]|bóng|ball|训练家|精灵球|^宝可梦$/.test(type)) return 'trainer'
  if (/thực\s*phẩm|đồ\s*ăn|food|grocery|nhà\s*bếp|食物|食品|食材|厨房|口粮/.test(type)) return 'food'
  if (/công\s*nghệ|điện\s*tử|tech|lab|phòng\s*thí\s*nghiệm|科技|电子|实验室|技术/.test(type)) return 'technology'
  if (/quần\s*áo|thời\s*trang|clothes|kho\s*vải|服装|衣物|衣服|时装|服饰/.test(type)) return 'clothing'
  return 'general'
}

// 事件源、原始类型和规模共同决定战利品，重复回调不会重新抽取。
export function generateLootItems(loot = {}, sourceSeed = '') {
  const type = detectLootType(loot.type)
  const rng = mulberry32(hashStr(`loot|${sourceSeed}|${loot.type ?? ''}|${loot.size ?? ''}`))
  const size = String(loot.size ?? '').toLowerCase()
  const count = /lớn|lon|large|to|大|多/.test(size) ? 5 : /nhỏ|nho|small|ít|it|小|少/.test(size) ? 2 : 3
  const scale = /lớn|lon|large|to|大|多/.test(size) ? 3 : /nhỏ|nho|small|ít|it|小|少/.test(size) ? 1 : 2
  const general = [...LOOT_POOLS.food, ...LOOT_POOLS.medicine, ...LOOT_POOLS.trainer, ...LOOT_POOLS.technology, ...LOOT_POOLS.clothing]
  const pool = [...(LOOT_POOLS[type] ?? general)]
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, Math.min(count, pool.length)).map((item) => ({
    ...item,
    ...localizeShopItem(item, 'zh'),
    qty: Math.max(1, 1 + Math.floor(rng() * scale)),
  }))
}

export function detectShopType(typeStr, shopName = '') {
  const t = `${typeStr ?? ''} ${shopName ?? ''}`.toLowerCase()

  if (/trainer|pok[ée]?\s*mart|pokemart|poke\s*mart|mart|poké|poke|bóng|thuốc|宝可梦商店|宝可梦友好商店|友好商店|精灵商店|精灵中心商店|训练家|精灵球|药店/.test(t)) return 'trainer'
  if (/quần áo|thời trang|clothes|may mặc|服装|时装|衣服|服饰/.test(t)) return 'clothes'
  if (/leo núi|climb|登山|攀岩|攀爬/.test(t)) return 'climbing'
  if (/dã ngoại|cắm trại|lều|outdoor|camping|户外|露营|帐篷/.test(t)) return 'outdoor'
  if (/tạp hoá|tạp hóa|thực phẩm|grocery|chợ|杂货|食品|便利店|超市/.test(t)) return 'grocery'
  return 'general'
}

function countForSize(sizeStr, rng) {
  const t = (sizeStr ?? '').toLowerCase()
  if (/lớn|to|big|large|大型|大/.test(t)) return 200 + Math.floor(rng() * 101)
  if (/nhỏ|small|bé|小型|小/.test(t)) return 30 + Math.floor(rng() * 31)
  return 90 + Math.floor(rng() * 61) // 默认中型
}

export function generateShopItems(shop) {
  const type = detectShopType(shop?.type, shop?.name)

  // 训练家商店只出售目录中未标记 noShop 的物品。
  if (type === 'trainer') return SHOP_ITEMS.filter((it) => !it.noShop)

  const rng = mulberry32(hashStr(shop?.name ?? 'shop'))
  const shopKey = hashStr(`${shop?.name ?? 'shop'}|${shop?.type ?? ''}|${shop?.size ?? ''}`).toString(36)
  const target = countForSize(shop?.size, rng)
  const famKeys = TYPE_FAMILIES[type] ?? TYPE_FAMILIES.general
  const families = famKeys.flatMap((k) => FAMILIES[k])

  const combos = []
  for (const fam of families) {
    for (const brand of BRANDS) {
      const variants = fam.variants ?? [null]
      for (const v of variants) {
        const sizes = fam.sizes ?? [null]
        for (const sz of sizes) combos.push({ fam, brand, v, sz })
      }
    }
  }

  for (let i = combos.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[combos[i], combos[j]] = [combos[j], combos[i]]
  }

  const items = []
  for (const c of combos.slice(0, Math.min(target, combos.length))) {
    const jitter = 0.85 + rng() * 0.3 // ±15%
    const price = Math.max(10, Math.round((c.fam.price * c.brand.tier * jitter) / 5) * 5)
    const item = {

      id: `gen-${shopKey}-${items.length}`,
      price,
      category: c.fam.cat,
      hungerPlayer: c.fam.hungerPlayer ?? null,
      hungerMon: c.fam.hungerMon ?? null,
      friendship: c.fam.friendship ?? 0,
      humanHeal: c.fam.humanHeal ?? null,

      generatedShopItem: true,
      shopBrand: c.brand.name,
      shopBase: c.fam.base,
      shopVariant: c.v ?? null,
      shopSize: c.sz ?? null,
      shopSourceDesc: c.fam.desc,
      shopBrandBlurb: c.brand.blurb,
    }
    items.push({ ...item, ...localizeShopItem(item, 'zh') })
  }
  return items
}

export const SHOPKEEPER_PERSONALITIES = [
  { key: 'xoiloi', desc: '热情健谈，对有礼貌的顾客容易心软。遇到投缘的顾客或大单，愿意让价 5% 至 15%', bias: '易' },
  { key: 'keokiet', desc: '精打细算，不喜欢讨价还价。只有顾客大量购买或准确指出商品瑕疵时才肯让价，最多让 5% 至 8%', bias: '难' },
  { key: 'metmoi', desc: '忙了一天，急着收摊。爽快下单就愿意打九折，碰到反复还价的顾客会不耐烦', bias: '中' },
  { key: 'giaotiep', desc: '经验丰富，先夸商品，再每次让价 3% 至 5%。欣赏会还价的顾客', bias: '中' },
  { key: 'thangthan', desc: '坚持明码实价，绝不打折。顾客买得多时常会附赠小礼物', bias: '难' },
  { key: 'mesach', desc: '年轻又痴迷宝可梦，爱打听顾客的队伍。训练家若能讲出精彩的旅行故事，愿意让价 10% 至 20%', bias: '易' },
]

export function pickShopkeeperPersonality(shopName) {
  const idx = hashStr(`nv-${shopName ?? ''}`) % SHOPKEEPER_PERSONALITIES.length
  return SHOPKEEPER_PERSONALITIES[idx]
}
