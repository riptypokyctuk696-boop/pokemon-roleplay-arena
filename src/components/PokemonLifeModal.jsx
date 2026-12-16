import React, { useMemo, useState } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { awardContest, campWithPokemon, careForEgg, CONTEST_CATEGORIES, contestScore, createEgg, rollPokemonLifeTraits } from '../data/pokemonLife.js'
import { buildMonSmart, normalizeAcquiredMon, recomputeMonStats } from '../data/pokemonSpecies.js'
import { genderLabel, genderSymbol } from '../data/pokemonGender.js'

const rankName = (rank) => ({ Master: '大师级', Hyper: '高级', Great: '超级', Normal: '普通级' })[rank] ?? rank
const sameMon = (a, b) => Boolean(a && b && (a.uid === b.uid || a.pokemonId === b.pokemonId))

export default function PokemonLifeModal({ onClose }) {
  const { party, setParty, pcBox, setPcBox, playerMon, setPlayerMon, pokemonLife, setPokemonLife, trainerId, storyDate, pokedexSpecies, movesDb, adjustHunger } = useGame()
  const owned = useMemo(() => [...party, ...pcBox, playerMon].filter(Boolean).filter((mon, index, all) => all.findIndex((x) => sameMon(x, mon)) === index), [party, pcBox, playerMon])
  const [tab, setTab] = useState('camp')
  const [firstId, setFirstId] = useState(owned[0]?.uid ?? '')
  const [secondId, setSecondId] = useState(owned[1]?.uid ?? '')
  const [selectedId, setSelectedId] = useState(owned[0]?.uid ?? '')
  const [category, setCategory] = useState('cool')
  const [notice, setNotice] = useState('')

  function updateOwned(target, transform) {
    setParty((cur) => cur.map((mon) => sameMon(mon, target) ? transform(mon) : mon))
    setPcBox((cur) => cur.map((mon) => sameMon(mon, target) ? transform(mon) : mon))
    setPlayerMon((cur) => sameMon(cur, target) ? transform(cur) : cur)
  }

  function camp() {
    const mon = owned.find((item) => item.uid === selectedId)
    if (!mon) return setNotice('请选择一只宝可梦。')
    const campedToday = pokemonLife.campLog.some((entry) => entry.pokemonId === mon.pokemonId
      && entry.date?.day === storyDate.day && entry.date?.month === storyDate.month && entry.date?.year === storyDate.year)
    if (campedToday) return setNotice(`${mon.name} 今天已获得露营奖励，请等到剧情进入下一天。`)
    updateOwned(mon, (current) => campWithPokemon(current, storyDate))
    adjustHunger({ player: 12, mon: 18 })
    setPokemonLife((cur) => ({ ...cur, campLog: [...cur.campLog, { pokemonId: mon.pokemonId, date: storyDate }].slice(-40) }))
    setNotice(`${mon.name} 亲密度 +3。大家都吃饱并休息好了。`)
  }

  function breed() {
    try {
      const first = owned.find((item) => item.uid === firstId)
      const second = owned.find((item) => item.uid === secondId)
      const pair = [first?.uid, second?.uid].sort().join('|')
      const pendingPair = pokemonLife.eggs.some((item) => [...(item.parentIds ?? [])].sort().join('|') === pair)
      if (pendingPair) throw new Error('这对宝可梦已有一颗蛋正在孵化，请先照料并孵化这颗蛋。')
      const egg = createEgg(first, second, trainerId, storyDate)
      setPokemonLife((cur) => ({ ...cur, eggs: [...cur.eggs, egg] }))
      setNotice(`已获得蛋 ${egg.eggCode}。再照料 ${egg.neededCare} 次即可孵化。`)
    } catch (error) { setNotice(error.message) }
  }

  function care(egg) {
    try {
      // 提前计算结果，以便在这里捕获“今天已经照料过”的错误，避免在 React 状态更新回调中延迟抛错。
      const caredEgg = careForEgg(egg, storyDate)
      setPokemonLife((cur) => ({ ...cur, eggs: cur.eggs.map((item) => item.id === egg.id ? caredEgg : item) }))
      setNotice('已照料这颗蛋，孵化进度增加 1。')
    } catch (error) { setNotice(error.message) }
  }

  function hatch(egg) {
    const entry = pokedexSpecies.find((item) => String(item.species).toLowerCase() === String(egg.species).toLowerCase() || item.name.toLowerCase() === String(egg.speciesName).toLowerCase())
    if (!entry) return setNotice('找不到对应的种类数据，无法孵化。')
    let mon = rollPokemonLifeTraits(normalizeAcquiredMon(buildMonSmart(entry, 1, movesDb)), trainerId, entry)
    mon = recomputeMonStats({
      ...mon,
      nature: egg.inheritedNature ?? mon.nature,
      ivs: { ...mon.ivs, ...(egg.inheritedIvs ?? {}) },
    })
    if (party.length < 6) {
      setParty((cur) => [...cur, mon])
      setPlayerMon((cur) => cur ?? mon)
    } else setPcBox((cur) => [...cur, mon])
    setPokemonLife((cur) => ({ ...cur, eggs: cur.eggs.filter((item) => item.id !== egg.id) }))
    setNotice(`${mon.name} 已孵化 · 编号 ${mon.pokemonId}${party.length >= 6 ? ' · 已存入 PC' : ''}.`)
  }

  function contest() {
    const mon = owned.find((item) => item.uid === selectedId)
    if (!mon) return setNotice('请选择一只宝可梦。')
    const alreadyEntered = pokemonLife.contestRecords.some((record) => record.pokemonId === mon.pokemonId
      && record.category === category && record.date?.day === storyDate.day
      && record.date?.month === storyDate.month && record.date?.year === storyDate.year)
    if (alreadyEntered) return setNotice(`${mon.name} 今天已参加过这个项目。`)
    const score = contestScore(mon, category)
    const rank = score >= 100 ? 'Master' : score >= 80 ? 'Hyper' : score >= 60 ? 'Great' : 'Normal'
    if (score >= 60) updateOwned(mon, (current) => awardContest(current, category, rank))
    setPokemonLife((cur) => ({ ...cur, contestRecords: [...cur.contestRecords, { id: `${Date.now()}`, pokemonId: mon.pokemonId, category, score, rank, date: storyDate }].slice(-100) }))
    setNotice(`${mon.name} 获得 ${score} 分 · 级别 ${rankName(rank)}${score >= 60 ? ' · 获得奖章' : ''}.`)
  }

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 97, padding: 16, display: 'grid', placeItems: 'center', background: 'rgba(2,7,11,.82)', backdropFilter: 'blur(8px)' }}>
      <div onClick={(event) => event.stopPropagation()} className="panel" style={{ width: 'min(820px,97vw)', maxHeight: '92vh', overflow: 'hidden', padding: 0, borderRadius: 16 }}>
        <div style={{ padding: 16, borderBottom: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between' }}><div><div style={{ color: 'var(--mint)', fontSize: 10, fontWeight: 800 }}>宝可梦生活</div><div className="page-title" style={{ margin: 0 }}>野餐 · 蛋 · 华丽大赛</div></div><button className="btn" onClick={onClose}>✕ 关闭</button></div>
        <div style={{ padding: 10, display: 'flex', gap: 6, borderBottom: '1px solid var(--line)' }}>{[['camp', '露营'], ['eggs', '蛋'], ['contest', '华丽大赛'], ['collection', '异色 / 奖章 / 证章']].map(([key, label]) => <button className="btn" key={key} onClick={() => setTab(key)} style={{ color: tab === key ? 'var(--mint)' : undefined }}>{label}</button>)}</div>
        <div style={{ padding: 16, overflowY: 'auto', maxHeight: 'calc(92vh - 150px)', color: 'var(--text-mid)', fontSize: 12 }}>
          {notice && <div style={{ marginBottom: 12, padding: 10, border: '1px solid var(--mint)', borderRadius: 9, color: 'var(--mint)' }}>{notice}</div>}
          {tab === 'camp' && <Section title="野餐 / 露营"><MonSelect owned={owned} value={selectedId} onChange={setSelectedId} /><button className="btn" onClick={camp} style={{ marginTop: 10 }}>⛺ 一起吃饭和休息</button><p>恢复全队饱食度并增加 3 点亲密度。不会自动恢复 HP，以保持宝可梦中心/道具规则。</p></Section>}
          {tab === 'eggs' && <><Section title="培育"><div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}><MonSelect owned={owned} value={firstId} onChange={setFirstId} /><MonSelect owned={owned} value={secondId} onChange={setSecondId} /></div><button className="btn" onClick={breed} style={{ marginTop: 10 }}>🥚 检查并领取蛋</button><p>按蛋组、性别与百变怪规则判定；未发现组无法繁殖。蛋会孵化为该进化链的基础形态。</p></Section><div style={{ display: 'grid', gap: 8 }}>{pokemonLife.eggs.map((egg) => <Section key={egg.id} title={`${egg.eggCode} · ${egg.speciesName}`}><div>孵化： {egg.care}/{egg.neededCare}</div>{egg.status === 'ready' ? <button className="btn" onClick={() => hatch(egg)}>孵化蛋</button> : <button className="btn" onClick={() => care(egg)}>照料</button>}</Section>)}</div></>}
          {tab === 'contest' && <Section title="宝可梦华丽大赛"><MonSelect owned={owned} value={selectedId} onChange={setSelectedId} /><select value={category} onChange={(event) => setCategory(event.target.value)} style={{ marginLeft: 8 }}>{CONTEST_CATEGORIES.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select><button className="btn" onClick={contest} style={{ marginLeft: 8 }}>表演</button><div style={{ marginTop: 12 }}>近期成绩： {pokemonLife.contestRecords.slice(-5).reverse().map((record) => <div key={record.id}>{CONTEST_CATEGORIES.find(item => item.key === record.category)?.label ?? record.category} · {record.score} · {rankName(record.rank)}</div>)}</div></Section>}
          {tab === 'collection' && <div style={{ display: 'grid', gap: 8 }}>{owned.map((mon) => <Section key={mon.uid} title={`${mon.shiny ? '✨ ' : ''}${mon.name} · ${mon.pokemonId}`}><div>性别： {genderSymbol(mon.gender)} {genderLabel(mon.gender)} · 体型： {{ tiny: '迷你', average: '一般', jumbo: '巨大' }[mon.sizeClass] ?? mon.sizeClass}</div><div>奖章： {(mon.ribbons ?? []).join(', ') || '暂无'}</div><div>证章： {(mon.marks ?? []).join(', ') || '暂无'}</div></Section>)}</div>}
        </div>
      </div>
    </div>
  )
}

function MonSelect({ owned, value, onChange }) { return <select value={value} onChange={(event) => onChange(event.target.value)}><option value="">— 选择宝可梦 —</option>{owned.map((mon) => <option key={mon.uid} value={mon.uid}>{mon.shiny ? '✨ ' : ''}{mon.name} Lv{mon.level} · {mon.pokemonId}</option>)}</select> }
function Section({ title, children }) { return <section style={{ border: '1px solid var(--line)', borderRadius: 11, padding: 12, background: 'var(--bg-deep)', marginBottom: 10 }}><b style={{ color: 'var(--text-hi)', display: 'block', marginBottom: 8 }}>{title}</b>{children}</section> }
