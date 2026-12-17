// 第一世代 151 种宝可梦的公开名称和属性。species 对应 Showdown 的图像路径 ani/{species}.gif 或 ani-back 下的同名文件。
import { getBossTier } from './bossTiers.js'
import { createStableId, publicPokemonCode } from './persistentIdentity.js'
import { ALL_TYPES, TYPE_LABELS, getEffectivenessMulti } from './pokemonTypes.js'
import { resolveAbilityForEntry } from './pokemonAbilities.js'
import { DEFAULT_FRIENDSHIP, friendshipTier, normalizeFriendship } from './pokemonFriendship.js'
import { genderLabel, genderSymbol, normalizePokemonGender, rollGenderForSpecies } from './pokemonGender.js'

export const POKEMON_SPECIES = [
  { name: 'Bulbasaur', species: 'bulbasaur', types: ['grass', 'poison'] },
  { name: 'Ivysaur', species: 'ivysaur', types: ['grass', 'poison'] },
  { name: 'Venusaur', species: 'venusaur', types: ['grass', 'poison'] },
  { name: 'Charmander', species: 'charmander', types: ['fire'] },
  { name: 'Charmeleon', species: 'charmeleon', types: ['fire'] },
  { name: 'Charizard', species: 'charizard', types: ['fire', 'flying'] },
  { name: 'Squirtle', species: 'squirtle', types: ['water'] },
  { name: 'Wartortle', species: 'wartortle', types: ['water'] },
  { name: 'Blastoise', species: 'blastoise', types: ['water'] },
  { name: 'Caterpie', species: 'caterpie', types: ['bug'] },
  { name: 'Metapod', species: 'metapod', types: ['bug'] },
  { name: 'Butterfree', species: 'butterfree', types: ['bug', 'flying'] },
  { name: 'Weedle', species: 'weedle', types: ['bug', 'poison'] },
  { name: 'Kakuna', species: 'kakuna', types: ['bug', 'poison'] },
  { name: 'Beedrill', species: 'beedrill', types: ['bug', 'poison'] },
  { name: 'Pidgey', species: 'pidgey', types: ['normal', 'flying'] },
  { name: 'Pidgeotto', species: 'pidgeotto', types: ['normal', 'flying'] },
  { name: 'Pidgeot', species: 'pidgeot', types: ['normal', 'flying'] },
  { name: 'Rattata', species: 'rattata', types: ['normal'] },
  { name: 'Raticate', species: 'raticate', types: ['normal'] },
  { name: 'Spearow', species: 'spearow', types: ['normal', 'flying'] },
  { name: 'Fearow', species: 'fearow', types: ['normal', 'flying'] },
  { name: 'Ekans', species: 'ekans', types: ['poison'] },
  { name: 'Arbok', species: 'arbok', types: ['poison'] },
  { name: 'Pikachu', species: 'pikachu', types: ['electric'] },
  { name: 'Raichu', species: 'raichu', types: ['electric'] },
  { name: 'Sandshrew', species: 'sandshrew', types: ['ground'] },
  { name: 'Sandslash', species: 'sandslash', types: ['ground'] },
  { name: 'Nidoran♀', species: 'nidoranf', types: ['poison'] },
  { name: 'Nidorina', species: 'nidorina', types: ['poison'] },
  { name: 'Nidoqueen', species: 'nidoqueen', types: ['poison', 'ground'] },
  { name: 'Nidoran♂', species: 'nidoranm', types: ['poison'] },
  { name: 'Nidorino', species: 'nidorino', types: ['poison'] },
  { name: 'Nidoking', species: 'nidoking', types: ['poison', 'ground'] },
  { name: 'Clefairy', species: 'clefairy', types: ['fairy'] },
  { name: 'Clefable', species: 'clefable', types: ['fairy'] },
  { name: 'Vulpix', species: 'vulpix', types: ['fire'] },
  { name: 'Ninetales', species: 'ninetales', types: ['fire'] },
  { name: 'Jigglypuff', species: 'jigglypuff', types: ['normal', 'fairy'] },
  { name: 'Wigglytuff', species: 'wigglytuff', types: ['normal', 'fairy'] },
  { name: 'Zubat', species: 'zubat', types: ['poison', 'flying'] },
  { name: 'Golbat', species: 'golbat', types: ['poison', 'flying'] },
  { name: 'Oddish', species: 'oddish', types: ['grass', 'poison'] },
  { name: 'Gloom', species: 'gloom', types: ['grass', 'poison'] },
  { name: 'Vileplume', species: 'vileplume', types: ['grass', 'poison'] },
  { name: 'Paras', species: 'paras', types: ['bug', 'grass'] },
  { name: 'Parasect', species: 'parasect', types: ['bug', 'grass'] },
  { name: 'Venonat', species: 'venonat', types: ['bug', 'poison'] },
  { name: 'Venomoth', species: 'venomoth', types: ['bug', 'poison'] },
  { name: 'Diglett', species: 'diglett', types: ['ground'] },
  { name: 'Dugtrio', species: 'dugtrio', types: ['ground'] },
  { name: 'Meowth', species: 'meowth', types: ['normal'] },
  { name: 'Persian', species: 'persian', types: ['normal'] },
  { name: 'Psyduck', species: 'psyduck', types: ['water'] },
  { name: 'Golduck', species: 'golduck', types: ['water'] },
  { name: 'Mankey', species: 'mankey', types: ['fighting'] },
  { name: 'Primeape', species: 'primeape', types: ['fighting'] },
  { name: 'Growlithe', species: 'growlithe', types: ['fire'] },
  { name: 'Arcanine', species: 'arcanine', types: ['fire'] },
  { name: 'Poliwag', species: 'poliwag', types: ['water'] },
  { name: 'Poliwhirl', species: 'poliwhirl', types: ['water'] },
  { name: 'Poliwrath', species: 'poliwrath', types: ['water', 'fighting'] },
  { name: 'Abra', species: 'abra', types: ['psychic'] },
  { name: 'Kadabra', species: 'kadabra', types: ['psychic'] },
  { name: 'Alakazam', species: 'alakazam', types: ['psychic'] },
  { name: 'Machop', species: 'machop', types: ['fighting'] },
  { name: 'Machoke', species: 'machoke', types: ['fighting'] },
  { name: 'Machamp', species: 'machamp', types: ['fighting'] },
  { name: 'Bellsprout', species: 'bellsprout', types: ['grass', 'poison'] },
  { name: 'Weepinbell', species: 'weepinbell', types: ['grass', 'poison'] },
  { name: 'Victreebel', species: 'victreebel', types: ['grass', 'poison'] },
  { name: 'Tentacool', species: 'tentacool', types: ['water', 'poison'] },
  { name: 'Tentacruel', species: 'tentacruel', types: ['water', 'poison'] },
  { name: 'Geodude', species: 'geodude', types: ['rock', 'ground'] },
  { name: 'Graveler', species: 'graveler', types: ['rock', 'ground'] },
  { name: 'Golem', species: 'golem', types: ['rock', 'ground'] },
  { name: 'Ponyta', species: 'ponyta', types: ['fire'] },
  { name: 'Rapidash', species: 'rapidash', types: ['fire'] },
  { name: 'Slowpoke', species: 'slowpoke', types: ['water', 'psychic'] },
  { name: 'Slowbro', species: 'slowbro', types: ['water', 'psychic'] },
  { name: 'Magnemite', species: 'magnemite', types: ['electric', 'steel'] },
  { name: 'Magneton', species: 'magneton', types: ['electric', 'steel'] },
  { name: "Farfetch'd", species: 'farfetchd', types: ['normal', 'flying'] },
  { name: 'Doduo', species: 'doduo', types: ['normal', 'flying'] },
  { name: 'Dodrio', species: 'dodrio', types: ['normal', 'flying'] },
  { name: 'Seel', species: 'seel', types: ['water'] },
  { name: 'Dewgong', species: 'dewgong', types: ['water', 'ice'] },
  { name: 'Grimer', species: 'grimer', types: ['poison'] },
  { name: 'Muk', species: 'muk', types: ['poison'] },
  { name: 'Shellder', species: 'shellder', types: ['water'] },
  { name: 'Cloyster', species: 'cloyster', types: ['water', 'ice'] },
  { name: 'Gastly', species: 'gastly', types: ['ghost', 'poison'] },
  { name: 'Haunter', species: 'haunter', types: ['ghost', 'poison'] },
  { name: 'Gengar', species: 'gengar', types: ['ghost', 'poison'] },
  { name: 'Onix', species: 'onix', types: ['rock', 'ground'] },
  { name: 'Drowzee', species: 'drowzee', types: ['psychic'] },
  { name: 'Hypno', species: 'hypno', types: ['psychic'] },
  { name: 'Krabby', species: 'krabby', types: ['water'] },
  { name: 'Kingler', species: 'kingler', types: ['water'] },
  { name: 'Voltorb', species: 'voltorb', types: ['electric'] },
  { name: 'Electrode', species: 'electrode', types: ['electric'] },
  { name: 'Exeggcute', species: 'exeggcute', types: ['grass', 'psychic'] },
  { name: 'Exeggutor', species: 'exeggutor', types: ['grass', 'psychic'] },
  { name: 'Cubone', species: 'cubone', types: ['ground'] },
  { name: 'Marowak', species: 'marowak', types: ['ground'] },
  { name: 'Hitmonlee', species: 'hitmonlee', types: ['fighting'] },
  { name: 'Hitmonchan', species: 'hitmonchan', types: ['fighting'] },
  { name: 'Lickitung', species: 'lickitung', types: ['normal'] },
  { name: 'Koffing', species: 'koffing', types: ['poison'] },
  { name: 'Weezing', species: 'weezing', types: ['poison'] },
  { name: 'Rhyhorn', species: 'rhyhorn', types: ['ground', 'rock'] },
  { name: 'Rhydon', species: 'rhydon', types: ['ground', 'rock'] },
  { name: 'Chansey', species: 'chansey', types: ['normal'] },
  { name: 'Tangela', species: 'tangela', types: ['grass'] },
  { name: 'Kangaskhan', species: 'kangaskhan', types: ['normal'] },
  { name: 'Horsea', species: 'horsea', types: ['water'] },
  { name: 'Seadra', species: 'seadra', types: ['water'] },
  { name: 'Goldeen', species: 'goldeen', types: ['water'] },
  { name: 'Seaking', species: 'seaking', types: ['water'] },
  { name: 'Staryu', species: 'staryu', types: ['water'] },
  { name: 'Starmie', species: 'starmie', types: ['water', 'psychic'] },
  { name: 'Mr. Mime', species: 'mrmime', types: ['psychic', 'fairy'] },
  { name: 'Scyther', species: 'scyther', types: ['bug', 'flying'] },
  { name: 'Jynx', species: 'jynx', types: ['ice', 'psychic'] },
  { name: 'Electabuzz', species: 'electabuzz', types: ['electric'] },
  { name: 'Magmar', species: 'magmar', types: ['fire'] },
  { name: 'Pinsir', species: 'pinsir', types: ['bug'] },
  { name: 'Tauros', species: 'tauros', types: ['normal'] },
  { name: 'Magikarp', species: 'magikarp', types: ['water'] },
  { name: 'Gyarados', species: 'gyarados', types: ['water', 'flying'] },
  { name: 'Lapras', species: 'lapras', types: ['water', 'ice'] },
  { name: 'Ditto', species: 'ditto', types: ['normal'] },
  { name: 'Eevee', species: 'eevee', types: ['normal'] },
  { name: 'Vaporeon', species: 'vaporeon', types: ['water'] },
  { name: 'Jolteon', species: 'jolteon', types: ['electric'] },
  { name: 'Flareon', species: 'flareon', types: ['fire'] },
  { name: 'Porygon', species: 'porygon', types: ['normal'] },
  { name: 'Omanyte', species: 'omanyte', types: ['rock', 'water'] },
  { name: 'Omastar', species: 'omastar', types: ['rock', 'water'] },
  { name: 'Kabuto', species: 'kabuto', types: ['rock', 'water'] },
  { name: 'Kabutops', species: 'kabutops', types: ['rock', 'water'] },
  { name: 'Aerodactyl', species: 'aerodactyl', types: ['rock', 'flying'] },
  { name: 'Snorlax', species: 'snorlax', types: ['normal'] },
  { name: 'Articuno', species: 'articuno', types: ['ice', 'flying'] },
  { name: 'Zapdos', species: 'zapdos', types: ['electric', 'flying'] },
  { name: 'Moltres', species: 'moltres', types: ['fire', 'flying'] },
  { name: 'Dratini', species: 'dratini', types: ['dragon'] },
  { name: 'Dragonair', species: 'dragonair', types: ['dragon'] },
  { name: 'Dragonite', species: 'dragonite', types: ['dragon', 'flying'] },
  { name: 'Mewtwo', species: 'mewtwo', types: ['psychic'] },
  { name: 'Mew', species: 'mew', types: ['psychic'] },
]

