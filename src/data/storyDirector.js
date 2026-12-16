// ----------- 剧情导演（第 31 轮）============
// 应用在幕后推动剧情，根据冷却时间和逐渐提高的触发概率，
// 从各个事件池中加权抽取一个情节构想，
// 作为一次性建议发送给 AI，不写入历史。
// 仅在符合当前情节时采用，允许忽略。
//
// 与用户确认的原则
// - 日常、恋爱、冒险、社交、机遇、背景事件与对战
//   各有权重，避免重复使用最近出现过的类型。
// - 事件契合玩家身份。世家子弟可能订婚、联姻或争权，
//   街头人物可能引起调查员注意或遇上旧怨。
// - 所有情节都遵循公平原则。给玩家留出路，
//   不吹捧玩家，也不凭空赋予主角光环。
// - 各地反派隐于背景，玩家偶尔能听到
//   当地反派组织活动的间接消息，不要太明显。
//
// 所有随机操作均可注入 rng（默认 Math.random），便于单元测试。

import { getRegion, getArea } from './regions.js'
import { getIdentityV2 } from './identities.js'

// ---------- 身份（第 32 轮移入 data/identities.js，共 30 种）----------
// 重新导出，兼容原来从 storyDirector 导入的代码。
export { IDENTITIES_V2 as IDENTITIES, getIdentityV2 as getIdentity } from './identities.js'

// ---------- 各地区反派组织 ----------
// 按项目约定手工录入宝可梦世界中广为人知的固定设定。
export const REGION_VILLAINS = {
  kanto: '火箭队',
  johto: '火箭队残党',
  hoenn: '熔岩队与海洋队',
  sinnoh: '银河队',
  unova: '等离子队',
  kalos: '闪焰队',
  alola: '骷髅队（以及以太基金会周边的可疑活动）',
  galar: '呐喊队（以及马洛科蒙集团的盘算）',
  paldea: '天星队',
}

