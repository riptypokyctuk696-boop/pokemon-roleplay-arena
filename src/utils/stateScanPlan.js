// 自适应状态扫描计划（第 102 次更新）。一回合内多种状态发生变化时，模型可能遗漏提案。先照常执行两轮全量扫描，在状态变化密集时增加专项扫描。每轮均不限操作数。

export const STATE_FOCUS_GROUPS = [
  {
    id: 'economy',
    label: '经济与物品',
    types: ['MONEY', 'ITEM', 'EQUIP', 'UNEQUIP', 'LOOT', 'SHOP', 'POKECENTER'],
  },
  {
    id: 'pokemon',
    label: '宝可梦与日常生活',
    types: ['POKEMON', 'EVOLVE', 'LEVEL', 'FRIEND', 'HUNGER', 'RIBBON', 'MARK'],
  },
  {
    id: 'world',
    label: '社交与世界',
    types: ['REL', 'BODY', 'MOVE', 'DATE', 'TRAIN', 'NPC', 'REP', 'WANTED'],
  },
  {
    id: 'progress',
    label: '进度与记忆',
    types: ['FACT', 'BADGE', 'QUEST', 'LEGENDARY_ACCESS'],
  },
]

const CUE_GROUPS = [
  /\b(?:thanh\s*to[aá]n|qu[eẹ]t\s*th[eẻ]|tr[aả]\s+(?:ti[eề]n|\d)|h[oó]a\s*[dđ][oơ]n|s[oố]\s*d[uư]|chuy[eể]n\s*kho[aả]n|ghi\s*c[oó])\b/iu,
  /\b(?:nh[aậ]n\s*(?:[dđ][uư][oợ]c|l[aấ]y)?|mua\s*(?:[dđ][uư][oợ]c)?|nh[aặ]t\s*[dđ][uư][oợ]c|c[aấ]t\s*v[aà]o\s*t[uú]i|m[aấ]t\s*(?:v[aậ]t\s*ph[aẩ]m|[dđ][oồ]))\b/iu,
  /\b(?:l[eê]n\s*c[aấ]p|level\s*up|ti[eế]n\s*h[oó]a|evolve|gia\s*nh[aậ]p|thu\s*ph[uụ]c|b[aắ]t\s*[dđ][uư][oợ]c)\b/iu,
  /\b(?:tin\s*t[uư][oở]ng|g[aắ]n\s*b[oó]|th[aâ]n\s*thi[eế]t|m[aấ]t\s*ni[eề]m\s*tin|qu[yý]\s*m[eế]n)\b/iu,
  /\b(?:b[iị]\s*th[uư][oơ]ng|ch[aả]y\s*m[aá]u|g[aã]y|b[oỏ]ng|h[oồ]i\s*ph[uụ]c|ch[uữ]a\s*tr[iị])\b/iu,
  /\b(?:[dđ]i\s*(?:t[oớ]i|[dđ][eế]n|v[aà]o)|b[uư][oớ]c\s*v[aà]o|[dđ][aặ]t\s*ch[aâ]n|r[oờ]i\s*kh[oỏ]i|t[oớ]i\s*n[oơ]i)\b/iu,
  /\b(?:[aă]n|u[oố]ng|d[uù]ng\s*b[uữ]a|[dđ][oó]i\s*b[uụ]ng|lao\s*l[uự]c)\b/iu,
  /\b(?:s[aá]ng\s*h[oô]m\s*sau|qua\s*[dđ][eê]m|ng[aà]y\s*tr[oô]i\s*qua|luy[eệ]n\s*t[aậ]p|hu[aấ]n\s*luy[eệ]n)\b/iu,
  /\b(?:nhi[eệ]m\s*v[uụ]|huy\s*hi[eệ]u|danh\s*ti[eế]ng|truy\s*n[aã]|l[eệ]nh\s*b[aắ]t|tri[eệ]u\s*h[oồ]i)\b/iu,
  /\b(?:g[aặ]p|xu[aấ]t\s*hi[eệ]n|gi[aá]o\s*s[uư]|y\s*t[aá]|nh[aâ]n\s*vi[eê]n|c[aả]nh\s*s[aá]t|trainer|gym\s*leader)\b/iu,
  // 中文线索可触发相应的专项扫描。
  /(?:支付|付款|买了|出售|卖掉|扣除.{0,8}(?:钱|币|元)|消耗.{0,8}(?:球|药)|花了.{0,6}(?:元|币)|扣款|余额|账户|总计|合计|账单|转账|退款|奖励|奖金)/u,
  /(?:收到|获得|得到|购买|捡到|放进背包|使用|消耗|失去|归还).{0,18}(?:物品|道具|球|药|钥匙|票|证)/u,
  /(?:塞进|装进|放入|背包里有|包里有|随身带着|拿着|带着|收到|获得|失去|丢掉|消耗).{0,24}(?:一些|若干|几样|几件|一堆|杂物|东西|物件|不明物品|未知物品)|(?:一些|若干|几样|几件|一堆|杂物|东西|物件|不明物品|未知物品).{0,24}(?:塞进|装进|放入|收到|获得|拿着|带着|失去|丢掉|消耗)/u,
  /(?:捕获成功|成功捕捉|收服|加入(?:了)?(?:你|玩家|我)?(?:的)?队伍|成为(?:了)?(?:你|玩家|我)?(?:的)?(?:第一只|首只|初始)?宝可梦|成为(?:了)?(?:你|玩家|我)?(?:的)?(?:伙伴|同伴|搭档)|领取|领到|收下|升级|等级提升|进化|亲密度|羁绊)/u,
  /(?:信任|亲近|好感|关系|失望|疏远|背叛)/u,
  /(?:受伤|流血|骨折|烧伤|恢复|治愈|治疗)/u,
  /(?:前往|到达|抵达|进入|走进|离开|出发前往)/u,
  /(?:饥饿|肚子饿|吃饭|用餐|喂食|训练|锻炼|特训)/u,
  /(?:第二天|一夜过去|几天后|时间过去|徽章|任务|声望|通缉)/u,
  /(?:遇到|出现|教授|护士|工作人员|警察|训练家|道馆馆主)/u,
  /(?:权限|VIP|许可证|钥匙|称号|设备|激活|失效|状态|密码|所有权)/u,
  // VIP 权限、许可证、设备、头衔、钥匙和机械状态等自定义内容没有固定结构，也应启用语义补充扫描。
  /\b(?:quy[eề]n\s*(?:truy\s*c[aậ]p|vip)|th[eẻ]\s*vip|v[eé]\s*vip|gi[aấ]y\s*ph[eé]p|ch[iì]a\s*kh[oó]a|danh\s*hi[eệ]u|thi[eế]t\s*b[iị]|k[ií]ch\s*ho[aạ]t|v[oô]\s*hi[eệ]u\s*h[oó]a|tr[aạ]ng\s*th[aá]i|m[aậ]t\s*m[aã]|quy[eề]n\s*s[oở]\s*h[uữ]u)\b/iu,
]