// 各属性选一个代表招式，自动生成享受属性一致加成的招式组，省去逐一填写。
export const TYPE_SIGNATURE_MOVE = {
  normal: { name: 'Tackle', type: 'normal', power: 9, category: 'Physical' },
  fire: { name: 'Ember', type: 'fire', power: 12, category: 'Special' },
  water: { name: 'Water Gun', type: 'water', power: 12, category: 'Special' },
  electric: { name: 'Thunder Shock', type: 'electric', power: 12, category: 'Special' },
  grass: { name: 'Vine Whip', type: 'grass', power: 12, category: 'Physical' },
  ice: { name: 'Ice Shard', type: 'ice', power: 12, category: 'Physical' },
  fighting: { name: 'Karate Chop', type: 'fighting', power: 12, category: 'Physical' },
  poison: { name: 'Poison Sting', type: 'poison', power: 10, category: 'Physical' },
  ground: { name: 'Mud Slap', type: 'ground', power: 10, category: 'Special' },
  flying: { name: 'Gust', type: 'flying', power: 10, category: 'Special' },
  psychic: { name: 'Confusion', type: 'psychic', power: 12, category: 'Special' },
  bug: { name: 'Bug Bite', type: 'bug', power: 10, category: 'Physical' },
  rock: { name: 'Rock Throw', type: 'rock', power: 12, category: 'Physical' },
  ghost: { name: 'Lick', type: 'ghost', power: 9, category: 'Physical' },
  dragon: { name: 'Twister', type: 'dragon', power: 12, category: 'Special' },
  dark: { name: 'Bite', type: 'dark', power: 10, category: 'Physical' },
  steel: { name: 'Metal Claw', type: 'steel', power: 10, category: 'Physical' },
  fairy: { name: 'Fairy Wind', type: 'fairy', power: 10, category: 'Special' },
}

/** 根据 POKEMON_SPECIES 中的物种数据生成对战个体，按原属性分配招式并补充两个通用招式。 */
// 第三世代起的能力值公式。个体值在出生时随机确定，每项 0 到 31，终身固定。击倒对手可获得努力值，每项最多 252，总计最多 510。25 种性格中有 5 种无修正，其他使两项能力分别增减 10%。基础项为 ⌊(2×种族值 + 个体值 + ⌊努力值/4⌋)×等级/100⌋。HP 加上等级和 10，其他项加 5 后乘性格修正。
export const NATURES = {
  Hardy: {}, Docile: {}, Serious: {}, Bashful: {}, Quirky: {},
  Lonely: { plus: 'atk', minus: 'def' }, Brave: { plus: 'atk', minus: 'spe' },
  Adamant: { plus: 'atk', minus: 'spa' }, Naughty: { plus: 'atk', minus: 'spd' },
  Bold: { plus: 'def', minus: 'atk' }, Relaxed: { plus: 'def', minus: 'spe' },
  Impish: { plus: 'def', minus: 'spa' }, Lax: { plus: 'def', minus: 'spd' },
  Timid: { plus: 'spe', minus: 'atk' }, Hasty: { plus: 'spe', minus: 'def' },
  Jolly: { plus: 'spe', minus: 'spa' }, Naive: { plus: 'spe', minus: 'spd' },
  Modest: { plus: 'spa', minus: 'atk' }, Mild: { plus: 'spa', minus: 'def' },
  Quiet: { plus: 'spa', minus: 'spe' }, Rash: { plus: 'spa', minus: 'spd' },
  Calm: { plus: 'spd', minus: 'atk' }, Gentle: { plus: 'spd', minus: 'def' },
  Sassy: { plus: 'spd', minus: 'spe' }, Careful: { plus: 'spd', minus: 'spa' },
}
const NATURE_LABELS = {
  Hardy: '勤奋', Docile: '坦率', Serious: '认真', Bashful: '害羞', Quirky: '浮躁',
  Lonely: '怕寂寞', Brave: '勇敢', Adamant: '固执', Naughty: '顽皮', Bold: '大胆',
  Relaxed: '悠闲', Impish: '淘气', Lax: '乐天', Timid: '胆小', Hasty: '急躁',
  Jolly: '爽朗', Naive: '天真', Modest: '内敛', Mild: '慢吞吞', Quiet: '冷静',
  Rash: '马虎', Calm: '温和', Gentle: '温顺', Sassy: '自大', Careful: '慎重',
}
const NATURE_NAMES = Object.keys(NATURES)
export function rollNature() {
  return NATURE_NAMES[Math.floor(Math.random() * NATURE_NAMES.length)]
}
export function rollIVs() {
  const r = () => Math.floor(Math.random() * 32)
  return { hp: r(), atk: r(), def: r(), spa: r(), spd: r(), spe: r() }
}
export function zeroEVs() {
  return { hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0 }
}
function natureMult(nature, stat) {
  const n = NATURES[nature]
  if (!n) return 1
  if (n.plus === stat) return 1.1
  if (n.minus === stat) return 0.9
  return 1
}
/** 展示性格及能力修正，例如固执（+攻击 −特攻）或勤奋（无修正）。 */
export function describeNature(nature) {
  const n = NATURES[nature]
  if (!n) return nature ?? '—'
  if (!n.plus) return `${NATURE_LABELS[nature] ?? nature}（无修正）`
  const label = { atk: '攻击', def: '防御', spa: '特攻', spd: '特防', spe: '速度' }
  return `${NATURE_LABELS[nature] ?? nature}（+${label[n.plus]} −${label[n.minus]}）`
}

function computeStats(speciesEntry, level, build = null) {
  const base = speciesEntry.baseStats
  if (!base) return null
  // 兼容旧调用。未提供培养数据时默认全 31 个体值、0 努力值和无修正性格。
  const ivs = build?.ivs ?? { hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31 }
  const evs = build?.evs ?? zeroEVs()
  const nature = build?.nature ?? 'Hardy'
  const core = (k) => Math.floor(((2 * base[k] + (ivs[k] ?? 0) + Math.floor((evs[k] ?? 0) / 4)) * level) / 100)
  const nonHp = (k) => Math.floor((core(k) + 5) * natureMult(nature, k))
  return {
    hp: core('hp') + level + 10,
    atk: nonHp('atk'),
    def: nonHp('def'),
    spa: nonHp('spa'),
    spd: nonHp('spd'),
    spe: nonHp('spe'),
  }
}

/** 升级或获得努力值后重算能力。保留已损失的 HP，即当前 HP 加上最大 HP 的增量。 */
export function recomputeMonStats(mon) {
  if (!mon?.baseStats) return mon
  const stats = computeStats({ baseStats: mon.baseStats }, mon.level, {
    ivs: mon.ivs, evs: mon.evs, nature: mon.nature,
  })
  if (!stats) return mon
  const newMax = mon.bossBars ? Math.round(stats.hp * (1 + 0.5 * (mon.bossBars - 1))) : stats.hp
  const hpDelta = newMax - (mon.maxHp ?? newMax)
  const wasFainted = Number(mon.hp) <= 0
  const adjustedHp = (mon.hp ?? newMax) + hpDelta
  return { ...mon, stats, maxHp: newMax, hp: wasFainted ? 0 : Math.max(1, Math.min(newMax, adjustedHp)) }
}

