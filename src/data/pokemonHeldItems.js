import { TYPE_LABELS } from './pokemonTypes.js'
import { abilityId, hasAbility, statusIsBlocked } from './pokemonAbilities.js'

// 沿用 Showdown 的事件机制。道具数据描述触发条件，战斗引擎在伤害前后和回合结束时调用相应逻辑。单打和双打共用，避免重复结算，并确保消耗品从正确的个体上移除。

export function itemId(value) {
  if (value && typeof value === 'object') return itemId(value.id ?? value.name)
  return String(value ?? '').toLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd')
    .replace(/[^a-z0-9]/g, '')
}

const TYPE_LABEL = {
  normal: 'Normal', fire: 'Fire', water: 'Water', electric: 'Electric', grass: 'Grass', ice: 'Ice',
  fighting: 'Fighting', poison: 'Poison', ground: 'Ground', flying: 'Flying', psychic: 'Psychic',
  bug: 'Bug', rock: 'Rock', ghost: 'Ghost', dragon: 'Dragon', dark: 'Dark', steel: 'Steel', fairy: 'Fairy',
}

const TYPE_BOOSTERS = {
  normal: ['silkscarf', 'Silk Scarf'], fire: ['charcoal', 'Charcoal'], water: ['mysticwater', 'Mystic Water'],
  electric: ['magnet', 'Magnet'], grass: ['miracleseed', 'Miracle Seed'], ice: ['nevermeltice', 'Never-Melt Ice'],
  fighting: ['blackbelt', 'Black Belt'], poison: ['poisonbarb', 'Poison Barb'], ground: ['softsand', 'Soft Sand'],
  flying: ['sharpbeak', 'Sharp Beak'], psychic: ['twistedspoon', 'Twisted Spoon'], bug: ['silverpowder', 'Silver Powder'],
  rock: ['hardstone', 'Hard Stone'], ghost: ['spelltag', 'Spell Tag'], dragon: ['dragonfang', 'Dragon Fang'],
  dark: ['blackglasses', 'Black Glasses'], steel: ['metalcoat', 'Metal Coat'], fairy: ['fairyfeather', 'Fairy Feather'],
}

const TYPE_CRYSTALS = {
  normaliumz: 'normal', firiumz: 'fire', wateriumz: 'water', electriumz: 'electric', grassiumz: 'grass',
  iciumz: 'ice', fightiniumz: 'fighting', poisoniumz: 'poison', groundiumz: 'ground', flyiniumz: 'flying',
  psychiumz: 'psychic', buginiumz: 'bug', rockiumz: 'rock', ghostiumz: 'ghost', dragoniumz: 'dragon',
  darkiniumz: 'dark', steeliumz: 'steel', fairiumz: 'fairy',
}

// 兼容缺少 requiredItem 的旧图鉴缓存。许多超级石的名称无法按物种机械推导，因此逐项列出映射。
const MEGA_STONE_BY_FORME = {
  abomasnowmega: 'abomasite', absolmega: 'absolite', aerodactylmega: 'aerodactylite', aggronmega: 'aggronite',
  alakazammega: 'alakazite', altariamega: 'altarianite', ampharosmega: 'ampharosite', audinomega: 'audinite',
  banettemega: 'banettite', beedrillmega: 'beedrillite', blastoisemega: 'blastoisinite', blazikenmega: 'blazikenite',
  cameruptmega: 'cameruptite', charizardmegax: 'charizarditex', charizardmegay: 'charizarditey', dianciemega: 'diancite',
  gallademega: 'galladite', garchompmega: 'garchompite', gardevoirmega: 'gardevoirite', gengarmega: 'gengarite',
  glaliemega: 'glalitite', gyaradosmega: 'gyaradosite', heracrossmega: 'heracronite', houndoommega: 'houndoominite',
  kangaskhanmega: 'kangaskhanite', latiasmega: 'latiasite', latiosmega: 'latiosite', lopunnymega: 'lopunnite',
  lucariomega: 'lucarionite', manectricmega: 'manectite', mawilemega: 'mawilite', medichammega: 'medichamite',
  metagrossmega: 'metagrossite', mewtwomegax: 'mewtwonitex', mewtwomegay: 'mewtwonitey', pidgeotmega: 'pidgeotite',
  pinsirmega: 'pinsirite', sableyemega: 'sablenite', salamencemega: 'salamencite', sceptilemega: 'sceptilite',
  scizormega: 'scizorite', sharpedomega: 'sharpedonite', slowbromega: 'slowbronite', steelixmega: 'steelixite',
  swampertmega: 'swampertite', tyranitarmega: 'tyranitarite', venusaurmega: 'venusaurite',
}

// 只允许引擎实际支持的超级石。按 -ite 后缀判断会把名称含 Elite 的自创食品误判为超级石，导致说明和装备权限错误。
const CANONICAL_MEGA_STONE_IDS = new Set(Object.values(MEGA_STONE_BY_FORME))
export function isCanonicalMegaStoneId(value) {
  return CANONICAL_MEGA_STONE_IDS.has(itemId(value))
}

