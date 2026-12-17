// 旧存档、时间解析器、天气分组和场景音乐仍共用这些键。只在生成说明或显示日期时转换。
const labels = new Map([
  ['sáng', '早晨'], ['trưa', '中午'], ['chiều', '下午'], ['tối', '晚上'], ['đêm', '夜晚'],
  ['xuân', '春季'], ['hạ', '夏季'], ['thu', '秋季'], ['đông', '冬季'],
])

export function calendarLabel(value) {
  return labels.get(String(value ?? '').trim().toLowerCase()) ?? value
}
