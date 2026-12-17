// 语义状态引擎（第 106 版起）
// 主流程让辅助模型只依据最终显示的正文提取事件，逐项转换为内部指令并独立提交。
// 保留 [[TAG]] 旧解析器以便读取历史存档和预设。下方多语正则和动态状态键用于兼容旧数据。

import { chatCompletion } from './aiClient.js'
import { normalizePokemonGender } from '../data/pokemonGender.js'
import { isPokemonSpeciesAsLocation, canonicalStateFactKey } from '../utils/stateConsistency.js'
import { parseBadgeDirective, parseQuestDirective } from '../data/worldProgress.js'
import { inferPokemonAcquisitionStoryName, proseSupportsPokemonAcquisition, proseSupportsSemanticPokemonAcquisition } from '../utils/stateEvidence.js'
import { craftedPokemonAccessoryName, resolveItemByName } from '../data/shopItems.js'
import { getBossTier } from '../data/bossTiers.js'

const KIND_ALIASES = {
  money: 'money_change', money_change: 'money_change', payment: 'money_change', income: 'money_change', expense: 'money_change',
  item: 'item_change', item_change: 'item_change', inventory: 'item_change', inventory_change: 'item_change',
  item_received: 'item_change', receive_item: 'item_change', item_gain: 'item_change', item_lost: 'item_change', item_used: 'item_change', consume_item: 'item_change',
  item_created: 'item_change', item_crafted: 'item_change', craft_item: 'item_change', crafted_item: 'item_change', create_item: 'item_change', item_owned: 'item_change', item_possessed: 'item_change',
  item_patch: 'item_patch', item_update: 'item_patch', inventory_patch: 'item_patch', item_property: 'item_patch', item_metadata: 'item_patch',
  pokemon_acquired: 'pokemon_acquired', pokemon_gain: 'pokemon_acquired', acquire_pokemon: 'pokemon_acquired', catch_pokemon: 'pokemon_acquired',
  pokemon_received: 'pokemon_acquired', receive_pokemon: 'pokemon_acquired', pokemon_owned: 'pokemon_acquired', pokemon_joined: 'pokemon_acquired',
  pokemon_removed: 'pokemon_removed', release_pokemon: 'pokemon_removed', pokemon_released: 'pokemon_removed', pokemon_lost: 'pokemon_removed', pokemon_traded_away: 'pokemon_removed',
  pokemon_level: 'pokemon_level', level: 'pokemon_level', level_change: 'pokemon_level',
  pokemon_evolve: 'pokemon_evolve', evolve: 'pokemon_evolve', evolution: 'pokemon_evolve',
  pokemon_friendship: 'pokemon_friendship', friendship: 'pokemon_friendship', bond: 'pokemon_friendship',
  pokemon_move_change: 'pokemon_move_change',
  pokemon_patch: 'pokemon_patch', pokemon_update: 'pokemon_patch', pokemon_attribute: 'pokemon_patch',
  relationship: 'relationship_change', relationship_change: 'relationship_change', affinity: 'relationship_change',
  body: 'body_change', body_change: 'body_change', injury: 'body_change', heal: 'body_change',
  hunger: 'hunger_change', hunger_change: 'hunger_change', satiety: 'hunger_change',
  move: 'move', location: 'move', location_change: 'move', travel: 'move',
  time: 'time_advance', time_advance: 'time_advance', date: 'time_advance',
  time_of_day: 'time_of_day', daypart: 'time_of_day',
  training: 'training', train: 'training',
  npc: 'npc_upsert', npc_upsert: 'npc_upsert',
  fact: 'fact_upsert', fact_upsert: 'fact_upsert', memory: 'fact_upsert',
  badge: 'badge_gain', badge_gain: 'badge_gain',
  quest: 'quest_update', quest_update: 'quest_update',
  reputation: 'reputation_change', reputation_change: 'reputation_change',
  wanted: 'wanted_change', wanted_change: 'wanted_change',
  legendary_access: 'legendary_access', legendary: 'legendary_access',
  ribbon: 'ribbon_gain', ribbon_gain: 'ribbon_gain',
  mark: 'mark_gain', mark_gain: 'mark_gain',
  shop: 'shop_enter', shop_enter: 'shop_enter',
  pokecenter: 'pokecenter_enter', pokemon_center: 'pokecenter_enter', pokecenter_enter: 'pokecenter_enter',
  equip: 'equip', unequip: 'unequip',
  custom: 'custom_state', custom_state: 'custom_state', world_state: 'custom_state', dynamic_state: 'custom_state', state_change: 'custom_state',
}