// 专属 Z 纯晶必须同时匹配物种或形态及原招式，仅靠名称可能误判皮卡丘等专属纯晶。按 Showdown 道具条件匹配，目前只支持攻击类 Z 招式。
const SPECIAL_Z_CRYSTALS = {
  aloraichiumz: { species: ['raichualola'], moves: ['thunderbolt'] },
  decidiumz: { species: ['decidueye'], moves: ['spiritshackle'] },
  eeviumz: { species: ['eevee'], moves: ['lastresort'] },
  inciniumz: { species: ['incineroar'], moves: ['darkestlariat'] },
  kommoniumz: { species: ['kommoo'], moves: ['clangingscales'] },
  lunaliumz: { species: ['lunala', 'necrozmadawnwings'], moves: ['moongeistbeam'] },
  lycaniumz: { species: ['lycanroc', 'lycanrocmidnight', 'lycanrocdusk'], moves: ['stoneedge'] },
  marshadiumz: { species: ['marshadow'], moves: ['spectralthief'] },
  mewniumz: { species: ['mew'], moves: ['psychic'] },
  mimikiumz: { species: ['mimikyu', 'mimikyubusted'], moves: ['playrough'] },
  pikaniumz: { species: ['pikachu'], moves: ['volttackle'] },
  pikashuniumz: { species: ['pikachu'], moves: ['thunderbolt'] },
  primariumz: { species: ['primarina'], moves: ['sparklingaria'] },
  snorliumz: { species: ['snorlax'], moves: ['gigaimpact'] },
  solganiumz: { species: ['solgaleo', 'necrozmaduskmane'], moves: ['sunsteelstrike'] },
  tapuniumz: { species: ['tapukoko', 'tapulele', 'tapubulu', 'tapufini'], moves: ['naturesmadness'] },
  ultranecroziumz: { species: ['necrozma', 'necrozmaduskmane', 'necrozmadawnwings'], moves: ['photongeyser'] },
}

const CANONICAL_Z_CRYSTAL_IDS = new Set([...Object.keys(TYPE_CRYSTALS), ...Object.keys(SPECIAL_Z_CRYSTALS)])
export function isCanonicalZCrystalId(value) {
  return CANONICAL_Z_CRYSTAL_IDS.has(itemId(value))
}

const RESIST_BERRIES = {
  occaberry: 'fire', passhoberry: 'water', wacanberry: 'electric', rindoberry: 'grass', yacheberry: 'ice',
  chopleberry: 'fighting', kebiaberry: 'poison', shucaberry: 'ground', cobaberry: 'flying', payapaberry: 'psychic',
  tangaberry: 'bug', chartiberry: 'rock', kasibberry: 'ghost', habanberry: 'dragon', colburberry: 'dark',
  babiriberry: 'steel', roseliberry: 'fairy', chilanberry: 'normal',
}

function entry(id, name, desc, extra = {}) {
  return { id, name, desc, category: extra.category ?? 'held', noShop: extra.noShop ?? true, holdable: extra.holdable ?? true, ...extra }
}

export const TRAINER_GEAR_ITEMS = [
  entry('key-stone', 'Key Stone', '训练家用于发动超级进化的装备，宝可梦无法携带。', { category: 'gimmick', holdable: false }),
  entry('mega-ring', 'Mega Ring', '训练家戴在手腕上的钥石。', { category: 'gimmick', holdable: false, gear: 'mega' }),
  entry('mega-bracelet', 'Mega Bracelet', '训练家戴在手腕上的钥石。', { category: 'gimmick', holdable: false, gear: 'mega' }),
  entry('z-ring', 'Z-Ring', '训练家用于发动 Z 招式的装备，宝可梦仍需携带对应的 Z 纯晶。', { category: 'gimmick', holdable: false, gear: 'zmove' }),
  entry('z-power-ring', 'Z-Power Ring', '训练家用于发动 Z 招式的装备。', { category: 'gimmick', holdable: false, gear: 'zmove' }),
  entry('dynamax-band', 'Dynamax Band', '训练家可用它在指定地点发动极巨化。', { category: 'gimmick', holdable: false, gear: 'dynamax' }),
  entry('tera-orb', 'Tera Orb', '训练家用于发动太晶化的装备。', { category: 'gimmick', holdable: false, gear: 'tera' }),
]