// ---------- 事件池 ----------
// 每个构想只说明情节要点，由 AI 按自己的文风展开。
// 占位符 {area} 为地点，{region} 为地区，{villain} 为反派组织。
const POOLS = {
  slice_of_life: {
    weight: 26,
    seeds: [
      '{area}的小吃店或摊位卖着当地特产。店家热情攀谈，聊起当地生活的点滴。',
      '玩家的宝可梦突然做了件很符合物种天性的淘气事，模样惹人喜爱，引来身边人短暂的互动。',
      '{area}的天气或景色明显变化（骤雨、绚丽的晚霞、晨雾等），影响周围人和宝可梦的生活节奏。',
      '当地一个孩子好奇地想看看玩家的宝可梦，叽叽喳喳讲起这儿的趣事。',
      '附近正逢集市或小庆典，有与本地宝可梦相关的游戏或美食。',
      '一位当地老人讲起{area}的往事，半是史实半是传说，无人能证实。',
      '眼前有一群无害的野生宝可梦正做着有趣的事，或叼走东西，或晒太阳，或为一小块地盘争执。',
      '到了吃饭或休息的时间。放慢节奏，让角色和宝可梦在赶路后歇歇脚，互相照料。',
    ],
  },
  romance: {
    weight: 11,
    toggleable: true,
    seeds: [
      '一位相识的 NPC（优先选笔记或关系记录里的人）流露出细微的关心。点到为止，循序渐进，别突然表白。',
      '机缘巧合下，玩家与一位年龄相仿的 NPC 同行或一起避雨，气氛自然地带了几分羞涩。',
      '一位 NPC 吞吞吐吐，想私下请玩家帮个小忙，看起来只是找借口聊聊天。',
      '玩家无意间得知一位熟识的 NPC 鲜为人知的爱好或脆弱的一面。',
    ],
  },
  adventure: {
    weight: 16,
    seeds: [
      '听说{area}附近有个有趣的去处（小洞穴、隐蔽的草地、能看风景的岩角）。随口一提即可，无须设为任务。',
      '本地区罕见宝可梦留下的迹象一闪而过（远处的叫声、足迹、掉落的鳞片或羽毛）。玩家没留意就让线索消失，别追着玩家跑。',
      '当地人请玩家帮忙找失物或带一段路。小事有小回报，拒绝也无妨。',
      '玩家捡到或瞥见一条陈旧的线索（地图碎片、字迹模糊的纸条、岩石上的刻痕），含义暂时不明。',
      '眼前出现一条人迹罕至的岔路，听说风景很美，野生宝可梦也多。',
    ],
  },
  social: {
    weight: 12,
    seeds: [
      '同龄训练家上前搭话，想来场友好切磋。玩家可以拒绝，对方也不会恼火。',
      '附近有人小声争论饲养宝可梦的方法或地区新闻。玩家可以插话，也可以只听。',
      '一位老相识（优先选笔记里的 NPC）碰巧来{area}办自己的事。即便玩家不在场，对方的生活也在继续。',
      '有人把玩家错认成了别人，闹出一场无伤大雅的笑话。',
      '一群当地训练家正议论最近的道馆或赛事，无意间透露了有用的信息。',
    ],
  },
  trouble: {
    weight: 10,
    seeds: [
      '留有余地的小麻烦。一只淘气的宝可梦叼走了玩家的物品，毫无恶意，有多种办法拿回来。',
      '玩家与当地人发生小误会（站错地方、宝可梦打翻货物等），解释一下、稍作赔偿或开个玩笑就能化解。',
      '主路暂时不通（树倒了或迁徙的宝可梦群正在穿行）。玩家需要选择等待、绕路或另想办法，每条路都能继续走下去。',
      '坏天气突然袭来，得找个地方躲避。那里往往也有其他人或宝可梦在避雨。',
      '玩家察觉有道好奇的目光一直跟着自己。若去探究，会发现原因很平常。',
    ],
  },
  opportunity: {
    weight: 8,
    seeds: [
      '附近有人招短工，帮忙看摊、送货或照看宝可梦。工钱虽少，却实实在在。',
      '一位商人正在收购某种东西，玩家或许正好有，也可能在{area}周边轻易找到。',
      '有人感谢或回报玩家先前确实做过的事（以笔记或关系记录为据，严禁虚构功劳）。',
      '有用的小道消息。附近的商店快打折了，或宝可梦中心这周有特别服务。',
    ],
  },
  world_event: {
    weight: 6,
    seeds: [
      '一件与玩家没有直接关系的背景事件。考察队路过、施工队修路、宝可梦随季节迁徙。即使无人注视，世界也在运转。',
      '当地喇叭、电台或公告栏播报了一则{region}的天气、赛事或奇闻，只作背景。',
      '两位陌生的 NPC 在附近聊私事，玩家只听见没头没尾的一小段。',
      '火车、渡轮或公交车晚点了，或刚刚离站，展现当地交通的日常节奏。',
    ],
  },
  villain_rumor: {
    weight: 8,
    needsRegion: true,
    seeds: [
      '玩家偶然接触到一点关于{villain}的微弱信号，可能是本地报纸的一角、柜台那头的耳语、一闪而过的车或制服。没有冲突，也无人注意玩家，只是{region}的空气中一丝不起眼的异样。',
      '一位{area}居民随口抱怨近来的怪事（宝可梦失窃、陌生人打听路线）。居民不知道也绝不能提及{villain}的名字，只有细心人才会觉出蹊跷。',
      '当地公告栏或警方贴出笼统的防范提醒，暗示{villain}正在{region}某处活动，线索淡得很容易被忽视。',
      '附近一只野生宝可梦异常怕人，仿佛曾被人伤害过。没有更明确的线索。',
    ],
  },
  battle_spark: {
    weight: 6,
    seeds: [
      '{area}前方有只野生宝可梦情绪激动，或正守着领地。玩家可以绕路、安抚它或迎战，不强迫对战。',
      '出现一位守在路边、逢人就邀战的训练家，对方也能坦然接受拒绝。',
    ],
  },
}