const SEMANTIC_SYSTEM = `你是宝可梦角色扮演游戏的剧情事实解释器（CANON STATE INTERPRETER）。

唯一目标是把玩家最终看到的正文转化为实际发生的状态事件。正文确认的变化都应反映到状态中。无需检查游戏规则或数据库，不输出标签指令，不要求关键词完全匹配。

必须同等理解简体中文、英文、越南文以及混合文本。不得因语言不同漏掉事件。必要时按原文保留专名、道具名和宝可梦名称。kind 和字段名遵循下列英文结构。evidence 可用正文语言简述依据，其他说明默认用简体中文。

判定原则
1. 正文是事实依据。玩家输入只帮助辨认行动主体和意图，不能独立产生状态。
2. 按语义理解代词、昵称、省略的主语、长句、跨段叙述、间接表达、清单、账单与转账。自创物品、NPC、权限和能力同样有效。
3. 禁止仅凭图鉴、目录或数据库中没有记录而拒绝事件。Pokédex 本身也可能是剧情中的物品名称。数据库匹配由应用后续处理。
4. 正文确认玩家取得或拥有物品、宝可梦、权限、头衔、证件、设备等，就应输出相应事件，无需出现“获得”二字。尤其是自创物品，若状态快照中缺失，但正文表明玩家从背包中取出、手持、拥有、随身携带或作为原有财物使用，需补记 item_change，quantity=+1，operation=possess。若回合结束时该物品已耗尽或丢失则例外。不得仅因本回合没有取得动作而拒绝补记。
5. 宝可梦正式归玩家或玩家队伍所有时输出 pokemon_acquired。玩家原有个体被放生、送出或交换出去导致所有权转移时输出 pokemon_removed。只出现、被看见或属于 NPC 的宝可梦不能算作玩家取得。
6. 队伍（PARTY）或 PC 已有的个体发生变化时，指向对应个体，优先使用快照中的 uid，不创建副本。
7. 已发生的事件标记 status=completed。忽略考虑、计划、假设、未实现的可能性和标价。
8. 不限制事件数量。逐个独立判断，单个事件含糊不能影响其他明确事件。
9. 同回合获得和使用同一种物品时，必须分别输出，禁止合并成净变化。比如“乔伊小姐递给我三瓶伤药。我把其中一瓶用在皮卡丘身上。”应分别记录 +3 和 -1，各有依据。“我考虑买一颗进化石，但最终没有购买。”不产生交易。陌生物品保留原名。
9.1. 中文、越南文、英文均要保留指代含糊但确实发生的物品事件。
- 名称、数量都明确时，target 用实际名称，quantity 用实际数量。
- 名称明确、数量模糊（如“一些树果”或同义的外语表达）仍输出 item_change。无法可靠推断数量时用 quantity=1 表示一批，设置 details.quantityUncertain=true，并在 details.quantityText 中保留原始数量短语。不得编造数量。
- 名称不明但实体或财物明确（如“几样杂物”）时，target 用与正文语言相符的描述，如“未确认杂物”。quantity=1 表示一批，details.identityUncertain=true，并在 details 中保留 rawLabel 和 rawDescription。
- 名称与数量都不明确时，若正文确认玩家获得、失去或消耗了一批物品，也要为这批物品生成 item_change。
- 后续明确了具体物品时，通过 item_patch 或 item_change 对应到原记录，避免形成互不相干的记忆。
9.2. 权限、密码、设备开关、开门、诅咒、机器状态、自创规则等非背包变化若无对应的标准类型，必须使用 custom_state，不可遗漏。
9a. 宝可梦饰品与对战携带物是独立实体。若将 Leaf Stone、Fire Stone 等原材料制成耳环、项链、吊坠、手镯或蝴蝶结，成品须另取名称。如用 Leaf Stone 制成绿叶耳环、绿叶项链或绿叶饰品。设置 category=accessory、wearable=true、pokemonAccessory=true、holdable=false、sourceMaterial=<原料名>。绝不能把进化石本身改成可佩戴物。
9b. 正文确认宝可梦戴上或取下饰品时，使用 kind=equip 或 unequip，details.slot="accessory"，item=<成品名>。对战携带物使用 details.slot="held" 或省略 slot。
10. 只记录实际收支，标价不产生交易。有前后余额时取差额，已支付账单取实付总额。operation 为 spend/payment 时 amount 必须为负，income/reward/refund 时必须为正。
11. 关系、亲密度、声望属于主观评分。若感情明显变化但没有数值，选用合理的小幅或中等幅度 delta，保留事件。
12. 动画、沙盒模式中，正文确立的原创设定有效。写实模式在这一步也适用。应用在生成剧情前已经按规则引导，正文显示后只负责同步事实，不得否决。
13. confidence 衡量事件确实发生的把握。不得因实体陌生或非官方而降低分数。明确成立的事件优先使用 >=0.8，包括自创物品和宝可梦。
14. evidence 简述依据，允许转述，无需逐字引用。
15. item_change 和 pokemon_acquired 仅针对玩家财产的变化，可写 owner="player"。

标准 kind
money_change, item_change, item_patch, pokemon_acquired, pokemon_removed, pokemon_level, pokemon_evolve, pokemon_friendship, pokemon_patch, pokemon_move_change, relationship_change, body_change, hunger_change, move, time_advance, time_of_day, training, npc_upsert, fact_upsert, badge_gain, quest_update, reputation_change, wanted_change, legendary_access, ribbon_gain, mark_gain, shop_enter, pokecenter_enter, equip, unequip, custom_state.

优先使用 JSONL，每个事件单独一行、一个对象。
<STATE_EVENTS>
{"kind":"item_change","target":"Pokédex","quantity":1,"operation":"receive","owner":"player","status":"completed","confidence":0.96,"evidence":"博士将图鉴交给了玩家","details":{"description":"查询宝可梦资料的设备","category":"key"}}
{"kind":"pokemon_acquired","target":"Ditto","owner":"player","level":12,"status":"completed","confidence":0.94,"evidence":"百变怪正式加入了队伍"}
{"kind":"money_change","amount":-5000,"operation":"payment","status":"completed","confidence":0.98,"evidence":"玩家已支付 5,000"}
</STATE_EVENTS>

按 kind 选用字段 id, target, uid, owner, source, amount, quantity, level, mode(delta|absolute), from, to, gender, status, confidence, evidence, note, place, x, y, days, dayPart, intensity, fields, details。
- 已有宝可梦明确学会、遗忘或替换招式时生成独立 pokemon_move_change。operation 为 learn、forget 或 replace，target 优先使用 STATE 中的个体 UID。details.move 为招式中文名或标准 ID，details.forgetMove 为被忘掉的招式。明确完成的剧情学习允许超出物种或等级限制，仅使出招式不算学会。evidence 逐字引用含个体与招式变化的正文。自创招式用 details.move={custom:true,name,type,category,power,accuracy,pp,description,effect}。type 使用英文属性键，category 为 Physical、Special 或 Status。effect 可含异常状态 status、概率 chance、目标 target、能力变化 boosts 或回复比例 healPercent。不要把招式改动放入 custom_state，也不要重报权威结算或账本上的学习。
- pokemon_patch.details 可含 gender, shiny, nature, ability, teraType, nickname, form, friendship, heldItem, accessories, ivs, evs, status, customAttributes 和其他自创属性。
- 游戏中不能任意改写特性。仅当 STATE.player.abilityRewriteAllowed=true 且正文确认玩家已用该天赋替换、选择或清除特性，才用 pokemon_patch 更改 ability。标志为 false 时不得因玩家意愿修改。清除且没有替代特性时写 ability="None"，使战斗状态不再沿用旧特性。新获得宝可梦或正式进化、形态变化引起的特性变化随对应事件处理。
- shiny 是独立布尔值，与火焰颜色、气场或原创特效分别记录。“闪光小火龙燃烧着紫色火焰”必须写 shiny=true，将“紫色火焰”记入 customAttributes.appearanceNote 或 visualTraits，不可改作独立形态或代替 shiny。标准闪光以外的特殊图像和模型由界面处理，解释器只记录正文描述。
- 自创宝可梦或形态可以在 pokemon_acquired.details 中补充 types, baseStats, moves, ability, description。
- 中文正文中，能确定标准物种时 species/target 优先用数据库或 Showdown 的规范名（通常为英文），以便应用解析。同时 details.storyName 必须保留正文原称，例如 target="Pikachu"、details.storyName="皮卡丘"。无法确定映射时照录原名，不猜测。
- item_change.details 可含 category, holdable, wearable, pokemonAccessory, accessorySlot, sourceMaterial, infinite, keyItem, effect/effects, charges, durability, rarity, usage, customAttributes, quantityUncertain, quantityText, identityUncertain, rawLabel/rawDescription 和正文确认的其他自创属性。description 可选，正文未说明时留空。动态物品说明由独立的物品描述协议按正文生成，不得借用其他物品说明。
- 背包里已有物品的属性被补充或改变，数量不变时使用 item_patch，例如新用途、状态、可用次数、耐久、权限、外观、所有者绑定、自创效果等。target 填准确名称或 id，新属性放入 details/fields。禁止用 quantity=0 的 item_change 代替。
- quest_update.details 可含 id,status,title,giver,objective,reward,region。
- custom_state 用于其他新状态。target 为键，namespace 为命名空间，operation=set|merge|delta|append|remove，value/details 为数据。同一实体的同一属性始终使用同一稳定键，禁止重复拼接 story:story:...，不得每次变化都创建新键。
- 同回合收到又消耗同一物品时，即使最终数量为零也必须输出两个独立 item_change（正的收到量、负的使用量），分别附上 evidence。不得把刚刚消耗的物品记成仍在背包中。
- move/place 仅填写角色实际抵达的地点。出现、入队或正在对战的宝可梦不能作为地点，严禁在 place 中单独填写 Pikachu、皮卡丘等物种名。
- 应用也会将未知 kind 保存为动态状态，能用标准类型时优先用标准类型。
只有确实无变化时才返回 <STATE_EVENTS>{"events":[]}</STATE_EVENTS>。
不使用 Markdown，禁止在 STATE_EVENTS 区块外解释。`

function normalizeKind(value) {
  const key = String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_')
  return KIND_ALIASES[key] ?? key
}

