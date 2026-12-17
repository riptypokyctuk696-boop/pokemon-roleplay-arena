import React, { useMemo, useState } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { acceptTradePacket, decodeTradePacket, encodeTradePacket, evolveReceivedTradePokemon, makeTradeOffer, verifyReceipt } from '../data/trading.js'
import { modeAllowsTrading } from '../data/gameModes.js'

export default function TradeModal({ onClose }) {
  const { adminMode, storyTone, trainerId, trainerCode, party, setParty, pcBox, setPcBox, playerMon, setPlayerMon, tradeState, setTradeState, pokedexSpecies, movesDb } = useGame()
  const owned = useMemo(() => [...party, ...pcBox, playerMon].filter(Boolean).filter((mon, index, all) => all.findIndex((x) => (x.uid ?? x.pokemonId) === (mon.uid ?? mon.pokemonId)) === index), [party, pcBox, playerMon])
  const [selectedId, setSelectedId] = useState(owned[0]?.uid ?? '')
  const [recipientCode, setRecipientCode] = useState('')
  const [packetText, setPacketText] = useState('')
  const [receiptText, setReceiptText] = useState('')
  const [notice, setNotice] = useState('')
  const allowed = modeAllowsTrading(storyTone, adminMode)

  function createOffer() {
    try {
      const mon = owned.find((item) => item.uid === selectedId)
      if (!mon) throw new Error('请选择要发送的宝可梦。')
      const offer = makeTradeOffer(mon, trainerId, recipientCode, storyTone, adminMode)
      setTradeState((cur) => ({ ...cur, escrow: [...cur.escrow, offer] }))
      setParty((cur) => cur.filter((item) => item.uid !== mon.uid))
      setPcBox((cur) => cur.filter((item) => item.uid !== mon.uid))
      setPlayerMon((cur) => cur?.uid === mon.uid ? (party.find((item) => item.uid !== mon.uid) ?? null) : cur)
      setPacketText(encodeTradePacket(offer))
      setNotice(`${mon.name} 已托管。请将下方的 JSON 交换包发给接收者。`)
    } catch (error) { setNotice(error.message) }
  }

  function receive() {
    try {
      const packet = decodeTradePacket(packetText)
      const result = acceptTradePacket(packet, trainerId, trainerCode, tradeState, owned, storyTone, adminMode)
      const evolution = evolveReceivedTradePokemon(result.pokemon, pokedexSpecies, movesDb)
      const received = evolution.pokemon
      if (party.length < 6) {
        setParty((cur) => [...cur, received])
        setPlayerMon((cur) => cur ?? received)
      } else setPcBox((cur) => [...cur, received])
      setTradeState(result.tradeState)
      setReceiptText(JSON.stringify(result.receipt))
      setNotice(`已收到 ${received.name} · ${received.pokemonId}.${evolution.evolved ? ` ${evolution.from} 已进化成 ${evolution.to} （交换进化）。` : ''} 请把回执发回给发送者。`)
    } catch (error) { setNotice(error.message) }
  }

  function finalize(offer) {
    try {
      verifyReceipt(receiptText, offer)
      setTradeState((cur) => ({ ...cur, escrow: cur.escrow.filter((item) => item.transferId !== offer.transferId) }))
      setNotice('回执有效，托管交换已完成。')
    } catch (error) { setNotice(error.message) }
  }

  function cancelOffer(offer) {
    if (!offer?.pokemon) return
    const alreadyOwned = owned.some((mon) => mon.uid === offer.pokemon.uid)
    if (alreadyOwned) {
      setTradeState((cur) => ({ ...cur, escrow: cur.escrow.filter((item) => item.transferId !== offer.transferId) }))
      setNotice('已清理异常交换提议；该宝可梦原本就存在于此存档。')
      return
    }
    // 无中央服务器时无法判断其他设备是否已导入副本，发送者应在确认对方尚未接收时才取消。
    if (!window.confirm(`仅在接收者尚未导入交换包时取消。确定将 ${offer.pokemon.name} 恢复到此存档吗？`)) return
    const restored = { ...offer.pokemon, currentTrainerId: trainerId }
    if (party.length < 6) {
      setParty((cur) => [...cur, restored])
      setPlayerMon((cur) => cur ?? restored)
    } else setPcBox((cur) => [...cur, restored])
    setTradeState((cur) => ({ ...cur, escrow: cur.escrow.filter((item) => item.transferId !== offer.transferId) }))
    setNotice(`已取消交换提议并恢复 ${restored.name}${party.length < 6 ? ' 进入队伍' : ' 进入 PC'}.`)
  }

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 98, padding: 16, display: 'grid', placeItems: 'center', background: 'rgba(2,7,11,.85)', backdropFilter: 'blur(8px)' }}>
      <div onClick={(event) => event.stopPropagation()} className="panel" style={{ width: 'min(860px,97vw)', maxHeight: '93vh', overflowY: 'auto', borderRadius: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><div><div style={{ color: 'var(--amber)', fontSize: 10, fontWeight: 800 }}>实验性多人模式</div><h2 className="page-title" style={{ margin: 0 }}>交换宝可梦</h2></div><button className="btn" onClick={onClose}>✕ 关闭</button></div>
        {!allowed ? <div style={{ marginTop: 16, padding: 14, border: '1px solid var(--amber)', borderRadius: 10 }}>功能已锁定：只有现实模式允许转移宝可梦所有权。</div> : <>
          {adminMode && modeAllowsTrading(storyTone) === false && <div style={{ marginTop: 10, color: 'var(--amber)', fontSize: 11 }}>管理员覆盖：正在现实模式之外测试交换功能。</div>}
          <div style={{ marginTop: 12, padding: 10, border: '1px solid var(--line)', borderRadius: 9, color: 'var(--text-mid)', fontSize: 11.5 }}>公开训练家编号： <b style={{ color: 'var(--mint)', fontFamily: 'var(--font-mono)' }}>{trainerCode}</b>。这是基于 JSON 包的点对点实验：校验和可以发现误修改，但在没有中央服务器前无法完全防止复制或作弊。</div>
          {notice && <div style={{ marginTop: 10, color: 'var(--amber)' }}>{notice}</div>}
          <Panel title="1. 创建发送提议">
            <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)}><option value="">— 宝可梦 —</option>{owned.map((mon) => <option key={mon.uid} value={mon.uid}>{mon.name} · {mon.pokemonId}</option>)}</select>
            <input value={recipientCode} onChange={(event) => setRecipientCode(event.target.value.toUpperCase())} placeholder="接收者编号 TR-…（留空 = 任何人都可接收）" style={{ marginLeft: 8, minWidth: 270 }} />
            <button className="btn" onClick={createOffer} style={{ marginLeft: 8 }}>放入托管</button>
          </Panel>
          <Panel title="2. 发送 / 接收 JSON 包">
            <textarea value={packetText} onChange={(event) => setPacketText(event.target.value)} placeholder="粘贴发送者提供的交换包，或复制刚刚创建的交换包……" style={{ width: '100%', minHeight: 120 }} />
            <button className="btn" onClick={receive}>接收此交换包</button>
          </Panel>
          <Panel title="3. 回执">
            <textarea value={receiptText} onChange={(event) => setReceiptText(event.target.value)} placeholder="接收者将此回执字符串发回给发送者……" style={{ width: '100%', minHeight: 90 }} />
            {tradeState.escrow.map((offer) => <div key={offer.transferId} style={{ marginTop: 8, borderTop: '1px solid var(--line)', paddingTop: 8 }}><span>{offer.pokemon.name} · {offer.pokemon.pokemonId}</span><button className="btn" onClick={() => finalize(offer)} style={{ marginLeft: 8 }}>确认回执</button><button className="btn" onClick={() => setPacketText(encodeTradePacket(offer))} style={{ marginLeft: 6 }}>再次显示交换包</button><button className="btn" onClick={() => cancelOffer(offer)} style={{ marginLeft: 6, color: 'var(--coral)' }}>取消未接收提议</button></div>)}
          </Panel>
        </>}
      </div>
    </div>
  )
}

function Panel({ title, children }) { return <section style={{ marginTop: 12, border: '1px solid var(--line)', borderRadius: 11, padding: 12, color: 'var(--text-mid)', fontSize: 12 }}><b style={{ display: 'block', color: 'var(--text-hi)', marginBottom: 8 }}>{title}</b>{children}</section> }