// 第 136 次更新。首次获得宝可梦等关键事件即使只发生一次也应触发对应的专项扫描。全量扫描可能识别出物品和移动却遗漏归属变更，按领域补充扫描可避免每回合都运行四项检查。
const FOCUS_CUE_MAP = {
  economy: [
    /支付|付款|买了|出售|卖掉|花了.{0,6}(?:元|币)|扣款|余额|账单|转账|退款|购买|买下|卖出|花费|捡到|领取奖励|收下(?:了)?(?:道具|物品|礼物)|(?:获得|收到|得到|领取|消耗|使用|递给|交给|赠送|放入|放进|装入|取出|扣除|装备).{0,16}(?:钱|币|元|奖金|道具|物品|背包|精灵球|超级球|高级球|大师球|药|树果|进化石|份|瓶|枚|块|券)|进入.{0,6}(?:店|商场|宝可梦中心)|[₽¥]\s*\d/u,
    /(?:thanh toán|trả tiền|chuyển khoản|trang bị|vật phẩm đã|đã nhận được.{0,6}(?:viên|hộp|chiếc)|nhặt được|bước vào.{0,12}(?:cửa hàng|trung tâm)|\b(?:mua|bán|paid|bought|purchased|spent|sold|equipped|refunded|picked up)\b|(?:received|gained|obtained|used|nhận|dùng|cất vào).{0,26}(?:money|coins?|dollars?|cash|gold|reward|pokédollars?|items?|inventory|pok[eé] ?balls?|great balls?|ultra balls?|potions?|berr(?:y|ies)|tiền|đồng|vật phẩm|thuốc|túi đồ|quả cầu|chai|₽|\$)|entered (?:the |a )?(?:shop|store|pok.mart|pok.mon center))/iu,
  ],
  pokemon: [
    /(?:捕获成功|成功捕捉|收服|加入(?:了)?(?:你|玩家|我)?(?:的)?队伍|成为(?:了)?(?:你|玩家|我)?(?:的)?(?:第一只|首只|初始)?宝可梦|成为(?:了)?(?:你|玩家|我)?(?:的)?(?:伙伴|同伴|搭档)|领取|领到|收下|升级|等级提升|进化|亲密度|羁绊)/u,
    /\b(?:b[aắ]t\s*[dđ][uư][oợ]c|thu\s*ph[uụ]c|gia\s*nh[aậ]p|v[aà]o\s*[dđ][oộ]i|l[eê]n\s*c[aấ]p|ti[eế]n\s*h[oó]a|caught|joined\s+(?:your\s+)?team|became\s+your\s+(?:pokemon|pokémon|partner)|level\s*up|evolv)\b/iu,
  ],
  world: [
    /(?:信任|亲近|好感|关系|受伤|流血|恢复|治愈|前往|到达|抵达|进入|离开|饥饿|喂食|训练|锻炼|特训)/u,
    /\b(?:tin\s*t[uư][oở]ng|quan\s*h[eệ]|b[iị]\s*th[uư][oơ]ng|h[oồ]i\s*ph[uụ]c|[dđ]i\s*[dđ][eế]n|r[oờ]i\s*kh[oỏ]i|[dđ][oó]i|luy[eệ]n\s*t[aậ]p|relationship|injur|heal|arriv|leave|train)\b/iu,
  ],
  progress: [
    /(?:第二天|一夜过去|时间过去|徽章|任务|声望|通缉|权限|许可证|称号)/u,
    /\b(?:nhi[eệ]m\s*v[uụ]|huy\s*hi[eệ]u|danh\s*ti[eế]ng|truy\s*n[aã]|quy[eề]n|gi[aấ]y\s*ph[eé]p|quest|badge|reputation|wanted|license)\b/iu,
  ],
}