export const HELD_ITEMS = [
  entry('leftovers', 'Leftovers', '每回合结束时恢复最大 HP 的 1/16。'),
  entry('black-sludge', 'Black Sludge', '毒属性宝可梦每回合恢复最大 HP 的 1/16，其他宝可梦则损失最大 HP 的 1/8。'),
  entry('life-orb', 'Life Orb', '攻击招式的威力提高 30%，造成伤害后损失最大 HP 的 1/10。魔法防守能避免此伤害。'),
  entry('expert-belt', 'Expert Belt', '效果绝佳的招式威力提高 20%。'),
  entry('muscle-band', 'Muscle Band', '物理招式威力提高 10%。'),
  entry('wise-glasses', 'Wise Glasses', '特殊招式威力提高 10%。'),
  entry('choice-band', 'Choice Band', '攻击提高 50%，在替换下场前只能重复使用首次使出的招式。'),
  entry('choice-specs', 'Choice Specs', '特攻提高 50%，但只能使用首次使出的招式。'),
  entry('choice-scarf', 'Choice Scarf', '速度提高 50%，但只能使用首次使出的招式。'),
  entry('assault-vest', 'Assault Vest', '特防提高 50%，但无法使用变化招式。'),
  entry('eviolite', 'Eviolite', '尚能进化的宝可梦携带后，防御和特防提高 50%。'),
  entry('focus-sash', 'Focus Sash', 'HP 全满时受到足以倒下的攻击，能以 1 HP 撑住，随后消耗该道具。'),
  entry('focus-band', 'Focus Band', '受到足以倒下的攻击时，有 10% 的概率以 1 HP 撑住。不会消耗。'),
  entry('weakness-policy', 'Weakness Policy', '受到效果绝佳的招式伤害后，攻击和特攻各提高 2 级，随后消耗该道具。'),
  entry('air-balloon', 'Air Balloon', '免疫地面属性招式，直到气球被攻击招式击破。'),
  entry('rocky-helmet', 'Rocky Helmet', '使用接触类招式的攻击者会损失其最大 HP 的 1/6。'),
  entry('shell-bell', 'Shell Bell', '恢复相当于本次所造成伤害 1/8 的 HP。'),
  entry('sitrus-berry', 'Sitrus Berry', 'HP 不超过一半时，恢复最大 HP 的 1/4，随后消耗。'),
  entry('oran-berry', 'Oran Berry', 'HP 不超过一半时，恢复 10 HP，随后消耗。'),
  entry('lum-berry', 'Lum Berry', '治愈任一主要异常状态，随后消耗。'),
  entry('chesto-berry', 'Chesto Berry', '解除睡眠，随后消耗。'),
  entry('cheri-berry', 'Cheri Berry', '解除麻痹，随后消耗。'),
  entry('pecha-berry', 'Pecha Berry', '解除中毒，随后消耗。'),
  entry('rawst-berry', 'Rawst Berry', '解除灼伤，随后消耗。'),
  entry('aspear-berry', 'Aspear Berry', '解除冰冻，随后消耗。'),
  entry('flame-orb', 'Flame Orb', '回合结束时，携带者若无法免疫就会灼伤。'),
  entry('toxic-orb', 'Toxic Orb', '回合结束时，携带者若无法免疫就会中毒。'),
  entry('sticky-barb', 'Sticky Barb', '每回合结束时损失最大 HP 的 1/8。'),
  entry('iron-ball', 'Iron Ball', '速度减半。飞行属性或拥有飘浮特性的宝可梦会失去对地面属性招式的免疫。'),
  entry('lagging-tail', 'Lagging Tail', '在相同优先度下，携带者通常后行动。'),
  entry('damp-rock', 'Damp Rock', '携带者引发的降雨从 5 回合延长至 8 回合。'),
  entry('heat-rock', 'Heat Rock', '携带者引发的晴天从 5 回合延长至 8 回合。'),
  entry('smooth-rock', 'Smooth Rock', '携带者引发的沙暴从 5 回合延长至 8 回合。'),
  entry('icy-rock', 'Icy Rock', '携带者引发的降雪从 5 回合延长至 8 回合。'),
  entry('light-ball', 'Light Ball', '皮卡丘的攻击和特攻翻倍。'),
  entry('thick-club', 'Thick Club', '卡拉卡拉或嘎啦嘎啦的攻击翻倍。'),
  entry('quick-powder', 'Quick Powder', '尚未变身的百变怪速度翻倍。'),
  entry('metal-powder', 'Metal Powder', '尚未变身的百变怪防御和特防提高 50%。'),
  entry('deep-sea-tooth', 'Deep Sea Tooth', '珍珠贝的特攻翻倍。'),
  entry('deep-sea-scale', 'Deep Sea Scale', '珍珠贝的特防翻倍。'),
  // 交换或升级进化所需道具必须实际处于携带状态，让 EQUIP 和进化校验读取同一状态。
  entry('kings-rock', "King's Rock", '蚊香君或呆呆兽携带此道具参与交换时会进化。'),
  entry('dragon-scale', 'Dragon Scale', '海刺龙携带此道具参与交换时会进化。'),
  entry('upgrade', 'Upgrade', '多边兽携带此道具参与交换时会进化。'),
  entry('dubious-disc', 'Dubious Disc', '多边兽Ⅱ携带此道具参与交换时会进化。'),
  entry('protector', 'Protector', '钻角犀兽携带此道具参与交换时会进化。'),
  entry('electirizer', 'Electirizer', '电击兽携带此道具参与交换时会进化。'),
  entry('magmarizer', 'Magmarizer', '鸭嘴火兽携带此道具参与交换时会进化。'),
  entry('reaper-cloth', 'Reaper Cloth', '彷徨夜灵携带此道具参与交换时会进化。'),
  entry('razor-claw', 'Razor Claw', '携带后在夜间升级时用于进化。'),
  entry('razor-fang', 'Razor Fang', '天蝎携带此道具在夜间升级时会进化。'),
  entry('prism-scale', 'Prism Scale', '丑丑鱼携带此道具参与交换时会进化。'),
  entry('whipped-dream', 'Whipped Dream', '绵绵泡芙携带此道具参与交换时会进化。'),
  entry('sachet', 'Sachet', '粉香香携带此道具参与交换时会进化。'),
  entry('oval-stone', 'Oval Stone', '小福蛋携带此道具在白天升级时会进化。'),
  entry('soul-dew', 'Soul Dew', '拉帝亚斯或拉帝欧斯的超能力和龙属性招式威力提高 20%。'),
  ...Object.entries(TYPE_BOOSTERS).map(([type, [id, name]]) => entry(id, name, `使${TYPE_LABELS[type]}属性招式的威力提高 20%。`, { boostType: type })),
  ...Object.entries(TYPE_CRYSTALS).map(([id, type]) => entry(id, `${TYPE_LABEL[type]}ium Z`, `Z 纯晶，属性为${TYPE_LABELS[type]}。需要 Z 手环和相同属性的攻击招式。`, { zType: type, ignoreKlutz: true })),
  ...Object.entries(RESIST_BERRIES).map(([id, type]) => entry(id, id.replace(/berry$/, ' Berry').replace(/(^|\s)\w/g, (m) => m.toUpperCase()), `受到一次效果绝佳的${TYPE_LABELS[type]}属性攻击时，伤害减半，随后消耗。`, { resistType: type })),
]

