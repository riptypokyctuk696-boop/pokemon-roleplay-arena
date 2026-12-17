import { TYPE_LABELS } from './pokemonTypes.js'
// 保留 Showdown 图鉴中的特性信息。单打和双打共用此处的纯函数，统一对特性效果的判定。

export function abilityId(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
}

export function abilityName(mon) {
  if (!mon) return ''
  if (typeof mon.ability === 'string') return mon.ability
  return mon.ability?.name ?? ''
}

export function hasAbility(mon, ...names) {
  const current = abilityId(abilityName(mon))
  return names.some((name) => current === abilityId(name))
}

export function normalizeAbilityOptions(raw) {
  if (!raw) return []
  if (Array.isArray(raw)) {
    return raw
      .map((entry, index) => typeof entry === 'string'
        ? { slot: String(index), name: entry, hidden: false, special: false }
        : { slot: String(entry.slot ?? index), name: entry.name, hidden: Boolean(entry.hidden), special: Boolean(entry.special) || String(entry.slot) === 'S' })
      .filter((entry) => entry.name)
  }
  if (typeof raw === 'object') {
    return Object.entries(raw)
      .filter(([, name]) => typeof name === 'string' && name.trim())
      .map(([slot, name]) => ({ slot, name, hidden: slot === 'H', special: slot === 'S' }))
  }
  return []
}

