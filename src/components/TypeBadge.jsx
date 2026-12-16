import React from 'react'
import { TYPE_COLORS, TYPE_LABELS } from '../data/pokemonTypes.js'

export default function TypeBadge({ type }) {
  const color = TYPE_COLORS[type] ?? '#888'
  return (
    <span className="type-badge" style={{ background: color }}>
      {TYPE_LABELS[type] ?? type}
    </span>
  )
}