export const ALL_EQUIPMENT_ITEMS = [...TRAINER_GEAR_ITEMS, ...HELD_ITEMS]
const BY_ID = new Map(ALL_EQUIPMENT_ITEMS.map((it) => [itemId(it.id), it]))

export function normalizeHeldItem(raw) {
  if (!raw) return null
  const resolved = resolveHeldItemByName(raw)
  if (resolved) return { id: resolved.id, name: resolved.name, ...(raw?.fromInfinite || raw?.infinite ? { fromInfinite: true } : {}) }
  // 允许剧情生成自创道具。标准表中没有记录时也要保留最小对象，防止装备消失。
  if (typeof raw === 'object' && raw.name && raw.holdable) {
    return {
      id: raw.id || `custom-${itemId(raw.name) || 'held-item'}`,
      name: raw.name,
      custom: true,
      holdable: true,
      ...(raw.fromInfinite || raw.infinite ? { fromInfinite: true } : {}),
    }
  }
  return null
}

export function heldItemData(monOrItem) {
  const raw = monOrItem && typeof monOrItem === 'object' && Object.prototype.hasOwnProperty.call(monOrItem, 'heldItem')
    ? monOrItem.heldItem
    : monOrItem
  const resolved = resolveHeldItemByName(raw)
  if (resolved) return resolved
  // 没有标准战斗规则的剧情道具也是有效状态，须保留在个体上并显示在详情及状态栏中。
  if (raw && typeof raw === 'object' && raw.name && raw.holdable) return raw
  return null
}

export function heldItemLabel(mon) {
  return heldItemData(mon)?.name ?? '无'
}

export function resolveHeldItemByName(raw) {
  const id = itemId(raw)
  if (!id) return null
  if (BY_ID.has(id)) return BY_ID.get(id)
  // 动态超级石和 Z 纯晶必须匹配白名单，避免因 Elite 等名称的后缀而误判。
  if (isCanonicalMegaStoneId(id)) {
    const name = typeof raw === 'object' ? (raw.name ?? raw.id) : String(raw)
    return entry(id, name, '对应物种或形态专用的超级石，训练家还需拥有钥石。', { megaStone: true, ignoreKlutz: true })
  }
  if (isCanonicalZCrystalId(id)) {
    const name = typeof raw === 'object' ? (raw.name ?? raw.id) : String(raw)
    const zType = TYPE_CRYSTALS[id]
    return entry(id, name, zType
      ? `Z 纯晶，属性为${TYPE_LABELS[zType]}。需要 Z 手环和相同属性的攻击招式。`
      : '专属 Z 纯晶。只有宝可梦和招式均匹配，且训练家拥有 Z 手环时才能使用。', {
      ...(zType ? { zType } : { zCrystal: true }), ignoreKlutz: true,
    })
  }
  return null
}

export function isHoldableItem(raw) {
  if (raw && typeof raw === 'object' && raw.holdable) return true
  return Boolean(resolveHeldItemByName(raw)?.holdable)
}

export function isTrainerGear(raw) {
  const it = resolveHeldItemByName(raw)
  return Boolean(it && !it.holdable)
}

export function heldItemIsActive(mon) {
  const it = heldItemData(mon)
  if (!it) return false
  return it.ignoreKlutz || !hasAbility(mon, 'Klutz')
}

