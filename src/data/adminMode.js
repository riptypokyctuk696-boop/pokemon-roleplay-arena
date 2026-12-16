// 管理入口仅在当前浏览器会话中存在。
// 公开按钮、网址参数和设置项均无法开启。
export const ADMIN_SHORTCUT_LABEL = 'Ctrl + Alt + Shift + T'

export function isAdminShortcut(event) {
  return Boolean(
    event
    && event.ctrlKey
    && event.altKey
    && event.shiftKey
    && String(event.key ?? '').toLowerCase() === 't',
  )
}

/** 逐字符比对验证码，避免误接受数字或缩写形式。 */
export function verifyAdminCode(value) {
  const expected = ['07', '09', '07'].join('')
  const actual = String(value ?? '')
  if (actual.length !== expected.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i)
  return diff === 0
}