// 身份事件池。多个身份可通过 data/identities.js 中的 poolKey
// 映射到同一个池，每个池有独立权重。
const IDENTITY_POOLS = {
  criminal: {
    weight: 16,
    seeds: [
      '旧日团伙中的熟面孔在{area}认出玩家，只点了点头，表示“看见你了”，随后便走了。意思不言自明，双方都还没动手。',
      '圈内风声说有批货快经过{region}，正找熟手。邀请还没直接送到玩家手里，接还是避开，都有时间考虑。',
      '玩家认出了外行会忽略的熟悉标记（交货点、潦草的暗号、停法不对劲的车）。这份行内人的眼力，有时恨不得没有。',
      '玩家在组织效力时的一位故人偶然出现，对方曾受过恩惠或吃过亏，至今仍以自己的方式记着那件事。态度取决于双方的具体过往。',
    ],
  },
  police: {
    weight: 15,
    seeds: [
      '同事或上级发来消息，请玩家在{area}核实一条小线报或张贴防范告示。按真实的日常警务来写，别拍成电影。',
      '居民认出执法人员，上前反映日常纠纷，可能是小偷小摸，或邻里因宝可梦破坏花园而争吵。玩家可当场处理或引导对方去警局。',
      '{area}的一点细节和本周内部通报对不上。小到连记下来都显得有些小题大做，可职业经验告诉玩家，细小的异常常有后文。',
      '玩家偶遇转行做私人保安的前同事或前辈。对方离职的缘由比乍看之下更值得一听。',
    ],
  },
  medic: {
    weight: 15,
    seeds: [
      '一位训练家看玩家像个行家，抱着轻伤的宝可梦跑来求助。伤势简单，主人却比宝可梦还慌十倍。',
      '{area}附近的宝可梦中心略有些忙不过来（迁徙季或赛事刚结束），想请玩家帮上几个小时，报酬是一顿饭和一份人情。',
      '玩家发现附近一只宝可梦有生病或力竭的迹象，主人还没察觉。提不提醒、怎么开口，都是这行的学问。',
    ],
  },
  breeder: {
    weight: 14,
    seeds: [
      '一位客人打听宝可梦品种，对血统有许多天真的误解。玩家可以耐心指点，或诚实地做笔小生意。',
      '凭着专业眼光，玩家发现{area}附近有只宝可梦具备罕见的血统特质，值得记进工作手册。',
      '同行传言{region}某处有家培育场做着不干净的生意。眼下只是行内闲话，要不要过问全凭玩家。',
    ],
  },
  league: {
    weight: 14,
    seeds: [
      '公告栏刚贴出{area}附近小型友谊赛或预选赛的日程，报名、观摩学习或径直离开都可以。',
      '当地赛事圈的一张熟面孔路过，正忙着自己的事。即便玩家置身事外，赛事也照常进行。',
      '有人认出玩家的参赛经历或道馆背景，想打听几句或较量两句。言语间可能有敬意、好奇或几分好胜。',
    ],
  },
  media: {
    weight: 14,
    seeds: [
      '{area}眼前发生一件值得报道的小事。记不记录是职业选择，当事人未必想上报。',
      '编辑部或客户发来消息，周末前要一篇关于{region}的文章或一组照片。截稿时间可不管人的心情。',
      '一个陌生线人主动搭话：“想听件有意思的事吗？”主动找上门的消息往往有代价，怎么付还不知道。',
    ],
  },
  performer: {
    weight: 14,
    seeds: [
      '{area}一处人来人往的街角正空着，赶在别人前头搭好台就是个表演的好地方。只是还不清楚这儿的秩序管理员好不好说话。',
      '一个小观众拉着玩家的手，想再看一遍“上回那个把戏”。好口碑就这样一点点传开了。',
      '本地活动的主办方缺个节目填空。报酬微薄，舞台和观众却是实打实的。',
    ],
  },
  merchant: {
    weight: 14,
    seeds: [
      '玩家凭行家眼光发现某种商品在{area}与邻近地区之间有差价。动作够快、路线算准，这一小批货就有得赚。',
      '熟人说有批货需要可靠的人中转。听着正当，但行内经验是先问清货是什么、归谁、送去哪儿，再点头。',
      '{area}集市上有个陌生摊位，卖的东西来路不明。生意人一眼就看出蹊跷，可以举报、避开或试探价格。',
    ],
  },
  laborer: {
    weight: 13,
    seeds: [
      '{area}有人招一天短工，正巧是玩家的老本行。现钱现结，真得流一身汗。',
      '一位处境相似的工友上来问家乡和行程。干活的人一眼就能认出同伴。',
      '附近有人碰上工具或机器故障，恰好是玩家会修的。一次不声不响、凭本事赢得好感的机会。',
    ],
  },
  clan: {
    weight: 16,
    seeds: [
      '家书或家族管家把消息带到{area}。长辈正在商量让玩家和门当户对的家族订婚或联姻。目前只是听到风声，反对、拖延、打听或不理会全由玩家决定，严禁当场逼婚。',
      '敌对家族的人在附近现身，只打量一番，说句带刺的客套话。礼数周全，尚未挑衅。',
      '家族托玩家帮个寄予厚望的“小忙”，如拜访长老或代表家族出席当地仪式。答应与否都略有社交影响，没有绝对的对错。',
      '有人认出玩家的家徽或听过家族声名，态度随之改变。有人敬重，有人提防，也有人想加以利用。',
      '一位年幼的堂表亲或旁支族人偷偷来求助，有件事难以向长辈启齿。',
      '权贵圈中流言四起，家里给玩家物色的订婚对象竟然也……不愿意这门亲事。或许能成为意外的盟友。',
    ],
  },
  street: {
    weight: 16,
    seeds: [
      '玩家察觉一道训练有素的目光扫过自己。有位调查员或便衣警察正在{area}办自己的事，目前只是在留意，尚未行动，目标也未必是玩家。',
      '道上的旧识发来消息或托人带话，想借点钱，或“有事想聊聊”。话里真假难辨。',
      '听说旧日仇家知道玩家在{region}。目前只是风声，还有时间准备，也可以置之不理。',
      '一位小弟或旧友在本地遇上点麻烦，捎信求援。帮或不帮都由玩家决定，各有后果。',
      '中间人带来一桩含糊的“买卖”。报酬不错，细节不明。可以拒绝，回绝得体还能保住交情。',
      '一位在道上有门路的店主认出玩家，悄悄示意有只供圈内人的货或消息。',
    ],
  },
  scholar: {
    weight: 14,
    seeds: [
      '研究室托玩家记录{area}附近正在发生的现象（某物种的异常行为或天气数据），是件专业对口的小事。',
      '玩家自己发现了本地宝可梦身上一个常人会忽略、值得记录的异常细节。',
      '另一位研究员也为同一个问题来到此地，可能是同事或友善的学术对手。',
    ],
  },
  ranger: {
    weight: 14,
    seeds: [
      '{area}附近有野生宝可梦受伤的迹象。按护林员职责理应查看，事情的先后次序仍由玩家决定。',
      '发现疑似偷猎遗留的痕迹（旧陷阱、陌生车辙），线索已旧，值得留意，还不到正面交锋的时候。',
      '当地护林站请玩家帮忙带件包裹或捎句话到下一站，顺路便可搭把手。',
    ],
  },
  wanderer: {
    weight: 8,
    seeds: [
      '片刻真正的自由。没人需要玩家做什么，今天怎样度过，全由玩家和宝可梦决定。',
      '有人问起每个年轻训练家都被问过的问题：“你打算去哪儿？去做什么？”让角色借机想想自己的目标。',
    ],
  },
}