export function matchingStateFocusGroups(storyText) {
  const text = String(storyText ?? '')
  const tags = new Set([...text.matchAll(STATE_TAG_RE)].map(m => m[0].slice(2).trim().toUpperCase()))
  const actual = text.split(/[。！？!?\n.;；]/u).filter(line =>
    !/如果|要是|假如|万一|\b(?:if|unless|nếu)\b/iu.test(line)).join('\n')
  return STATE_FOCUS_GROUPS.filter(group => group.types.some(type => tags.has(type))
    || FOCUS_CUE_MAP[group.id].some(pattern => pattern.test(group.id === 'economy' ? actual : text)))
}

const STATE_TAG_RE = /\[\[\s*(?:MONEY|REL|BODY|POKEMON|EVOLVE|EVOLUTION|LEVEL|LV|FRIEND|FRIENDSHIP|ITEM|EQUIP|UNEQUIP|SHOP|LOOT|POKECENTER|HUNGER|DATE|TRAIN|MOVE|NPC|FACT|BADGE|QUEST|REP|WANTED|LEGENDARY_ACCESS|RIBBON|MARK)\b/giu

function sentenceLikeSegments(text) {
  return String(text ?? '')
    .split(/(?<=[。！？])\s*|(?<=[.!?…])\s+|\n+/u)
    .map((part) => part.trim())
    .filter(Boolean)
}

/** 估算变化密度，仅用于决定是否增加专项扫描，不限制更新数量。宁可多调用几次廉价接口也要避免存档丢失进展。 */
export function estimateStateChangeLoad(storyText, explicitOperationCount = 0) {
  const text = String(storyText ?? '')
  const explicitTags = [...text.matchAll(STATE_TAG_RE)].length
  let semanticEvents = 0
  for (const segment of sentenceLikeSegments(text)) {
    let hits = 0
    for (const cue of CUE_GROUPS) if (cue.test(segment)) hits += 1
    semanticEvents += Math.min(3, hits)

    // 购物和领取清单可能在同一句内包含多个 ITEM 操作。数量标记或多个逗号只触发补扫，不会自行创建状态。
    const quantities = segment.match(/(?:x|×)\s*\d+|\b\d+\s*(?:c[aá]i|chai|vi[eê]n|qu[aả]|g[oó]i|h[oộ]p|cu[oộ]n|b[oộ])\b/giu)?.length ?? 0
    if (quantities >= 2) semanticEvents += Math.min(4, quantities - 1)
  }
  return Math.max(Number(explicitOperationCount) || 0, explicitTags, semanticEvents)
}

export function shouldUseFocusedStateRecovery(storyText, explicitOperationCount = 0) {
  return estimateStateChangeLoad(storyText, explicitOperationCount) >= 3
}

// 全量扫描负责隐含变化，仅看密度无法确定所属领域。
export function buildStateScanPlan({ storyText = '', broadPasses = 2 } = {}) {
  const safeBroad = Math.max(1, Math.min(2, Math.trunc(Number(broadPasses) || 1)))
  const plan = [{ role: 'extractor', focus: null, label: '全部状态' }]
  if (safeBroad > 1) plan.push({ role: 'auditor', focus: null, label: '全面复核' })
  const focusedGroups = matchingStateFocusGroups(storyText)
  for (const group of focusedGroups) {
    plan.push({ role: 'auditor', focus: group, label: group.label })
  }
  return plan
}

// 只复用本回合成功的扫描结果。失败或存疑的结果仍需在提交后独立验证。
export function pendingStateScans(plan, audit) {
  if (!audit || audit.error || audit.malformed || audit.rejected || audit.salvaged) return plan
  return plan.filter(({ role, focus }) => {
    if (role === 'extractor') return false
    const done = focus ? audit.focused?.find(x => x.id === focus.id) : audit.auditor
    return !done || done.error || done.malformed || done.semanticRejected || done.salvaged
  })
}
