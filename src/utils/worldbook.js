// 世界书（SillyTavern 世界信息，第 146 次更新）。支持同时使用多本独立世界书。保留原有条目格式，每回合扫描所有启用的世界书。旧版 {name, entries} 数据自动转换为 {books} 集合。

function normalizeEntry(e, i) {
  return {
    uid: e?.uid ?? i,
    keys: Array.isArray(e?.keys) ? e.keys.filter(Boolean) : (Array.isArray(e?.key) ? e.key.filter(Boolean) : []),
    keysecondary: Array.isArray(e?.keysecondary) ? e.keysecondary.filter(Boolean) : [],
    content: e?.content ?? '',
    constant: Boolean(e?.constant),
    disable: Boolean(e?.disable),
    selective: Boolean(e?.selective),
    selectiveLogic: e?.selectiveLogic ?? 0,
    order: typeof e?.order === 'number' ? e.order : 100,
    comment: e?.comment ?? '',
    caseSensitive: Boolean(e?.caseSensitive),
    matchWholeWords: e?.matchWholeWords !== false,
  }
}

/** 将单本世界书 JSON 转换为应用采用的格式。 */
export function parseWorldbook(json) {
  const rawEntries = json?.entries
  if (!rawEntries) return { name: json?.name ?? '世界书', entries: [] }
  const list = Array.isArray(rawEntries) ? rawEntries : Object.values(rawEntries)
  const entries = list.map(normalizeEntry).filter((e) => String(e.content ?? '').trim())
  return { name: json?.name ?? '世界书', entries }
}

function fallbackBookId(book, index) {
  const name = String(book?.name ?? 'worldbook').trim().toLowerCase().replace(/[^a-z0-9\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '')
  return `wb-${index}-${name || 'worldbook'}`
}

/** 将新旧世界书状态统一为集合格式。旧版使用 {name, entries}，新版使用 {books:[{id,name,entries,disabled,sourceFileName}]}。 */
export function normalizeWorldbookCollection(value) {
  let rawBooks = []
  if (Array.isArray(value)) rawBooks = value
  else if (Array.isArray(value?.books)) rawBooks = value.books
  else if (value?.entries) rawBooks = [value]

  const books = rawBooks.map((book, index) => {
    const parsed = parseWorldbook(book)
    return {
      id: String(book?.id ?? fallbackBookId(book, index)),
      name: parsed.name || `世界书 ${index + 1}`,
      sourceFileName: String(book?.sourceFileName ?? ''),
      disabled: Boolean(book?.disabled),
      entries: parsed.entries,
    }
  }).filter((book) => book.entries.length > 0)

  return { books }
}

/** 返回规范化后的世界书列表。 */
export function getWorldbookBooks(value) {
  return normalizeWorldbookCollection(value).books
}

function keyHit(text, key, caseSensitive, wholeWord) {
  const hay = caseSensitive ? text : text.toLowerCase()
  const needle = caseSensitive ? key : key.toLowerCase()
  if (!needle) return false
  if (wholeWord) {
    // 按完整单词匹配，边界为非字母或数字字符，支持 Unicode。
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    try {
      return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}([^\\p{L}\\p{N}]|$)`, caseSensitive ? 'u' : 'iu').test(hay)
    } catch {
      return hay.includes(needle)
    }
  }
  return hay.includes(needle)
}

function secondaryOk(text, entry) {
  if (!entry.selective || !entry.keysecondary.length) return true
  const hits = entry.keysecondary.map((k) => keyHit(text, k, entry.caseSensitive, entry.matchWholeWords))
  const anyHit = hits.some(Boolean)
  const allHit = hits.every(Boolean)
  switch (entry.selectiveLogic) {
    case 1: return !allHit // 至少一个未匹配（NOT ALL）
    case 2: return !anyHit // 全部未匹配（NOT ANY）
    case 3: return allHit  // 全部匹配（AND ALL）
    default: return anyHit // 0 表示至少一个匹配（AND ANY）
  }
}

function activeEntries(entries, scanText) {
  const text = scanText ?? ''
  return (entries ?? []).filter((e) => {
    if (e.disable) return false
    if (e.constant) return true
    const primaryHit = e.keys.some((k) => keyHit(text, k, e.caseSensitive, e.matchWholeWords))
    return primaryHit && secondaryOk(text, e)
  })
}

/** 兼容旧版接口，从条目数组返回已激活的内容。 */
export function getActiveWorldbook(entries, scanText, budgetChars = 2000000) {
  if (!entries?.length) return []
  const active = activeEntries(entries, scanText)
  const constants = active.filter((e) => e.constant).sort((a, b) => b.order - a.order)
  const matched = active.filter((e) => !e.constant).sort((a, b) => b.order - a.order)
  const out = constants.map((e) => e.content)
  let used = 0
  for (const e of matched) {
    if (used + e.content.length > budgetChars) continue
    out.push(e.content)
    used += e.content.length
  }
  return out
}

/** 第 146 次更新。扫描所有已启用的世界书。常驻条目始终保留，关键词命中的条目按 order 合并。前缀标明来源书名，设定正文保持原样。 */
export function getActiveWorldbookCollection(value, scanText, budgetChars = 2000000) {
  const books = getWorldbookBooks(value).filter((book) => !book.disabled)
  if (!books.length) return []

  const constants = []
  const matched = []
  for (const book of books) {
    for (const entry of activeEntries(book.entries, scanText)) {
      const record = { bookName: book.name || '世界书', entry }
      if (entry.constant) constants.push(record)
      else matched.push(record)
    }
  }
  constants.sort((a, b) => b.entry.order - a.entry.order)
  matched.sort((a, b) => b.entry.order - a.entry.order)

  const format = ({ bookName, entry }) => `[世界书：${bookName}]\n${entry.content}`
  const out = constants.map(format)
  let used = 0
  for (const record of matched) {
    const block = format(record)
    if (used + block.length > budgetChars) continue
    out.push(block)
    used += block.length
  }
  return out
}