// ---------- 公平原则（适用于所有构想）----------
const FAIRNESS_RULES =
  '展开情节时必须遵守以下规则。（1）这只是建议，仅在与现有剧情有因果联系时采用。若正在对话、休息、做尚未完成的选择、对战、购物或经历其他高潮，跳过本条。（2）优先使用背景信号、往事的后果或熟识的 NPC，别让陌生人突然现身。最多新开一条剧情线。（3）为事件留出多种解法，玩家有权拒绝或忽略，世界照常运转，绝不能逼入死胡同。（4）禁止吹捧或无缘无故给玩家耍帅的机会。NPC 遵循自己的逻辑和利益，成果来自实实在在的行动。（5）叙述中不得提及本条备注。'

// ---------- 动态世界指令（固定写入系统提示词）----------
export const DIRECTOR_WORLD_INSTRUCTION = `动态世界原则（贯穿始终）
- 世界不会围着玩家转。NPC 有自己的事务、日程和欲望。即便玩家不参与，背景事件仍会发生。
- 丰富叙事节奏。日常生活、社交、探索和情感与对战同样值得描写，无须一直战斗。
- 安静的场景或有分量的对话并不意味着剧情停滞。给它留足余地，只在场景结束或真的停滞时推进。
- 需要推进时，优先沿用过去选择的后果、未结任务、旧识和未兑现的承诺。仅当没有合适的旧线索时才新开剧情线或引入新 NPC。
- 严守平衡。绝不把玩家逼入绝境，也不吹捧玩家、不让 NPC 无故赞叹、不白送主角光环。尊重玩家，让行动本身说话。
- 当地反派组织隐在背景中，偶尔间接露出一点迹象。切忌张扬，在玩家主动追查前，绝不擅自演变成正面冲突。
- 尊重玩家的自主权。提供契机，绝不强迫。无论玩家怎样选择，故事都能继续。`