function asNumber(value, fallback = 0) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : fallback
  let raw = String(value ?? '').trim()
  if (!raw) return fallback
  // 兼容 5.000₽、5,000、1.250,50、1,250.50 等数字写法，无需模型先统一格式。
  raw = raw.replace(/[^\d+\-.,]/g, '')
  if (!raw) return fallback
  const dots = (raw.match(/\./g) ?? []).length
  const commas = (raw.match(/,/g) ?? []).length
  if (dots && commas) {
    const lastDot = raw.lastIndexOf('.')
    const lastComma = raw.lastIndexOf(',')
    const decimal = lastDot > lastComma ? '.' : ','
    const thousand = decimal === '.' ? ',' : '.'
    raw = raw.split(thousand).join('').replace(decimal, '.')
  } else if (dots > 1 || commas > 1 || /^[+\-]?\d{1,3}[.,]\d{3}$/.test(raw)) {
    raw = raw.replace(/[.,]/g, '')
  } else {
    raw = raw.replace(',', '.')
  }
  const n = Number(raw)
  return Number.isFinite(n) ? n : fallback
}

function hasExplicitItemQuantity(event) {
  return [event?.quantity, event?.qty, event?.amount, event?.delta].some((value) => value !== undefined && value !== null && String(value).trim() !== '')
}

function vagueItemIdentity(value) {
  const text = String(value ?? '').normalize('NFKC').trim().toLowerCase()
  if (!text) return true
  return /^(?:东西|物品|道具|杂物|一些东西|几样东西|若干物品|不明物品|未知物品|stuff|things|misc(?:ellaneous)?(?: items?)?|đồ|đồ đạc|mấy thứ|mấy món|vật phẩm|đồ linh tinh|mấy thứ linh tinh)$/iu.test(text)
}

function fallbackUnknownItemTarget(event) {
  const details = event?.details ?? {}
  const candidate = String(event?.target ?? event?.name ?? event?.item ?? event?.label ?? details.name ?? details.item ?? details.rawLabel ?? details.rawItem ?? '').trim()
  if (candidate) return candidate
  const evidence = String(event?.evidence ?? event?.note ?? '').trim()
  const direction = String(event?.operation ?? event?.op ?? event?.action ?? event?.direction ?? '').trim()
  const uncertaintyDeclared = details.identityUncertain === true || details.rawLabel || details.rawItem || details.rawDescription
  // 仅在正文或操作有依据、物品名称模糊时回退。完全空白的损坏对象不可恢复。
  if (!evidence && !direction && !uncertaintyDeclared) return ''
  if (/\p{Script=Han}/u.test(evidence)) return '未确认杂物'
  if (/(?:the|a|an|some|bag|item|stuff|things)/i.test(evidence)) return 'Unidentified item bundle'
  return '未确认杂物'
}

function evidenceSuggestsUnclearQuantity(event) {
  const text = String(event?.evidence ?? event?.note ?? '')
  return /(?:一些|若干|几样|几件|一堆|一包|若干个|một ít|mấy món|mấy thứ|vài món|vài thứ|một đống|some|several|a few|a bunch|a handful)/iu.test(text)
}

function signedQuantity(event) {
  const explicit = event.quantity ?? event.qty ?? event.amount ?? event.delta
  const numeric = asNumber(explicit, NaN)
  const direction = String(event.operation ?? event.op ?? event.action ?? event.direction ?? '').toLowerCase()
  const evidence = String(event.evidence ?? event.note ?? '').normalize('NFKC').toLowerCase()
  // A transfer verb alone says nothing about who received the item.
  const toPlayer = /(?:送给|交给|递给|塞给|还给|赠给|给了)(?:了)?(?:你|我|玩家)|\b(?:gave|handed|gifted|returned)\s+(?:you|me)\b|\b(?:gave|handed|returned)\b.{1,44}\bto (?:you|me)\b|(?:đưa|trao|tặng)(?: cho)? (?:bạn|tôi)/iu.test(evidence)
  const fromPlayer = /(?:你|我|玩家)(?:把|将|又|亲手|已经|刚刚)?[^，。；！？]{0,20}(?:送给|交给|递给|塞给|赠给|给了)|\b(?:you|i)\s+(?:gave|handed|gifted|returned)\b|(?:bạn|tôi) (?:đã )?(?:đưa|trao|tặng)/iu.test(evidence)
  if (toPlayer !== fromPlayer) return (toPlayer ? 1 : -1) * (Math.abs(numeric) || 1)
  const negativeDirection = /remove|lose|lost|use|used|consume|consumed|give|gave|sell|sold|spend|discard|return|returned|pay/.test(direction)
    || /(?:使用|用掉|消耗|失去|丢弃|扔掉|归还|交给|送给|被拿走|被抢走|mất|dùng|sử dụng|tiêu hao|ném|trả lại|đưa cho|gave|used|discarded|lost|returned)/iu.test(evidence)
  const positiveDirection = /add|gain|gained|receive|received|obtain|obtained|acquire|acquired|buy|bought|find|found|reward|create|created|craft|crafted|forge|forged|make|made|own|owned|possess|possessed|carry|carried|have/.test(direction)
    || /(?:收到|获得|得到|获赠|拿到|捡到|购买|买到|放进.{0,6}背包|放入.{0,6}背包|塞进.{0,6}背包|装进.{0,6}包里|收入.{0,6}背包|随身带着|拿在手里|背包里有|包里有|nhận|được tặng|nhặt|mua|cất vào túi|bỏ vào túi|receive|received|obtained|bought|found|put into (?:the )?bag)/iu.test(evidence)
  if (Number.isFinite(numeric) && numeric !== 0) {
    if (negativeDirection) return -Math.abs(numeric)
    if (positiveDirection) return Math.abs(numeric)
    return numeric
  }
  if (negativeDirection) return -1
  if (positiveDirection) return 1
  return 0
}

function signedMoneyAmount(event) {
  let amount = asNumber(event.amount ?? event.delta ?? event.value, 0)
  const direction = String(event.operation ?? event.op ?? event.action ?? event.direction ?? event.kind ?? '').toLowerCase()
  if (!amount && Number.isFinite(asNumber(event.before, NaN)) && Number.isFinite(asNumber(event.after, NaN))) {
    amount = asNumber(event.after) - asNumber(event.before)
  }
  if (!amount) return 0
  if (/spend|spent|pay|paid|payment|purchase|buy|bought|fee|cost|debit|lose|lost/.test(direction)) return -Math.abs(amount)
  if (/income|reward|refund|receive|received|gain|gained|credit|earn|earned/.test(direction)) return Math.abs(amount)
  return amount
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, asNumber(value)))
}

function emptyParsed() {
  return {
    money: 0, moneyEntries: [], rel: [], body: [], shops: [], loots: [], npcs: [], facts: [],
    pokemons: [], pokemonRemovals: [], levels: [], evolutions: [], friendships: [], pokemonPatches: [], pokemonMoves: [], equipment: [], hunger: [],
    moves: [], moveDirectives: [], items: [], itemPatches: [], badges: [], quests: [], reputations: [], wanted: [],
    legendaryAccess: [], collectionAwards: [], dateAdvance: 0, training: 0, datePart: null,
    pokecenter: null, customEvents: [], dynamicUpdates: [],
  }
}

// Only consume a complete response. Never mine embedded objects from prose,
// examples, echoed prompts or incomplete lists.
function invalidResponse(status) {
  return { status, events: [], malformed: true, salvaged: false, explicitNoChange: false }
}