function rollTeraType(speciesEntry) {
  const native = (speciesEntry?.types ?? []).filter(Boolean)
  // 太晶属性是个体的固定属性。野生个体多为原属性，少数可能为其他属性。
  if (native.length && Math.random() < 0.8) return native[Math.floor(Math.random() * native.length)]
  return ALL_TYPES[Math.floor(Math.random() * ALL_TYPES.length)] ?? native[0] ?? 'normal'
}

function withMovePp(move) {
  const maxPp = Math.max(1, Number(move?.maxPp ?? move?.pp) || 35)
  return { ...move, maxPp, currentPp: Math.max(0, Math.min(maxPp, Number(move?.currentPp ?? maxPp))) }
}

const EV_TOTAL_CAP = 510
const EV_STAT_CAP = 252
/** 击倒对手后按其最高种族值对应项奖励努力值。传说宝可梦或种族值总和至少 600 时为 3，最终进化或总和至少 490 时为 2，其他为 1。 */
export function applyEvGain(mon, defeated) {
  if (!mon?.baseStats || !defeated?.baseStats) return mon
  const evs = { ...(mon.evs ?? zeroEVs()) }
  const total = Object.values(evs).reduce((a, b) => a + b, 0)
  if (total >= EV_TOTAL_CAP) return mon
  const entries = Object.entries(defeated.baseStats).filter(([k]) => k in evs)
  entries.sort((a, b) => b[1] - a[1])
  const stat = entries[0]?.[0]
  if (!stat) return mon
  const bst = Object.values(defeated.baseStats).reduce((a, b) => a + b, 0)
  const amount = bst >= 600 ? 3 : bst >= 490 ? 2 : 1
  const grant = Math.min(amount, EV_STAT_CAP - evs[stat], EV_TOTAL_CAP - total)
  if (grant <= 0) return mon
  evs[stat] = evs[stat] + grant
  return recomputeMonStats({ ...mon, evs, evGainNote: `+${grant} EV ${stat}` })
}

// 部分物种因能力值或特性有常用的代表招式。能学会时优先采用这些招式，再按评分选择。此表只列出部分物种，可继续补充。
const SIGNATURE_MOVE_OVERRIDES = {
  Aggron: ['Heavy Slam', 'Body Press'],
  Conkeldurr: ['Drain Punch', 'Mach Punch'],
  Ferrothorn: ['Power Whip', 'Gyro Ball'],
  Dragonite: ['Extreme Speed', 'Outrage'],
  Snorlax: ['Body Slam', 'Heavy Slam'],
  Gyarados: ['Waterfall', 'Crunch'],
  Metagross: ['Meteor Mash', 'Zen Headbutt'],
  Garchomp: ['Earthquake', 'Dragon Claw'],
  Tyranitar: ['Stone Edge', 'Crunch'],
  Excadrill: ['Earthquake', 'Iron Head'],
}

// 破坏光线等招式会让使用者下一回合无法行动。简化的回合制中此类招式风险很高，应降低评分，仅在缺少其他选择时采用。
function effectMultiplier(mv) {
  let mult = 1
  if (mv.flags?.recharge) mult *= 0.3
  if (Array.isArray(mv.recoil) && mv.recoil[0] / mv.recoil[1] >= 0.25) mult *= 0.75
  if (mv.secondary?.status) mult *= 1.25 // 有利的附加效果，例如灼伤、麻痹或睡眠。
  if (mv.secondary?.boosts && Object.values(mv.secondary.boosts).some((v) => v < 0)) mult *= 1.15 // 降低对手的能力。
  return mult
}