// ---------- 设置与节奏状态 ----------
const SETTINGS_KEY = 'trainer-arena:director-settings'
const STATE_KEY = 'trainer-arena:director-state'

// intensity: 'off' | 'sparse' | 'normal' | 'dense'
const INTENSITY = {
  off: null,
  sparse: { cooldown: 7, base: 0.22, ramp: 0.08, cap: 0.7 },
  normal: { cooldown: 4, base: 0.35, ramp: 0.12, cap: 0.85 },
  dense: { cooldown: 2, base: 0.5, ramp: 0.15, cap: 0.95 },
}

let settings = null
let state = null
const listeners = new Set()

function loadSettings() {
  if (settings) return settings
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(SETTINGS_KEY) : null
    if (saved) {
      const p = JSON.parse(saved)
      // 第 50 轮始终启用恋爱事件，通过故事基调中的题材调节。
      settings = { intensity: p.intensity ?? 'normal', romance: true }
      return settings
    }
  } catch { /* 重新初始化 */ }
  settings = { intensity: 'normal', romance: true }
  return settings
}

function loadState() {
  if (state) return state
  try {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(STATE_KEY) : null
    if (saved) {
      const p = JSON.parse(saved)
      state = { lastNudgeTurn: p.lastNudgeTurn ?? -999, recentCats: p.recentCats ?? [], recentSeeds: p.recentSeeds ?? [] }
      return state
    }
  } catch { /* 重新初始化 */ }
  state = { lastNudgeTurn: -999, recentCats: [], recentSeeds: [] }
  return state
}

function persistSettings() {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)) } catch { /* 忽略 */ }
}
function persistState() {
  try { localStorage.setItem(STATE_KEY, JSON.stringify(state)) } catch { /* 忽略 */ }
}
function notify() {
  for (const fn of listeners) {
    try { fn() } catch { /* 忽略 */ }
  }
}