function isEventRecord(event) {
  const kind = event?.kind ?? event?.type
  if (typeof kind !== 'string' || !kind.trim() || Array.isArray(event)) return false
  const canonical = normalizeKind(kind)
  if (typeof canonical !== 'string') return false
  if (['item_change','item_patch','npc_upsert','relationship_change','body_change'].includes(canonical)
    && ![event.target, event.name, event.item, event.label, event.uid, event.evidence, event.note,
      event.details?.name, event.details?.rawLabel, event.details?.item, event.reason, event.character,
      event.npc, event.part, event.value, event.details?.rawDescription].some(v => typeof v === 'string' && v.trim())) return false
  if (Object.hasOwn(KIND_ALIASES, canonical)) return true
  // Custom event kinds need a concrete state target and payload, not just
  // a provider response like {"type":"text","content":"..."}.
  return !!(event.target || event.key) && (event.value != null || !!event.details) && !!event.evidence
}

function readPayload(text) {
  try {
    const value = JSON.parse(text)
    if (Array.isArray(value)) return value
    if (Array.isArray(value?.events)) return value.events
    if (value && Object.hasOwn(value, 'events')) return null
    if (value?.kind || value?.type) return [value]
    return null
  } catch {
    // The requested JSONL format has multiple independent top-level objects.
    const lines = text.split(/\r?\n/).filter(line => line.trim())
    if (lines.length < 2) return null
    try { return lines.map(line => JSON.parse(line)) } catch { return null }
  }
}

export function parseSemanticStateResponse(raw) {
  let block = String(raw ?? '').trim()
  const tagged = block.match(/^<STATE_EVENTS>\s*([\s\S]*?)\s*<\/STATE_EVENTS>$/i)
  if (tagged) block = tagged[1].trim()
  const fenced = block.match(/^\x60{3}(?:jsonl?)?\s*([\s\S]*?)\s*\x60{3}$/i)
  if (fenced) block = fenced[1].trim()
  if (!block.startsWith('{') && !block.startsWith('[')) return invalidResponse('noncompliant')

  let events = readPayload(block)
  let repaired = false
  if (!events && /"(?:events|kind|type)"\s*:/.test(block)) {
    // Strip trailing separators outside strings. Never synthesize a value,
    // complete a truncated event or send raw model output to another model.
    const fixed = block.replace(/"(?:[^"\\]|\\.)*"|,(?=\s*[}\]])/g, token => token === ',' ? '' : token)
    if (fixed !== block) {
      events = readPayload(fixed)
      repaired = !!events
    }
  }
  if (!events || !events.every(isEventRecord)) return invalidResponse('malformed')

  const normalized = events.map((event, index) => ({
    ...event,
    id: String(event.id ?? 'semantic-' + index),
    kind: normalizeKind(event.kind ?? event.type),
    status: String(event.status ?? 'completed').toLowerCase(),
    confidence: clamp(event.confidence ?? 0.82, 0, 1),
    evidence: String(event.evidence ?? event.reason ?? '').trim(),
    details: event.details && typeof event.details === 'object' ? event.details : {},
  })).filter(event => !['planned', 'intent', 'pending', 'future', 'failed', 'cancelled', 'canceled'].includes(event.status))
  return {
    status: events.length === 0 ? 'empty' : normalized.length ? 'events' : 'filtered',
    events: normalized, explicitNoChange: events.length === 0,
    repaired, originalMalformed: repaired, malformed: false, salvaged: false,
  }
}

function customFact(event) {
  const key = canonicalStateFactKey(event.target ?? event.key ?? event.kind ?? 'Sự kiện') || 'Sự kiện'
  const details = event.details && Object.keys(event.details).length ? ` ${JSON.stringify(event.details)}` : ''
  const value = event.value != null ? ` ${String(event.value)}` : ''
  const text = String(event.note ?? event.evidence ?? '').trim() || `${key}${value}${details}`.trim()
  return { key, text }
}

