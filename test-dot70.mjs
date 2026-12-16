// 第 70 版回归测试。在仓库根目录运行 node test-dot70.mjs，覆盖经验、等级保护、标签解析、自定义能力和旧存档。

import {
  buildWildMon, applyExpGain, expForLevel, levelFromExp,
  guardMonRegression, guardPartyRegression, recomputeMonStats,
} from './src/data/pokemonSpecies.js'
import {
  applyPerksToMon, trainingExpMultiplier, catchRateBonus, buildPerksNote, buildCustomMechanicNote, hasPerk,
} from './src/data/playerPerks.js'
import { buildCharacterTraitsNote } from './src/data/characterTraits.js'
import { parseStoryStateTags } from './src/utils/storyStateProtocol.js'

let pass = 0, fail = 0
function ok(name, cond, extra = '') {
  if (cond) { pass++; console.log(`  ✓ ${name}`) }
  else { fail++; console.log(`  ✗ ${name} ${extra}`) }
}
function section(t) { console.log(`\n=== ${t} ===`) }

const FROAKIE = {
  name: 'Froakie', species: 'froakie', types: ['Water'],
  baseStats: { hp: 41, atk: 56, def: 40, spa: 62, spd: 44, spe: 71 },
}

// ---------------------------------------------------------------
section('1. 基础经验遵循中速成长的立方公式')
ok('expForLevel(5) = 125', expForLevel(5) === 125)
ok('expForLevel(6) = 216', expForLevel(6) === 216)
ok('expForLevel(7) = 343', expForLevel(7) === 343)
let cbrtOk = true
for (let n = 1; n <= 100; n++) if (levelFromExp(expForLevel(n)) !== n) cbrtOk = false
ok('等级与经验在 100 级范围内可准确互推', cbrtOk)

// ---------------------------------------------------------------
section('2. applyExpGain 确实增加经验')
const lv5 = buildWildMon(FROAKIE, 5)
ok('新个体的经验为等级的三次方', lv5.exp === 125)
const after = applyExpGain(lv5, 25)
ok('增加 25 点经验后总计 150', after.mon.exp === 150)
ok('不足 216 点经验，保持 5 级', after.mon.level === 5)
const up = applyExpGain(lv5, 100)
ok('增加 100 点经验后升到 6 级', up.mon.level === 6, `（实际值 ${up.mon.level})`)
ok('报告提升 1 级', up.levelsGained === 1)

// ---------------------------------------------------------------
section('3. guardMonRegression 防止同一个体等级倒退')
// 模拟战斗升至 6 级后另一流程试图写回旧快照。
const won = applyExpGain(lv5, 100).mon           // Lv6, exp 225
const staleCopy = { ...lv5 }                     // 同一 uid 的旧 5 级记录。
const guarded = guardMonRegression(won, staleCopy)
ok('用旧的 5 级快照覆盖时保持 6 级', guarded.level === 6, `（实际等级${guarded.level})`)
ok('保留较高经验值', guarded.exp === 225, `（实际值 ${guarded.exp})`)

const grownAgain = applyExpGain(won, 200).mon    // Lv6 → exp 425 → Lv7
ok('继续获得经验可升至 7 级', grownAgain.level === 7, `（实际等级${grownAgain.level})`)
ok('允许正常升级',
  guardMonRegression(won, grownAgain).level === 7)

// 更换出战者后不按旧个体等级锁定。
const otherMon = buildWildMon(FROAKIE, 3)
ok('切换到不同 uid 的个体时允许较低等级',
  guardMonRegression(won, otherMon).level === 3)

// 旧记录没有 uid 时，带 uid 的新建对象属于另一只宝可梦。
const legacy = { name: 'Froakie', level: 20, exp: 8000 }
const freshBuild = buildWildMon(FROAKIE, 5)
ok('旧记录无 uid，新建记录有 uid，视作两个个体',
  guardMonRegression(legacy, freshBuild).level === 5)
// 原地更新旧存档仍须防止降级。
ok('原地更新无 uid 的旧个体时仍防止等级倒退',
  guardMonRegression(legacy, { name: 'Froakie', level: 12, exp: 1728 }).level === 20)

// ---------------------------------------------------------------
section('4. 队伍等级保护')
const partyBefore = [won, buildWildMon(FROAKIE, 9)]
const partyStale = [{ ...lv5 }, { ...partyBefore[1] }]
const partyGuarded = guardPartyRegression(partyBefore, partyStale)
ok('被旧快照覆盖的成员仍为 6 级', partyGuarded[0].level === 6)
ok('未修改的成员仍为 9 级', partyGuarded[1].level === 9)
ok('之前的空队伍不影响读入', guardPartyRegression([], partyStale)[0].level === 5)
ok('允许添加新队员',
  guardPartyRegression(partyBefore, [...partyBefore, buildWildMon(FROAKIE, 2)]).length === 3)