export function subscribeDirector(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
export function getDirectorSettings() {
  return { ...loadSettings() }
}
export function setDirectorSettings(next) {
  settings = { ...loadSettings(), ...next }
  persistSettings()
  notify()
}
/** 新故事重置节奏，保留设置。 */
export function resetDirectorState() {
  state = { lastNudgeTurn: -999, recentCats: [], recentSeeds: [] }
  persistState()
  notify()
}

// ---------- 核心逻辑，抽取情节构想 ----------
function fillPlaceholders(seed, location) {
  const region = location ? getRegion(location.regionKey) : null
  const area = location ? getArea(location.regionKey, location.areaKey) : null
  return seed
    .replaceAll('{area}', area?.name ?? '当前位置')
    .replaceAll('{region}', region?.name ?? '本地区')
    .replaceAll('{villain}', region ? REGION_VILLAINS[region.key] ?? '当地暗势力' : '当地暗势力')
}

function weightedPick(entries, rng) {
  const total = entries.reduce((s, e) => s + e.weight, 0)
  let roll = rng() * total
  for (const e of entries) {
    roll -= e.weight
    if (roll <= 0) return e
  }
  return entries[entries.length - 1]
}

function seedFingerprint(value) {
  let hash = 2166136261
  for (const char of String(value ?? '')) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  return (hash >>> 0).toString(36)
}

/** 抽取构想前先判断场景节奏，避免导演打断剧情。 */
export function analyzeNarrativeBeat({ recentText = '', userText = '' } = {}) {
  const recent = String(recentText ?? '')
  const user = String(userText ?? '')
  const combined = `${recent}\n${user}`
  const interactive = /\[\[(?:BATTLE|SHOP|POKECENTER)\b|battleOpen|shopUsed|玩家离开了.{0,40}什么也没买|玩家选购了|玩家已把宝可梦交给乔伊护士治疗|玩家刚在宝可梦中心用\s*PC|宝可梦对战刚刚结束|玩家已成功逃跑|已在宝可梦中心接受治疗|已使用\s*PC|对战结果|战斗结果|已在.{0,40}购物|离开[^。\n]{0,40}商店|宝可梦中心刚|kết quả trận|đã mua sắm tại|rời\s+[^.\n]{0,40}cửa hàng|trung tâm pokémon vừa/iu.test(combined)
  const unresolvedQuestion = /[?？][\s"'”’）)」』】]*$/u.test(recent.trim())
  const highMotion = /(?:正在交战|正在对战|对战正在|遭到追赶|被追赶|被追击|冲上来攻击|爆炸|大火|紧急|急救|đang giao chiến|trận đấu đang|bị truy đuổi|lao tới tấn công|vụ nổ|cháy lớn|khẩn cấp|cấp cứu)/iu.test(recent)
  const intimateOrRest = /(?:回答|回应|反问|聊天|谈心|交谈|道歉|对不起|谢谢|感谢|拥抱|哭|睡|休息|吃饭|用餐|野餐|露营|照顾|照料|trả lời|hỏi lại|trò chuyện|tâm sự|xin lỗi|cảm ơn|ôm|khóc|ngủ|nghỉ|ăn(?:\s|$)|picnic|cắm trại|chăm sóc)/iu.test(user)
  const waitingForResolution = /(?:我|咱|本人|tôi|mình|ta).{0,35}(?:等|聆听|倾听|静听|观察.{0,8}反应|chờ|đợi|lắng nghe|quan sát phản ứng)/iu.test(user)
  return {
    hold: interactive || highMotion || (unresolvedQuestion && (intimateOrRest || waitingForResolution)),
    reason: interactive ? 'interactive' : highMotion ? 'high-motion' : unresolvedQuestion ? 'unresolved-dialogue' : '',
    gentle: intimateOrRest || waitingForResolution,
  }
}

/**
 * 每轮向 AI 发送消息前调用，返回情节建议字符串
 * 或 null（多数回合不提供建议更自然）。
 * @param {{identityKey: string, location: {regionKey,areaKey}|null, turn: number, rng?: () => number}} params
 */
export function maybeMakeNudge({ identityKey, location, turn, mode = 'anime', worldProgress = null, recentText = '', userText = '', rng = Math.random }) {
  const st = loadSettings()
  const cfg = INTENSITY[st.intensity]
  if (!cfg) return null // 'off'

  const beat = analyzeNarrativeBeat({ recentText, userText })
  if (beat.hold) return null

  const dstate = loadState()
  const sinceLast = turn - dstate.lastNudgeTurn
  if (sinceLast <= cfg.cooldown) return null
  const modeFactor = mode === 'realistic' ? 0.82 : 1
  const beatFactor = beat.gentle ? 0.45 : 1
  const chance = Math.min(cfg.cap, (cfg.base + cfg.ramp * (sinceLast - cfg.cooldown - 1)) * modeFactor * beatFactor)
  if (rng() >= chance) return null

  // 已有剧情线时，导演优先推进该线，
  // 避免平添无关变故。通缉优先于任务。
  const wanted = Number(worldProgress?.wanted?.level) || 0
  const activeQuest = (worldProgress?.quests ?? []).find((quest) => quest.status === 'active')
  let progressSeed = ''
  if (wanted >= 2) {
    progressSeed = `根据通缉等级 ${wanted}，安排一个具体的小后果，例如巡逻、查证件、传言，或符合当地情况的居民或赏金猎人反应。不得擅自逮捕玩家或结束追捕。`
  } else if (activeQuest) {
    progressSeed = `引入与当前任务“${activeQuest.title}”${activeQuest.objective ? `（目标为${activeQuest.objective}）` : ''}直接相关的迹象、证人、阻碍或小后果。禁止替玩家解决任务，也不得自行标为完成。`
  }
  if (progressSeed) {
    // 间隔足够长后，同一任务或通缉线可以再次推进。
    // 按回合分组，避免短期重复，长期仍可继续。
    const fingerprint = seedFingerprint(`${progressSeed}|beat-${Math.floor(turn / 12)}`)
    if (dstate.recentSeeds.includes(fingerprint)) return null
    state = { lastNudgeTurn: turn, recentCats: ['world-progress', ...dstate.recentCats].slice(0, 3), recentSeeds: [fingerprint, ...dstate.recentSeeds].slice(0, 8) }
    persistState()
    notify()
    return ['[系统·剧情进度导演（玩家看不到此备注）]', progressSeed, FAIRNESS_RULES].join('\n')
  }

  // 合并通用和身份事件池，排除关闭的恋爱事件、
  // 缺少必要位置信息的事件以及最近出现过的类别。
  const recent = new Set(dstate.recentCats)
  const candidates = []
  for (const [cat, pool] of Object.entries(POOLS)) {
    if (pool.toggleable && cat === 'romance' && !st.romance) continue
    if (pool.needsRegion && !location) continue
    if (recent.has(cat)) continue
    const freshSeeds = pool.seeds.filter((seed) => !dstate.recentSeeds.includes(seedFingerprint(seed)))
    if (freshSeeds.length) candidates.push({ cat, weight: pool.weight, seeds: freshSeeds })
  }
  // 第 32 轮通过 poolKey 为 30 种身份指定事件池。
  // 自定义身份（custom）使用中性的 wanderer 事件池，
  // 其专属描述已在系统提示词中，AI 仍可据此发挥。
  const poolKey = identityKey === 'custom' ? 'wanderer' : getIdentityV2(identityKey).poolKey
  const idPool = IDENTITY_POOLS[poolKey]
  if (idPool && !recent.has(`identity:${poolKey}`)) {
    const freshSeeds = idPool.seeds.filter((seed) => !dstate.recentSeeds.includes(seedFingerprint(seed)))
    if (freshSeeds.length) candidates.push({ cat: `identity:${poolKey}`, weight: idPool.weight, seeds: freshSeeds })
  }
  if (!candidates.length) return null

  const picked = weightedPick(candidates, rng)
  const seed = picked.seeds[Math.floor(rng() * picked.seeds.length)]

  // 更新节奏，记住最近使用的类别以免重复。
  state = {
    lastNudgeTurn: turn,
    recentCats: [picked.cat, ...dstate.recentCats].slice(0, 3),
    recentSeeds: [seedFingerprint(seed), ...dstate.recentSeeds].slice(0, 8),
  }
  persistState()
  notify()

  return [
    '[系统·剧情导演（玩家看不到此备注）周围世界可能出现如下发展]',
    fillPlaceholders(seed, location),
    FAIRNESS_RULES,
  ].join('\n')
}
