import PokemonFreeEditForm from './PokemonFreeEditForm.jsx'
import React, { useEffect, useState } from 'react'
import { genderSymbol } from '../data/pokemonGender.js'

const labels = {
  zh: {
    title: '状态纠错', manualNote: '剧情纠错使用已保存的正文为证据。自由编辑直接修改所选个体，两种模式都可预览并撤销最近一次修改。', gender: '性别', nickname: '昵称', current: '当前', manual: '剧情纠错', ai: 'AI 核对宝可梦', fact: '既有剧情事实', factKey: '事实名称', factValue: '原文中的事实值', source: '证据所在正文回合', quote: '精确复制正文引用', kind: '修正变量类型', pokemon: '宝可梦属性', item: '物品增减', money: '钱包余额', field: '属性', value: '正确数值', itemName: '正文中的物品名称', delta: '数量变化（+获得，−消耗）', check: '验证证据', choose: '选择宝可梦', question: '哪里有错误？', placeholder: '例如：剧情中皮卡丘明确是雄性，但队伍里显示雌性。',
    examine: 'AI 核对正文', wait: '正在核对原文证据…', candidate: '建议修正', proof: '原文证据', approve: '确认修正',
    close: '关闭', undo: '撤销上次修正', none: '未找到足够可靠的原文证据，存档未修改。', history: '修正记录', note: '不会推进剧情。AI 必须引用真实原文，并经你确认。现支持性别、昵称和异色属性。',
  },
}