export function consumeHeldItem(mon) {
  if (!mon?.heldItem) return mon
  const next = { ...mon, heldItem: null, consumedHeldItem: heldItemData(mon)?.id ?? itemId(mon.heldItem) }
  if (hasAbility(mon, 'Unburden')) next.unburdenActive = true
  return next
}

function speciesId(mon) {
  return abilityId(mon?.baseSpeciesId ?? mon?.species ?? mon?.name)
}

function formeId(mon) {
  return abilityId(mon?.species ?? mon?.name ?? mon?.baseSpeciesId)
}

export function heldItemStatMultiplier(mon, stat) {
  if (!heldItemIsActive(mon)) return 1
  const id = heldItemData(mon)?.id
  const species = speciesId(mon)
  if (!mon?.dyna && id === 'choice-band' && stat === 'atk') return 1.5
  if (!mon?.dyna && id === 'choice-specs' && stat === 'spa') return 1.5
  if (id === 'assault-vest' && stat === 'spd') return 1.5
  if (id === 'eviolite' && mon?.hasEvo && (stat === 'def' || stat === 'spd')) return 1.5
  if (id === 'light-ball' && species === 'pikachu' && (stat === 'atk' || stat === 'spa')) return 2
  if (id === 'thick-club' && ['cubone', 'marowak', 'marowakalola'].includes(species) && stat === 'atk') return 2
  if (id === 'metal-powder' && species === 'ditto' && !mon?.transformed && (stat === 'def' || stat === 'spd')) return 1.5
  if (id === 'deep-sea-tooth' && species === 'clamperl' && stat === 'spa') return 2
  if (id === 'deep-sea-scale' && species === 'clamperl' && stat === 'spd') return 2
  return 1
}

export function heldItemSpeedMultiplier(mon) {
  if (!heldItemIsActive(mon)) return hasAbility(mon, 'Unburden') && mon?.unburdenActive ? 2 : 1
  const id = heldItemData(mon)?.id
  let mult = 1
  if (!mon?.dyna && id === 'choice-scarf') mult *= 1.5
  if (id === 'iron-ball') mult *= 0.5
  if (id === 'quick-powder' && speciesId(mon) === 'ditto' && !mon?.transformed) mult *= 2
  if (hasAbility(mon, 'Unburden') && mon?.unburdenActive) mult *= 2
  return mult
}

export function heldItemPriorityPenalty(mon) {
  return heldItemIsActive(mon) && heldItemData(mon)?.id === 'lagging-tail' ? -0.1 : 0
}

export function groundedByHeldItem(mon) {
  return heldItemIsActive(mon) && heldItemData(mon)?.id === 'iron-ball'
}

/** 返回考虑黑色铁球后的防守属性，供伤害、效果提示、弱点保险、达人带和减伤树果共用。 */
export function defenderTypesWithHeldItem(defender, moveType) {
  const types = defender?.types ?? []
  if (abilityId(moveType) !== 'ground' || !groundedByHeldItem(defender)) return types
  return types.filter((type) => abilityId(type) !== 'flying')
}

export function canKnockOffHeldItem(mon) {
  const it = heldItemData(mon)
  if (!mon?.heldItem || !it) return false
  // 黏着特性会保住道具。在判断拍落条件时立即拦截，避免招式仍获得加成或实际移除道具。
  if (hasAbility(mon, 'Sticky Hold')) return false
  // 拍落不能移除锁定形态或特殊机制的 Z 纯晶和超级石，以免战斗中出现无效状态。
  return !it.zType && !it.zCrystal && !it.megaStone
}

function knockOffHeldItem(mon) {
  if (!canKnockOffHeldItem(mon)) return mon
  const next = { ...mon, knockedOffHeldItem: mon.heldItem, heldItem: null }
  if (hasAbility(mon, 'Unburden')) next.unburdenActive = true
  return next
}

/** 拍落只在当前对战移除道具，结算时按个体恢复。正常消耗的道具没有 knockedOffHeldItem，不能误恢复。 */
export function restoreTransientHeldItem(mon) {
  if (!mon) return mon
  const next = { ...mon }
  if (!next.heldItem && next.knockedOffHeldItem) next.heldItem = next.knockedOffHeldItem
  delete next.knockedOffHeldItem
  return next
}

export function heldItemDamageMultiplier(attacker, move, effectiveness = 1, defender = null) {
  if (!move || Number(move.power) <= 0) return 1
  const it = heldItemIsActive(attacker) ? heldItemData(attacker) : null
  let mult = 1
  const moveKey = itemId(move?.baseMoveName ?? move?.name)
  // 只读取 moves.json 的固定威力会漏掉道具条件。杂技仅在未携带道具时增强，拍落仅在目标有可移除道具时增强。
  if (moveKey === 'acrobatics' && !attacker?.heldItem) mult *= 2
  if (moveKey === 'knockoff' && canKnockOffHeldItem(defender)) mult *= 1.5
  if (it?.id === 'life-orb') mult *= 1.3
  if (it?.id === 'expert-belt' && effectiveness > 1) mult *= 1.2
  if (it?.id === 'muscle-band' && move.category === 'Physical') mult *= 1.1
  if (it?.id === 'wise-glasses' && move.category === 'Special') mult *= 1.1
  if (it?.boostType && abilityId(move.type) === it.boostType) mult *= 1.2
  if (it?.id === 'soul-dew' && ['latias', 'latios'].includes(speciesId(attacker)) && ['psychic', 'dragon'].includes(abilityId(move.type))) mult *= 1.2
  return mult
}

