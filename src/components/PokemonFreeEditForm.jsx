import React, { useState } from 'react'

const FIELDS = {
  species: '物种 / 形态', level: '等级', ability: '特性', moves: '招式',
  ivs: '个体值', evs: '努力值', baseStats: '种族值', hp: '当前 HP',
}
const STATS = { hp:'HP', atk:'攻击', def:'防御', spa:'特攻', spd:'特防', spe:'速度' }
const TYPES = {
  normal:'一般', fire:'火', water:'水', electric:'电', grass:'草', ice:'冰',
  fighting:'格斗', poison:'毒', ground:'地面', flying:'飞行', psychic:'超能力',
  bug:'虫', rock:'岩石', ghost:'幽灵', dragon:'龙', dark:'恶', steel:'钢', fairy:'妖精',
}
const inputStyle = { display:'block', width:'100%', boxSizing:'border-box', padding:7, marginTop:3,
  background:'var(--bg-deep)', color:'var(--text-hi)', border:'1px solid var(--line)', borderRadius:6 }

export default function PokemonFreeEditForm({ roster, busy, preview, invalidate, evidenceMessages }) {
  const [sourceMessageId, setSourceMessageId] = useState(evidenceMessages?.at(-1)?.id ?? '')
  const [evidenceQuote, setEvidenceQuote] = useState('')
  const [uid, setUid] = useState(roster[0]?.uid ?? '')
  const [field, setField] = useState(evidenceMessages ? 'moves' : 'level')
  const [value, setValue] = useState('')
  const [stat, setStat] = useState('hp')
  const [operation, setOperation] = useState('learn')
  const [forgetMove, setForgetMove] = useState('')
  const [custom, setCustom] = useState(false)
  const [details, setDetails] = useState({ type:'normal', category:'Special', power:'60', pp:'10', accuracy:'100', effect:'none', chance:'10', boostStat:'atk', stages:'1', target:'normal', healPercent:'50' })
  const selected = roster.find(mon => mon.uid === uid)
  const statField = ['ivs','evs','baseStats'].includes(field)
  const change = setter => event => { setter(event.target.value); invalidate() }
  const detail = key => change(v => setDetails(old => ({ ...old, [key]: v })))
  const row = (label, element) => <label style={{display:'block', margin:'9px 0'}}>{label}{element}</label>
  const options = entries => Object.entries(entries).map(([id,label]) => <option key={id} value={id}>{label}</option>)
  const select = (label, v, set, entries) => row(label,<select style={inputStyle} value={v} onChange={set}>{options(entries)}</select>)
  const number = (label, key) => row(label,<input style={inputStyle} type="number" value={details[key]} onChange={detail(key)} />)
  const onSubmit = event => {
    event.preventDefault()
    const effect = details.effect === 'boosts' ? { boosts:{[details.boostStat]:details.stages}, target:details.target }
      : details.effect === 'heal' ? { healPercent:details.healPercent }
      : details.effect === 'none' ? {} : { status:details.effect, chance:details.chance }
    const move = custom ? { ...details, custom:true, name:value, effect } : value
    const editValue = field === 'moves' ? { operation, move, forgetMove }
      : statField ? { stat, number:value } : value
    preview({ targetUid:uid, field, value:editValue, ...(evidenceMessages ? { sourceMessageId, evidenceQuote } : {}) })
  }
  return <form onSubmit={onSubmit}>
    {select('选择宝可梦',uid,event=>{setUid(event.target.value);setForgetMove('');invalidate()},
      Object.fromEntries(roster.map(mon=>[mon.uid,(mon.nickname || mon.name)+' · Lv.'+mon.level+' · '+mon.uid.slice(-6)])))}
    {!evidenceMessages && select('编辑项目',field,event=>{setField(event.target.value);setValue('');invalidate()},FIELDS)}
    {statField && select('能力项',stat,change(setStat),STATS)}
    {field === 'moves' ? <>
      {select('招式操作',operation,change(setOperation),{learn:'学会',forget:'遗忘',replace:'替换'})}
      {operation !== 'learn' && select('要遗忘的招式',forgetMove,change(setForgetMove),
        {'':'请选择',...Object.fromEntries((selected?.moves ?? []).map(move=>[move.id ?? move.name,move.name]))})}
      {operation !== 'forget' && <>
        {row('新招式名称或标准 ID', <input style={inputStyle} value={value} onChange={change(setValue)} required/>)}
        <label><input type="checkbox" checked={custom} onChange={event=>{setCustom(event.target.checked);invalidate()}}/> 自创招式</label>
        {custom && <>
          {select('属性',details.type,detail('type'),TYPES)}
          {select('分类',details.category,detail('category'),{Physical:'物理',Special:'特殊',Status:'变化'})}
          {details.category !== 'Status' && number('威力', 'power')}
          {number('命中率', 'accuracy')}{number('PP', 'pp')}
          {select('效果',details.effect,detail('effect'),{none:'无',brn:'灼伤',par:'麻痹',psn:'中毒',tox:'剧毒',slp:'睡眠',frz:'冰冻',
            ...(details.category === 'Status' ? { boosts:'能力变化',heal:'回复 HP' } : {})})}
          {['brn','par','psn','tox','slp','frz'].includes(details.effect) && details.category !== 'Status' && number('触发概率（%）','chance')}
          {details.effect === 'heal' && number('回复量（最大 HP 的百分比）','healPercent')}
          {details.effect === 'boosts' && <>
            {select('目标',details.target,detail('target'),{normal:'对手',self:'自己'})}
            {select('能力',details.boostStat,detail('boostStat'),{atk:'攻击',def:'防御',spa:'特攻',spd:'特防',spe:'速度',accuracy:'命中',evasion:'闪避'})}
            {number('能力等级变化','stages')}
          </>}
        </>}
      </>}
    </> : row('新值',<input style={inputStyle} type={['species','ability'].includes(field)?'text':'number'} value={value} onChange={change(setValue)} required
      placeholder={field === 'species' ? '例如 喷火龙 或 Rotom-Wash' : undefined}/>)}
    {evidenceMessages && <>
      {select('证据所在回合',sourceMessageId,change(setSourceMessageId),{'':'请选择',...Object.fromEntries(evidenceMessages.map((msg,index)=>[msg.id,'#'+(index+1)+' '+String(msg.meta?.evidenceText || msg.content).slice(0,65)]))})}
      <details><summary>查看所选正文</summary><div style={{maxHeight:130,overflowY:'auto',whiteSpace:'pre-wrap'}}>{String(evidenceMessages.find(msg=>msg.id===sourceMessageId)?.meta?.evidenceText || evidenceMessages.find(msg=>msg.id===sourceMessageId)?.content || '').slice(0,8000)}</div></details>
      {row('逐字引用招式变化的正文',<textarea rows={3} style={inputStyle} value={evidenceQuote} onChange={change(setEvidenceQuote)} required/>)}
    </>}
    <button className="btn btn--primary" type="submit" disabled={!selected || busy}>预览修改</button>
  </form>
}