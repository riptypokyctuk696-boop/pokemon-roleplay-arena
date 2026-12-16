import { chatCompletion } from './aiClient.js'
import { isCanonicalMegaStoneId, isCanonicalZCrystalId } from '../data/pokemonHeldItems.js'

const CATEGORY_SET = new Set(['ball','heal','status','human','misc','special','food','pokefood','daily','held','accessory'])

function cleanText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function parseMeta(raw) {
  const text = String(raw ?? '')
  const block = text.match(/<ITEM_META>\s*([\s\S]*?)(?:<\/ITEM_META>|$)/i)?.[1]
    ?? text.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]
    ?? text
  let obj = null
  try { obj = JSON.parse(block.trim()) } catch { /* below */ }
  if (!obj || typeof obj !== 'object') {
    const match = block.match(/\{[\s\S]*\}/)
    if (match) {
      try { obj = JSON.parse(match[0]) } catch { /* ignore */ }
    }
  }
  if (!obj || typeof obj !== 'object') throw new Error('物品描述接口返回的元数据无效。')
  const description = cleanText(obj.description ?? obj.desc)
  if (!description) throw new Error('物品描述接口未返回说明。')
  const categoryRaw = cleanText(obj.category).toLowerCase()
  return {
    description: description.slice(0, 280),
    category: CATEGORY_SET.has(categoryRaw) ? categoryRaw : null,
  }
}

export function safePendingItemDescription(name) {
  const label = cleanText(name) || '物品'
  return `${label} 已在正文中出现，正在根据上下文补全说明…`
}

export function itemDescriptionNeedsEnrichment(item) {
  if (!item || !item.name) return false
  if (item.descriptionSource === 'ai-canon-v1' && item.descriptionStatus === 'ready') return false
  if (item.custom || item.descriptionStatus === 'pending' || item.descriptionStatus === 'needs-enrichment') return true
  // 修复旧存档中因 -ite 或 -z 后缀而误用超级石或 Z 纯晶说明的物品。
  const desc = cleanText(item.desc)
  const fakeMega = Boolean(item.megaStone) && !isCanonicalMegaStoneId(item.id ?? item.name)
  const fakeZ = Boolean(item.zCrystal || item.zType) && !isCanonicalZCrystalId(item.id ?? item.name)
  if (fakeMega || fakeZ || (/mega stone|z-crystal/i.test(desc) && !isCanonicalMegaStoneId(item.id ?? item.name) && !isCanonicalZCrystalId(item.id ?? item.name))) return true
  return false
}

export async function enrichItemDescription(config, {
  item,
  canonContext = '',
  categoryHint = '',
} = {}) {
  if (!config?.baseUrl || !config?.model) throw new Error('未配置生成物品说明的 API 或模型。')
  const name = cleanText(item?.name)
  if (!name) throw new Error('物品缺少名称。')
  const system = `你负责宝可梦角色扮演游戏的物品元数据。请根据提供的名称和已确认的剧情上下文，为一件物品撰写准确的简体中文说明。

必须遵守以下规则。
1. 不得套用其他物品的描述。不能仅因后缀相似就认定为超级石、Z 纯晶、钥匙或药品。
2. 只描述名称或剧情支持的功能和机制。数值不明时不得编造 HP、PP、努力值、属性、适用物种或对战机制。
3. 对于原创物品，用一两句自然的文字说明它是什么，以及它在故事中的用途。
4. 不补写设定，不改物品名称。
5. category 选最接近的一项，取值为 ball, heal, status, human, misc, special, food, pokefood, daily, held, accessory。对战携带栏以外的宝可梦饰品用 accessory，不能把叶之石或其他进化材料制成的饰品归入 held。无法判断时用 misc。
6. 只在 <ITEM_META> 中返回合法 JSON，不加 Markdown 或解释。

示例
<ITEM_META>{"description":"友好商店出售的高级宝可梦食品，可作为宝可梦的营养口粮。","category":"pokefood"}</ITEM_META>`
  const itemState = item?.customAttributes && typeof item.customAttributes === 'object' ? JSON.stringify(item.customAttributes, null, 2) : '（没有自定义属性）'
  const user = `物品名称： ${name}\n当前建议分类：${cleanText(categoryHint || item?.category || 'misc')}\n\n正文已确认的物品状态：\n${itemState.slice(0, 1800)}\n\n相关剧情上下文：\n${cleanText(canonContext).slice(0, 2400) || '（完整正文已不可用。仅根据名称和物品状态谨慎描述，不编造机制。）'}`
  const raw = await chatCompletion(config, [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ], { temperature: 0.15, maxTokens: 500, debugLabel: `Item Description · ${name}`, debugRole: 'item-description' })
  return parseMeta(raw)
}

export function applyEnrichedItemMetadata(item, meta = {}) {
  if (!item) return item
  const next = {
    ...item,
    desc: cleanText(meta.description) || item.desc,
    category: CATEGORY_SET.has(String(meta.category ?? '').toLowerCase()) ? String(meta.category).toLowerCase() : (item.category || 'misc'),
    descriptionStatus: 'ready',
    descriptionSource: 'ai-canon-v1',
  }
  const fakeMega = Boolean(next.megaStone) && !isCanonicalMegaStoneId(next.id ?? next.name)
  const fakeZ = Boolean(next.zCrystal || next.zType) && !isCanonicalZCrystalId(next.id ?? next.name)
  if (fakeMega || fakeZ) {
    next.custom = true
    delete next.megaStone
    delete next.zCrystal
    delete next.zType
    delete next.ignoreKlutz
    if (next.category !== 'held') delete next.holdable
  }
  // 旧版可能把后缀为 -ite 的物品放错口袋。更新分类时，只有确认为 held 才保留可携带属性。
  if (next.category !== 'held' && next.custom) delete next.holdable
  if (next.category === 'accessory') { next.wearable = true; next.pokemonAccessory = true; delete next.holdable }
  return next
}

export function prepareItemForDescriptionEnrichment(item) {
  if (!item) return item
  const next = { ...item }
  const fakeMega = Boolean(next.megaStone) && !isCanonicalMegaStoneId(next.id ?? next.name)
  const fakeZ = Boolean(next.zCrystal || next.zType) && !isCanonicalZCrystalId(next.id ?? next.name)
  if (fakeMega || fakeZ) {
    next.custom = true
    next.category = next.category === 'held' ? 'misc' : (next.category || 'misc')
    delete next.megaStone
    delete next.zCrystal
    delete next.zType
    delete next.ignoreKlutz
    delete next.holdable
  }
  if (itemDescriptionNeedsEnrichment(next)) {
    // 已补全描述的物品收到 item_patch 后重新排队，等待期间沿用原描述以避免闪烁，新物品或错误元数据则显示等待提示。
    if (next.descriptionSource !== 'ai-canon-v1' || !cleanText(next.desc) || /mega stone|z-crystal/i.test(cleanText(next.desc))) {
      next.desc = safePendingItemDescription(next.name)
    }
    next.descriptionStatus = 'pending'
    next.descriptionSource = 'pending'
  }
  return next
}
