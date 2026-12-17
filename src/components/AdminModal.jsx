import React, { useMemo, useState } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { SHOP_ITEMS } from '../data/shopItems.js'
import { buildWildMon, normalizeAcquiredMon } from '../data/pokemonSpecies.js'
import { ensurePokemonIdentity } from '../data/persistentIdentity.js'
import { ADMIN_SHORTCUT_LABEL } from '../data/adminMode.js'
import TradeModal from './TradeModal.jsx'

function Field({ label, children }) {
  return <label style={{ display: 'grid', gap: 5, color: 'var(--text-mid)', fontSize: 11 }}><span>{label}</span>{children}</label>
}

function ToolBox({ title, children }) {
  return <section style={{ border: '1px solid var(--line)', borderRadius: 11, padding: 12, display: 'grid', gap: 9 }}><b style={{ color: 'var(--text-hi)' }}>{title}</b>{children}</section>
}

export default function AdminModal({ onClose, onOpenDev }) {
  const game = useGame()
  const {
    adminMode, unlockAdmin, lockAdmin, playerProfile, setPlayerProfile,
    inventory, setInventory, pokedexSpecies, movesDb, trainerId,
    party, setParty, setPcBox, playerMon, setPlayerMon, healAll,
    worldProgress, setWorldProgress,
  } = game
  const [code, setCode] = useState('')
  const [notice, setNotice] = useState('')
  const [moneyValue, setMoneyValue] = useState('1000000')
  const [itemId, setItemId] = useState('rarecandy')
  const [itemQty, setItemQty] = useState('10')
  const [speciesName, setSpeciesName] = useState('Rayquaza')
  const [level, setLevel] = useState('70')
  const [shiny, setShiny] = useState(false)
  const [tradeOpen, setTradeOpen] = useState(false)

  const itemOptions = useMemo(() => {
    const seen = new Set()
    return SHOP_ITEMS.filter((item) => item?.id && !seen.has(item.id) && seen.add(item.id))
  }, [])

  function submitCode(event) {
    event.preventDefault()
    if (unlockAdmin(code)) {
      setCode('')
      setNotice('本会话已启用管理员模式。')
    } else setNotice('代码不正确。')
  }

  function changeMoney(mode) {
    const amount = Math.max(0, Math.floor(Number(moneyValue) || 0))
    setPlayerProfile((cur) => ({ ...cur, money: mode === 'set' ? amount : Math.max(0, Number(cur.money) + amount) }))
    setNotice(mode === 'set' ? `金额已设为 ₽${amount.toLocaleString('zh-CN')}.` : `已增加 ₽${amount.toLocaleString('zh-CN')}.`)
  }

  function giveItem() {
    const item = itemOptions.find((entry) => entry.id === itemId)
    const qty = Math.max(1, Math.min(9999, Math.floor(Number(itemQty) || 1)))
    if (!item) return
    setInventory((cur) => {
      const next = [...cur]
      const at = next.findIndex((entry) => entry.id === item.id)
      if (at >= 0) next[at] = { ...next[at], qty: Number(next[at].qty || 0) + qty }
      else next.push({ id: item.id, name: item.name, qty })
      return next
    })
    setNotice(`已发放 ${item.name} x${qty}.`)
  }

  function spawnPokemon(destination = 'party') {
    const query = speciesName.trim().toLowerCase()
    const entry = pokedexSpecies.find((candidate) =>
      candidate.name?.toLowerCase() === query || candidate.species?.toLowerCase() === query,
    )
    if (!entry) { setNotice(`已加载的图鉴中没有“${speciesName}”这一种类。`); return }
    const lv = Math.max(1, Math.min(200, Math.floor(Number(level) || 1)))
    // 管理员测试直接采用输入等级，跳过首领和生态等级限制。
    const mon = ensurePokemonIdentity({ ...normalizeAcquiredMon(buildWildMon(entry, lv, movesDb)), shiny }, trainerId)
    if (destination === 'pc' || party.length >= 6) {
      setPcBox((cur) => [...cur, mon])
      setNotice(`已创建 ${mon.name} Lv.${mon.level}${shiny ? ' 异色' : ''} 并存入 PC。`)
      return
    }
    setParty((cur) => [...cur, mon])
    if (!playerMon) setPlayerMon(mon)
    setNotice(`已创建 ${mon.name} Lv.${mon.level}${shiny ? ' 异色' : ''} 并加入队伍。`)
  }

  function unlockProgress() {
    setWorldProgress((cur) => ({
      ...cur,
      badges: Array.from({ length: 8 }, (_, index) => cur.badges[index] ?? {
        id: `admin-badge-${index + 1}`, name: `管理员徽章 ${index + 1}`, region: 'test', gym: '管理员实验室', leader: '管理员', earnedTurn: -1,
      }),
      legendaryPermits: [...new Set([...(cur.legendaryPermits ?? []), 'low', 'mid', 'high'])],
    }))
    setNotice('已解锁 8 枚测试徽章与所有等级的传说入口。')
  }

  function clearWanted() {
    setWorldProgress((cur) => ({ ...cur, wanted: { ...cur.wanted, level: 0, bounty: 0, regions: [], history: [...(cur.wanted?.history ?? []), { delta: -99, reason: '管理员重置', turn: -1 }] } }))
    setNotice('已清除通缉状态以便测试。')
  }

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 160, padding: 16, display: 'grid', placeItems: 'center', background: 'rgba(1,4,8,.90)', backdropFilter: 'blur(10px)' }}>
      <div onClick={(event) => event.stopPropagation()} className="panel" style={{ width: 'min(900px, 98vw)', maxHeight: '94vh', overflowY: 'auto', borderRadius: 16, padding: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div><div style={{ color: 'var(--amber)', fontSize: 9, letterSpacing: '.18em', fontWeight: 900 }}>隐藏测试入口</div><h2 className="page-title" style={{ margin: 0 }}>管理员模式</h2></div>
          <button className="btn" onClick={onClose}>✕ 关闭</button>
        </div>

        {!adminMode ? (
          <form onSubmit={submitCode} style={{ marginTop: 18, display: 'grid', gap: 10 }}>
            <p style={{ color: 'var(--text-mid)', margin: 0 }}>请输入管理员代码。此界面不会出现在普通菜单中。</p>
            <input autoFocus type="password" inputMode="numeric" value={code} onChange={(event) => setCode(event.target.value)} placeholder="管理员代码" style={{ maxWidth: 320 }} />
            <button className="btn btn--primary" type="submit" style={{ width: 'fit-content' }}>验证</button>
            {notice && <div style={{ color: 'var(--amber)' }}>{notice}</div>}
          </form>
        ) : (
          <>
            <div style={{ marginTop: 12, padding: 10, border: '1px solid rgba(232,184,74,.5)', borderRadius: 9, color: 'var(--amber)', fontSize: 11 }}>
              管理员权限对所有模式生效。现实模式规则、传说入口与交换限制只能通过本面板按钮绕过；普通输入仍受当前模式规则约束。
            </div>
            {notice && <div style={{ marginTop: 10, color: 'var(--mint)' }}>{notice}</div>}
            <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(250px,1fr))', gap: 10 }}>
              <ToolBox title={`金钱 · 现有 ₽${Number(playerProfile.money).toLocaleString('zh-CN')}`}>
                <Field label="金额"><input type="number" min="0" value={moneyValue} onChange={(event) => setMoneyValue(event.target.value)} /></Field>
                <div className="btn-row"><button className="btn" onClick={() => changeMoney('add')}>+ 增加</button><button className="btn" onClick={() => changeMoney('set')}>设为指定数值</button></div>
              </ToolBox>

              <ToolBox title="道具">
                <Field label="物品"><select value={itemId} onChange={(event) => setItemId(event.target.value)}>{itemOptions.map((item) => <option key={item.id} value={item.id}>{item.name}{item.noShop ? ' · 不出售' : ''}</option>)}</select></Field>
                <Field label="数量"><input type="number" min="1" max="9999" value={itemQty} onChange={(event) => setItemQty(event.target.value)} /></Field>
                <button className="btn" onClick={giveItem}>加入背包</button>
              </ToolBox>

              <ToolBox title="创建宝可梦">
                <Field label="准确种类名称"><input value={speciesName} onChange={(event) => setSpeciesName(event.target.value)} placeholder="Rayquaza" /></Field>
                <Field label="等级"><input type="number" min="1" max="200" value={level} onChange={(event) => setLevel(event.target.value)} /></Field>
                <label style={{ color: 'var(--text-mid)', fontSize: 11 }}><input type="checkbox" checked={shiny} onChange={(event) => setShiny(event.target.checked)} /> 异色</label>
                <div className="btn-row"><button className="btn" onClick={() => spawnPokemon('party')}>创建到队伍</button><button className="btn" onClick={() => spawnPokemon('pc')}>创建到 PC</button></div>
              </ToolBox>

              <ToolBox title="进度与测试">
                <button className="btn" onClick={healAll}>完全恢复全队</button>
                <button className="btn" onClick={unlockProgress}>解锁徽章 + 传说入口</button>
                <button className="btn" onClick={clearWanted}>清除通缉</button>
                <button className="btn" onClick={() => setTradeOpen(true)}>在当前模式开启交换测试</button>
                <button className="btn" onClick={() => { onClose(); onOpenDev?.() }}>打开完整开发者页面</button>
              </ToolBox>
            </div>
            <div style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, color: 'var(--text-dim)', fontSize: 10 }}>
              <span>重新打开面板： {ADMIN_SHORTCUT_LABEL}</span>
              <button className="btn" onClick={() => { lockAdmin(); setNotice('管理员模式已锁定。'); }}>锁定管理员权限</button>
            </div>
          </>
        )}
        {tradeOpen && <TradeModal onClose={() => setTradeOpen(false)} />}
      </div>
    </div>
  )
}