function moveIdentity(move) {
  return move?.baseMoveName ?? move?.name ?? ''
}

export function heldItemMoveAllowed(mon, move) {
  if (!move) return { allowed: false, reason: '没有可用的招式。' }
  if (heldItemIsActive(mon) && heldItemData(mon)?.id === 'assault-vest' && move.category === 'Status') {
    return { allowed: false, reason: `${heldItemData(mon).name}使携带者无法使用变化招式。` }
  }
  if (!mon?.dyna && heldItemIsActive(mon) && ['choice-band', 'choice-specs', 'choice-scarf'].includes(heldItemData(mon)?.id) && mon.choiceLock && itemId(mon.choiceLock) !== itemId(moveIdentity(move))) {
    return { allowed: false, reason: `${heldItemData(mon).name}使${mon.name}只能使用${mon.choiceLock}。` }
  }
  return { allowed: true, reason: '' }
}

export function lockChoiceMove(mon, move) {
  if (!mon || !move || !heldItemIsActive(mon) || mon?.dyna) return mon
  if (!['choice-band', 'choice-specs', 'choice-scarf'].includes(heldItemData(mon)?.id)) return mon
  return mon.choiceLock ? mon : { ...mon, choiceLock: moveIdentity(move) }
}

export function clearHeldItemVolatile(mon) {
  if (!mon) return mon
  const next = { ...mon }
  delete next.choiceLock
  delete next.unburdenActive
  return next
}

export function weatherTurnsFromHeldItem(mon, weatherKey, fallback = 5) {
  if (!heldItemIsActive(mon)) return fallback
  const id = heldItemData(mon)?.id
  if (weatherKey === 'rain' && id === 'damp-rock') return 8
  if (weatherKey === 'sun' && id === 'heat-rock') return 8
  if (weatherKey === 'sandstorm' && id === 'smooth-rock') return 8
  if (weatherKey === 'snow' && id === 'icy-rock') return 8
  return fallback
}

export function beforeDamageHeldItem({ attacker, defender, move, damage, effectiveness = 1, berryBlocked = false }) {
  let nextDefender = { ...defender }
  let nextDamage = Math.max(0, Number(damage) || 0)
  const logs = []
  if (!heldItemIsActive(nextDefender) || nextDamage <= 0) return { defender: nextDefender, damage: nextDamage, logs }
  const it = heldItemData(nextDefender)
  const moveType = abilityId(move?.type)
  if (it.id === 'air-balloon' && moveType === 'ground') {
    return { defender: nextDefender, damage: 0, logs: [`气球让${nextDefender.name}避开了地面属性招式！`], immune: true }
  }
  if (!berryBlocked && it.resistType === moveType && (effectiveness > 1 || it.id === 'chilanberry')) {
    nextDamage = Math.max(1, Math.floor(nextDamage / 2))
    logs.push(`${it.name}削弱了效果绝佳的攻击！`)
    nextDefender = consumeHeldItem(nextDefender)
  }
  if (nextDamage >= nextDefender.hp && nextDefender.hp === nextDefender.maxHp) {
    if (it.id === 'focus-sash') {
      nextDamage = Math.max(0, nextDefender.hp - 1)
      logs.push(`${nextDefender.name}靠气势披带以 1 HP 撑住了！`)
      nextDefender = consumeHeldItem(nextDefender)
    } else if (it.id === 'focus-band' && Math.random() < 0.1) {
      nextDamage = Math.max(0, nextDefender.hp - 1)
      logs.push(`${nextDefender.name}靠气势头带以 1 HP 撑住了！`)
    }
  }
  return { defender: nextDefender, damage: nextDamage, logs }
}

function isContact(move) {
  return Boolean(move?.flags?.contact)
}