export default function StateCorrectionModal({ language = 'zh', roster = [], inventory = [], money = 0, facts = {}, evidenceMessages = [], busy = false, initialHistory = [], onReview, onReviewManual, onReviewFree, onApply, onUndo, onClose }) {
  const t = labels[language] ?? labels.zh
  const [tab, setTab] = useState('manual')
  const [manualKind, setManualKind] = useState('pokemon_attribute')
  const [manualField, setManualField] = useState('gender')
  const [manualValue, setManualValue] = useState('male')
  const [itemName, setItemName] = useState('')
  const [factKey, setFactKey] = useState('')
  const [factValue, setFactValue] = useState('')
  const [delta, setDelta] = useState('1')
  const [sourceId, setSourceId] = useState(evidenceMessages[evidenceMessages.length - 1]?.id ?? '')
  const [evidenceQuote, setEvidenceQuote] = useState('')
  const [uid, setUid] = useState(roster[0]?.uid ?? '')
  const [request, setRequest] = useState('')
  const [proposal, setProposal] = useState(null)
  const [result, setResult] = useState('')
  const [checking, setChecking] = useState(false)
  const [history, setHistory] = useState(initialHistory)
  const selected = roster.find((mon) => mon.uid === uid)
  useEffect(() => { if (!roster.some((mon) => mon.uid === uid)) setUid(roster[0]?.uid ?? '') }, [roster, uid])
  const manualReview = () => {
    if (checking || busy || !sourceId || !evidenceQuote.trim()) return
    setProposal(null); setResult('')
    try {
      const response = onReviewManual({
        kind: manualKind, targetUid: uid, field: manualField,
        value: manualKind === 'money_balance' ? Number(manualValue) : manualKind === 'pokemon_attribute' && manualField === 'shiny' ? manualValue === 'true' : manualValue,
        itemName, delta: Number(delta), factKey, factValue, previous:facts?.[`story:${factKey.toLowerCase()}`]?.value, sourceMessageId: sourceId, evidenceQuote,
      })
      if (!response?.ok) setResult(response?.error || t.none)
      else setProposal(response.patch)
    } catch (err) { setResult(err.message || String(err)) }
  }
  const review = async () => {
    if (!selected || !request.trim() || checking || busy) return
    setChecking(true); setProposal(null); setResult('')
    try {
      const response = await onReview(selected, request.trim())
      if (!response?.ok) setResult(response?.error || t.none)
      else setProposal(response.patch)
    } catch (err) { setResult(err.message || String(err)) }
    finally { setChecking(false) }
  }
  const reviewFree = request => {
    if (busy || checking) return
    setProposal(null); setResult('')
    try { setProposal(onReviewFree(request)) }
    catch (error) { setResult(error.message) }
  }
  const apply = () => {
    if (!proposal || busy || checking) return
    try {
      const next = onApply(proposal)
      setHistory(next ?? [])
      setProposal(null)
      setResult('已修正。')
    } catch (err) { setResult(err.message) }
  }
  const undo = () => {
    if (busy || checking) return
    try { setHistory(onUndo() ?? []); setProposal(null); setResult('') }
    catch (err) { setResult(err.message) }
  }
  return <div role="dialog" aria-modal="true" aria-label={t.title} style={{ position:'fixed', inset:0, zIndex:3200, background:'rgba(0,0,0,.77)', display:'grid', placeItems:'center', padding:12 }}>
    <div style={{ width:'min(100%,620px)', maxHeight:'90vh', overflowY:'auto', padding:22, borderRadius:14, border:'1px solid var(--line)', background:'var(--bg-card, #172431)', color:'var(--text-hi)' }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:12 }}>
        <h3 style={{ margin:0 }}>{t.title}</h3>
        <button className="btn" onClick={onClose} disabled={checking}>{t.close}</button>
      </div>
      <p style={{ color:'var(--text-mid)', fontSize:12, lineHeight:1.65 }}>{t.manualNote}</p>
      <div style={{display:'flex',gap:8,margin:'12px 0',flexWrap:'wrap'}}>
        <button className={'btn'+(tab!=='free'?' btn--primary':'')} onClick={()=>{setTab('manual');setProposal(null);setResult('')}}>{t.manual}</button>
        <button className={'btn'+(tab==='free'?' btn--primary':'')} onClick={()=>{setTab('free');setProposal(null);setResult('')}}>自由编辑</button>
      </div>
      {tab !== 'free' && <div style={{display:'flex',gap:8,margin:'12px 0',flexWrap:'wrap'}}>
        <button className={'btn'+(tab==='manual'?' btn--primary':'')} onClick={()=>{setTab('manual');setProposal(null);setResult('')}}>手动核对正文</button>
        <button className={'btn'+(tab==='ai'?' btn--primary':'')} onClick={()=>{setTab('ai');setProposal(null);setResult('')}}>{t.ai}</button>
        <button className={'btn'+(tab==='story_moves'?' btn--primary':'')} onClick={()=>{setTab('story_moves');setProposal(null);setResult('')}}>招式纠错</button>
      </div>}
      {['free','story_moves'].includes(tab) ? <PokemonFreeEditForm key={tab} roster={roster} busy={busy || checking} preview={reviewFree} evidenceMessages={tab === 'story_moves' ? evidenceMessages : undefined}
        invalidate={()=>{setProposal(null);setResult('')}} /> : tab === 'manual' ? <>
        <label style={{display:'block',margin:'12px 0 6px'}}>{t.kind}</label>
        <select style={{width:'100%',padding:10,borderRadius:8,background:'var(--bg-deep)',color:'var(--text-hi)'}} value={manualKind} onChange={(e)=>{setManualKind(e.target.value);setProposal(null)}}>
          <option value="pokemon_attribute">{t.pokemon}</option>
          <option value="item_delta">{t.item}</option>
          <option value="money_balance">{t.money}</option>
          <option value="canon_fact">{t.fact}</option>
        </select>
        {manualKind === 'pokemon_attribute' && <>
          <label style={{display:'block',margin:'12px 0 6px'}}>{t.choose}</label>
          <select style={{width:'100%',padding:10,borderRadius:8,background:'var(--bg-deep)',color:'var(--text-hi)'}} value={uid} onChange={(e)=>{setUid(e.target.value);setProposal(null)}}>
            {roster.map(mon=><option key={mon.uid} value={mon.uid}>{mon.nickname || mon.name || mon.species} · Lv.{mon.level} · {genderSymbol(mon.gender)} · {mon.uid?.slice(-8)}</option>)}
          </select>
          <label style={{display:'block',margin:'12px 0 6px'}}>{t.field}</label>
          <select style={{width:'100%',padding:10,borderRadius:8,background:'var(--bg-deep)',color:'var(--text-hi)'}} value={manualField} onChange={(e)=>{setManualField(e.target.value);setManualValue(e.target.value==='shiny'?'true':e.target.value==='nickname'?'':'male');setProposal(null)}}>
            <option value="gender">{t.gender}</option>
            <option value="nickname">{t.nickname}</option>
            <option value="shiny">异色</option>
          </select>
        </>}
        {manualKind === 'canon_fact' && <>
          <label style={{display:'block',margin:'12px 0 6px'}}>{t.factKey}</label>
          <input value={factKey} onChange={(e)=>{setFactKey(e.target.value);setProposal(null)}} style={{width:'100%',boxSizing:'border-box',padding:10,borderRadius:8,background:'var(--bg-deep)',color:'var(--text-hi)'}} />
          <label style={{display:'block',margin:'12px 0 6px'}}>{t.factValue}</label>
          <textarea rows={2} value={factValue} onChange={(e)=>{setFactValue(e.target.value);setProposal(null)}} style={{width:'100%',boxSizing:'border-box',padding:10,borderRadius:8,background:'var(--bg-deep)',color:'var(--text-hi)'}} />
        </>}
        {manualKind === 'item_delta' && <>
          <label style={{display:'block',margin:'12px 0 6px'}}>{t.itemName}</label>
          <input list="state-repair-items" value={itemName} onChange={(e)=>{setItemName(e.target.value);setProposal(null)}} style={{width:'100%',boxSizing:'border-box',padding:10,borderRadius:8,background:'var(--bg-deep)',color:'var(--text-hi)'}} />
          <datalist id="state-repair-items">{inventory.map(i=><option key={i.id} value={i.name}/>)}</datalist>
          <label style={{display:'block',margin:'12px 0 6px'}}>{t.delta}</label>
          <input type="number" min="-99" max="99" step="1" value={delta} onChange={(e)=>{setDelta(e.target.value);setProposal(null)}} style={{width:'100%',boxSizing:'border-box',padding:10,borderRadius:8,background:'var(--bg-deep)',color:'var(--text-hi)'}} />
        </>}
        {(manualKind === 'money_balance' || manualKind === 'pokemon_attribute') && <>
          <label style={{display:'block',margin:'12px 0 6px'}}>{t.value}{manualKind==='money_balance'?` (${t.current}: ₽${money})`:''}</label>
          {manualKind === 'pokemon_attribute' && manualField !== 'nickname' ? <select style={{width:'100%',padding:10,borderRadius:8,background:'var(--bg-deep)',color:'var(--text-hi)'}} value={manualValue} onChange={(e)=>{setManualValue(e.target.value);setProposal(null)}}>
            {(manualField === 'gender' ? [['male','♂ 雄性'],['female','♀ 雌性'],['unknown','无性别']] : [['true','异色'],['false','普通配色']]).map(([v,l])=><option key={v} value={v}>{l}</option>)}
          </select> : <input type={manualKind==='money_balance'?'number':'text'} value={manualValue} onChange={(e)=>{setManualValue(e.target.value);setProposal(null)}} style={{width:'100%',boxSizing:'border-box',padding:10,borderRadius:8,background:'var(--bg-deep)',color:'var(--text-hi)'}} />}
        </>}
        <label style={{display:'block',margin:'12px 0 6px'}}>{t.source}</label>
        <select style={{width:'100%',padding:10,borderRadius:8,background:'var(--bg-deep)',color:'var(--text-hi)'}} value={sourceId} onChange={(e)=>{setSourceId(e.target.value);setEvidenceQuote('');setProposal(null)}}>
          <option value="">—</option>
          {evidenceMessages.slice().reverse().map((m,i)=><option key={m.id} value={m.id}>{`#${evidenceMessages.length-i} · ${String(m.meta?.evidenceText || m.content || '').replace(/\s+/g,' ').slice(0,90)}`}</option>)}
        </select>
        {sourceId && <div style={{maxHeight:130,overflowY:'auto',whiteSpace:'pre-wrap',fontSize:12,marginTop:8,padding:10,border:'1px solid var(--line)',borderRadius:8,color:'var(--text-mid)'}}>{String(evidenceMessages.find(m=>m.id===sourceId)?.meta?.evidenceText || evidenceMessages.find(m=>m.id===sourceId)?.content || '').slice(0,8000)}</div>}
        <label style={{display:'block',margin:'12px 0 6px'}}>{t.quote}</label>
        <textarea rows={3} value={evidenceQuote} onChange={(e)=>{setEvidenceQuote(e.target.value);setProposal(null)}} style={{width:'100%',boxSizing:'border-box',padding:10,borderRadius:8,background:'var(--bg-deep)',color:'var(--text-hi)'}} />
        <button className="btn btn--primary" style={{marginTop:10}} onClick={manualReview} disabled={busy || !sourceId || !evidenceQuote.trim()}>{t.check}</button>
      </> : <>
      <label style={{ display:'block', margin:'12px 0 6px' }}>{t.choose}</label>
      <select style={{ width:'100%', padding:10, borderRadius:8, background:'var(--bg-deep)', color:'var(--text-hi)' }} value={uid} onChange={(e)=>{setUid(e.target.value); setProposal(null)}}>
        {roster.map((mon) => <option key={mon.uid} value={mon.uid}>{mon.nickname || mon.name || mon.species} · {mon.name} · Lv.{mon.level} · {genderSymbol(mon.gender)} · {mon.uid?.slice(-8)}</option>)}
      </select>
      <label style={{ display:'block', margin:'14px 0 6px' }}>{t.question}</label>
      <textarea rows={3} style={{width:'100%',boxSizing:'border-box',padding:10,borderRadius:8,background:'var(--bg-deep)',color:'var(--text-hi)'}} value={request} placeholder={t.placeholder} onChange={(e) => {setRequest(e.target.value);setProposal(null)}} />
      <button className="btn btn--primary" style={{marginTop:10}} disabled={!selected || !request.trim() || checking || busy} onClick={review}>{checking ? t.wait : t.examine}</button>
      </>}
      {result && <p role="status" style={{fontSize:13, whiteSpace:'pre-wrap', color:'var(--amber)'}}>{result}</p>}
      {proposal && <div style={{border:'1px solid var(--line)',borderRadius:10,padding:12,marginTop:12}}>
        <strong>{t.candidate}</strong>
        <p>{proposal.kind === 'item_delta' ? proposal.itemName : proposal.kind === 'money_balance' ? t.money : proposal.kind === 'canon_fact' ? proposal.factKey : proposal.field}: {String(proposal.before ?? '—')} → <b>{String(proposal.value)}</b></p>
        {proposal.evidenceQuote && <><div style={{fontSize:12,color:'var(--text-mid)'}}>{t.proof}</div><blockquote style={{margin:'6px 0',fontSize:13,whiteSpace:'pre-wrap'}}>{proposal.evidenceQuote}</blockquote></>}
        <button className="btn btn--primary" disabled={busy || checking} onClick={apply}>{t.approve}</button>
      </div>}
      <div style={{marginTop:18,borderTop:'1px solid var(--line)',paddingTop:12}}>
        <strong>{t.history}</strong>
        {history.slice(-5).reverse().map((item,index) => <p key={`${item.date}-${index}`} style={{fontSize:12,margin:'6px 0'}}>{item.itemName || (item.kind === 'money_balance' ? t.money : item.kind === 'canon_fact' ? item.factKey : item.field)}: {String(item.before ?? '—')} → {String(item.value)} · {item.date?.slice(0,16)}</p>)}
        <button className="btn" style={{marginTop:8}} disabled={!history.length || busy || checking} onClick={undo}>{t.undo}</button>
      </div>
    </div>
  </div>
}