// 升级时重新查询学习表。允许记住并使用所有已学招式。待学队列保存在个体上，重载后仍可在界面处理，避免旧存档在招式库载入前被锁定为两个备用招式。
export function moveId(value) {
  return String(value?.id ?? value?.name ?? value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
}

/** 返回稳定排序的副本，玩家标星的招式排在最前。 */
export function sortMovesForDisplay(moves = []) {
  return [...(Array.isArray(moves) ? moves : [])]
    .map((move, index) => ({ move, index }))
    .sort((a, b) => Number(Boolean(b.move?.starred)) - Number(Boolean(a.move?.starred)) || a.index - b.index)
    .map(({ move }) => move)
}

/** 切换指定个体某招式的星标，并将已标星的招式置顶。 */
export function setMoveStar(mon, targetMoveId, starred = true) {
  if (!mon) return mon
  const target = moveId(targetMoveId)
  if (!target) return mon
  let changed = false
  const moves = (mon.moves ?? []).map((move) => {
    if (moveId(move) !== target || Boolean(move?.starred) === Boolean(starred)) return move
    changed = true
    return { ...move, starred: Boolean(starred) }
  })
  return changed ? { ...mon, moves: sortMovesForDisplay(moves) } : mon
}

function learnsetForMon(mon, movesDb) {
  if (!mon || !movesDb?.learnsets) return []
  const ids = [mon.species, mon.baseSpeciesId, mon.name].map(moveId).filter(Boolean)
  for (const id of ids) {
    if (movesDb.learnsets[id]?.length) return movesDb.learnsets[id]
  }
  return []
}

function fullMoveFromDb(moveRef, movesDb) {
  const id = moveId(moveRef?.move ?? moveRef)
  if (!id) return null
  const source = movesDb?.allMoves?.[id] ?? movesDb?.moves?.[id]
  if (!source) return null
  return { ...source, id: source.id ?? id }
}

/** 获取等级区间 (fromLevel, toLevel] 内可学的招式。 */
export function levelUpMovesBetween(mon, fromLevel, toLevel, movesDb) {
  if (!mon || !movesDb?.allMoves || toLevel <= fromLevel) return []
  const known = new Set((mon.moves ?? []).map(moveId))
  const pending = new Set((mon.pendingMoveLearns ?? []).map(moveId))
  const declined = new Set((mon.declinedMoves ?? []).map(moveId))
  const seen = new Set()
  return learnsetForMon(mon, movesDb)
    .filter((entry) => entry.method === 'L' && entry.level > fromLevel && entry.level <= toLevel)
    .sort((a, b) => a.level - b.level || a.move.localeCompare(b.move))
    .map((entry) => {
      const move = fullMoveFromDb(entry, movesDb)
      return move ? { ...move, learnedAtLevel: entry.level } : null
    })
    .filter((move) => {
      const id = moveId(move)
      if (!id || known.has(id) || pending.has(id) || declined.has(id) || seen.has(id)) return false
      seen.add(id)
      return true
    })
}

/** 学习表中等级 0 代表进化时立即学会。 */
export function queueEvolutionMoves(mon, movesDb) {
  if (!mon || !movesDb?.allMoves) return mon
  const known = new Set((mon.moves ?? []).map(moveId))
  const pending = new Set((mon.pendingMoveLearns ?? []).map(moveId))
  const declined = new Set((mon.declinedMoves ?? []).map(moveId))
  const additions = []
  for (const entry of learnsetForMon(mon, movesDb)) {
    if (entry.method !== 'L' || entry.level !== 0) continue
    const move = fullMoveFromDb(entry, movesDb)
    const id = moveId(move)
    if (!move || !id || known.has(id) || pending.has(id) || declined.has(id)) continue
    additions.push({ ...move, learnedAtLevel: mon.level ?? 1, learnedOnEvolution: true })
    pending.add(id)
  }
  return additions.length ? { ...mon, pendingMoveLearns: [...(mon.pendingMoveLearns ?? []), ...additions] } : mon
}

/** 新招式加入待学队列，不自动替换现有招式。 */
export function queueLevelUpMoves(mon, fromLevel, toLevel, movesDb) {
  if (!mon) return mon
  const additions = levelUpMovesBetween(mon, fromLevel, toLevel, movesDb)
  if (!additions.length) return mon
  return {
    ...mon,
    pendingMoveLearns: [...(mon.pendingMoveLearns ?? []), ...additions],
  }
}

/** 修复旧存档中招式过少或元数据缺失的情况。保留有效招式、PP 和星标，补齐当前等级可学的全部升级招式，不限四招。 */
export function repairOwnedMonMoves(mon, movesDb) {
  if (!mon || !movesDb?.allMoves) return mon
  const normalized = []
  const seen = new Set()
  const declined = new Set((mon.declinedMoves ?? []).map(moveId))
  for (const raw of mon.moves ?? []) {
    const id = moveId(raw)
    if (!id || seen.has(id)) continue
    const full = movesDb.allMoves[id]
    normalized.push(full
      ? withMovePp({ ...full, id, currentPp: raw?.currentPp, starred: Boolean(raw?.starred) })
      : (typeof raw === 'string' ? { id, name: raw, type: 'normal', category: 'Status', power: 0 } : { ...raw, id }))
    seen.add(id)
  }

  // 沙盒中手选的完整招式组应保留，修复存档时不要自动补入所有升级招式。后续升级仍可正常加入待学队列。
  const eligible = mon.sandboxMoveSelection ? [] : learnsetForMon(mon, movesDb)
    .filter((entry) => entry.method === 'L' && entry.level <= (mon.level ?? 1))
    .sort((a, b) => a.level - b.level || a.move.localeCompare(b.move))
  for (const entry of eligible) {
    const move = fullMoveFromDb(entry, movesDb)
    const id = moveId(move)
    if (!move || !id || seen.has(id) || declined.has(id)) continue
    normalized.push(withMovePp(move))
    seen.add(id)
  }

  if (!normalized.length && !mon.sandboxMoveSelection) return mon
  const pending = (mon.pendingMoveLearns ?? [])
    .map((move) => {
      const id = moveId(move)
      const full = movesDb.allMoves[id]
      return full ? { ...full, id, learnedAtLevel: move.learnedAtLevel } : move
    })
    .filter((move) => !seen.has(moveId(move)))
  return {
    ...mon,
    moves: sortMovesForDisplay(normalized),
    pendingMoveLearns: pending,
    moveDataVersion: 3,
  }
}

/** 学习队首招式，无需遗忘旧招式。 */
export function resolvePendingMoveLearn(mon, { skip = false } = {}) {
  if (!mon?.pendingMoveLearns?.length) return mon
  const [candidate, ...rest] = mon.pendingMoveLearns
  if (skip) {
    const declinedMoves = [...new Set([...(mon.declinedMoves ?? []).map(moveId), moveId(candidate)].filter(Boolean))]
    return { ...mon, pendingMoveLearns: rest, declinedMoves }
  }
  const known = new Set((mon.moves ?? []).map(moveId))
  if (known.has(moveId(candidate))) return { ...mon, pendingMoveLearns: rest }
  const moves = sortMovesForDisplay([...(mon.moves ?? []), withMovePp(candidate)])
  return { ...mon, moves, pendingMoveLearns: rest, declinedMoves: (mon.declinedMoves ?? []).filter((id) => moveId(id) !== moveId(candidate)) }
}

/** 先收集当前等级已能学会的升级招式，训练家的宝可梦还可通过 includeTm 加入招式学习器。优先考虑 SIGNATURE_MOVE_OVERRIDES 中的合法招式，再按攻击和特攻分组，优先匹配较高能力。评分考虑威力、对应能力、属性克制和附加效果，所有合法招式均可用于剧情和战斗。 */
export const ENCOUNTER_MOVESET_VERSION = 4

function trainerTmPolicy(level) {
  const lv = Math.max(1, Number(level) || 1)
  if (lv < 15) return { maxCount: 0, maxPower: 0 }
  if (lv < 30) return { maxCount: 1, maxPower: 60 }
  if (lv < 45) return { maxCount: 1, maxPower: 80 }
  if (lv < 60) return { maxCount: 2, maxPower: 100 }
  return { maxCount: 2, maxPower: Infinity }
}

function trainerTmIsAppropriate(move, level, policy) {
  if (!move || policy.maxCount <= 0) return false
  const power = Number(move.power) || 0
  if (power > policy.maxPower) return false
  // 低等级训练家即使能使用学习器，也不会因此获得威力过高或需要休息的招式。
  if (move.flags?.recharge && level < 50) return false
  if (power >= 120 && level < 60) return false
  return true
}

function encounterMoveEntries(speciesEntry, level, movesDb, includeTm = false) {
  const learnable =
    movesDb?.learnsets?.[speciesEntry.species] ??
    (speciesEntry.baseSpeciesId ? movesDb?.learnsets?.[speciesEntry.baseSpeciesId] : null)
  if (!learnable?.length || !movesDb?.allMoves) return []

  const policy = trainerTmPolicy(level)
  const out = []
  const seen = new Set()
  for (const entry of learnable) {
    const isLevelMove = entry.method === 'L' && entry.level <= level
    const move = movesDb.allMoves[entry.move]
    const isTmMove = includeTm && entry.method === 'M' && trainerTmIsAppropriate(move, level, policy)
    if ((!isLevelMove && !isTmMove) || !move) continue
    const id = moveId(move)
    if (!id || seen.has(`${id}|${entry.method}`)) continue
    seen.add(`${id}|${entry.method}`)
    out.push({ move: { ...move }, method: entry.method, learnedAt: entry.level ?? 0 })
  }
  return out
}

function supportMoveScore(move) {
  let score = 0
  if (move.heal) score += 95
  if (move.status) score += 75
  if (move.weather) score += 55
  if (move.boosts) {
    const values = Object.values(move.boosts)
    if (values.some((value) => value > 0)) score += 70
    if (values.some((value) => value < 0)) score += 55
  }
  if (move.self?.boosts) score += 65
  if (move.secondary?.status) score += 25
  if (move.secondary?.boosts) score += 20
  return score || 12
}

/** 野生宝可梦只使用当前等级已学的升级招式。训练家的宝可梦可按等级增加有限的学习器招式，避免低级对手过早学会地震、破坏光线等。常用和代表招式优先，其他合法招式仍保留。 */
export function pickEncounterMoves(speciesEntry, level, movesDb, stats, opponentTypes = null, includeTm = false) {
  const entries = encounterMoveEntries(speciesEntry, level, movesDb, includeTm)
  if (!entries.length) return fallbackMoves(speciesEntry)

  const dominantStat = stats ? (stats.atk >= stats.spa ? 'Physical' : 'Special') : null
  const tmPolicy = trainerTmPolicy(level)
  const scored = entries.map((entry) => {
    const mv = entry.move
    const damaging = (Number(mv.power) || 0) > 0
    const offenseStat = stats ? (mv.category === 'Special' ? stats.spa : stats.atk) : 1
    const coverage = opponentTypes?.length ? getEffectivenessMulti(mv.type, opponentTypes) : 1
    const stab = speciesEntry.types?.includes(mv.type) ? 1.35 : 1
    const recentLevelBoost = entry.method === 'L'
      ? 1 + Math.min(0.35, Math.max(0, Number(entry.learnedAt) || 0) / Math.max(1, level) * 0.35)
      : 0.92
    const signature = SIGNATURE_MOVE_OVERRIDES[speciesEntry.name]?.includes(mv.name) ? 3 : 1
    const base = damaging
      ? (Number(mv.power) || 1) * Math.max(1, offenseStat) * coverage * stab * effectMultiplier(mv)
      : supportMoveScore(mv) * Math.max(40, level * 3)
    return { ...entry, score: base * recentLevelBoost * signature, damaging }
  })

  const picked = []
  const seen = new Set()
  let tmPicked = 0
  const take = (entry) => {
    if (!entry) return false
    const id = moveId(entry.move)
    if (!id || seen.has(id)) return false
    if (entry.method === 'M' && tmPicked >= tmPolicy.maxCount) return false
    seen.add(id)
    if (entry.method === 'M') tmPicked += 1
    picked.push({ ...entry.move })
    return true
  }
  const ranked = (list) => [...list].sort((a, b) => b.score - a.score || b.learnedAt - a.learnedAt)

  // 代表招式优先，但仍遵守学习器和等级限制。
  const signatures = ranked(scored.filter((entry) => SIGNATURE_MOVE_OVERRIDES[speciesEntry.name]?.includes(entry.move.name)))
  for (const entry of signatures) take(entry)

  const damaging = scored.filter((entry) => entry.damaging)
  if (dominantStat) {
    for (const entry of ranked(damaging.filter((item) => item.move.category === dominantStat))) take(entry)
  }

  // 数据充足时保留实用的战术选择。低级野生个体仍优先选择基础攻击招式。
  if (level >= 8) {
    const support = ranked(scored.filter((entry) => !entry.damaging))
    if (support.length) take(support[0])
  }

  for (const entry of ranked(damaging)) take(entry)
  for (const entry of ranked(scored)) take(entry)

  return picked.length ? picked : fallbackMoves(speciesEntry)
}

// 内部沿用原名称，保持旧调用兼容。
function pickMoves(speciesEntry, level, movesDb, stats, opponentTypes = null, includeTm = false) {
  return pickEncounterMoves(speciesEntry, level, movesDb, stats, opponentTypes, includeTm)
}

/** 修复在学习表加载前生成或带有备用、越级招式的旧对手。只改招式组，保留 HP、异常状态、道具、特性和对战状态。movesetLocked 用于剧情指定的招式组。 */
export function repairEncounterMonMoves(mon, speciesEntry, movesDb, opponentTypes = null) {
  if (!mon || !speciesEntry || !movesDb?.allMoves || !movesDb?.learnsets) return mon
  if (mon.movesetLocked) {
    const normalized = sortMovesForDisplay((mon.moves ?? []).map((raw) => {
      const full = movesDb.allMoves[moveId(raw)]
      return full ? withMovePp({ ...full, currentPp: raw?.currentPp, starred: Boolean(raw?.starred) }) : raw
    }).filter(Boolean))
    const changed = normalized.some((move, index) => move !== mon.moves?.[index])
    return changed ? { ...mon, moves: normalized } : mon
  }

  const expected = pickEncounterMoves(
    speciesEntry,
    Math.max(1, Number(mon.level) || 1),
    movesDb,
    mon.stats,
    opponentTypes,
    Boolean(mon.isTrainerMon),
  )
  const currentIds = (mon.moves ?? []).map(moveId).filter(Boolean)
  const expectedIds = expected.map(moveId)
  const same = currentIds.length === expectedIds.length && currentIds.every((id, index) => id === expectedIds[index])
  const metadataComplete = (mon.moves ?? []).every((move) => {
    const full = movesDb.allMoves[moveId(move)]
    return full && move?.category === full.category && move?.type === full.type
  })
  if (same && metadataComplete && mon.movesetDataVersion === ENCOUNTER_MOVESET_VERSION) return mon

  const currentById = new Map((mon.moves ?? []).map((move) => [moveId(move), move]))
  return {
    ...mon,
    moves: sortMovesForDisplay(expected.map((move) => {
      const current = currentById.get(moveId(move))
      return withMovePp({ ...move, currentPp: current?.currentPp, starred: Boolean(current?.starred) })
    })),
    movesetSource: mon.isTrainerMon ? 'trainer-level-aware' : 'wild-level-up',
    movesetDataVersion: ENCOUNTER_MOVESET_VERSION,
  }
}

function fallbackMoves(speciesEntry) {
  const stabMoves = speciesEntry.types.map((t) => TYPE_SIGNATURE_MOVE[t]).filter(Boolean)
  return [
    ...stabMoves,
    { name: 'Growl', type: 'normal', power: 0, category: 'Status', boosts: { atk: -1 }, target: 'normal' },
    { name: 'Quick Attack', type: 'normal', power: 8, category: 'Physical', priority: 1 },
    { name: 'Leer', type: 'normal', power: 0, category: 'Status', boosts: { def: -1 }, target: 'normal' },
  ]
}

/** 按物种、等级及可用招式库生成对手。招式库缺失时使用原有同属性招式。可提供玩家队伍属性以优先选择克制招式。训练家个体额外考虑招式学习器。 */
/** 动画对战使用当代学习表中任意等级及学习器招式，包括变化招式，不限四招。按名称去重排序，返回含 name、type、power、category 的数组。未加载 movesDb 时返回空数组。 */
export function getMovePoolDetailed(speciesEntry, movesDb) {
  if (!speciesEntry || !movesDb?.learnsets || !movesDb?.allMoves) return []
  const learnset =
    movesDb.learnsets[speciesEntry.species] ??
    (speciesEntry.baseSpeciesId ? movesDb.learnsets[speciesEntry.baseSpeciesId] : null)
  if (!learnset) return []
  const byMove = new Map()
  for (const entry of learnset) {
    const id = moveId(entry.move)
    if (!id) continue
    const move = movesDb.allMoves[id]
    if (!move) continue
    const current = byMove.get(id) ?? { move: { ...move, id }, sources: [] }
    if (!current.sources.some((source) => source.method === entry.method && source.level === entry.level && source.detail === entry.detail)) {
      current.sources.push({
        method: entry.method ?? '?',
        level: Number(entry.level) || 0,
        generation: Number(entry.generation) || null,
        detail: entry.detail ?? '',
      })
    }
    byMove.set(id, current)
  }
  return [...byMove.values()].sort((a, b) => a.move.name.localeCompare(b.move.name))
}

export function getMovePool(speciesEntry, movesDb) {
  return getMovePoolDetailed(speciesEntry, movesDb).map((entry) => entry.move)
}

export function buildWildMon(speciesEntry, level = 10, movesDb = null, opponentTypes = null, isTrainerMon = false) {
  // 个体生成时分别确定个体值、努力值和性格。
  const ivs = rollIVs()
  const evs = zeroEVs()
  const nature = rollNature()
  const stats = computeStats(speciesEntry, level, { ivs, evs, nature })
  const moves = pickMoves(speciesEntry, level, movesDb, stats, opponentTypes, isTrainerMon)
  // 有种族值时按原作公式计算 HP。静态备用图鉴等缺少数据时沿用 30 + 等级 × 2。
  const maxHp = stats ? stats.hp : 30 + level * 2
  const uid = createStableId('pkm')
  const ability = resolveAbilityForEntry(speciesEntry, null, uid)
  const randomMark = Math.random() < 1 / 80
    ? ['好奇之证', '冷静之证', '活力之证', '贪吃之证', '流浪之证'][Math.floor(Math.random() * 5)]
    : null
  return {
    name: speciesEntry.name,
    species: speciesEntry.species,
    spriteId: speciesEntry.spriteId ?? speciesEntry.species,
    // 保存图鉴与生态元数据以记录见过和捕获的物种。旧存档可从 species 反查。
    dexNum: Number.isFinite(speciesEntry.num) ? speciesEntry.num : null,
    gen: Number.isFinite(speciesEntry.gen) ? speciesEntry.gen : null,
    forme: speciesEntry.forme ?? null,
    baseSpeciesId: speciesEntry.baseSpeciesId ?? null,
    level,
    types: speciesEntry.types,
    stats, // 供对战计算伤害的实际能力值，缺失时为 null。
    // 保存种族值，便于获得努力值时重新计算。
    ivs, evs, nature,
    // 初始经验设为当前等级起点，防止新获得的个体因经验归零而降级。
    exp: level * level * level,
    // uid 终身固定。用它同步 playerMon 与 party，避免重名或改名导致等级和状态不一致。
    uid,
    // uid 用于内部识别，pokemonId 是交换时可在界面核对的稳定短编号。
    pokemonId: publicPokemonCode(uid),
    originalTrainerId: null,
    currentTrainerId: null,
    tradeHistory: [],
    // 保存个体的异色（基础概率 1/4096）、固定性别、体型和稀有证章。
    shiny: Math.random() < 1 / 4096,
    gender: rollGenderForSpecies(speciesEntry),
    genderRatio: speciesEntry.genderRatio ? { ...speciesEntry.genderRatio } : null,
    eggGroups: [...(speciesEntry.eggGroups ?? [])],
    eggSpecies: speciesEntry.eggSpecies ?? speciesEntry.species,
    eggSpeciesName: speciesEntry.eggSpeciesName ?? speciesEntry.name,
    teraType: rollTeraType(speciesEntry),
    gmaxFactor: false,
    sizeClass: Math.random() < 0.06 ? 'tiny' : Math.random() > 0.94 ? 'jumbo' : 'average',
    ribbons: [],
    marks: randomMark ? [randomMark] : [],
    // 特性和亲密度属于个体，存档和进化时保留。
    ability: ability.name,
    abilitySlot: ability.slot,
    abilityHidden: ability.hidden,
    friendship: Number.isFinite(speciesEntry.baseFriendship)
      ? speciesEntry.baseFriendship
      : DEFAULT_FRIENDSHIP,
    baseStats: speciesEntry.baseStats ?? null,
    catchRate: Number.isFinite(speciesEntry.catchRate) ? speciesEntry.catchRate : 120,
    // 进化奇石和对战形态需要知道该个体是否还能进化。
    hasEvo: Boolean(speciesEntry.hasEvo),
    hasPrevo: Boolean(speciesEntry.hasPrevo),
    // 在个体上保存 isTrainerMon，供训练家对战的 1.5 倍经验奖励及禁止捕获他人宝可梦的规则使用。
    isTrainerMon: Boolean(isTrainerMon),
    maxHp,
    hp: maxHp,
    moves: moves.map(withMovePp),
    movesetSource: movesDb?.learnsets ? (isTrainerMon ? 'trainer-level-aware' : 'wild-level-up') : 'fallback',
    movesetDataVersion: movesDb?.learnsets ? ENCOUNTER_MOVESET_VERSION : 0,
  }
}

/** 在 buildWildMon 基础上，按 getBossTier 或 BOSS_TIERS 指定的 HP 条数调整首领的 HP。2 条为 1.5 倍，3 条为 2 倍，5 条为 3 倍。 */
export function buildBossMon(speciesEntry, level, tier, movesDb = null, opponentTypes = null, isTrainerMon = false) {
  const base = buildWildMon(speciesEntry, level, movesDb, opponentTypes, isTrainerMon)
  const hpMultiplier = 1 + 0.5 * (tier.hpBars - 1)
  const maxHp = Math.round(base.maxHp * hpMultiplier)
  return {
    ...base,
    maxHp,
    hp: maxHp,
    bossBars: tier.hpBars,
    bossTierLabel: tier.label,
  }
}

/** 我方选择传说或幻之宝可梦时，保留首领级别的 HP，等级限制在该级别的上限以内。 */
export function buildMonSmart(speciesEntry, level, movesDb = null, opponentTypes = null, isTrainerMon = false) {
  const tier = getBossTier(speciesEntry.name)
  if (!tier) return buildWildMon(speciesEntry, level, movesDb, opponentTypes, isTrainerMon)
  const cappedLevel = Math.min(level, tier.maxLevel)
  return buildBossMon(speciesEntry, cappedLevel, tier, movesDb, opponentTypes, isTrainerMon)
}

function evolutionId(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

/** 判断两个图鉴条目是否为直接进化关系。 */
export function isDirectEvolution(fromEntry, toEntry) {
  if (!fromEntry || !toEntry) return false
  const fromIds = new Set([fromEntry.name, fromEntry.species].map(evolutionId).filter(Boolean))
  const toIds = new Set([toEntry.name, toEntry.species].map(evolutionId).filter(Boolean))
  const targetPrevo = evolutionId(toEntry.prevo)
  if (targetPrevo && fromIds.has(targetPrevo)) return true
  for (const evo of fromEntry.evos ?? []) {
    if (toIds.has(evolutionId(evo))) return true
  }
  return false
}

function evolutionTextId(value) {
  return String(value ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]/g, '')
}

/** 检查 Showdown 图鉴保留的进化条件。 */
export function validateEvolutionRequirements(mon, fromEntry, targetEntry, context = {}) {
  if (!mon || !targetEntry) return { ok: false, reason: '缺少宝可梦或目标物种数据' }
  if (targetEntry.battleOnly || targetEntry.changesFrom || /(?:mega|gmax|primal|eternamax|ultra)$/i.test(String(targetEntry.forme ?? ''))) {
    return { ok: false, reason: `${targetEntry.name}是临时战斗形态，无法永久进化为该形态` }
  }
  if (!context.adminMode && !isDirectEvolution(fromEntry, targetEntry)) {
    return { ok: false, reason: '并非直接进化分支' }
  }
  if (context.adminMode || context.mode !== 'realistic') return { ok: true, reason: '' }

  if (Number.isFinite(targetEntry.evoLevel) && (mon.level ?? 1) < targetEntry.evoLevel) {
    return { ok: false, reason: `需要达到 Lv.${targetEntry.evoLevel}，当前为 Lv.${mon.level ?? 1}` }
  }
  const knownMoves = new Set((mon.moves ?? []).map((move) => evolutionTextId(move.name ?? move.id)))
  if (targetEntry.evoMove && !knownMoves.has(evolutionTextId(targetEntry.evoMove))) {
    return { ok: false, reason: `需要学会招式${targetEntry.evoMove}` }
  }
  const evoType = String(targetEntry.evoType ?? '').toLowerCase()
  if (evoType.includes('friendship') && Number(mon.friendship ?? 70) < 220) {
    return { ok: false, reason: `亲密度至少要达到 220，当前为${mon.friendship ?? 70}` }
  }
  const heldName = evolutionTextId(mon.heldItem?.name ?? mon.heldItem?.id)
  if (evoType.includes('hold') && targetEntry.evoItem && heldName !== evolutionTextId(targetEntry.evoItem)) {
    return { ok: false, reason: `需要携带${targetEntry.evoItem}` }
  }
  if (evoType.includes('trade') && !(mon.tradeHistory ?? []).length) {
    return { ok: false, reason: '需要通过有效的宝可梦交换才能进化' }
  }
  if (evoType.includes('trade') && targetEntry.evoItem && heldName !== evolutionTextId(targetEntry.evoItem)) {
    return { ok: false, reason: `需要携带${targetEntry.evoItem}进行交换` }
  }
  if (evoType.includes('useitem') && targetEntry.evoItem) {
    const itemId = evolutionTextId(targetEntry.evoItem)
    const stock = (context.inventory ?? []).filter((item) => evolutionTextId(`${item.id}${item.name}`) === itemId
      || evolutionTextId(item.id) === itemId || evolutionTextId(item.name) === itemId)
      .reduce((sum, item) => sum + Math.max(0, Number(item.qty) || 0), 0)
    if (stock <= 0 || !evolutionTextId(context.storyText).includes(itemId)) {
      return { ok: false, reason: `需要使用${targetEntry.evoItem}（需放在背包中）` }
    }
  }
  const condition = String(targetEntry.evoCondition ?? '').toLowerCase()
  const part = String(context.storyDate?.part ?? '').toLowerCase()
  if (targetEntry.evoGender && normalizePokemonGender(mon.gender) !== normalizePokemonGender(targetEntry.evoGender)) {
    return { ok: false, reason: `所需性别：${genderLabel(targetEntry.evoGender)}` }
  }
  if (targetEntry.evoRegion) {
    const currentRegion = evolutionTextId(`${context.location?.regionKey ?? ''} ${context.location?.regionName ?? ''}`)
    if (!currentRegion.includes(evolutionTextId(targetEntry.evoRegion))) return { ok: false, reason: `只能在以下地区进化：${targetEntry.evoRegion}` }
  }
  if (/during the day|daytime|\bday\b/.test(condition) && /tối|đêm|night/.test(part)) return { ok: false, reason: '只能在白天进化' }
  if (/at night|nighttime|\bnight\b/.test(condition) && !/tối|đêm|night/.test(part)) return { ok: false, reason: '只能在夜间进化' }
  if (/female/.test(condition) && mon.gender !== 'female') return { ok: false, reason: '必须为雌性' }
  if (/male/.test(condition) && !/female/.test(condition) && mon.gender !== 'male') return { ok: false, reason: '必须为雄性' }
  if (/attack\s*>\s*defense/.test(condition) && (mon.stats?.atk ?? 0) <= (mon.stats?.def ?? 0)) return { ok: false, reason: '攻击必须高于防御' }
  if (/attack\s*<\s*defense/.test(condition) && (mon.stats?.atk ?? 0) >= (mon.stats?.def ?? 0)) return { ok: false, reason: '攻击必须低于防御' }
  if (/attack\s*=\s*defense/.test(condition) && (mon.stats?.atk ?? 0) !== (mon.stats?.def ?? 0)) return { ok: false, reason: '攻击必须等于防御' }
  if (condition && !/(day|night|male|female|attack|defense)/.test(condition)
    && !evolutionTextId(context.storyText).includes(evolutionTextId(condition))) {
    return { ok: false, reason: `需要满足特殊条件：${targetEntry.evoCondition}` }
  }
  return { ok: true, reason: '' }
}

/** 进化时保留 uid、个体值、努力值、性格、经验、异常状态、已损失 HP 和招式，只替换物种、图像、属性和种族值，避免把进化结果当成新个体。 */
export function evolveOwnedMon(mon, targetEntry, movesDb = null) {
  if (!mon || !targetEntry) return mon
  const level = Math.max(1, Math.min(maxLevelForPokemon(mon), Number(mon.level) || 1))
  const generated = buildMonSmart(
    targetEntry,
    level,
    movesDb,
    null,
    Boolean(mon.isTrainerMon),
  )
  const wasFainted = (mon.hp ?? 1) <= 0
  const evolvedAbility = mon.abilityOverride && mon.ability
    ? { name: mon.ability, slot: null, hidden: false }
    : resolveAbilityForEntry(
        targetEntry,
        mon.abilitySlot,
        mon.uid ?? `${targetEntry.species}-${level}`,
      )
  const seed = {
    ...normalizeFriendship(mon),
    name: targetEntry.name,
    species: targetEntry.species,
    spriteId: targetEntry.spriteId ?? targetEntry.species,
    dexNum: Number.isFinite(targetEntry.num) ? targetEntry.num : null,
    gen: Number.isFinite(targetEntry.gen) ? targetEntry.gen : null,
    forme: targetEntry.forme ?? null,
    baseSpeciesId: targetEntry.baseSpeciesId ?? null,
    types: [...(targetEntry.types ?? generated.types ?? mon.types ?? [])],
    baseStats: targetEntry.baseStats ?? generated.baseStats ?? mon.baseStats ?? null,
    catchRate: Number.isFinite(targetEntry.catchRate) ? targetEntry.catchRate : (mon.catchRate ?? generated.catchRate ?? 120),
    hasEvo: Boolean(targetEntry.hasEvo),
    hasPrevo: Boolean(targetEntry.hasPrevo),
    genderRatio: targetEntry.genderRatio ? { ...targetEntry.genderRatio } : mon.genderRatio ?? null,
    eggGroups: [...(targetEntry.eggGroups ?? mon.eggGroups ?? [])],
    eggSpecies: targetEntry.eggSpecies ?? mon.eggSpecies ?? targetEntry.species,
    eggSpeciesName: targetEntry.eggSpeciesName ?? mon.eggSpeciesName ?? targetEntry.name,
    ability: evolvedAbility.name,
    abilitySlot: evolvedAbility.slot,
    abilityHidden: evolvedAbility.hidden,
    ...(mon.abilityOverride ? { abilityOverride: true, abilitySource: mon.abilitySource ?? 'custom-talent' } : {}),
    // 仅当旧存档确实没有招式时才自动生成，防止进化清空玩家选定的招式。
    moves: mon.moves?.length ? mon.moves : generated.moves,
    level,
    exp: Math.max(Number(mon.exp) || expForLevel(level), expForLevel(level)),
    // recomputeMonStats 需要旧的 maxHp 和 hp 才能正确计算最大 HP 的增量。
    maxHp: mon.maxHp,
    hp: mon.hp,
    evolvedFrom: mon.species ?? mon.name,
  }
  if (targetEntry.evoItem && /(?:trade|hold)/i.test(String(targetEntry.evoType ?? ''))) seed.heldItem = null
  const evolved = seed.baseStats ? recomputeMonStats(seed) : {
    ...seed,
    stats: generated.stats ?? mon.stats,
    maxHp: generated.maxHp ?? mon.maxHp,
    hp: Math.min(generated.maxHp ?? mon.maxHp ?? 1, mon.hp ?? generated.maxHp ?? 1),
  }
  const withEvolutionMoves = queueEvolutionMoves(evolved, movesDb)
  return wasFainted ? { ...withEvolutionMoves, hp: 0 } : withEvolutionMoves
}


/** 从 [[BATTLE]] 前的 AI 正文中匹配图鉴名称，让精灵球指向剧情提及的物种。长名称优先，防止短词误匹配。 */
function speciesDetectionNames(entry, options = {}) {
  const names = [entry?.name, entry?.species]
  // PokeAPI 本地名称按全国图鉴编号索引。只给基础物种绑定本地别名，避免同编号的地区形态、超级进化或超极巨化形态被误选。
  if (!entry?.forme) {
    const byNum = Number.isFinite(entry?.num)
      ? (options.localizedNamesByNum?.[String(entry.num)] ?? options.localizedNamesByNum?.[entry.num])
      : null
    const canonicalKey = String(entry?.name ?? entry?.species ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '')
    const byCanonical = canonicalKey ? options.localizedNamesByCanonical?.[canonicalKey] : null
    const localized = byNum ?? byCanonical
    if (localized) names.push(localized)
  }
  return [...new Set(names.filter(Boolean).map((value) => String(value).toLowerCase()))]
}

function speciesEntryExcluded(entry, exclude) {
  return [entry?.name, entry?.species]
    .filter(Boolean)
    .some((value) => exclude.has(String(value).toLowerCase()))
}

function collectNonOverlappingSpeciesHits(text, speciesList, options = {}) {
  if (!text || !speciesList?.length) return []
  const lower = String(text).toLowerCase()
  const hits = []
  for (const entry of speciesList) {
    for (const name of speciesDetectionNames(entry, options)) {
      let at = lower.indexOf(name)
      while (at !== -1) {
        hits.push({ entry, name, at, end: at + name.length, len: name.length })
        at = lower.indexOf(name, at + Math.max(1, name.length))
      }
    }
  }

  // 先保留最长且互不重叠的名称，再排除我方成员。例如“可可多拉”包含“可多拉”，提前排除前者会把我方个体误认为敌方进化形态。
  hits.sort((a, b) => a.at - b.at || b.len - a.len)
  const kept = []
  for (const hit of hits) {
    if (kept.some((old) => hit.at < old.end && hit.end > old.at)) continue
    kept.push(hit)
  }
  return kept
}

export function detectMentionedSpecies(text, speciesList, options = {}) {
  if (!text || !speciesList?.length) return null
  const exclude = new Set(
    (options.excludeNames ?? []).filter(Boolean).map((n) => String(n).toLowerCase()),
  )
  const hits = collectNonOverlappingSpeciesHits(text, speciesList, options)
    .filter((hit) => !speciesEntryExcluded(hit.entry, exclude))
  if (!hits.length) return null
  hits.sort((a, b) => b.at - a.at || b.len - a.len)
  return hits[0].entry
}


export function pokemonDisplayName(mon, withSpecies = false) {
  if (!mon) return 'Pokémon'
  const species = String(mon.name ?? mon.species ?? 'Pokémon')
  const nickname = String(mon.nickname ?? '').trim()
  if (!nickname) return species
  return withSpecies ? `${nickname} (${species})` : nickname
}

// 按上下文为实际参战者加分、旁观者减分，避免误选文末才提到的观众席或 NPC 怀中的宝可梦。保留旧版越南语及英文线索供历史剧情匹配。
const BATTLE_ACTIVE_CUES = [
  'xuất trận', 'ra sân', 'vào sân', 'được tung ra', 'tung ra', 'gọi ra', 'phóng ra',
  'bước ra sân', 'lao ra sân', 'đối thủ', 'đối phương', 'pokemon đối phương',
  'pokémon đối phương', 'sẽ dùng', 'chọn dùng', 'cử ra', 'triệu hồi', 'battle begins',
  'xuất hiện giữa sân', 'xuất hiện trên sân', 'hiện ra giữa sân', 'hiện ra trên sân', 'sent out', 'sends out', 'entered the field',
  '出战', '派出', '放出', '登场', '进入战场', '对手', '对方', '发起挑战', '发动攻击', '攻击', '挑衅', '冲锋', '发起冲锋', '摆出战斗姿态',
]
const BATTLE_SPECTATOR_CUES = [
  'khán đài', 'khán giả', 'đứng xem', 'ngồi xem', 'xem trận', 'cổ vũ', 'đứng ngoài',
  'ngoài sân', 'bên ngoài sân', 'trong tay', 'trên vai', 'ôm trong lòng', 'theo dõi trận',
  'spectator', 'watching from', 'in the stands', '旁观', '观战', '观众席', '站在一旁', '看着对战', '看着战斗',
]

function battleMentionScore(lower, at, nameLen) {
  const separators = /[.!?;\n]/
  let start = at
  while (start > 0 && !separators.test(lower[start - 1])) start -= 1
  let end = at + nameLen
  while (end < lower.length && !separators.test(lower[end])) end += 1
  const clause = lower.slice(start, end)
  let score = 0
  for (const cue of BATTLE_ACTIVE_CUES) if (clause.includes(cue)) score += 12
  for (const cue of BATTLE_SPECTATOR_CUES) if (clause.includes(cue)) score -= 18
  // 紧邻名称的短语可辅助无标点文本，避免下一句的旁观线索干扰前一个参战者。
  const tight = lower.slice(Math.max(start, at - 55), Math.min(end, at + nameLen + 75))
  if (/\b(?:vs\.?|versus)\b|đánh với|đấu với|giao đấu với|đối đầu với|对战|交战|迎战|挑战/.test(tight)) score += 8
  score += Math.min(5, (at / Math.max(1, lower.length)) * 5)
  return score
}

export function detectBattleOpponentSpecies(text, speciesList, options = {}) {
  if (!text || !speciesList?.length) return null
  const lower = String(text).toLowerCase()
  const exclude = new Set((options.excludeNames ?? []).filter(Boolean).map((n) => String(n).toLowerCase()))
  let best = null
  for (const hit of collectNonOverlappingSpeciesHits(text, speciesList, options)) {
    if (speciesEntryExcluded(hit.entry, exclude)) continue
    const score = battleMentionScore(lower, hit.at, hit.name.length)
    if (!best || score > best.score || (score === best.score && hit.at > best.at)) {
      best = { entry: hit.entry, score, at: hit.at }
    }
  }
  // 所有名称都明显属于旁观者时不强行选择。
  return best && best.score > -8 ? best.entry : null
}

export function detectBattleOpponentSpeciesList(text, speciesList, options = {}) {
  if (!text || !speciesList?.length) return []
  const lower = String(text).toLowerCase()
  const exclude = new Set((options.excludeNames ?? []).filter(Boolean).map((n) => String(n).toLowerCase()))
  const bestByEntry = new Map()
  for (const hit of collectNonOverlappingSpeciesHits(text, speciesList, options)) {
    if (speciesEntryExcluded(hit.entry, exclude)) continue
    const score = battleMentionScore(lower, hit.at, hit.name.length)
    const old = bestByEntry.get(hit.entry)
    if (!old || score > old.score || (score === old.score && hit.at > old.at)) bestByEntry.set(hit.entry, { score, at: hit.at })
  }
  return [...bestByEntry.entries()]
    .filter(([, hit]) => hit.score > 5)
    .sort((a, b) => b[1].score - a[1].score || b[1].at - a[1].at)
    .map(([entry]) => entry)
}


/** 按正文中的出现顺序返回提及的多个物种。 */
export function detectMentionedSpeciesList(text, speciesList, options = {}) {
  if (!text || !speciesList?.length) return []
  const exclude = new Set((options.excludeNames ?? []).filter(Boolean).map((n) => String(n).toLowerCase()))
  const out = []
  const seen = new Set()
  for (const hit of collectNonOverlappingSpeciesHits(text, speciesList, options)) {
    const key = String(hit.entry.name ?? hit.entry.species ?? '').toLowerCase()
    if (speciesEntryExcluded(hit.entry, exclude) || seen.has(key)) continue
    seen.add(key)
    out.push(hit.entry)
  }
  return out
}


/** 从给定列表随机生成一只 8 到 15 级的野生宝可梦。未载入 Showdown 图鉴时默认使用第一世代 151 种静态数据。 */
export function randomWildMon(list = POKEMON_SPECIES, movesDb = null) {
  const pool = list?.length ? list : POKEMON_SPECIES
  const speciesEntry = pool[Math.floor(Math.random() * pool.length)]
  const level = 8 + Math.floor(Math.random() * 8)
  return buildWildMon(speciesEntry, level, movesDb)
}

// 性格同时影响能力值和角色行为。将各性格的具体表现写入提示词，避免所有宝可梦都表现得同样顺从。
export const NATURE_BEHAVIOR = {
  Hardy: '坚韧顽强，不易动摇，很少流露情绪',
  Docile: '听话温顺，很少违抗指令',
  Serious: '认真专注，不喜欢在战斗中嬉闹',
  Bashful: '遇到陌生人时常害羞地躲到训练家腿后',
  Quirky: '古灵精怪，举止难料，偶尔做出出人意料的怪事',
  Lonely: '害怕被抛下，爱黏着训练家，被冷落时会闹别扭',
  Brave: '勇敢无畏，常冲在最前，面对强敌也不退缩',
  Adamant: '固执己见，讨厌别人阻拦',
  Naughty: '淘气好动，爱捉弄同伴、摆弄东西',
  Bold: '大胆无畏，敢于挡在同伴身前保护它们',
  Relaxed: '悠闲自在，行动缓慢，常懒洋洋地躺着',
  Impish: '爱偷偷恶作剧，得逞后又装作若无其事',
  Lax: '漫不经心，容易分神，常在关键时刻打哈欠',
  Timid: '胆小怕生，容易被声响惊到，回避正面冲突',
  Hasty: '性子急，先做后想，常抢先冲出去',
  Jolly: '开朗好动，整天蹦蹦跳跳、欢快地叫着',
  Naive: '天真轻信，容易被食物或游戏吸引',
  Modest: '谦虚内敛，从不炫耀实力',
  Mild: '性情温和，很少显露攻击性',
  Quiet: '安静少言，很少出声，喜欢先观察再行动',
  Rash: '容易冲动，受到挑衅就不假思索地出招',
  Calm: '沉着冷静，即使处于劣势也不慌乱',
  Gentle: '心地善良，对孩子和弱小的宝可梦很温柔',
  Sassy: '脾气倔，爱用叫声“顶嘴”，很难讨好',
  Careful: '谨慎小心，对陌生人保持警惕，仔细确认后才会信任',
}

/** 单独描述性格行为，供对战和狩猎地带等其他对话共用。 */
export function describeNatureBehavior(mon) {
  const nature = mon?.nature
  if (!nature) return '尚未确定'
  const behavior = NATURE_BEHAVIOR[nature]
  return behavior ? `${NATURE_LABELS[nature] ?? nature}，${behavior}` : String(nature)
}

/** 为提示词生成宝可梦的名称、等级、性格和行为特征。 */
export function describeMonForPrompt(mon) {
  if (!mon?.name) return null
  const displayName = mon.nickname?.trim()
    ? `${mon.nickname.trim()} (${mon.name})`
    : mon.name
  const parts = [`${displayName} (Lv.${mon.level ?? '?'}`]
  if (mon.types?.length) parts.push(`，属性${mon.types.map((type) => TYPE_LABELS[type] ?? type).join('/')}`)
  parts.push(')')
  let line = parts.join('')
  if (mon.nature) line += ` — 性格：${describeNatureBehavior(mon)}`
  if (mon.ability) line += ` — 特性：${mon.ability}`
  if (mon.gender !== undefined && mon.gender !== null) line += ` — 性别${genderSymbol(mon.gender)} ${genderLabel(mon.gender)}`
  if (mon.shiny) line += ' — 异色（界面中使用该物种及形态的标准异色外观）'
  const appearanceNote = mon.customAttributes?.appearanceNote ?? mon.customAttributes?.visualTraits
  if (appearanceNote) line += ` — 原作特征：${String(appearanceNote).slice(0, 260)}`
  const friendship = normalizeFriendship(mon)
  const bond = friendshipTier(friendship.friendship)
  line += ` — 亲密度${friendship.friendship}/255 (${bond.label}: ${bond.note})`
  return line
}

/** 将个体性格和行为约束写入提示词。 */
export function buildPartyBehaviorNote(party, activeMon) {
  // 旧存档或状态更新间隙中可能只有 playerMon。始终将当前个体并入列表并按 uid 去重，防止正文中的活跃宝可梦缺少性格描述。
  const list = []
  for (const mon of [...(party ?? []), activeMon]) {
    if (!mon?.name || list.some((entry) => isSameMon(entry, mon))) continue
    list.push(mon)
  }
  if (!list.length) return null
  const lines = list.map((m) => {
    const tag = activeMon && isSameMon(m, activeMon) ? '[当前出战]' : ''
    const known = new Set((m.moves ?? []).map(moveId))
    const roleplayMoves = []
    if (known.has('faketears')) roleplayMoves.push('假哭（Fake Tears）：可以假装泪眼汪汪、哭泣，向主人讨食、求抱、求情或逃避责骂。')
    if (known.has('charm')) roleplayMoves.push('撒娇（Charm）：可以主动蹭人、摆出可爱的姿势，引起主人注意或打动主人。')
    if (known.has('babydolleyes')) roleplayMoves.push('圆瞳（Baby-Doll Eyes）：可以用水汪汪的眼神撒娇或缓和紧张气氛。')
    if (known.has('playnice')) roleplayMoves.push('和睦相处（Play Nice）：可以主动示好，尝试和解或邀请对方玩耍。')
    const moveHint = roleplayMoves.length ? ` — 招式在对战外的用途：${roleplayMoves.join('; ')}` : ''
    return `- ${describeMonForPrompt(m)}${tag}${moveHint}`
  })
  return [
    '玩家的宝可梦行为档案（必须遵守的角色扮演指引）',
    '- 性格既影响能力值的增减，也决定正文中的基本气质，包括反应、叫声、习惯、主动性，以及听话或闹别扭的方式。',
    '- 亲密度影响信任与配合程度，同时保留原有个性。即使十分亲近，固执的宝可梦也会以亲昵的方式坚持己见。胆小的宝可梦则可能为了保护训练家而努力克服恐惧。',
    '- 用具体行动体现性格，随情境做出变化。避免只说出性格名称，或在每一段里重复同一个动作。',
    '- 招式也是角色行为的一部分。在性格、亲密度和情境都合适时，宝可梦可以用假哭、撒娇等无害的变化招式来撒娇、讨礼物、吸引注意或避免被责骂。这些日常举动不会自动触发战斗效果，避免每回合都用。',
    '- 只有在精灵球外或情境允许时，宝可梦才能行动。不要为了展示性格就自行放出全队，也不要在故事里提及这份系统档案。',
    ...lines,
  ].join('\n')
}


// 对战除了努力值也授予经验。采用中等偏快成长曲线，达到等级 n 需要累计 n³ 点经验。
export const MAX_LEVEL = 100
export const LEGENDARY_ABSOLUTE_MAX_LEVEL = 200
export function maxLevelForPokemon(mon) {
  const name = typeof mon === 'string' ? mon : (mon?.name || mon?.species || mon?.baseSpeciesId)
  return Math.max(getBossTier(name)?.maxLevel ?? MAX_LEVEL, Number(mon?.freeEditLevelCap) || 0)
}

/** 达到指定等级所需的累计经验值 n³。 */
export function expForLevel(level) {
  const n = Math.max(1, Math.min(LEGENDARY_ABSOLUTE_MAX_LEVEL, Math.floor(level)))
  return n * n * n
}

/** 累计经验对应的等级。 */
export function levelFromExp(exp, cap = MAX_LEVEL) {
  const e = Math.max(0, Number(exp) || 0)
  let lv = Math.floor(Math.cbrt(e))
  if (lv < 1) lv = 1
  if (lv > cap) lv = cap
  return lv
}

/** 返回当前进度、所需经验和比例，供经验条使用。 */
export function expProgress(mon) {
  const lv = mon?.level ?? 1
  if (lv >= maxLevelForPokemon(mon)) return { current: 0, need: 0, ratio: 1 }
  const base = expForLevel(lv)
  const next = expForLevel(lv + 1)
  const total = Math.max(base, Number(mon?.exp) || base)
  return {
    current: total - base,
    need: next - base,
    ratio: Math.max(0, Math.min(1, (total - base) / (next - base))),
  }
}

/** 击倒对手的经验按 b×L/7 估算，缺少独立的基础经验表时由种族值总和推算。训练家对战奖励为 1.5 倍。 */
export function expGainFrom(defeated, { isTrainerMon = false } = {}) {
  if (!defeated) return 0
  const bst = defeated.baseStats
    ? Object.values(defeated.baseStats).reduce((a, b) => a + b, 0)
    : 300
  const baseYield = Math.max(20, Math.round(bst / 3))
  const lv = Math.max(1, defeated.level ?? 1)
  const raw = Math.floor((baseYield * lv) / 7)
  return Math.max(1, Math.round(raw * (isTrainerMon ? 1.5 : 1)))
}

/** 增加经验，自动升级并重算能力。返回 { mon, gained, levelsGained, newLevel }，不修改原对象。 */
export function applyExpGain(mon, amount, movesDb = null) {
  if (!mon || !amount || amount <= 0) return { mon, gained: 0, levelsGained: 0, newLevel: mon?.level ?? 1 }
  const oldLevel = mon.level ?? 1
  if (oldLevel >= maxLevelForPokemon(mon)) return { mon, gained: 0, levelsGained: 0, newLevel: oldLevel }
  // 旧存档缺少 exp 时，视为刚达到当前等级。
  const curExp = Math.max(expForLevel(oldLevel), Number.isFinite(mon.exp) ? mon.exp : expForLevel(oldLevel))
  const newExp = curExp + amount
  const newLevel = Math.min(maxLevelForPokemon(mon), levelFromExp(Math.max(newExp, expForLevel(oldLevel)), maxLevelForPokemon(mon)))
  let next = { ...mon, exp: newExp, level: newLevel }
  if (newLevel > oldLevel) {
    // 按个体值、努力值和性格重算能力。最大 HP 增量计入当前 HP，保留已损失的部分。
    next = recomputeMonStats(next)
    next = queueLevelUpMoves(next, oldLevel, newLevel, movesDb)
  }
  return { mon: next, gained: amount, levelsGained: Math.max(0, newLevel - oldLevel), newLevel }
}


// 旅行、休息和训练也能带来经验，但自然经过时间的收益须远低于对战。按当前等级估算成长速度，避免只靠长时间睡眠就达到满级。

/** 普通旅行或休息一天的经验。 */
export function expFromDays(mon, days) {
  if (!mon || !days || days <= 0) return 0
  const lv = Math.max(1, mon.level ?? 1)
  if (lv >= maxLevelForPokemon(mon)) return 0
  // 每天约获得升级所需经验的 2%。
  const span = expForLevel(lv + 1) - expForLevel(lv)
  return Math.max(1, Math.round(span * 0.02 * Math.min(days, 30)))
}

/** 一次专门训练的经验，高于普通一天。 */
export function expFromTraining(mon, intensity = 1) {
  if (!mon) return 0
  const lv = Math.max(1, mon.level ?? 1)
  if (lv >= maxLevelForPokemon(mon)) return 0
  const span = expForLevel(lv + 1) - expForLevel(lv)
  // 强度 1 时每次约为升级所需经验的 8%。强度由 AI 指定，范围为 1 到 3。
  const k = Math.max(1, Math.min(3, Number(intensity) || 1))
  return Math.max(1, Math.round(span * 0.08 * k))
}


/** 判断两条记录是否属于同一个体，优先比较 uid。旧存档没有 uid 时回退到名称匹配。 */
export function isSameMon(a, b) {
  if (!a || !b) return false
  if (a.uid && b.uid) return a.uid === b.uid
  return a.name === b.name
}

/** 以新记录替换队伍中的对应个体。 */
export function syncMonInParty(party, mon) {
  if (!mon) return party ?? []
  return (party ?? []).map((pm) => (isSameMon(pm, mon) ? mon : pm))
}


/** 神奇糖果只提升一级。进度设为新等级起点，舍弃之前积累的零头。HP 随上限一起增加，不补回已损失的部分。 */
export function levelUpMon(mon, movesDb = null) {
  if (!mon) return mon
  const next = Math.min(maxLevelForPokemon(mon), (mon.level ?? 1) + 1)
  if (next === mon.level) return mon
  const leveled = recomputeMonStats({ ...mon, level: next, exp: expForLevel(next) })
  return queueLevelUpMoves(leveled, mon.level ?? 1, next, movesDb)
}


/** 只允许升到更高等级。支持 [[LEVEL ...]] 和旧模型误用于升级的 [[POKEMON 物种 | LvN]]。逐级调用 levelUpMon，保留已损失的 HP。 */
export function raiseMonToLevel(mon, targetLevel, movesDb = null) {
  if (!mon) return mon
  const target = Math.max(mon.level ?? 1, Math.min(maxLevelForPokemon(mon), Number(targetLevel) || 1))
  let next = mon
  while ((next.level ?? 1) < target) next = levelUpMon(next, movesDb)
  return next
}

/** 处理 +N 或 LvN 格式的 LEVEL 指令，绝不降级。 */
export function applyLevelDirective(mon, directive, movesDb = null) {
  if (!mon || !directive) return mon
  const current = mon.level ?? 1
  const target = directive.mode === 'delta'
    ? current + Math.max(0, Number(directive.value) || 0)
    : Number(directive.value) || current
  return raiseMonToLevel(mon, target, movesDb)
}


// 防止旧闭包、后台 API、开发工具或旧存档用过期记录覆盖成长进度。同一个体的等级和经验只能增加，所有写入路径都应遵守这一约束。

/** 比 isSameMon 更严格。一方有 uid 而另一方没有时视为不同个体，防止切换队员时误锁。 */
function sameIndividual(a, b) {
  if (!a || !b) return false
  if (a.uid && b.uid) return a.uid === b.uid
  if (a.uid || b.uid) return false
  return a.name === b.name
}

/** 阻止同一个体的等级或经验被旧记录回退。 */
export function guardMonRegression(prev, next) {
  if (!prev || !next || !sameIndividual(prev, next)) return next
  const prevLv = prev.level ?? 1
  const nextLv = next.level ?? 1
  const prevExp = Number.isFinite(prev.exp) ? prev.exp : expForLevel(prevLv)
  const nextExp = Number.isFinite(next.exp) ? next.exp : expForLevel(nextLv)
  if (nextLv >= prevLv && nextExp >= prevExp) return next
  console.warn(
    `[guard] 已阻止覆盖造成的等级回退${prev.name}: Lv${prevLv}/${prevExp}点经验值 → Lv${nextLv}/${nextExp}点经验值。保留较高的进度。`,
  )
  const kept = { ...next, level: Math.max(prevLv, nextLv), exp: Math.max(prevExp, nextExp) }
  // 只有等级回退时才重算能力。若只是经验回退则保留能力，避免干扰极巨化的双倍 HP 或超级进化的种族值。
  return kept.level !== nextLv ? recomputeMonStats(kept) : kept
}

/** 将整队成员逐一匹配旧记录并阻止等级或经验回退。 */
export function guardPartyRegression(prev, next) {
  if (!Array.isArray(next)) return next
  const before = Array.isArray(prev) ? prev : []
  if (before.length === 0) return next
  return next.map((m) => {
    const old = before.find((p) => sameIndividual(p, m))
    return old ? guardMonRegression(old, m) : m
  })
}

/** 宝可梦归玩家所有前，移除首领和对战的临时数据。对战与狩猎地带等共用，防止多条 HP 的首领直接进入队伍。 */
export function normalizeAcquiredMon(mon) {
  if (!mon) return mon
  const stripped = { ...mon, hp: mon.maxHp, status: null }
  for (const key of [
    'bossBars', 'bossTier', 'bossPhase', 'isTrainerMon', 'sleepTurns',
    'flashFireBoost', 'confusionTurns', 'recharge', 'flinched', 'protect',
    'dyna', 'dynaHpMultiplier', 'tera', 'origTypes',
  ]) delete stripped[key]
  const normalized = recomputeMonStats(stripped)
  return { ...normalized, hp: normalized.maxHp, status: null, isTrainerMon: false }
}
