// 第 36 版的旧标签补录接口。主模型可能漏掉金钱、队伍、饥饿、日期、人物、事实或关系标签。辅助模型结合正文和已生效的标签补漏。新流程使用语义事件，此处保留旧预设兼容能力。

import { chatCompletion } from './aiClient.js'

const BASE_SYSTEM = `你是宝可梦角色扮演游戏的旧版状态补录器。阅读本回合正文和已执行的标签，只补充明确发生但尚未记录的变化。下列是内部协议，每个标签一行，严格遵守语法，保留机器字段和值。

[[MONEY +500]] 或 [[MONEY -200]] 记录买卖、奖励或损失引起的玩家实际收支。
[[REL 姓名=+5 | 简短原因]] 记录与 NPC 的关系变化。
[[BODY leftArm=+10]] 仅在正文指明确切部位时记录伤势变化。
[[POKEMON 英文物种名 | Lv7 | giới tính=cái]] 仅当玩家本回合确实新获得、捕捉或买到宝可梦时使用。正文明确雄性、雌性或无性别时务必在性别字段保留，未知才省略并由系统按物种决定。PC 或盒子交易已经确认送达且角色拿到精灵球也算。约定以后寄送、仍未收货、已有个体升级或进化时不能使用。只拿到内容或状态不明的精灵球时，先记 [[ITEM 未鉴定的精灵球 | 1]] 并以 FACT 写明来源。打开或检查后确认物种才输出 POKEMON，应用会消耗未鉴定的球。若确认为可用空球，扣除一枚未鉴定的球并增加一枚 Poké Ball。若已损坏、退回或没收，仅扣除未鉴定的球。
[[EVOLVE 现名 | 进化后名称]] 表示原有个体进化，所有权不变。
[[LEVEL 宝可梦名 | +1]] 或 [[LEVEL 宝可梦名 | Lv11]] 只记录神奇糖果或能力导致的直接升级，不用于普通对战经验或训练。
[[FRIEND 宝可梦名 | +5 | 原因]] 仅在信任或羁绊明显变化时记录亲密度，普通寒暄不加分。
[[ITEM 物品名 | 数量]] 正数取得，负数失去。包括已经成功拾取、偷取的物品。忠实记录正文数量。装有未知宝可梦的球必须写作 [[ITEM 未鉴定的精灵球 | 1]]，不能算空球。若正文列出购物明细且确认支付或打包，逐项按准确名称、数量输出 ITEM。禁止合并为会随机生成物品的 LOOT。使用有限的神奇糖果时配合 [[LEVEL]]，无限的糖果不扣除。
[[EQUIP 宝可梦名 | 携带物名]] 仅用于确实交给宝可梦携带的背包物品，系统自动扣除一件，同一动作不再写 [[ITEM ... | -1]]。
[[UNEQUIP 宝可梦名]] 已卸下或收起装备。训练家使用的 Key Stone、Z-Ring、Dynamax Band、Tera Orb 不使用 EQUIP。
[[SHOP 商店名 | loại=... | quy mô=...]] 仅在进入店内且本回合停下购物时使用。
[[LOOT loại=đá quý | quy mô=nhỏ/vừa/lớn]] 只用于角色已实际搜集或取得但无法逐件列举的一批物资，意图、尚未拿到的物品和商店购物都不适用。
[[POKECENTER 中心名]] 仅限已进入宝可梦中心。
[[HUNGER người+25]] 或 [[HUNGER pokemon+30]] 饮食增加，明显饥饿、过度劳累时减少。
[[DATE +1]] 表示经过的天数，[[DATE buổi=tối]] 表示改变当日时段。
[[TRAIN 1]]、[[TRAIN 2]] 或 [[TRAIN 3]] 仅限有目的的训练场面，普通旅行和战斗不算。
[[MOVE 地区名]] 或 [[MOVE 地区名 | x=42 | y=58]] 仅当位置确实改变，正文足够明确时才加地图百分比坐标。
[[NPC 名称 | tuổi=.. | nghề=.. | đội=.. | ghi chú=..]] 记录具名人物首次出现或新披露的信息。
[[FACT 关键词 | 简述]] 记录应记住的事件、承诺或重要节点。
[[BADGE 名称 | region=... | gym=... | leader=...]] 须已正式授予徽章。
[[QUEST 编号 | status=active|completed|failed|paused | title=... | giver=... | objective=... | reward=...]] 记录任务进度。
[[REP 阵营名=+5 | 原因]] 表示阵营声望，个人关系另用 REL。
[[WANTED +1 | region=... | reason=... | bounty=500]] 仅当明确的涉法行为改变通缉程度。
[[LEGENDARY_ACCESS 物种名 | reason=具体条件]] 仅当正文确认传说宝可梦的召唤或相遇条件已经满足。不能仅凭徽章数、任务数或玩家声明发放。
[[RIBBON 宝可梦名 | 奖章名]] 或 [[MARK 宝可梦名 | 证章名]] 须已实际授予。没有修改闪光的标签。

执行规则
- 找全所有已发生的变化。理解间接描述、代词、简称和跨句跨段的信息，不要求名字、动作和结果同句出现。忽略未实现的意图、约定、否定、想法和只在玩家输入中出现的细节。
- 标签和物品数量无上限。取得或购买 5 件、10 件或更多物品时，依然逐件列出 ITEM。其他事件也须完整返回。
- 已执行的标签不可重复。FRIEND、REL、BODY、HUNGER、LEVEL 与 REP 若本回合账本已有同一目标，就视为已处理，不能仅为改动数值重提。MONEY 和 ITEM 可有多笔独立交易，仅当证据证明另有一笔时才补记。
- MONEY 只记付款、刷卡、转账、奖励、入账、扣款等已完成的收支或能由前后余额推算的差额，报价、标价和打算购买都不算。把前句合计、应付或账单与后句的支付成功关联。差额等于后余额减前余额，切勿把余额、等级、数量或道路编号记成钱。
- 金额以真实交易总额为准。未确认总额或余额时不按猜测相乘，应用会拒绝无法验证的数额。
- 旧宝可梦升级必须用 [[LEVEL]]，不可用 [[POKEMON]]。
- 进化必须用 [[EVOLVE 原名 | 新名]]，同时升级时先按旧名输出 LEVEL，再输出 EVOLVE。用新名输出 POKEMON 会产生重复个体。
- 无需补充时只返回 KHONG_CO。`

