// 第 148 次更新。开场和常规回合共用的宝可梦归属校验。只依据正文判断，不修改界面或游戏状态。
import { normalizeMonTarget } from './ownedMonTarget.js'
import { proseSupportsPokemonAcquisition, proseSupportsSemanticPokemonAcquisition, countProvenPokemonAcquisitions } from './stateEvidence.js'

function rerollContextMentionsTarget(priorText, target) {
  const targetKey = normalizeMonTarget(target)
  const priorKey = normalizeMonTarget(priorText)
  return Boolean(targetKey && priorKey && priorKey.includes(targetKey))
}

export function gateSemanticOwnership(parsed, storyText, { reroll = false, priorText = '', playerName = '' } = {}) {
  if (!parsed) return parsed
  const kept = []
  const rejected = []
  const seenSemanticSpecies = new Map()
  for (const pk of parsed.pokemons ?? []) {
    const species = pk.species ?? pk.name
    const semantic = Boolean(pk?.semantic || pk?.canon)
    // 第 121 次更新。中文正文可能使用本地名称，而语义引擎会将目标统一为数据库英文名。用 details.storyName 保存原文称呼，既能核对剧情，又能拦截模型虚构的宝可梦。
    const storyName = pk?.details?.storyName ?? pk?.storyName ?? species
    const hasCanonAcquisition = semantic
      ? proseSupportsSemanticPokemonAcquisition(storyText, pk, { playerName })
      : (proseSupportsPokemonAcquisition(storyText, species)
        || (storyName !== species && proseSupportsPokemonAcquisition(storyText, storyName)))
    // 重新生成时只允许重现和上一分支直接相关的宝可梦。即使新正文写明“已获得”，也不能将凭空新增的物种写入存档。
    const rerollHasPriorAnchor = !reroll || rerollContextMentionsTarget(priorText, species)
    if (semantic && (!hasCanonAcquisition || !rerollHasPriorAnchor)) {
      rejected.push({ ...pk, _reason: !hasCanonAcquisition ? 'no-canon-acquisition' : 'reroll-no-prior-anchor' })
      continue
    }
    const speciesKey = normalizeMonTarget(species)
    // 多次语义扫描可能因等级或昵称略有差异而重复报告同一次获得事件。同一回复中每个物种只保留一次，其他回合仍可获得同种个体。
    const maxInProse = semantic ? countProvenPokemonAcquisitions(storyText, pk, { playerName }) : Infinity
    const seenCount = seenSemanticSpecies.get(speciesKey) ?? 0
    if (semantic && speciesKey && seenCount >= maxInProse) {
      rejected.push({ ...pk, _reason: 'same-pass-duplicate' })
      continue
    }
    if (semantic && speciesKey) seenSemanticSpecies.set(speciesKey, seenCount + 1)
    kept.push(pk)
  }
  return {
    ...parsed,
    pokemons: kept,
    _rejectedPokemonAcquisitions: [
      ...(parsed._rejectedPokemonAcquisitions ?? []),
      ...rejected,
    ],
  }
}

