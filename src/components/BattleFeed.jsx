import React, { useLayoutEffect, useRef } from 'react'

export default function BattleFeed({ lines }) {
  const box = useRef(null)
  const following = useRef(true)
  useLayoutEffect(() => {
    const el = box.current
    if (following.current) el.scrollTop = el.scrollHeight
  }, [lines])
  return (
    <div className="tv-feed" role="log" tabIndex={0} ref={box}
      onScroll={({ currentTarget: el }) => {
        following.current = el.scrollHeight - el.clientHeight - el.scrollTop < 16
      }}>
      {lines.map((line, i) => <div key={i}>{line}</div>)}
    </div>
  )
}