export function afterDamageHeldItem({ attacker, defender, move, damage, effectiveness = 1, berryBlocked = false }) {
  let nextAttacker = { ...attacker }
  let nextDefender = { ...defender }
  let attackerBoosts = null
  const logs = []
  if (damage <= 0) return { attacker: nextAttacker, defender: nextDefender, attackerBoosts, logs }

  if (heldItemIsActive(nextDefender) && heldItemData(nextDefender)?.id === 'air-balloon') {
    logs.push(`${nextDefender.name}的气球破裂了！`)
    nextDefender = consumeHeldItem(nextDefender)
  }
  if (heldItemIsActive(nextDefender) && heldItemData(nextDefender)?.id === 'weakness-policy' && effectiveness > 1 && nextDefender.hp > 0) {
    logs.push(`${nextDefender.name}的弱点保险发动了！`)
    attackerBoosts = { atk: 2, spa: 2, target: 'defender' }
    nextDefender = consumeHeldItem(nextDefender)
  }
  if (heldItemIsActive(nextDefender) && heldItemData(nextDefender)?.id === 'rocky-helmet' && isContact(move) && nextAttacker.hp > 0 && !hasAbility(nextAttacker, 'Magic Guard')) {
    const recoil = Math.max(1, Math.floor(nextAttacker.maxHp / 6))
    nextAttacker.hp = Math.max(0, nextAttacker.hp - recoil)
    logs.push(`${nextAttacker.name}损失了${recoil} HP（凸凸头盔）。`)
  }
  // 多段攻击中途就可触发回血树果。对手的紧张感会阻止食用树果。
  if (!berryBlocked) {
    const berry = berryHeal(nextDefender)
    nextDefender = berry.mon
    logs.push(...berry.logs)
  }
  if (itemId(move?.baseMoveName ?? move?.name) === 'knockoff' && canKnockOffHeldItem(nextDefender)) {
    const removed = heldItemData(nextDefender)?.name
    nextDefender = knockOffHeldItem(nextDefender)
    logs.push(`${nextDefender.name}被打落了携带的${removed}！`)
  }
  return { attacker: nextAttacker, defender: nextDefender, attackerBoosts, logs }
}

/** 进攻方道具只在整招结束后结算一次。与 afterDamageHeldItem 分开，防止生命宝珠或贝壳之铃随命中次数或双打目标数重复触发。 */
export function afterMoveHeldItem({ attacker, move, totalDamage }) {
  let nextAttacker = { ...attacker }
  const logs = []
  if (!nextAttacker || totalDamage <= 0) return { attacker: nextAttacker, logs }
  const id = heldItemData(nextAttacker)?.id
  if (heldItemIsActive(nextAttacker) && id === 'life-orb' && nextAttacker.hp > 0
    && !hasAbility(nextAttacker, 'Magic Guard')
    && !(hasAbility(nextAttacker, 'Sheer Force') && move?.secondary)) {
    const recoil = Math.max(1, Math.floor(nextAttacker.maxHp / 10))
    nextAttacker.hp = Math.max(0, nextAttacker.hp - recoil)
    logs.push(`${nextAttacker.name}损失了${recoil} HP（生命宝珠）。`)
  }
  if (heldItemIsActive(nextAttacker) && id === 'shell-bell' && nextAttacker.hp > 0) {
    const heal = Math.max(1, Math.floor(totalDamage / 8))
    const before = nextAttacker.hp
    nextAttacker.hp = Math.min(nextAttacker.maxHp, nextAttacker.hp + heal)
    if (nextAttacker.hp > before) logs.push(`${nextAttacker.name}恢复了${nextAttacker.hp - before} HP（贝壳之铃）。`)
  }
  return { attacker: nextAttacker, logs }
}

function berryHeal(mon) {
  if (!heldItemIsActive(mon) || mon.hp <= 0 || mon.hp > Math.floor(mon.maxHp / 2)) return { mon, logs: [] }
  const id = heldItemData(mon)?.id
  let heal = 0
  if (id === 'sitrus-berry') heal = Math.max(1, Math.floor(mon.maxHp / 4))
  if (id === 'oran-berry') heal = 10
  if (!heal) return { mon, logs: [] }
  const before = mon.hp
  let next = { ...mon, hp: Math.min(mon.maxHp, mon.hp + heal) }
  const item = heldItemData(mon)?.name
  next = consumeHeldItem(next)
  return { mon: next, logs: [`${mon.name}恢复了${next.hp - before} HP，得益于${item}。`] }
}

export function afterStatusHeldItem(mon, berryBlocked = false) {
  if (!mon?.status || !heldItemIsActive(mon) || berryBlocked) return { mon, logs: [] }
  const id = heldItemData(mon)?.id
  const cures = { 'chesto-berry': 'slp', 'cheri-berry': 'par', 'pecha-berry': 'psn', 'rawst-berry': 'brn', 'aspear-berry': 'frz' }
  if (id !== 'lum-berry' && cures[id] !== mon.status) return { mon, logs: [] }
  const item = heldItemData(mon).name
  const next = consumeHeldItem({ ...mon, status: null, sleepTurns: undefined })
  return { mon: next, logs: [`${item}解除了${mon.name}的异常状态。`] }
}