export function semanticEventsToParsed(events, { minConfidence = 0.30 } = {}) {
  const parsed = emptyParsed()
  const acceptedEvents = []
  const rejectedEvents = []
  for (const event of events ?? []) {
    if (asNumber(event.confidence, 0.82) < minConfidence) {
      rejectedEvents.push({ event, reason: `confidence ${event.confidence} < ${minConfidence}` })
      continue
    }
    const kind = normalizeKind(event.kind)
    const target = String(event.target ?? event.name ?? '').trim()
    const details = event.details ?? {}
    let accepted = true
    switch (kind) {
      case 'money_change': {
        const amount = signedMoneyAmount(event)
        if (amount) { parsed.moneyEntries.push(amount); parsed.money += amount } else accepted = false
        break
      }
      case 'item_change': {
        const qty = signedQuantity(event)
        const itemTarget = fallbackUnknownItemTarget(event)
        if (itemTarget && qty) {
          const quantityUncertain = !hasExplicitItemQuantity(event) && evidenceSuggestsUnclearQuantity(event)
          const identityUncertain = Boolean(details.identityUncertain) || vagueItemIdentity(itemTarget)
          parsed.items.push({
            name: itemTarget,
            qty,
            ...details,
            ...(quantityUncertain ? { quantityUncertain: true, quantityMode: details.quantityMode ?? 'bundle' } : {}),
            ...(identityUncertain ? { identityUncertain: true } : {}),
            ...(quantityUncertain || identityUncertain ? { rawEvidence: String(event.evidence ?? event.note ?? '').slice(0, 360) } : {}),
            semantic: true,
            evidence: event.evidence,
            source: event.source ?? '',
            semanticEventId: event.id,
            confidence: event.confidence,
            canon: true,
          })
        } else accepted = false
        break
      }
      case 'item_patch': {
        const itemTarget = String(event.itemId ?? event.idRef ?? target).trim()
        const fields = { ...details, ...(event.fields && typeof event.fields === 'object' ? event.fields : {}) }
        for (const key of ['category', 'holdable', 'wearable', 'pokemonAccessory', 'accessorySlot', 'sourceMaterial', 'infinite', 'keyItem', 'price', 'effect', 'effects', 'charges', 'durability', 'rarity', 'usage', 'tags', 'customAttributes']) {
          if (event[key] !== undefined) fields[key] = event[key]
        }
        if (itemTarget && Object.keys(fields).length) parsed.itemPatches.push({
          target: itemTarget,
          fields,
          semantic: true, canon: true, semanticEventId: event.id, evidence: event.evidence, confidence: event.confidence,
        })
        else accepted = false
        break
      }
      case 'pokemon_acquired': {
        const species = String(event.species ?? target).trim()
        if (!species) { accepted = false; break }
        const explicitStoryName = String(event.storyName ?? event.localName ?? event.displayName ?? details.storyName ?? '').trim()
        const inferredStoryName = explicitStoryName || inferPokemonAcquisitionStoryName('', event.evidence ?? '')
        const mon = {
          species,
          level: clamp(event.level ?? details.level ?? 1, 1, getBossTier(species)?.maxLevel ?? 100),
          semantic: true,
          canon: true,
          semanticEventId: event.id,
          confidence: event.confidence,
          evidence: event.evidence,
          owner: event.owner ?? 'player',
          details: { ...details, ...(inferredStoryName ? { storyName: inferredStoryName } : {}) },
          ...(inferredStoryName ? { storyName: inferredStoryName } : {}),
        }
        const gender = normalizePokemonGender(event.gender ?? details.gender)
        if (gender) mon.gender = gender
        for (const key of ['shiny', 'nature', 'ability', 'teraType', 'nickname', 'form', 'friendship', 'types', 'baseStats', 'moves', 'description']) {
          if ((event[key] ?? details[key]) != null) mon[key] = event[key] ?? details[key]
        }
        parsed.pokemons.push(mon)
        break
      }
      case 'pokemon_removed': {
        const pokemonTarget = String(event.uid ?? event.species ?? target).trim()
        if (pokemonTarget) parsed.pokemonRemovals.push({
          target: pokemonTarget,
          reason: String(event.note ?? event.evidence ?? details.reason ?? ''),
          semantic: true, canon: true, semanticEventId: event.id, evidence: event.evidence,
        })
        else accepted = false
        break
      }
      case 'pokemon_level': {
        const pokemonTarget = String(event.uid ?? target).trim()
        const value = asNumber(event.level ?? event.value ?? event.amount, 0)
        if (!pokemonTarget || !value) { accepted = false; break }
        const mode = String(event.mode ?? '').toLowerCase() === 'absolute' || event.level != null ? 'absolute' : 'delta'
        parsed.levels.push({ target: pokemonTarget, mode, value: mode === 'absolute' ? clamp(value, 1, 100) : value, semantic: true, canon: true, semanticEventId: event.id, evidence: event.evidence })
        break
      }
      case 'pokemon_evolve': {
        const from = String(event.uid ?? event.from ?? target).trim()
        const to = String(event.to ?? event.value ?? details.to ?? '').trim()
        if (from && to) parsed.evolutions.push({ from, to, semantic: true, canon: true, semanticEventId: event.id, evidence: event.evidence, details: { ...details } }); else accepted = false
        break
      }
      case 'pokemon_friendship': {
        const pokemonTarget = String(event.uid ?? target).trim()
        const delta = asNumber(event.amount ?? event.delta ?? event.value, 0)
        if (pokemonTarget && delta) parsed.friendships.push({ target: pokemonTarget, delta, note: event.note ?? event.evidence ?? '', semantic: true, canon: true, semanticEventId: event.id }); else accepted = false
        break
      }
      case 'pokemon_move_change': {
        const operation = String(event.operation ?? '').toLowerCase()
        const move = details.move
        const forgetMove = typeof details.forgetMove === 'string' ? details.forgetMove.trim() : ''
        if (!target || !['learn','forget','replace'].includes(operation)
          || (operation !== 'forget' && !move) || (operation !== 'learn' && !forgetMove)
          || (event.owner && !['player','self','party','pc'].includes(String(event.owner).toLowerCase()))) {
          accepted = false
        } else parsed.pokemonMoves.push({ target, operation, move, forgetMove, evidence: event.evidence, semanticEventId: event.id })
        break
      }
      case 'pokemon_patch': {
        const pokemonTarget = String(event.uid ?? target).trim()
        const fields = { ...details }
        for (const key of ['gender', 'shiny', 'nature', 'ability', 'teraType', 'nickname', 'form', 'friendship', 'heldItem', 'accessories', 'ivs', 'evs', 'status', 'customAttributes']) {
          if (event[key] !== undefined) fields[key] = event[key]
        }
        if (pokemonTarget && Object.keys(fields).length) parsed.pokemonPatches.push({ target: pokemonTarget, fields, semantic: true, canon: true, semanticEventId: event.id, evidence: event.evidence })
        else accepted = false
        break
      }
      case 'relationship_change': {
        const delta = asNumber(event.amount ?? event.delta ?? event.value, 0)
        if (target && delta) parsed.rel.push({ name: target, delta, note: event.note ?? event.evidence ?? '', semantic: true, canon: true, semanticEventId: event.id }); else accepted = false
        break
      }
      case 'body_change': {
        const part = String(event.part ?? target).trim()
        const delta = asNumber(event.amount ?? event.delta ?? event.value, 0)
        if (part && delta) parsed.body.push({ part, delta, semantic: true, canon: true, semanticEventId: event.id }); else accepted = false
        break
      }
      case 'hunger_change': {
        const who = /pok|mon/i.test(String(event.who ?? target)) ? 'mon' : 'player'
        const delta = asNumber(event.amount ?? event.delta ?? event.value, 0)
        if (delta) parsed.hunger.push({ who, delta, semantic: true, canon: true, semanticEventId: event.id }); else accepted = false
        break
      }
      case 'move': {
        const place = String(event.place ?? target).trim()
        if (place && !isPokemonSpeciesAsLocation(place)) {
          const d = { place, x: Number.isFinite(Number(event.x)) ? clamp(event.x, 0, 100) : null, y: Number.isFinite(Number(event.y)) ? clamp(event.y, 0, 100) : null, semantic: true, canon: true, semanticEventId: event.id, evidence: event.evidence }
          parsed.moveDirectives.push(d)
          parsed.moves.push(place)
          // 地图只识别标准地点。同步到沿用旧键的动态状态，使没有图钉的自创地点也能跨回合保留。
          parsed.dynamicUpdates.push({
            kind: 'custom_state', target: 'Vị trí truyện', namespace: 'world',
            operation: 'set', value: { place, x: d.x, y: d.y },
            semantic: true, canon: true, semanticEventId: event.id,
          })
        } else accepted = false
        break
      }
      case 'time_advance': {
        const days = Math.max(0, Math.trunc(asNumber(event.days ?? event.amount ?? event.value, 0)))
        if (days) parsed.dateAdvance += days; else accepted = false
        break
      }
      case 'time_of_day': parsed.datePart = String(event.dayPart ?? event.value ?? target).trim() || parsed.datePart; break
      case 'training': parsed.training += Math.max(1, Math.trunc(asNumber(event.intensity ?? event.amount ?? event.value, 1))); break
      case 'npc_upsert': {
        if (target) parsed.npcs.push({ name: target, fields: { ...(event.fields ?? details) }, semantic: true, canon: true, semanticEventId: event.id }); else accepted = false
        break
      }
      case 'fact_upsert': parsed.facts.push(customFact(event)); break
      case 'badge_gain': {
        if (target) parsed.badges.push({ ...parseBadgeDirective(target, `region=${details.region ?? event.region ?? ''}|gym=${details.gym ?? ''}|leader=${details.leader ?? ''}`), semantic: true, canon: true, semanticEventId: event.id, evidence: event.evidence }); else accepted = false
        break
      }
      case 'quest_update': {
        const q = { ...details, ...(event.fields ?? {}) }
        const id = String(q.id ?? target ?? q.title ?? 'quest').trim()
        parsed.quests.push({ ...parseQuestDirective(id, `status=${q.status ?? event.status ?? 'active'}|title=${q.title ?? target ?? id}|giver=${q.giver ?? ''}|objective=${q.objective ?? ''}|reward=${q.reward ?? ''}|region=${q.region ?? ''}`), semantic: true, canon: true, semanticEventId: event.id, evidence: event.evidence })
        break
      }
      case 'reputation_change': {
        const delta = asNumber(event.amount ?? event.delta ?? event.value, 0)
        if (target && delta) parsed.reputations.push({ name: target, delta, note: event.note ?? event.evidence ?? '', semantic: true, canon: true, semanticEventId: event.id }); else accepted = false
        break
      }
      case 'wanted_change': parsed.wanted.push({ delta: asNumber(event.amount ?? event.delta ?? event.value, 0), region: event.region ?? details.region ?? '', reason: event.note ?? event.evidence ?? '', bounty: asNumber(event.bounty ?? details.bounty, 0) }); break
      case 'legendary_access': if (target) parsed.legendaryAccess.push({ species: target, reason: event.note ?? event.evidence ?? '', semantic: true, canon: true, semanticEventId: event.id }); else accepted = false; break
      case 'ribbon_gain': if (target && (event.value ?? details.name)) parsed.collectionAwards.push({ kind: 'ribbon', target, name: String(event.value ?? details.name) }); else accepted = false; break
      case 'mark_gain': if (target && (event.value ?? details.name)) parsed.collectionAwards.push({ kind: 'mark', target, name: String(event.value ?? details.name) }); else accepted = false; break
      case 'shop_enter': if (target) parsed.shops.push({ name: target, type: details.type ?? '', size: details.size ?? '', semantic: true }); else accepted = false; break
      case 'pokecenter_enter': parsed.pokecenter = { name: target || '宝可梦中心' }; break
      case 'equip': {
        const item = event.item ?? event.value ?? details.item
        if (target && item) parsed.equipment.push({
          target, item: String(item), mode: 'equip',
          equipmentKind: String(event.slot ?? details.slot ?? '').toLowerCase() === 'accessory' || details.pokemonAccessory ? 'accessory' : 'held',
          semantic: true, canon: true, semanticEventId: event.id, evidence: event.evidence,
        }); else accepted = false
        break
      }
      case 'unequip': {
        const item = event.item ?? event.value ?? details.item ?? null
        if (target) parsed.equipment.push({
          target, item: item ? String(item) : null, mode: 'unequip',
          equipmentKind: String(event.slot ?? details.slot ?? '').toLowerCase() === 'accessory' || details.pokemonAccessory ? 'accessory' : 'held',
          semantic: true, canon: true, semanticEventId: event.id, evidence: event.evidence,
        }); else accepted = false
        break
      }
      case 'custom_state': {
        const update = {
          ...event,
          kind,
          target: target || String(event.key ?? event.name ?? '').trim(),
          namespace: String(event.namespace ?? event.scope ?? 'world'),
          operation: String(event.operation ?? event.op ?? 'set'),
          value: event.value,
          details: { ...details },
          semantic: true,
          canon: true,
          semanticEventId: event.id,
        }
        if (!update.target) { accepted = false; break }
        parsed.customEvents.push(update)
        parsed.dynamicUpdates.push(update)
        parsed.facts.push(customFact(event))
        break
      }
      default: {
        // 未知事件同时存入动态状态和 FACT，使玩家自创变量无需等待新增标签。
        const update = {
          ...event,
          kind,
          target: target || String(event.key ?? event.name ?? kind).trim(),
          namespace: String(event.namespace ?? event.scope ?? 'world'),
          operation: String(event.operation ?? event.op ?? 'set'),
          value: event.value,
          details: { ...details },
          semantic: true,
          canon: true,
          semanticEventId: event.id,
        }
        parsed.customEvents.push(update)
        parsed.dynamicUpdates.push(update)
        parsed.facts.push(customFact(event))
        break
      }
    }
    if (accepted) acceptedEvents.push(event)
    else rejectedEvents.push({ event, reason: '缺少必填字段或变化量为零' })
  }
  return { parsed, acceptedEvents, rejectedEvents }
}