const STRUCTURED_OUTPUT = `必须按以下格式提交证据。
发生变化时不得裸发标签，只返回一个包含合法 JSON 的 <STATE_PATCH> 区块。
<STATE_PATCH>
{"proposals":[{"tag":"[[MONEY -200]]","evidence":"从本回合正文连续摘录足以证明已完成交易的原文"}]}
</STATE_PATCH>
每条 proposal 恰含一个 tag 和一个 evidence。证据必须是本回合正文中的连续原句，不可引用玩家输入或自行转述。跨句事件可摘取连续多句。相同标签和变化量确实发生两次时，用不同证据提交两条提议。证据在足以证明的前提下尽量精简，优先一至两句，约 260 字以内，以控制多事件 JSON 的长度。
应用先核对引文位置，再按正文做语义校验，不得以错误引文绕过校验。除 KHONG_CO 或 <STATE_PATCH> 区块外不加解释或 Markdown。`

function buildSystem(scanMode = 'extractor', focus = null) {
  const role = scanMode === 'auditor'
    ? `审核阶段（AUDITOR）。把已执行标签视为已提交账本。从头到尾核对 MONEY、REL、BODY、POKEMON、EVOLVE、LEVEL、FRIEND、ITEM、EQUIP/UNEQUIP、SHOP、LOOT、POKECENTER、HUNGER、DATE、TRAIN、MOVE、NPC、FACT、BADGE、QUEST、REP、WANTED、LEGENDARY_ACCESS、RIBBON/MARK。只补漏项，特别关注上次可能忽略的间接表达和跨句事件。`
    : `提取阶段（EXTRACTOR）。逐类通读全文，尽量覆盖全部事件，禁止推断尚未完成的变化。`
  const focusNote = focus?.types?.length
    ? `\n\n本轮重点检查${focus.label ?? focus.id ?? '变量组'}，仅审核 ${focus.types.join(', ')}。组外类别由其他轮次负责。本组所有遗漏变化都要返回，不能只给一两条。`
    : ''
  return `${BASE_SYSTEM}\n\n${role}${focusNote}\n${STRUCTURED_OUTPUT}`
}

