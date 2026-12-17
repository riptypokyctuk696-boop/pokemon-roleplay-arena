import React from 'react'

// 写实模式下，身体分为六个部位，按各自 0–100 的伤势着色。
// 0–19 浅灰，健康或轻微擦伤
// 20–39 黄色，轻伤
// 40–59 橙色，中伤
// 60–84 红色，重伤
// 85–99 深红，危重
// 100 黑色，部位缺失或完全失去功能
export function bodyPartColor(dmg) {
  if (dmg >= 100) return '#0d0d0f'
  if (dmg >= 85) return '#7a1414'
  if (dmg >= 60) return '#d94f4f'
  if (dmg >= 40) return '#d98032'
  if (dmg >= 20) return '#d4b106'
  return '#7d8590'
}

export function bodyPartLabel(dmg) {
  if (dmg >= 100) return '缺失'
  if (dmg >= 85) return '危重'
  if (dmg >= 60) return '重伤'
  if (dmg >= 40) return '中伤'
  if (dmg >= 20) return '轻伤'
  return '健康'
}

export const BODY_PARTS = [
  { key: 'head', label: '头部' },
  { key: 'torso', label: '躯干' },
  { key: 'leftArm', label: '左臂' },
  { key: 'rightArm', label: '右臂' },
  { key: 'leftLeg', label: '左腿' },
  { key: 'rightLeg', label: '右腿' },
]

// 图中角色面向屏幕，角色左侧在屏幕右侧。测试页可传入 onPartClick 响应点击。
export default function BodyFigure({ bodyStatus, size = 120, onPartClick }) {
  const c = (k) => bodyPartColor(bodyStatus[k] ?? 0)
  const t = (k) =>
    `${BODY_PARTS.find((p) => p.key === k)?.label}: ${bodyStatus[k] ?? 0}/100 (${bodyPartLabel(bodyStatus[k] ?? 0)})`
  const clickable = Boolean(onPartClick)
  const common = (k) => ({
    fill: c(k),
    stroke: 'var(--line)',
    strokeWidth: 1.5,
    style: { cursor: clickable ? 'pointer' : 'default', transition: 'fill .25s' },
    onClick: clickable ? () => onPartClick(k) : undefined,
  })

  return (
    <svg
      viewBox="0 0 100 150"
      width={size}
      height={size * 1.5}
      role="img"
      aria-label="身体部位生命状态"
    >
      {/* 头部 */}
      <circle cx="50" cy="16" r="12" {...common('head')}>
        <title>{t('head')}</title>
      </circle>
      {/* 躯干 */}
      <rect x="36" y="31" width="28" height="46" rx="7" {...common('torso')}>
        <title>{t('torso')}</title>
      </rect>
      {/* 角色右臂（屏幕左侧） */}
      <rect x="21" y="33" width="11" height="42" rx="5.5" {...common('rightArm')}>
        <title>{t('rightArm')}</title>
      </rect>
      {/* 角色左臂（屏幕右侧） */}
      <rect x="68" y="33" width="11" height="42" rx="5.5" {...common('leftArm')}>
        <title>{t('leftArm')}</title>
      </rect>
      {/* 角色右腿（屏幕左侧） */}
      <rect x="37" y="80" width="11" height="52" rx="5.5" {...common('rightLeg')}>
        <title>{t('rightLeg')}</title>
      </rect>
      {/* 角色左腿（屏幕右侧） */}
      <rect x="52" y="80" width="11" height="52" rx="5.5" {...common('leftLeg')}>
        <title>{t('leftLeg')}</title>
      </rect>
    </svg>
  )
}