function normalizeSearchText(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim()
}

function escapeRegex(value) {
  return String(value ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function splitNarrativeSentences(text) {
  return String(text ?? '').split(/(?<=[.!?。！？\n])\s*/).map((part) => part.trim()).filter(Boolean)
}

function sentenceClaimsShiny(sentence) {
  const text = normalizeSearchText(sentence)
  if (!/(?:\bshiny\b|dị sắc|di sac)/i.test(text)) return false
  // 只有紧邻闪光描述的否定词才有效。
  if (/(?:không|khong|chẳng|chang|chưa|chua|not|isn['’]?t|is not)\s+(?:phải\s+|phai\s+)?(?:là\s+|la\s+)?(?:một\s+|mot\s+)?(?:con\s+)?(?:shiny|dị sắc|di sac)/i.test(text)) return false
  return true
}

function appearanceNoteFromSentence(sentence) {
  const text = String(sentence ?? '').trim()
  if (!text) return ''
  return /(lửa|lua|flame|aura|hào quang|hao quang|ánh sáng|anh sang|màu|mau|tím|tim|vàng|vang|đỏ|do|xanh|purple|gold|golden|violet|blue|red)/i.test(text)
    ? text.slice(0, 320)
    : ''
}

// 处理“带紫色火焰的闪光小火龙”等易漏情况。闪光单独存为布尔值，火焰和气场写进描述供后续回合使用，避免请求不存在的图像。
export function enrichNarrativePokemonAppearance(events, storyText, stateSnapshot) {
  const rows = Array.isArray(events) ? events.map((event) => ({ ...event, details: { ...(event?.details ?? {}) } })) : []
  const sentences = splitNarrativeSentences(storyText)
  if (!sentences.length) return rows

  const owned = [
    ...(stateSnapshot?.party ?? []),
    ...(stateSnapshot?.pc ?? []),
  ].filter(Boolean)
  const candidates = new Map()
  for (const event of rows) {
    const kind = normalizeKind(event.kind ?? event.type)
    if (!['pokemon_acquired', 'pokemon_patch', 'pokemon_level', 'pokemon_evolve', 'pokemon_friendship'].includes(kind)) continue
    const label = String(event.uid ?? event.species ?? event.target ?? event.name ?? '').trim()
    if (label) candidates.set(normalizeSearchText(label), { label, uid: event.uid ?? null })
  }
  for (const mon of owned) {
    for (const label of [mon.nickname, mon.name, mon.species, mon.pokemonId, mon.uid]) {
      if (label) candidates.set(normalizeSearchText(label), { label: String(label), uid: mon.uid ?? null })
    }
  }

  // 第 108 版起，若正文只是描述已拥有的同种个体且无取得证据，将误报的取得事件转为属性补丁。
  // 真实收服第二只时，proseSupportsPokemonAcquisition() 会保留新个体。
  for (const event of rows) {
    if (normalizeKind(event.kind ?? event.type) !== 'pokemon_acquired') continue
    const label = String(event.species ?? event.target ?? event.name ?? '').trim()
    const semanticProbe = {
      species: label,
      storyName: event.storyName,
      details: event.details ?? {},
      evidence: event.evidence,
      confidence: event.confidence,
    }
    if (!label || proseSupportsSemanticPokemonAcquisition(storyText, semanticProbe)) continue
    const key = normalizeSearchText(label)
    const existing = owned.find((mon) => [mon.nickname, mon.name, mon.species, mon.pokemonId, mon.uid]
      .filter(Boolean).some((value) => normalizeSearchText(value) === key))
    if (!existing) continue
    const details = { ...(event.details ?? {}) }
    for (const field of ['gender', 'shiny', 'nature', 'ability', 'teraType', 'nickname', 'form', 'friendship']) {
      if (event[field] != null && details[field] == null) details[field] = event[field]
    }
    event.kind = 'pokemon_patch'
    event.uid = existing.uid ?? event.uid
    event.target = existing.uid ? undefined : (existing.nickname || existing.name || label)
    event.details = details
    event.evidence = event.evidence || `更新已拥有的个体 ${label} 的属性，正文中没有新增宝可梦的行为。`
  }

  for (const candidate of candidates.values()) {
    const nameRe = new RegExp(escapeRegex(candidate.label), 'i')
    const sentence = sentences.find((part) => nameRe.test(part) && sentenceClaimsShiny(part))
    if (!sentence) continue
    const note = appearanceNoteFromSentence(sentence)
    let matched = false
    for (const event of rows) {
      const kind = normalizeKind(event.kind ?? event.type)
      if (!['pokemon_acquired', 'pokemon_patch'].includes(kind)) continue
      const target = normalizeSearchText(event.uid ?? event.species ?? event.target ?? event.name)
      if (target !== normalizeSearchText(candidate.label) && !(candidate.uid && target === normalizeSearchText(candidate.uid))) continue
      event.shiny = true
      event.details = { ...(event.details ?? {}), shiny: true }
      if (note) {
        event.details.customAttributes = {
          ...(event.details.customAttributes ?? {}),
          appearanceNote: note,
        }
      }
      matched = true
    }
    // 模型遗漏属性修改时，依据正文为已有个体补齐。仅被提及不能产生新的收服事件。
    if (!matched && owned.some((mon) => [mon.uid, mon.pokemonId, mon.nickname, mon.name, mon.species]
      .filter(Boolean).some((label) => normalizeSearchText(label) === normalizeSearchText(candidate.label)))) {
      rows.push({
        id: `canon-shiny-${candidate.uid ?? normalizeSearchText(candidate.label)}`,
        kind: 'pokemon_patch',
        uid: candidate.uid ?? undefined,
        target: candidate.uid ? undefined : candidate.label,
        shiny: true,
        status: 'completed',
        confidence: 1,
        evidence: sentence.slice(0, 260),
        details: {
          shiny: true,
          ...(note ? { customAttributes: { appearanceNote: note } } : {}),
        },
      })
    }
  }
  return rows
}


const CRAFT_ACCESSORY_MATERIALS = [
  ['leaf-stone', /\b(?:leaf\s*stone|đá\s*lá|da\s*la)\b/i],
  ['fire-stone', /\b(?:fire\s*stone|đá\s*lửa|da\s*lua)\b/i],
  ['water-stone', /\b(?:water\s*stone|đá\s*nước|da\s*nuoc)\b/i],
  ['thunder-stone', /\b(?:thunder\s*stone|đá\s*(?:sét|điện)|da\s*(?:set|dien))\b/i],
  ['moon-stone', /\b(?:moon\s*stone|đá\s*mặt\s*trăng|da\s*mat\s*trang)\b/i],
  ['sun-stone', /\b(?:sun\s*stone|đá\s*mặt\s*trời|da\s*mat\s*troi)\b/i],
  ['shiny-stone', /\b(?:shiny\s*stone|đá\s*sáng|da\s*sang)\b/i],
  ['dusk-stone', /\b(?:dusk\s*stone|đá\s*(?:bóng\s*tối|hoàng\s*hôn)|da\s*(?:bong\s*toi|hoang\s*hon))\b/i],
  ['dawn-stone', /\b(?:dawn\s*stone|đá\s*bình\s*minh|da\s*binh\s*minh)\b/i],
  ['ice-stone', /\b(?:ice\s*stone|đá\s*băng|da\s*bang)\b/i],
]

function craftedAccessoryTypeFromSentence(sentence) {
  if (/bông\s*tai|earrings?/i.test(sentence)) return 'earring'
  if (/vòng\s*cổ|necklace|collar/i.test(sentence)) return 'necklace'
  if (/mặt\s*dây|pendant/i.test(sentence)) return 'pendant'
  if (/vòng\s*tay|bracelet/i.test(sentence)) return 'bracelet'
  if (/\bnơ\b|\bbow\b|ribbon/i.test(sentence)) return 'ribbon'
  return 'accessory'
}

// 正文明确将叶之石等材料制成饰品时，生成独立命名的成品。仅手持或拾取材料时保持原物品。
export function enrichCraftedPokemonAccessories(events, storyText) {
  const rows = Array.isArray(events) ? events.map((event) => ({ ...event, details: { ...(event?.details ?? {}) } })) : []
  for (const sentence of splitNarrativeSentences(storyText)) {
    if (!/(?:chế|che|làm|lam|tạo|tao|gia\s*công|craft|made|make)/i.test(sentence)) continue
    if (!/(?:phụ\s*kiện|phu\s*kien|trang\s*sức|trang\s*suc|bông\s*tai|vòng\s*cổ|mặt\s*dây|vòng\s*tay|\bnơ\b|earring|necklace|pendant|bracelet|collar|accessor)/i.test(sentence)) continue
    const materialRow = CRAFT_ACCESSORY_MATERIALS.find(([, re]) => re.test(sentence))
    if (!materialRow) continue
    const material = resolveItemByName(materialRow[0]) ?? { id: materialRow[0], name: materialRow[0] }
    let productName = craftedPokemonAccessoryName(material, craftedAccessoryTypeFromSentence(sentence))
    const materialKey = String(material?.id ?? materialRow[0]).toLowerCase()
    // 优先保留正文或模型给出的独立成品名。只有仍被误写成材料时才推断名称。
    const explicitProduct = rows.find((event) => {
      if (normalizeKind(event.kind ?? event.type) !== 'item_change') return false
      if (Number(event.quantity ?? event.amount ?? 0) <= 0) return false
      const target = String(event.target ?? event.name ?? '').trim()
      const resolved = resolveItemByName(target)
      if (resolved?.id === materialKey) return false
      const d = event.details ?? {}
      return d.category === 'accessory' || d.pokemonAccessory === true || d.wearable === true
        || /(?:phụ\s*kiện|trang\s*sức|bông\s*tai|vòng\s*cổ|mặt\s*dây|vòng\s*tay|accessor|earring|necklace|pendant)/i.test(String(event.evidence ?? ''))
    })
    if (explicitProduct?.target || explicitProduct?.name) productName = String(explicitProduct.target ?? explicitProduct.name).trim() || productName
    let hasProduct = false
    let equipTargetsProduct = false
    for (const event of rows) {
      const kind = normalizeKind(event.kind ?? event.type)
      const target = String(event.target ?? event.name ?? '').trim()
      const eventItem = String(event.item ?? event.value ?? event.details?.item ?? '').trim()
      const eventTargetItem = resolveItemByName(target)
      const eventEquipItem = resolveItemByName(eventItem)
      const accessoryFlag = event.details?.category === 'accessory' || event.details?.pokemonAccessory || event.details?.wearable
      const evidenceMentionsCraft = /(?:phụ\s*kiện|trang\s*sức|bông\s*tai|vòng\s*cổ|mặt\s*dây|vòng\s*tay|accessor|necklace|earring|pendant)/i.test(String(event.evidence ?? ''))
      if (kind === 'item_change' && Number(event.quantity ?? event.amount ?? 0) > 0
        && eventTargetItem?.id === materialKey && (accessoryFlag || evidenceMentionsCraft)) {
        event.target = productName
        event.details = {
          ...(event.details ?? {}), category: 'accessory', wearable: true, pokemonAccessory: true,
          holdable: false, sourceMaterial: material.name,
        }
        hasProduct = true
      } else if (kind === 'item_change' && Number(event.quantity ?? event.amount ?? 0) > 0
        && (normalizeSearchText(target) === normalizeSearchText(productName) || (accessoryFlag && eventTargetItem?.id !== materialKey))) {
        event.details = {
          ...(event.details ?? {}), category: 'accessory', wearable: true, pokemonAccessory: true,
          holdable: false, sourceMaterial: event.details?.sourceMaterial ?? material.name,
        }
        hasProduct = true
      }
      if (kind === 'equip' && eventEquipItem?.id === materialKey) {
        event.item = productName
        event.details = {
          ...(event.details ?? {}), item: productName, slot: 'accessory', category: 'accessory',
          wearable: true, pokemonAccessory: true, holdable: false, sourceMaterial: material.name,
        }
        equipTargetsProduct = true
      } else if (kind === 'equip' && normalizeSearchText(eventItem) === normalizeSearchText(productName)) {
        event.details = { ...(event.details ?? {}), slot: 'accessory', pokemonAccessory: true }
        equipTargetsProduct = true
      }
    }
    if (!hasProduct) {
      rows.push({
        id: `canon-crafted-accessory-${materialKey}-${rows.length}`,
        kind: 'item_change', target: productName, quantity: 1, operation: 'craft', owner: 'player',
        status: 'completed', confidence: 1, evidence: sentence.slice(0, 280),
        details: { category: 'accessory', wearable: true, pokemonAccessory: true, holdable: false, sourceMaterial: material.name },
      })
    }
    // equipTargetsProduct 只记录模型识别到的佩戴动作。目标不明确时不推测佩戴者。
    void equipTargetsProduct
  }
  return rows
}

function focusKinds(focus) {
  const map = {
    economy: ['money_change', 'item_change', 'item_patch', 'equip', 'unequip', 'shop_enter', 'pokecenter_enter'],
    pokemon: ['pokemon_acquired', 'pokemon_removed', 'pokemon_level', 'pokemon_evolve', 'pokemon_friendship', 'pokemon_patch', 'pokemon_move_change', 'hunger_change', 'ribbon_gain', 'mark_gain'],
    world: ['relationship_change', 'body_change', 'move', 'time_advance', 'time_of_day', 'training', 'npc_upsert', 'reputation_change', 'wanted_change'],
    progress: ['fact_upsert', 'badge_gain', 'quest_update', 'legendary_access', 'custom_state'],
  }
  return map[focus?.id] ?? null
}

export function semanticLedger(state, focus) {
  const domains = {
    economy: 'gameplay money moneyEntries shops loots equipment items itemPatches pokecenter',
    pokemon: 'gameplay pokemons pokemonRemovals levels evolutions friendships pokemonPatches pokemonMoves hunger collectionAwards equipment',
    world: 'rel body moves moveDirectives dateAdvance datePart training npcs reputations wanted',
    progress: 'facts badges quests legendaryAccess customEvents dynamicUpdates',
  }
  const keys = domains[focus?.id]?.split(' ')
  return Object.fromEntries(Object.entries(state ?? {}).filter(([key, value]) =>
    (!keys || keys.includes(key)) && value != null && (!Array.isArray(value) || value.length)))
}

export function semanticCandidates(pool) {
  return pool.length === 1 ? [pool[0], pool[0]] : pool.slice(0, 2)
}

// One session per story turn (including recovery) or manual rescan.
// Callers with an API pool select the next endpoint; standalone callers
// retry once on the same model. Never nest the two retry loops.
export function createSemanticSession() {
  const attempts = new Map()
  let remaining = 8
  const until = Date.now() + 60000
  return async (config, options) => {
    const key = options.focus?.id || options.scanMode || 'extractor'
    const attempt = (attempts.get(key) ?? 0) + 1
    const timeout = Math.min(20000, until - Date.now())
    if (attempt > 2 || remaining <= 0 || timeout <= 0) {
      throw Object.assign(new Error('Semantic request budget exhausted: ' + key), { code: 'budget' })
    }
    remaining--
    attempts.set(key, attempt)
    const controller = new AbortController()
    const cancel = () => controller.abort()
    if (options.signal?.aborted) cancel()
    options.signal?.addEventListener('abort', cancel, { once: true })
    const timer = setTimeout(cancel, timeout)
    try {
      controller.signal.throwIfAborted()
      return await extractOnce(config, { ...options, signal: controller.signal, attempt })
    } finally {
      clearTimeout(timer)
      options.signal?.removeEventListener('abort', cancel)
    }
  }
}

export async function extractSemanticStateEvents(config, options = {}) {
  const run = createSemanticSession()
  try {
    return await run(config, options)
  } catch (error) {
    if (options.signal?.aborted || !error.semanticStatus) throw error
    return run(config, options)
  }
}

async function extractOnce(config, {
  attempt,
  storyText,
  userText = '',
  stateSnapshot = null,
  appliedState = null,
  mode = 'anime',
  scanMode = 'extractor',
  focus = null,
  signal = undefined,
} = {}) {
  if (!config?.baseUrl || !config?.model) throw new Error('尚未配置语义状态引擎的 API 或模型。')
  const kinds = focusKinds(focus)
  const focusNote = kinds ? `\n专项审核仅检查 ${kinds.join(', ')}，不得返回其他类别。` : ''
  const auditNote = scanMode === 'auditor'
    ? '\n审核阶段（AUDITOR）。账本列出了本回合已生效的变化。仔细核对间接叙述，仅补充遗漏事件，不重复提交。'
    : '\n提取阶段（EXTRACTOR）。优先完整提取所有已经发生的变化。'
  const messages = [
    { role: 'system', content: `${SEMANTIC_SYSTEM}${auditNote}${focusNote}` },
    { role: 'user', content: `游戏模式：${mode}\n\n当前状态：\n${JSON.stringify(stateSnapshot ?? {})}\n\n本回合已生效的账本（LEDGER）：\n${JSON.stringify(semanticLedger(appliedState, focus))}\n\n玩家输入（仅供辨认意图，不作为事实依据）：\n${userText}\n\n请读取以下最终正文：\n${storyText}` },
  ]
  if (attempt > 1) {
    messages[0].content += '\n重试（RETRY）。仅从原始正文提取状态，只返回 <STATE_EVENTS>{"events":[...]}</STATE_EVENTS>。无变化时返回空数组，禁止续写或复述正文。'
  }
  let parsedResponse
  const raw = await chatCompletion(config, messages, {
    temperature: attempt > 1 ? 0 : 0.12, maxTokens: 6000, signal,
    debugLabel: 'Semantic ' + scanMode + (focus?.id ? ' · ' + focus.id : '') + ' #' + attempt,
    debugRole: scanMode,
    semanticAttempt: attempt,
    inspectSemantic: response => {
      const echoed = response.trim() === String(storyText ?? '').trim()
      parsedResponse = echoed ? invalidResponse('noncompliant') : parseSemanticStateResponse(response)
      return { semanticStatus: parsedResponse.status, localRepair: !!parsedResponse.repaired, attempt }
    },
  })
  const enrichedEvents = parsedResponse.events.length
    ? enrichNarrativePokemonAppearance(enrichCraftedPokemonAccessories(parsedResponse.events, storyText), storyText, stateSnapshot)
    : []
  const repairAttempted = !!parsedResponse.repaired
  const converted = semanticEventsToParsed(kinds ? enrichedEvents.filter(event => kinds.includes(normalizeKind(event.kind))) : enrichedEvents)
  return {
    raw,
    ...parsedResponse,
    events: enrichedEvents,
    repairAttempted,
    ...converted,
    proposedCount: enrichedEvents.length,
    acceptedCount: converted.acceptedEvents.length,
    rejectedCount: converted.rejectedEvents.length,
  }
}