function normalizeEvidenceAnchor(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLocaleLowerCase('vi-VN')
    .replace(/[“”„‟«»‹›"'`*_~>#|()[\]{}]/g, ' ')
    .replace(/[—–−-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function isValidStateTag(tag) {
  return /^\[\[[\s\S]+\]\]$/.test(String(tag ?? '').trim())
}

// 长回复可能在末尾缺少逗号或括号。按 tag、evidence 顺序逐个恢复完整对象。
function salvageProposalObjects(raw) {
  const source = String(raw ?? '')
  const out = []
  const re = /\{\s*"tag"\s*:\s*("(?:\\.|[^"\\])*")\s*,\s*"evidence"\s*:\s*("(?:\\.|[^"\\])*")\s*\}/g
  let match
  while ((match = re.exec(source)) !== null) {
    try {
      const tag = JSON.parse(match[1])
      const evidence = JSON.parse(match[2])
      out.push({ tag, evidence })
    } catch {
      // 一个对象出错不能拖累其他事件。
    }
  }
  return out
}

function extractLooseTags(raw) {
  return [...String(raw ?? '').matchAll(/\[\[[\s\S]*?\]\]/g)]
    .map((match) => match[0].replace(/\s+/g, ' ').trim())
    .filter(isValidStateTag)
}

function validatePatchProposals(proposals, storyText, { structured = true, malformed = false, salvaged = false } = {}) {
  const haystack = normalizeEvidenceAnchor(storyText)
  const accepted = []
  let evidenceRejected = 0
  let hardRejected = 0
  let anchoredCount = 0

  const allowSemanticFallback = malformed || (proposals ?? []).length >= 4
  for (const proposal of proposals ?? []) {
    const tag = String(proposal?.tag ?? '').replace(/\s+/g, ' ').trim()
    const evidence = String(proposal?.evidence ?? '').trim()
    if (!isValidStateTag(tag)) {
      hardRejected += 1
      continue
    }
    const needle = normalizeEvidenceAnchor(evidence)
    const tokenCount = needle.split(/\s+/).filter(Boolean).length
    const anchored = needle.length >= 8 && tokenCount >= 2 && haystack.includes(needle)
    if (anchored) {
      anchoredCount += 1
      accepted.push({ tag, evidence, evidenceAnchored: true })
      continue
    }

    evidenceRejected += 1
    // 小批次严格检查引文。四条以上或回复遭截断时允许后续语义校验复核未准确定位的引文。
    if (allowSemanticFallback) accepted.push({ tag, evidence, evidenceAnchored: false })
  }

  return {
    tagsText: accepted.length ? accepted.map((proposal) => proposal.tag).join('\n') : null,
    proposals: accepted,
    structured,
    malformed,
    salvaged,
    proposedCount: (proposals ?? []).length,
    evidenceRejected,
    evidenceAnchoredCount: anchoredCount,
    evidenceFallbackCount: Math.max(0, accepted.length - anchoredCount),
    hardRejected,
  }
}

export function parseStatePatchResponse(reply, storyText = '') {
  const text = (reply ?? '').trim()
  if (!text || text === 'KHONG_CO') {
    return {
      tagsText: null, proposals: [], structured: false, proposedCount: 0,
      evidenceRejected: 0, evidenceAnchoredCount: 0, evidenceFallbackCount: 0, hardRejected: 0,
    }
  }

  const open = text.match(/<STATE_PATCH>\s*/i)
  if (open) {
    const bodyStart = (open.index ?? 0) + open[0].length
    const tail = text.slice(bodyStart)
    const closeAt = tail.search(/\s*<\/STATE_PATCH>/i)
    const body = (closeAt >= 0 ? tail.slice(0, closeAt) : tail).trim()
    try {
      const payload = JSON.parse(body)
      const proposals = Array.isArray(payload?.proposals) ? payload.proposals : []
      return validatePatchProposals(proposals, storyText, { structured: true })
    } catch (error) {
      const salvaged = salvageProposalObjects(body)
      if (salvaged.length) {
        console.warn(`[state-api] STATE_PATCH 的 JSON 损坏，已恢复 ${salvaged.length} 条完整提议，原因如下。`, error.message)
        return validatePatchProposals(salvaged, storyText, { structured: true, malformed: true, salvaged: true })
      }

      // 保留 JSON 断点之前完整的标签，无引文时必须经过语义校验。
      const tags = extractLooseTags(body)
      console.warn(`[state-api] STATE_PATCH 的 JSON 损坏，已回退到 ${tags.length} 条完整标签，原因如下。`, error.message)
      return {
        tagsText: tags.length ? tags.join('\n') : null,
        proposals: tags.map((tag) => ({ tag, evidence: '', evidenceAnchored: false })),
        structured: true,
        malformed: true,
        salvaged: tags.length > 0,
        proposedCount: tags.length,
        evidenceRejected: tags.length,
        evidenceAnchoredCount: 0,
        evidenceFallbackCount: tags.length,
        hardRejected: 0,
      }
    }
  }

  // 兼容未遵循新格式的旧模型。完整标签均交给应用校验，不限制条数。
  const tagLines = extractLooseTags(text)
  return {
    tagsText: tagLines.length ? tagLines.join('\n') : null,
    proposals: tagLines.map((tag) => ({ tag, evidence: '', evidenceAnchored: false })),
    structured: false,
    proposedCount: tagLines.length,
    evidenceRejected: 0,
    evidenceAnchoredCount: 0,
    evidenceFallbackCount: tagLines.length,
    hardRejected: 0,
  }
}

/** 旧接口默认返回补充标签字符串。returnDetails=true 时同时返回证据定位元数据，供审核使用。
 * @param {{baseUrl,apiKey,model}} cfg
 * @param {{storyText: string, appliedTags: object, hasPokemon: boolean}} params */
export async function extractMissingStateTags(cfg, { storyText, appliedTags, hasPokemon, userText = '', contextNote = '', stateSnapshot = null, scanMode = 'extractor', focus = null, returnDetails = false }) {
  if (!storyText?.trim()) return null
  const applied = JSON.stringify(appliedTags)
  const user = [
    // 第 50 版起对照玩家输入辨认拼写错误。标签使用规范名，例如将 chamnder 识别为 Charmander。
    contextNote.trim() ? `${contextNote.trim()}\n` : '',
    stateSnapshot ? `补录前的状态（仅用来区分已有和新取得的财物或宝可梦，不可根据快照自行修改状态）：\n${JSON.stringify(stateSnapshot)}\n` : '',
    userText.trim() ? `玩家本回合输入（可能有拼写错误，请结合语境理解并使用规范名称）：\n${userText}\n` : '',
    `本回合正文：\n${storyText}`,
    '',
    `已执行标签（不可重复）： ${applied}`,
    `玩家 ${hasPokemon ? '已拥有宝可梦' : '尚未拥有宝可梦'}.`,
    '',
    '请输出遗漏的标签，若无则返回 KHONG_CO。',
  ].join('\n')

  const reply = await chatCompletion(cfg, [
    { role: 'system', content: buildSystem(scanMode, focus) },
    { role: 'user', content: user },
  ], { temperature: 0, maxTokens: 8192, debugLabel: `Legacy State ${scanMode}${focus?.id ? ` · ${focus.id}` : ''}`, debugRole: scanMode })

  const result = parseStatePatchResponse(reply, storyText)
  return returnDetails ? result : result.tagsText
}
