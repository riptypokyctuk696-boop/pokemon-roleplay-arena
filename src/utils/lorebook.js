// 按 SillyTavern 的世界信息规则扫描最近几条消息和玩家本次输入。命中任一关键词即把条目内容加入系统提示词。此处只做不区分大小写的子串匹配，暂不支持多词逻辑、常驻条目、递归扫描、优先级和词元预算。

/**
 * @param {Array<{keys: string[], content: string}>} entries
 * @param {string} scanText
 * @returns {string[]} 已触发条目的内容
 */
export function getActiveLoreEntries(entries, scanText) {
  if (!entries?.length || !scanText) return []
  const haystack = scanText.toLowerCase()
  return entries
    .filter((entry) => entry.keys.some((k) => k && haystack.includes(k.toLowerCase())))
    .map((entry) => entry.content)
}

/** 把最近 N 条 {role, content} 消息拼成一个字符串，供关键词扫描使用。 */
export function buildScanText(messages, extra = '', windowSize = 6) {
  const recent = messages.slice(-windowSize).map((m) => m.content).join('\n')
  return `${recent}\n${extra}`
}