function hashSeed(value) {
  const text = String(value ?? '')
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** 稳定地为旧存档补选特性，隐藏特性出现概率约为 10%。 */
export function pickAbility(options, seed = '') {
  const list = normalizeAbilityOptions(options)
  if (!list.length) return { name: '未知', slot: null, hidden: false }
  const normal = list.filter((entry) => !entry.hidden && !entry.special && String(entry.slot) !== 'S')
  const hidden = list.filter((entry) => entry.hidden && !entry.special)
  const roll = hashSeed(seed || list.map((entry) => entry.name).join('|'))
  if (hidden.length && roll % 10 === 0) {
    const chosen = hidden[roll % hidden.length]
    return { name: chosen.name, slot: chosen.slot, hidden: true }
  }
  const pool = normal.length ? normal : list.filter((entry) => !entry.special && String(entry.slot) !== 'S').length
    ? list.filter((entry) => !entry.special && String(entry.slot) !== 'S')
    : list
  const chosen = pool[roll % pool.length]
  return { name: chosen.name, slot: chosen.slot, hidden: Boolean(chosen.hidden) }
}

export function resolveAbilityForEntry(entry, preferredSlot = null, seed = '') {
  const options = normalizeAbilityOptions(entry?.abilities)
  if (!options.length) return { name: '未知', slot: null, hidden: false }
  if (preferredSlot !== null && preferredSlot !== undefined) {
    const exact = options.find((item) => String(item.slot) === String(preferredSlot))
    if (exact) return { name: exact.name, slot: exact.slot, hidden: Boolean(exact.hidden) }
  }
  return pickAbility(options, seed)
}

export function ensureMonAbility(mon, pokedex = []) {
  if (!mon) return mon
  if (abilityName(mon) && !['未知', 'Không rõ'].includes(abilityName(mon))) return mon
  const key = abilityId(mon.species ?? mon.name)
  const entry = (pokedex ?? []).find((item) =>
    abilityId(item.species) === key || abilityId(item.name) === key,
  )
  const picked = resolveAbilityForEntry(entry, mon.abilitySlot, mon.uid ?? `${mon.species}-${mon.level}`)
  return { ...mon, ability: picked.name, abilitySlot: picked.slot, abilityHidden: picked.hidden }
}

export const ABILITY_WEATHER = {
  drizzle: 'rain',
  primordialsea: 'rain',
  drought: 'sun',
  desolateland: 'sun',
  orichalcumpulse: 'sun',
  sandstream: 'sandstorm',
  snowwarning: 'snow',
}

export function weatherFromAbility(mon) {
  return ABILITY_WEATHER[abilityId(abilityName(mon))] ?? null
}

export function weatherIsSuppressed(mons = []) {
  return mons.some((mon) => mon?.hp > 0 && hasAbility(mon, 'Cloud Nine', 'Air Lock'))
}

export function abilityLabel(mon) {
  const name = abilityName(mon)
  return name && name !== '未知' && name !== 'Không rõ' ? name : '尚未确定'
}

export function blocksStatus(mon, status, weatherKey = null) {
  if (!mon || !status) return false
  if (status === 'brn' && hasAbility(mon, 'Water Veil', 'Water Bubble')) return true
  if (status === 'par' && hasAbility(mon, 'Limber')) return true
  if (status === 'slp' && hasAbility(mon, 'Insomnia', 'Vital Spirit', 'Sweet Veil')) return true
  if ((status === 'psn' || status === 'tox') && hasAbility(mon, 'Immunity', 'Pastel Veil')) return true
  if (status === 'frz' && hasAbility(mon, 'Magma Armor')) return true
  if (weatherKey === 'sun' && hasAbility(mon, 'Leaf Guard')) return true
  return false
}

/** 单打和双打共用的异常状态免疫判定。 */
export function statusIsBlocked(mon, status, weatherKey = null) {
  if (!mon || !status || mon.status) return true
  const types = mon.types ?? []
  if (status === 'brn' && types.includes('fire')) return true
  if (status === 'par' && types.includes('electric')) return true
  if ((status === 'psn' || status === 'tox') && (types.includes('poison') || types.includes('steel'))) return true
  if (status === 'frz' && types.includes('ice')) return true
  return blocksStatus(mon, status, weatherKey)
}

/** 特定招式引发异常状态时的免疫。变化招式不能统一按属性克制表处理，例如叫声仍可影响幽灵属性目标。电磁波对地面属性无效，粉末类招式对草属性或防尘特性无效。 */
export function moveStatusIsBlocked(move, mon, status, weatherKey = null) {
  if (statusIsBlocked(mon, status, weatherKey)) return true
  const moveKey = abilityId(move?.name)
  if (moveKey === 'thunderwave' && mon?.types?.includes('ground')) return true
  if (move?.flags?.powder && (mon?.types?.includes('grass') || hasAbility(mon, 'Overcoat'))) return true
  return false
}

/** 天气造成的防御修正包括沙暴中的岩石属性和降雪中的冰属性。 */
export function weatherDefenseMultiplier(defender, move, weatherKey = null) {
  if (!defender || !move) return 1
  if (weatherKey === 'sandstorm' && move.category === 'Special' && defender.types?.includes('rock')) return 1.5
  if (weatherKey === 'snow' && move.category !== 'Special' && defender.types?.includes('ice')) return 1.5
  return 1
}

export function effectiveSpeed(mon, stages = {}, weatherKey = null) {
  if (!mon) return 0
  let speed = (mon.stats?.spe ?? mon.level ?? 1)
  const stage = stages?.spe ?? 0
  speed *= stage >= 0 ? (2 + stage) / 2 : 2 / (2 - stage)
  // 飞毛腿既能提高速度，又能抵消麻痹造成的减速。
  if (mon.status === 'par' && !hasAbility(mon, 'Quick Feet')) speed *= 0.5
  if (weatherKey === 'rain' && hasAbility(mon, 'Swift Swim')) speed *= 2
  if (weatherKey === 'sun' && hasAbility(mon, 'Chlorophyll')) speed *= 2
  if (weatherKey === 'sandstorm' && hasAbility(mon, 'Sand Rush')) speed *= 2
  if (weatherKey === 'snow' && hasAbility(mon, 'Slush Rush')) speed *= 2
  if (hasAbility(mon, 'Quick Feet') && mon.status) speed *= 1.5
  return speed
}

export function accuracyMultiplier(attacker, defender, weatherKey = null, move = null) {
  if (hasAbility(attacker, 'No Guard') || hasAbility(defender, 'No Guard')) return Infinity
  const moveKey = abilityId(move?.name)
  // 打雷和暴风在雨天必中，晴天命中率降至 50%。
  if (weatherKey === 'rain' && ['thunder', 'hurricane'].includes(moveKey)) return Infinity
  let mult = 1
  if (weatherKey === 'sun' && ['thunder', 'hurricane'].includes(moveKey)) mult *= 0.5
  if (hasAbility(attacker, 'Compound Eyes')) mult *= 1.3
  if (hasAbility(attacker, 'Victory Star')) mult *= 1.1
  // 活力只降低物理招式的命中率，不影响变化和特殊招式。
  if (hasAbility(attacker, 'Hustle') && move?.category === 'Physical') mult *= 0.8
  if (weatherKey === 'sandstorm' && hasAbility(defender, 'Sand Veil')) mult *= 0.8
  if (weatherKey === 'snow' && hasAbility(defender, 'Snow Cloak')) mult *= 0.8
  if (hasAbility(defender, 'Tangled Feet') && defender?.confused) mult *= 0.8
  return mult
}

function accuracyStageMultiplier(stage = 0) {
  const value = Math.max(-6, Math.min(6, Number(stage) || 0))
  return value >= 0 ? (3 + value) / 3 : 3 / (3 - value)
}

export function moveHitsWithAbilities(move, attacker, defender, weatherKey = null, attackerStages = {}, defenderStages = {}) {
  const mult = accuracyMultiplier(attacker, defender, weatherKey, move)
  if (mult === Infinity || move?.accuracy === true || move?.accuracy === undefined || move?.accuracy === null) return true
  const accuracy = Math.max(1, Math.min(100, Number(move.accuracy) || 100))
  const stageMult = accuracyStageMultiplier((attackerStages?.acc ?? 0) - (defenderStages?.eva ?? 0))
  return Math.random() * 100 < Math.min(100, accuracy * mult * stageMult)
}

function moveFlag(move, ...flags) {
  return flags.some((flag) => Boolean(move?.flags?.[flag]))
}

/** 在公式和天气结算后应用特性，另行返回治疗量和能力变化，交由组件更新实际状态。 */
export function modifyDamageByAbilities({ damage, move, attacker, defender, weatherKey = null, effectiveness = 1 }) {
  let next = Math.max(0, Number(damage) || 0)
  const logs = []
  let healDefender = 0
  let attackerBoost = null
  let defenderBoost = null
  let suppressSecondary = false
  let sturdy = false

  const bypass = hasAbility(attacker, 'Mold Breaker', 'Teravolt', 'Turboblaze')
  const moveType = move?.type
  const physical = move?.category !== 'Special'
  const special = move?.category === 'Special'

  // 免疫攻击招式时也应免疫附加效果，避免伤害为零却仍遭受灼伤、麻痹或能力下降。
  if (Number(move?.power ?? 0) > 0 && effectiveness === 0) {
    return { damage: 0, immune: true, healDefender, attackerBoost, defenderBoost, logs, suppressSecondary, sturdy }
  }

  if (!bypass) {
    const defenderHeldId = String(defender?.heldItem?.id ?? defender?.heldItem?.name ?? defender?.heldItem ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
    const groundedByIronBall = defenderHeldId === 'ironball' && !hasAbility(defender, 'Klutz')
    if (moveType === 'ground' && hasAbility(defender, 'Levitate') && !groundedByIronBall) {
      logs.push(`${defender.name}凭借飘浮特性免疫地面属性招式！`)
      return { damage: 0, immune: true, healDefender, attackerBoost, defenderBoost, logs, suppressSecondary, sturdy }
    }
    if (hasAbility(defender, 'Wonder Guard') && effectiveness <= 1 && next > 0) {
      logs.push(`神奇守护发动！${defender.name}挡下了效果并非绝佳的攻击！`)
      return { damage: 0, immune: true, healDefender, attackerBoost, defenderBoost, logs, suppressSecondary, sturdy }
    }
    const absorb =
      (moveType === 'water' && hasAbility(defender, 'Water Absorb', 'Dry Skin', 'Storm Drain'))
      || (moveType === 'electric' && hasAbility(defender, 'Volt Absorb', 'Lightning Rod', 'Motor Drive'))
      || (moveType === 'grass' && hasAbility(defender, 'Sap Sipper'))
      || (moveType === 'fire' && hasAbility(defender, 'Flash Fire'))
    if (absorb) {
      if (hasAbility(defender, 'Water Absorb', 'Volt Absorb', 'Dry Skin')) healDefender = Math.max(1, Math.round(defender.maxHp / 4))
      if (hasAbility(defender, 'Storm Drain', 'Lightning Rod')) defenderBoost = { spa: 1 }
      if (hasAbility(defender, 'Motor Drive')) defenderBoost = { spe: 1 }
      if (hasAbility(defender, 'Sap Sipper')) defenderBoost = { atk: 1 }
      if (hasAbility(defender, 'Flash Fire')) defenderBoost = { flashFire: 1 }
      logs.push(`${defender.name}的${abilityLabel(defender)}挡下了${TYPE_LABELS[moveType] ?? String(moveType).toUpperCase()}属性的招式！`)
      return { damage: 0, immune: true, healDefender, attackerBoost, defenderBoost, logs, suppressSecondary, sturdy }
    }
    if (hasAbility(defender, 'Soundproof') && moveFlag(move, 'sound')) {
      logs.push(`隔音发动！${defender.name}挡下了声音类招式！`)
      return { damage: 0, immune: true, healDefender, attackerBoost, defenderBoost, logs, suppressSecondary, sturdy }
    }
    if (hasAbility(defender, 'Bulletproof') && moveFlag(move, 'bullet')) {
      logs.push(`防弹发动！${defender.name}挡下了球和弹类招式！`)
      return { damage: 0, immune: true, healDefender, attackerBoost, defenderBoost, logs, suppressSecondary, sturdy }
    }
    if (hasAbility(defender, 'Thick Fat') && ['fire', 'ice'].includes(moveType)) next *= 0.5
    // 水泡能防止灼伤并使受到的火属性伤害减半。
    if (hasAbility(defender, 'Water Bubble') && moveType === 'fire') next *= 0.5
    if (hasAbility(defender, 'Heatproof') && moveType === 'fire') next *= 0.5
    if (hasAbility(defender, 'Dry Skin') && moveType === 'fire') next *= 1.25
    if (hasAbility(defender, 'Filter', 'Solid Rock', 'Prism Armor') && effectiveness > 1) next *= 0.75
    if (hasAbility(defender, 'Multiscale', 'Shadow Shield') && defender.hp >= defender.maxHp) next *= 0.5
    if (hasAbility(defender, 'Fur Coat') && physical) next *= 0.5
    if (hasAbility(defender, 'Ice Scales') && special) next *= 0.5
    if (hasAbility(defender, 'Marvel Scale') && physical && defender.status) next /= 1.5
    if (hasAbility(defender, 'Fluffy')) {
      if (moveFlag(move, 'contact')) next *= 0.5
      if (moveType === 'fire') next *= 2
    }
  }

  if (hasAbility(attacker, 'Huge Power', 'Pure Power') && physical) next *= 2
  // 水泡令持有者的水属性招式威力翻倍。
  if (hasAbility(attacker, 'Water Bubble') && moveType === 'water') next *= 2
  if (hasAbility(attacker, 'Guts') && physical && attacker.status) next *= 1.5
  if (hasAbility(attacker, 'Hustle') && physical) next *= 1.5
  if (hasAbility(attacker, 'Technician') && Number(move?.power) > 0 && Number(move.power) <= 60) next *= 1.5
  if (hasAbility(attacker, 'Adaptability') && attacker.types?.includes(moveType)) next *= 4 / 3
  if (hasAbility(attacker, 'Tinted Lens') && effectiveness > 0 && effectiveness < 1) next *= 2
  if (hasAbility(attacker, 'Strong Jaw') && moveFlag(move, 'bite')) next *= 1.5
  if (hasAbility(attacker, 'Iron Fist') && moveFlag(move, 'punch')) next *= 1.2
  if (hasAbility(attacker, 'Tough Claws') && moveFlag(move, 'contact')) next *= 1.3
  if (hasAbility(attacker, 'Sharpness') && moveFlag(move, 'slicing')) next *= 1.5
  if (hasAbility(attacker, 'Mega Launcher') && moveFlag(move, 'pulse')) next *= 1.5
  if (hasAbility(attacker, 'Punk Rock') && moveFlag(move, 'sound')) next *= 1.3
  if (hasAbility(defender, 'Punk Rock') && moveFlag(move, 'sound') && !bypass) next *= 0.5
  if (hasAbility(attacker, 'Sheer Force') && move?.secondary) {
    next *= 1.3
    suppressSecondary = true
  }
  if (attacker.hp <= attacker.maxHp / 3) {
    if (moveType === 'fire' && hasAbility(attacker, 'Blaze')) next *= 1.5
    if (moveType === 'water' && hasAbility(attacker, 'Torrent')) next *= 1.5
    if (moveType === 'grass' && hasAbility(attacker, 'Overgrow')) next *= 1.5
    if (moveType === 'bug' && hasAbility(attacker, 'Swarm')) next *= 1.5
  }
  if (weatherKey === 'sun' && special && hasAbility(attacker, 'Solar Power')) next *= 1.5
  if (weatherKey === 'sandstorm' && ['rock', 'ground', 'steel'].includes(moveType) && hasAbility(attacker, 'Sand Force')) next *= 1.3
  if (moveType === 'fire' && attacker.flashFireBoost) next *= 1.5

  // 被命中后触发的特性返回能力变化，由组件应用到对应能力等级，不在伤害计算中修改状态。
  if (!bypass && next > 0) {
    if (hasAbility(defender, 'Stamina')) defenderBoost = { ...(defenderBoost ?? {}), def: 1 }
    if (physical && hasAbility(defender, 'Weak Armor')) defenderBoost = { ...(defenderBoost ?? {}), def: -1, spe: 2 }
    if (moveType === 'dark' && hasAbility(defender, 'Justified')) defenderBoost = { ...(defenderBoost ?? {}), atk: 1 }
    if (['bug', 'dark', 'ghost'].includes(moveType) && hasAbility(defender, 'Rattled')) defenderBoost = { ...(defenderBoost ?? {}), spe: 1 }
    if (moveType === 'water' && hasAbility(defender, 'Water Compaction')) defenderBoost = { ...(defenderBoost ?? {}), def: 2 }
    if (['fire', 'water'].includes(moveType) && hasAbility(defender, 'Steam Engine')) defenderBoost = { ...(defenderBoost ?? {}), spe: 6 }
  }

  if (!bypass && hasAbility(defender, 'Sturdy') && defender.hp === defender.maxHp && next >= defender.hp) {
    next = Math.max(0, defender.hp - 1)
    sturdy = true
    logs.push(`结实特性让${defender.name}以 1 HP 撑住了！`)
  }

  return {
    damage: next > 0 ? Math.max(1, Math.round(next)) : 0,
    immune: false,
    healDefender,
    attackerBoost,
    defenderBoost,
    logs,
    suppressSecondary,
    sturdy,
  }
}

/** 接触类招式触发的特性。 */
export function contactAbilityEffect(attacker, defender, move, damageDone) {
  if (!moveFlag(move, 'contact') || damageDone <= 0) return null
  if (hasAbility(defender, 'Rough Skin', 'Iron Barbs')) {
    return { recoil: Math.max(1, Math.round(attacker.maxHp / 8)), log: `${attacker.name}因${abilityLabel(defender)}受到了伤害！` }
  }
  // 生成日志前先判定免疫，避免错误显示电属性宝可梦被静电麻痹、火属性宝可梦被火焰之躯灼伤。
  if (hasAbility(defender, 'Static') && !statusIsBlocked(attacker, 'par') && Math.random() < 0.3) {
    return { status: 'par', log: `${attacker.name}因静电而麻痹了！` }
  }
  if (hasAbility(defender, 'Flame Body') && !statusIsBlocked(attacker, 'brn') && Math.random() < 0.3) {
    return { status: 'brn', log: `${attacker.name}因火焰之躯而灼伤了！` }
  }
  if (hasAbility(defender, 'Poison Point') && !statusIsBlocked(attacker, 'psn') && Math.random() < 0.3) {
    return { status: 'psn', log: `${attacker.name}因毒刺而中毒了！` }
  }
  return null
}

export function switchOutAbility(mon) {
  if (!mon) return mon
  let next = { ...mon }
  // 引火的增益仅在该个体留场时生效。
  delete next.flashFireBoost
  if (hasAbility(mon, 'Regenerator') && mon.hp > 0) {
    next.hp = Math.min(mon.maxHp, mon.hp + Math.max(1, Math.round(mon.maxHp / 3)))
  }
  if (hasAbility(mon, 'Natural Cure')) {
    next.status = null
    delete next.sleepTurns
  }
  return next
}

/** 回合末异常状态伤害统一结算，避免毒疗先扣血再恢复。 */
export function endTurnStatusEffect(mon) {
  if (!mon || mon.hp <= 0) return { mon, logs: [] }
  const next = { ...mon }
  const logs = []
  if (hasAbility(next, 'Magic Guard')) return { mon: next, logs }
  if (next.status === 'brn') {
    const tick = Math.max(1, Math.round(next.maxHp / 16))
    next.hp = Math.max(0, next.hp - tick)
    logs.push(`${next.name}因灼伤损失了${tick} HP。`)
  } else if ((next.status === 'psn' || next.status === 'tox') && !hasAbility(next, 'Poison Heal')) {
    if (next.status === 'tox') next.toxicCounter = Math.max(1, (next.toxicCounter ?? 0) + 1)
    const tick = next.status === 'tox'
      ? Math.max(1, Math.floor(next.maxHp * next.toxicCounter / 16))
      : Math.max(1, Math.round(next.maxHp / 8))
    next.hp = Math.max(0, next.hp - tick)
    logs.push(`${next.name}因中毒损失了${tick} HP。`)
  }
  return { mon: next, logs }
}

/** 持久存档前移除仅本次在场有效的标记。 */
export function clearBattleVolatile(mon) {
  if (!mon) return mon
  const next = { ...mon }
  delete next.flashFireBoost
  delete next.confused
  return next
}

/** 双打时避雷针和引水将单体招式吸引到正确的位置。 */
export function redirectTargetByAbility(move, possibleTargets = [], originalTarget = null) {
  if (!move || !originalTarget || !possibleTargets.length) return originalTarget
  if (['allAdjacentFoes', 'allAdjacent', 'all'].includes(move.target)) return originalTarget
  const type = move.type
  const redirectors = possibleTargets.filter((mon) => mon?.hp > 0 && (
    (type === 'electric' && hasAbility(mon, 'Lightning Rod'))
    || (type === 'water' && hasAbility(mon, 'Storm Drain'))
  ))
  return redirectors[0] ?? originalTarget
}

/** 友情防守使队友受到的伤害降低 25%，对自身无效。 */
export function allyGuardMultiplier(defender, allies = []) {
  return allies.some((ally) => ally?.hp > 0 && ally !== defender && hasAbility(ally, 'Friend Guard')) ? 0.75 : 1
}

/** 回合末特性和沙暴结算。 */
export function endTurnAbilityEffect(mon, weatherKey = null) {
  if (!mon || mon.hp <= 0) return { mon, logs: [], boosts: null }
  let next = { ...mon }
  const logs = []
  let boosts = null
  const magicGuard = hasAbility(mon, 'Magic Guard')
  const heal = (amount, label) => {
    const before = next.hp
    next.hp = Math.min(next.maxHp, next.hp + amount)
    if (next.hp > before) logs.push(`${next.name}恢复了${next.hp - before} HP，得益于${label}。`)
  }
  const hurt = (amount, label) => {
    if (magicGuard) return
    next.hp = Math.max(0, next.hp - amount)
    logs.push(`${next.name}损失了${amount} HP，原因是${label}。`)
  }

  if (weatherKey === 'rain' && hasAbility(mon, 'Hydration') && next.status) {
    next.status = null
    delete next.sleepTurns
    logs.push(`${next.name}凭借湿润之躯解除了异常状态。`)
  }
  if (hasAbility(mon, 'Shed Skin') && next.status && Math.random() < 1 / 3) {
    next.status = null
    delete next.sleepTurns
    logs.push(`${next.name}通过蜕皮解除了异常状态。`)
  }
  if ((next.status === 'psn' || next.status === 'tox') && hasAbility(mon, 'Poison Heal')) heal(Math.max(1, Math.round(next.maxHp / 8)), 'Poison Heal')
  if (hasAbility(mon, 'Speed Boost')) boosts = { spe: 1 }
  if (weatherKey === 'rain' && hasAbility(mon, 'Rain Dish')) heal(Math.max(1, Math.round(next.maxHp / 16)), 'Rain Dish')
  if (weatherKey === 'rain' && hasAbility(mon, 'Dry Skin')) heal(Math.max(1, Math.round(next.maxHp / 8)), 'Dry Skin')
  if (weatherKey === 'snow' && hasAbility(mon, 'Ice Body')) heal(Math.max(1, Math.round(next.maxHp / 16)), 'Ice Body')
  if (weatherKey === 'sun' && hasAbility(mon, 'Dry Skin')) hurt(Math.max(1, Math.round(next.maxHp / 8)), '强烈的日照和干燥皮肤')
  if (weatherKey === 'sun' && hasAbility(mon, 'Solar Power')) hurt(Math.max(1, Math.round(next.maxHp / 8)), 'Solar Power')
  if (weatherKey === 'sandstorm'
    && !['rock', 'ground', 'steel'].some((type) => next.types?.includes(type))
    && !hasAbility(mon, 'Sand Veil', 'Sand Rush', 'Sand Force', 'Overcoat')) {
    hurt(Math.max(1, Math.round(next.maxHp / 16)), '沙暴')
  }
  return { mon: next, logs, boosts }
}

/** 计算特性修正后的实际优先度。 */
export function movePriorityWithAbility(move, attacker) {
  let priority = Number(move?.priority ?? 0)
  if ((move?.category === 'Status' || Number(move?.power ?? 0) <= 0) && hasAbility(attacker, 'Prankster')) priority += 1
  if (move?.type === 'flying' && attacker?.hp >= attacker?.maxHp && hasAbility(attacker, 'Gale Wings')) priority += 1
  if (move?.heal && hasAbility(attacker, 'Triage')) priority += 3
  return priority
}

/** 应用能力变化前处理唱反调、单纯和防止能力下降的特性。仅对手造成负向变化时启用 fromOpponent。 */
export function modifyBoostsByAbility(mon, boosts, { fromOpponent = false, intimidate = false } = {}) {
  if (!boosts || !mon) return boosts
  const out = {}
  for (const [stat, raw] of Object.entries(boosts)) {
    let delta = Number(raw) || 0
    if (!delta) continue
    if (fromOpponent && delta < 0) {
      if (hasAbility(mon, 'Clear Body', 'White Smoke', 'Full Metal Body')) delta = 0
      if (stat === 'atk' && hasAbility(mon, 'Hyper Cutter')) delta = 0
      if (stat === 'def' && hasAbility(mon, 'Big Pecks')) delta = 0
      if (intimidate && hasAbility(mon, 'Inner Focus', 'Oblivious', 'Own Tempo', 'Scrappy')) delta = 0
    }
    if (hasAbility(mon, 'Contrary')) delta *= -1
    if (hasAbility(mon, 'Simple')) delta *= 2
    if (delta) out[stat] = delta
  }
  return out
}

/** 击倒对手后触发的特性。 */
export function knockoutAbilityEffect(mon) {
  if (!mon) return null
  if (hasAbility(mon, 'Moxie', 'Chilling Neigh', 'As One')) {
    return { boosts: { atk: 1 }, log: `${mon.name}的${abilityLabel(mon)}在击倒对手后提升了攻击！` }
  }
  if (hasAbility(mon, 'Grim Neigh')) {
    return { boosts: { spa: 1 }, log: `漆黑嘶鸣发动！${mon.name}的特攻提高了！` }
  }
  if (hasAbility(mon, 'Beast Boost')) {
    const stats = mon.stats ?? {}
    const stat = ['atk', 'def', 'spa', 'spd', 'spe'].sort((a, b) => (stats[b] ?? 0) - (stats[a] ?? 0))[0]
    return { boosts: { [stat]: 1 }, log: `异兽提升发动！${mon.name}最高的能力值提高了！` }
  }
  return null
}