// ---------------------------------------------------------------
section('5. [[POKEMON]] 标签返回 species 字段')
const parsed = parseStoryStateTags('博士交给你一只宝可梦。 [[POKEMON Froakie | Lv.7]]')
ok('解析出一只宝可梦', parsed.pokemons.length === 1)
ok('通过 species 字段读取物种', parsed.pokemons[0].species === 'Froakie')
ok('level = 7', parsed.pokemons[0].level === 7)
ok('显示内容不会出现 undefined',
  `获得宝可梦： ${parsed.pokemons[0].species ?? parsed.pokemons[0].name ?? '???'} Lv.${parsed.pokemons[0].level}`
  === '获得宝可梦： Froakie Lv.7')

// ---------------------------------------------------------------
section('6. 自定义能力在取得个体时最大化 IV 和 EV')
const plain = buildWildMon(FROAKIE, 20)
// Since Dot74, only explicitly configured custom powers affect mechanics.
const custom = { superpower: 'custom', customPower: 'Max IV/EV，训练经验 x2，捕获率 +15%' }
const maxed = applyPerksToMon(plain, custom)
ok('旧版内置天赋保持停用', applyPerksToMon(plain, ['maxIvEv']) === plain &&
  trainingExpMultiplier(['fastLearner']) === 1 && catchRateBonus(['tamer']) === 0)
ok('全部 IV 为 31', Object.values(maxed.ivs).every((v) => v === 31))
const evTotal = Object.values(maxed.evs).reduce((a, b) => a + b, 0)
ok('EV 总和达到 510 上限', evTotal === 510, `（实际值 ${evTotal})`)
ok('每项 EV 不超过 252', Object.values(maxed.evs).every((v) => v <= 252))
ok('速度种族值 71 最高，先分配 252 点', maxed.evs.spe === 252)
ok('特攻种族值 62 次高，再分配 252 点', maxed.evs.spa === 252)
ok('剩余 6 点给攻击（种族值 56）', maxed.evs.atk === 6)
ok('重新计算后的实际速度高于普通个体', maxed.stats.spe > plain.stats.spe,
  `(${plain.stats.spe} → ${maxed.stats.spe})`)
ok('等级不变', maxed.level === plain.level)
ok('经验不变', maxed.exp === plain.exp)
ok('保留同一个体的 uid', maxed.uid === plain.uid)
ok('未启用能力时返回原对象', applyPerksToMon(plain, []) === plain)
ok('未定义能力不会报错', applyPerksToMon(plain, undefined) === plain)
ok('缺少 baseStats 时正常返回',
  applyPerksToMon({ name: 'X', level: 5 }, custom).name === 'X')

// 等级保护不应阻止提升 IV 和 EV。
ok('等级不变时允许提高 IV 和 EV',
  guardMonRegression(plain, maxed).evs.spe === 252)

// ---------------------------------------------------------------
section('7. 经验与捕获率加成')
ok('训练经验翻倍', trainingExpMultiplier(custom) === 2)
ok('无加成时经验倍率为 1', trainingExpMultiplier([]) === 1)
ok('捕获率增加 15 个百分点', catchRateBonus(custom) === 15)
ok('无捕获率加成', catchRateBonus(['maxIvEv']) === 0)
ok('hasPerk 兼容空数组和未定义的能力',
  hasPerk([], 'tamer') === false && hasPerk(undefined, 'tamer') === false)

// ---------------------------------------------------------------
section('8. 人物提示词须与实际加成一致')
ok('旧天赋说明保持禁用', buildPerksNote(['maxIvEv']) === null)
const note = buildCustomMechanicNote(custom)
ok('自定义能力说明', typeof note === 'string' && note.includes('IV/EV 最大化'))
ok('未配置能力时不生成说明', buildPerksNote([]) === null)
const full = buildCharacterTraitsNote({ personality: ['warm'], superpower: 'aura', perks: ['maxIvEv', 'tamer'] })
ok('包含性格说明', full.includes('温暖'))
ok('包含超能力说明', full.includes('波导'))
ok('旧内置能力不影响提示词', !full.includes('血统') && !full.includes('驯服'))
const customNote = buildCharacterTraitsNote(custom)
ok('包含实际生效的机制', customNote.includes('已拥有宝可梦的 IV/EV 最大化') && customNote.includes('捕获率 +15%'))
ok('兼容未传入能力参数的调用',
  buildCharacterTraitsNote({ personality: ['warm'] }).includes('温暖'))
ok('空配置不生成说明', buildCharacterTraitsNote({}) === null)

// ---------------------------------------------------------------
section('9. 旧存档兼容')
const oldSave = { name: 'Pikachu', level: 12, maxHp: 40, hp: 40 } // 无经验字段和 uid。
const grownOld = applyExpGain(oldSave, 500)
ok('无经验字段时从当前等级起点累计经验', grownOld.mon.exp === 12 * 12 * 12 + 500)
ok('旧个体可以继续升级', grownOld.mon.level >= 12)
ok('缺少基础种族值的旧个体保留原数据',
  recomputeMonStats(oldSave).level === 12)

// ---------------------------------------------------------------
console.log(`\n${'='.repeat(46)}`)
console.log(`结果： ${pass} 通过 / ${fail} 失败`)
console.log('='.repeat(46))
process.exit(fail === 0 ? 0 : 1)
