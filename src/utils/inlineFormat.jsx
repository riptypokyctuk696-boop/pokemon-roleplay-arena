import React from 'react'

// 显示预设的行内格式（第 63 次更新）。有些预设用 HTML 颜色和斜体区分内心独白，直接显示纯文本会露出标签。模型生成的内容可能包含恶意代码，避免使用 dangerouslySetInnerHTML。仅解析安全标签和少量样式，陌生标签只去外壳，保留文字。颜色限三位或六位十六进制值及字母色名，拒绝 url() 和 expression()。
const SAFE_COLOR = /^(#[0-9a-f]{3,8}|[a-z]+)$/i

function parseStyleAttr(styleStr) {
  const out = {}
  if (!styleStr) return out
  for (const decl of styleStr.split(';')) {
    const [rawProp, ...rest] = decl.split(':')
    if (!rawProp || !rest.length) continue
    const prop = rawProp.trim().toLowerCase()
    const val = rest.join(':').trim()
    if (prop === 'color' && SAFE_COLOR.test(val)) out.color = val
    else if (prop === 'font-style' && /^(italic|normal|oblique)$/i.test(val)) out.fontStyle = val
    else if (prop === 'font-weight' && /^(bold|bolder|normal|[1-9]00)$/i.test(val)) out.fontWeight = val
    else if (prop === 'text-decoration' && /^(underline|line-through|none)$/i.test(val)) out.textDecoration = val
  }
  return out
}

// 匹配 span、i、em、b、strong、u 和 br 标签。
const INLINE_RE = /<(span)(\s[^>]*)?>([\s\S]*?)<\/span>|<(i|em|b|strong|u)>([\s\S]*?)<\/\4>|<br\s*\/?>/gi

/** 把含行内标签的字符串转换为安全的 React 节点数组，可直接用于 JSX。 */
export function renderInlineFormatting(text) {
  if (!text || !/[<]/.test(text)) return text
  const nodes = []
  let last = 0
  let m
  INLINE_RE.lastIndex = 0
  let key = 0
  while ((m = INLINE_RE.exec(text)) !== null) {
    if (m.index > last) nodes.push(text.slice(last, m.index))
    if (m[0].toLowerCase().startsWith('<br')) {
      nodes.push(<br key={`b${key++}`} />)
    } else if (m[1]) {
      // 解析 span 标签中的样式。
      const styleMatch = /style\s*=\s*"([^"]*)"|style\s*=\s*'([^']*)'/i.exec(m[2] ?? '')
      const style = parseStyleAttr(styleMatch ? (styleMatch[1] ?? styleMatch[2]) : '')
      nodes.push(
        <span key={`s${key++}`} style={style}>
          {renderInlineFormatting(m[3])}
        </span>,
      )
    } else if (m[4]) {
      const tag = m[4].toLowerCase()
      const style =
        tag === 'i' || tag === 'em' ? { fontStyle: 'italic' }
          : tag === 'u' ? { textDecoration: 'underline' }
            : { fontWeight: 700 }
      nodes.push(
        <span key={`t${key++}`} style={style}>
          {renderInlineFormatting(m[5])}
        </span>,
      )
    }
    last = m.index + m[0].length
  }
  if (last < text.length) nodes.push(text.slice(last))
  return nodes.length ? nodes : text
}

/** 去除行内标签，供摘要和记忆等需要纯文本的功能使用。 */
export function stripInlineTags(text) {
  if (!text) return text
  return text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:span|i|em|b|strong|u)(?:\s[^>]*)?>/gi, '')
}
