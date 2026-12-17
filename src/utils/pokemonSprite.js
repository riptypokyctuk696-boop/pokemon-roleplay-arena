// 统一解析宝可梦精灵图（第 103 次更新）。先尝试所有异色图源，再回退到普通配色，避免因某个性别的异色图缺失而误用普通图。

function sanitizeSpriteSlug(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9-]/g, '')
}

export function buildSpriteCandidates(mon, side = 'enemy') {
  const slug = sanitizeSpriteSlug(mon?.spriteId ?? mon?.species)
  if (!slug) return []

  const slugs = mon?.gender === 'female' && !slug.endsWith('-f') ? [`${slug}-f`, slug] : [slug]
  const urls = []

  const pushSet = (candidate, shiny) => {
    if (shiny) {
      const animatedDir = side === 'player' ? 'ani-back-shiny' : 'ani-shiny'
      urls.push(`https://play.pokemonshowdown.com/sprites/${animatedDir}/${candidate}.gif`)
      urls.push(`https://play.pokemonshowdown.com/sprites/home-shiny/${candidate}.png`)
      urls.push(`https://play.pokemonshowdown.com/sprites/dex-shiny/${candidate}.png`)
      return
    }

    const animatedDir = side === 'player' ? 'ani-back' : 'ani'
    urls.push(`https://play.pokemonshowdown.com/sprites/${animatedDir}/${candidate}.gif`)
    urls.push(`https://play.pokemonshowdown.com/sprites/home/${candidate}.png`)
    urls.push(`https://play.pokemonshowdown.com/sprites/dex/${candidate}.png`)
  }

  if (mon?.shiny) {
    for (const candidate of slugs) pushSet(candidate, true)
  }
  for (const candidate of slugs) pushSet(candidate, false)

  return [...new Set(urls)]
}

export function primarySpriteUrl(mon, side = 'enemy') {
  return buildSpriteCandidates(mon, side)[0] ?? null
}
