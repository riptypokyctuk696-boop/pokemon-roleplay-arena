// 正文进化协议（第 76 次更新）。从 RoleplayChat 抽出纯函数，便于回归测试。模型漏写 [[EVOLVE]] 或误用 [[POKEMON]] 时，须由图鉴确认直接进化关系且正文已明确发生进化，才允许推断。

import { isSameMon, isDirectEvolution } from '../data/pokemonSpecies.js'
import { normalizeMonTarget } from './ownedMonTarget.js'

function normalizeStoryPhrase(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** 判断正文是否明确写出了已经发生的进化。 */
export function storyClaimsEvolution(text, fromName, toName) {
  const hay = normalizeStoryPhrase(text)
  const from = normalizeStoryPhrase(fromName)
  const to = normalizeStoryPhrase(toName)
  if (!hay || !to) return false
  const targetAt = hay.lastIndexOf(to)
  if (targetAt < 0) return false
  const evoWords = [
    'tien hoa thanh', 'da tien hoa thanh', 'has evolved into', 'evolved into',
    'bien doi thanh',
  ]
  let evoAt = -1
  for (const word of evoWords) evoAt = Math.max(evoAt, hay.lastIndexOf(word, targetAt))
  if (evoAt < 0 || targetAt - evoAt > 180) return false
  // “可能、将要、即将进化”都只是未来的可能性。只接受已发生或正在发生的肯定表述。
  const beforeEvolution = hay.slice(Math.max(0, evoAt - 55), evoAt)
  if (/(?:co the|co kha nang|se|sap|chua|du kien|mong muon)\s*$/.test(beforeEvolution)) return false
  if (!from) return true
  const fromAt = hay.lastIndexOf(from, evoAt)
  return fromAt >= 0 && evoAt - fromAt <= 260
}

/** 按显示名称或物种标识符查询图鉴。 */
export function findEvolutionSpeciesEntry(pokedexSpecies, value) {
  const wanted = normalizeMonTarget(value)
  return (pokedexSpecies ?? []).find((entry) =>
    [entry.name, entry.species].map(normalizeMonTarget).includes(wanted),
  ) ?? null
}

/** 模型漏写 EVOLVE 时，若正文明确写出 A 进化为 B 且 B 是所持个体的直接进化形态，则由应用补全进化。 */
export function inferEvolutionDirectives(parsed, storyText, pokedexSpecies, activeMon, party) {
  if (!storyText || (parsed?.evolutions ?? []).length > 0) return parsed
  const owned = []
  for (const mon of [activeMon, ...(party ?? [])]) {
    if (mon && !owned.some((x) => isSameMon(x, mon))) owned.push(mon)
  }

  for (const mon of owned) {
    const fromEntry = findEvolutionSpeciesEntry(pokedexSpecies, mon.species ?? mon.name)
    if (!fromEntry) continue
    for (const toEntry of pokedexSpecies ?? []) {
      if (!isDirectEvolution(fromEntry, toEntry)) continue
      if (!storyClaimsEvolution(storyText, mon.name ?? fromEntry.name, toEntry.name)) continue
      return {
        ...parsed,
        evolutions: [
          ...(parsed.evolutions ?? []),
          { from: mon.name ?? fromEntry.name, to: toEntry.name, inferred: true },
        ],
      }
    }
  }
  return parsed
}