export function endTurnHeldItemEffect(mon, berryBlocked = false) {
  if (!mon || mon.hp <= 0) return { mon, logs: [] }
  let next = { ...mon }
  const logs = []
  if (heldItemIsActive(next)) {
    const id = heldItemData(next)?.id
    const poisonType = next.types?.some((type) => abilityId(type) === 'poison')
    if (id === 'leftovers' || (id === 'black-sludge' && poisonType)) {
      const heal = Math.max(1, Math.floor(next.maxHp / 16))
      const before = next.hp
      next.hp = Math.min(next.maxHp, next.hp + heal)
      if (next.hp > before) logs.push(`${next.name}恢复了${next.hp - before} HP，得益于${heldItemData(mon).name}。`)
    } else if ((id === 'black-sludge' || id === 'sticky-barb') && !hasAbility(next, 'Magic Guard')) {
      const loss = Math.max(1, Math.floor(next.maxHp / 8))
      next.hp = Math.max(0, next.hp - loss)
      logs.push(`${next.name}损失了${loss} HP，原因是${heldItemData(mon).name}。`)
    } else if (id === 'flame-orb' && !next.status && !statusIsBlocked(next, 'brn')) {
      next.status = 'brn'
      logs.push(`火焰宝珠使${next.name}陷入灼伤状态。`)
    } else if (id === 'toxic-orb' && !next.status && !statusIsBlocked(next, 'psn')) {
      next.status = 'psn'
      logs.push(`剧毒宝珠使${next.name}中毒了。`)
    }
  }
  if (!berryBlocked) {
    const berry = berryHeal(next)
    next = berry.mon
    logs.push(...berry.logs)
  }
  const cured = afterStatusHeldItem(next, berryBlocked)
  next = cured.mon
  logs.push(...cured.logs)
  return { mon: next, logs }
}

export function trainerHasGear(inventory, kind) {
  const accepted = {
    mega: ['key-stone', 'mega-ring', 'mega-bracelet'],
    zmove: ['z-ring', 'z-power-ring'],
    dynamax: ['dynamax-band'],
    tera: ['tera-orb'],
  }[kind] ?? []
  return (inventory ?? []).some((raw) => (raw?.infinite || (raw?.qty ?? 1) > 0) && accepted.includes(resolveHeldItemByName(raw)?.id ?? itemId(raw)))
}

export function megaStoneMatches(mon, megaEntry) {
  if (!mon || !megaEntry || !heldItemIsActive(mon)) return false
  const held = itemId(heldItemData(mon)?.id)
  const required = [megaEntry.requiredItem, ...(megaEntry.requiredItems ?? [])].filter(Boolean).map(itemId)
  if (required.length) return required.includes(held)
  const forme = itemId(megaEntry.name)
  const exactFallback = MEGA_STONE_BY_FORME[forme]
  if (exactFallback) return held === exactFallback
  // 优先采用 requiredItem 或 requiredItems，只有表外形态才根据名称推断。
  const expected = itemId(String(megaEntry.name ?? '').replace(/-Mega-?/i, 'ite '))
  return held === expected
}

export function zCrystalMatchesMove(mon, move) {
  if (!mon || !move || Number(move.power) <= 0 || !heldItemIsActive(mon)) return false
  const it = heldItemData(mon)
  if (!it) return false
  if (it.zType) return abilityId(move.type) === it.zType
  if (it.zCrystal) {
    const rule = SPECIAL_Z_CRYSTALS[itemId(it.id)]
    if (!rule) return false // 没有实现规则的纯晶不可发动。
    const species = formeId(mon)
    return rule.species.includes(species) && rule.moves.includes(itemId(move?.baseMoveName ?? move?.name))
  }
  return false
}

export function canUseMegaWithItems(mon, megaEntry, inventory, dev = false) {
  if (dev) return { ok: true, reason: '' }
  if (!trainerHasGear(inventory, 'mega')) return { ok: false, reason: '训练家的背包中需要有钥石或超级环。' }
  const rayquaza = itemId(mon?.species ?? mon?.name) === 'rayquaza' && /rayquaza.*mega/i.test(megaEntry?.name ?? '')
  if (rayquaza) {
    const knowsDragonAscent = (mon.moves ?? []).some((move) => itemId(move.id ?? move.name) === 'dragonascent')
    return knowsDragonAscent
      ? { ok: true, reason: '' }
      : { ok: false, reason: '烈空坐必须学会画龙点睛才能超级进化，无需超级石。' }
  }
  if (!megaStoneMatches(mon, megaEntry)) return { ok: false, reason: `宝可梦需要携带${megaEntry?.requiredItem ?? '此形态对应的超级石'}。` }
  return { ok: true, reason: '' }
}

export function canUseZMoveWithItems(mon, inventory, dev = false) {
  if (!dev && !trainerHasGear(inventory, 'zmove')) return { ok: false, reason: '训练家的背包中需要有 Z 手环。' }
  const moves = (mon?.moves ?? []).filter((move) => zCrystalMatchesMove(mon, move))
  if (!moves.length && !dev) return { ok: false, reason: '宝可梦需携带与某个攻击招式属性相同的 Z 纯晶。' }
  return { ok: moves.length > 0 || dev, reason: moves.length || dev ? '' : '没有匹配的招式。', moves }
}

export function heldItemDescription(raw) {
  return resolveHeldItemByName(raw)?.desc ?? '此道具暂无可用机制。'
}
