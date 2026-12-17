import React from 'react'

// 按体力槽数均分 maxHp，各槽共同表示总 HP。首领总 HP 归零即战败，单个槽没有独立护盾或无敌期。
export default function HealthBar({ hp, maxHp, bars = 1 }) {
  const safeHp = Math.max(0, hp)
  const segSize = maxHp / bars

  const segments = Array.from({ length: bars }, (_, i) => {
    const segStart = i * segSize
    const filled = Math.max(0, Math.min(segSize, safeHp - segStart))
    return (filled / segSize) * 100
  })

  return (
    <div className="tv-hp">
      <div style={{ display: 'flex', gap: bars > 1 ? 3 : 0 }}>
        {segments.map((pct, i) => {
          const color = pct > 50 ? 'var(--mint)' : pct > 20 ? 'var(--amber)' : 'var(--coral)'
          return (
            <div
              key={i}
              style={{
                flex: 1,
                height: 10,
                borderRadius: 999,
                background: 'var(--bg-deep)',
                border: '1px solid var(--line)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${pct}%`,
                  height: '100%',
                  background: color,
                  transition: 'width 0.3s ease, background 0.3s ease',
                }}
              />
            </div>
          )
        })}
      </div>
      <div
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: 11,
          color: 'var(--text-mid)',
          marginTop: 4,
          textAlign: 'right',
        }}
      >
        {Math.round(safeHp)} / {maxHp}
        {bars > 1 && <span style={{ color: 'var(--amber)' }}> · 首领 ({bars} 条体力槽)</span>}
      </div>
    </div>
  )
}
