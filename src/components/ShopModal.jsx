import React, { useEffect, useMemo, useState, useRef } from 'react'
import { SHOP_CATEGORY_LABELS } from '../data/shopItems.js'
import { musicManager } from '../utils/musicManager.js'
import { SHOP_TRACK_KEYS } from '../data/musicTracks.js'
import { useGame } from '../context/GameContext.jsx'
import { chatCompletion } from '../services/aiClient.js'
import { buildStoryLanguageInstruction, resolveStoryLanguage } from '../i18n/storyLanguage.js'
import { localizeShopItem, shopCategoryLabel, shopNumberLocale, shopSizeLabel, shopUi } from '../i18n/shopLocalization.js'
import {
  generateShopItems, detectShopType, pickShopkeeperPersonality, GENERATED_CATEGORY_LABELS,
} from '../data/shopGenerator.js'

// 合并固定分类与自动生成的分类名称。
const ALL_CATEGORY_LABELS = { ...SHOP_CATEGORY_LABELS, ...GENERATED_CATEGORY_LABELS }

// 第 24 版，购物车界面
// 进入商店后，[[SHOP 店名]] 触发购物车按钮。确认购买会扣款并增加道具，空手离店也会通知 AI 继续剧情。每个标签只可结算一次。
export default function ShopModal({ shop, shopName, money, onFinish, onClose }) {
  const [qty, setQty] = useState({}) // {itemId: n}
  const { apiConfig, uiLanguage, mainPreset, stylePreset } = useGame()
  // 第 37 版，动态商店
  // 商店名称、类型和规模来自 SHOP 标签。
  // 按店名确定商品，重新进入同一家店时库存一致。
  const shopInfo = shop ?? { name: shopName ?? shopUi('shop', uiLanguage, '商店'), type: '', size: '' }
  const items = useMemo(() => generateShopItems(shopInfo), [shopInfo.name, shopInfo.type, shopInfo.size])
  const personality = useMemo(() => pickShopkeeperPersonality(shopInfo.name), [shopInfo.name])
  const storyLanguage = resolveStoryLanguage(uiLanguage, mainPreset, stylePreset)
  const numberLocale = shopNumberLocale(uiLanguage)
  const displayItems = useMemo(() => new Map(items.map((item) => [item.id, localizeShopItem(item, uiLanguage)])), [items, uiLanguage])
  const displayOf = (item) => displayItems.get(item.id) ?? { name: item.name, desc: item.desc }
  const tx = (key, fallback) => shopUi(key, uiLanguage, fallback)
  const [chatLog, setChatLog] = useState([]) // {who:'user'|'npc', text}
  const [talkInput, setTalkInput] = useState('')
  const [talkBusy, setTalkBusy] = useState(false)
  const [discount, setDiscount] = useState(0) // 已谈妥的优惠百分比，上限为 25。
  const [highlighted, setHighlighted] = useState([]) // 第 39 版，店主刚提到的商品 ID
  const [onlyHighlighted, setOnlyHighlighted] = useState(false) // 仅显示推荐商品。
  const itemRefs = useRef({})
  const [freebies, setFreebies] = useState([]) // 赠品
  const refusedRef = useRef(0) // 店主已拒绝让价的次数，反复砍价会增加难度。

  // 店主先判断顾客意图并核查库存，再结合性格评估砍价理由并决定回应。仅输出对白和一行 KETQUA 标签。
  // 请求前查阅真实库存并写入提示词，避免店主虚构商品。
  async function handleAsk() {
    const q = talkInput.trim()
    if (!q || talkBusy) return
    setTalkBusy(true)
    setTalkInput('')
    setChatLog((l) => [...l, { who: 'user', text: q }])
    try {
      // 按顾客问题中的关键词查询库存。
      const words = q.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3)
      const matches = items.filter((it) => {
        const shown = displayOf(it)
        const haystack = `${it.name} ${shown.name}`.toLowerCase()
        return words.some((w) => haystack.includes(w))
      })
      const sample = items.map((it) => `${displayOf(it).name} ₽${it.price}`).join('; ')
      const cfg = apiConfig
      const raw = await chatCompletion(cfg, [
        {
          role: 'system',
          content: [
            `你是店铺“${shopInfo.name}”的店主，店铺类型为 ${detectShopType(shopInfo.type, shopInfo.name)}。你的性格： ${personality.desc}.`,
            `库存共 ${items.length} 件商品。样例： ${sample}.`,
            matches.length
              ? `根据顾客提问查到的商品： ${matches.map((it) => `${displayOf(it).name} ₽${it.price}`).join('; ')}。严格依据这份清单回答。`
              : `根据顾客提问没有查到匹配商品。请如实说明缺货，可以从库存样例中推荐相近的商品。`,
            `本次购物已给出的优惠： ${discount}%（优惠绝不可超过 25%）。已拒绝让价的次数： ${refusedRef.current} （若顾客反复纠缠，态度应逐渐强硬）。`,
            `请在心中评估，不要输出思考过程。先判断顾客是在询问商品、砍价还是闲聊，再核对查询结果。结合你的性格，考虑顾客是否有合理的砍价理由（例如大量购买、准确指出商品缺点、态度讨喜），最后决定如何回应。`,
            buildStoryLanguageInstruction(storyLanguage),
            `用上面指定的语言写一至三句符合店主性格的对白。最后必须单独一行输出以下标签之一：`,
            `[[KETQUA giảm=X]]（决定让价时使用，X 是本次购物新的总优惠百分比，不超过 25） | [[KETQUA tặng=库存中显示的完整商品名称]]（罕见） | [[KETQUA không]]（其余所有情况，包括仅询问商品或闲聊）。`,
          ].join('\n'),
        },
        { role: 'user', content: q },
      ], { temperature: 0.7, maxTokens: 300 })

      const tagMatch = raw.match(/\[\[\s*KETQUA\s+([^\]]+?)\s*\]\]/i)
      const speech = raw.replace(/\[\[\s*KETQUA[^\]]*\]\]/gi, '').trim()
      setChatLog((l) => [...l, { who: 'npc', text: speech || '…' }])
      // 第 39 版，高亮店主提到或库存查询命中的商品，并滚动到首个结果。
      const named = items.filter((it) => {
        if (!speech) return false
        const lowerSpeech = speech.toLowerCase()
        const internal = it.name.toLowerCase().split(' (')[0]
        const shown = displayOf(it).name.toLowerCase().split(/[（(]/)[0].trim()
        return lowerSpeech.includes(internal) || (shown && lowerSpeech.includes(shown))
      })
      const rec = [...new Set([...named, ...matches].map((it) => it.id))]
      if (rec.length) {
        setHighlighted(rec)
        setOnlyHighlighted(true)
        // 渲染结束后滚动到首件商品。
        setTimeout(() => {
          const el = itemRefs.current[rec[0]]
          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }, 60)
      } else {
        setHighlighted([])
      }
      if (tagMatch) {
        const body = tagMatch[1].trim()
        const giam = body.match(/giảm\s*=\s*(\d+)/i) ?? body.match(/giam\s*=\s*(\d+)/i)
        const tang = body.match(/tặng\s*=\s*(.+)$/i) ?? body.match(/tang\s*=\s*(.+)$/i)
        if (giam) {
          const pct = Math.min(25, parseInt(giam[1], 10) || 0)
          if (pct > discount) setDiscount(pct)
          else refusedRef.current += 1
        } else if (tang) {
          const giftName = tang[1].trim().toLowerCase()
          const target = items.find((it) => it.name.toLowerCase().includes(giftName) || displayOf(it).name.toLowerCase().includes(giftName))
          if (target && !freebies.some((f) => f.id === target.id)) {
            setFreebies((f) => [...f, target])
          }
        } else {
          refusedRef.current += 1
        }
      }
    } catch (err) {
      setChatLog((l) => [...l, { who: 'npc', text: `(${tx('aiError', '调用 AI 失败')}: ${err.message})` }])
    } finally {
      setTalkBusy(false)
    }
  }

  // 第 28 版，打开商店时临时覆盖区域音乐，关闭后恢复。
  useEffect(() => {
    musicManager.pushOverride('shop', SHOP_TRACK_KEYS)
    return () => musicManager.popOverride('shop')
  }, [])

  const subtotal = useMemo(
    () => items.reduce((sum, it) => sum + (qty[it.id] ?? 0) * it.price, 0),
    [qty, items],
  )
  const total = Math.round(subtotal * (1 - discount / 100))
  const anyPicked = total > 0
  const overBudget = total > money

  function bump(id, delta) {
    setQty((q) => {
      const n = Math.max(0, (q[id] ?? 0) + delta)
      return { ...q, [id]: n }
    })
  }

  function buy() {
    if (!anyPicked || overBudget) return
    const bought = items.filter((it) => (qty[it.id] ?? 0) > 0).map((it) => ({ ...it, qty: qty[it.id] }))
    // 赠品按零价入包，不计入合计金额。
    for (const f of freebies) bought.push({ ...f, qty: 1, price: 0, gift: true })
    onFinish(bought, total)
  }

  const grouped = useMemo(() => {
    const g = {}
    for (const it of items) (g[it.category] ??= []).push(it)
    return g
  }, [items])

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.65)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 100,
        padding: 20,
      }}
    >
      <div
        className="panel"
        style={{
          width: 'min(520px, 100%)',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--bg-panel-raised)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <span className="page-title" style={{ margin: 0 }}>
            🛒 {shopInfo.name}
          </span>
          {/* 第 64 版，“隐藏”只收起窗口，不推进剧情，仍可重新打开。 */}
          <button
            className="btn"
            style={{ padding: '4px 10px' }}
            onClick={onClose}
            title={tx('hideTitle', '暂时收起价目表，不做决定；剧情不会继续，可再次打开商店。')}
          >
            {tx('hide', '✕ 隐藏（暂不决定）')}
          </button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-mid)', marginBottom: 6 }}>
          {tx('wallet', '你的钱包')}: <strong style={{ color: 'var(--amber)' }}>₽{money.toLocaleString(numberLocale)}</strong>
          {' · '}<span style={{ color: 'var(--text-dim)' }}>{items.length} {tx('items', '件商品')}{shopInfo.size ? ` · ${tx('size', '规模')} ${shopInfo.size}` : ''}</span>
          {discount > 0 && <span style={{ color: 'var(--mint)' }}> · {tx('bargained', '已砍价')} −{discount}%</span>}
        </div>

        {/* 第 37 版，向店主询价或砍价 */}
        <div style={{ border: '1px solid var(--line)', borderRadius: 8, padding: 8, marginBottom: 10, background: 'var(--bg-deep)' }}>
          {chatLog.length > 0 && (
            <div style={{ maxHeight: 120, overflowY: 'auto', marginBottom: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {chatLog.map((m, i) => (
                <div key={i} style={{ fontSize: 11.5, color: m.who === 'user' ? 'var(--text-hi)' : 'var(--mint)' }}>
                  <b>{m.who === 'user' ? tx('you', '你') : tx('shopkeeper', '店主')}:</b> {m.text}
                </div>
              ))}
            </div>
          )}
          <div style={{ display: 'flex', gap: 6 }}>
            <input
              value={talkInput}
              onChange={(e) => setTalkInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleAsk() }}
              placeholder={tx('askPlaceholder', '询问商品 / 砍价 / 和店主聊天…')}
              disabled={talkBusy}
              style={{ flex: 1, fontSize: 12 }}
            />
            <button className="btn" onClick={handleAsk} disabled={talkBusy || !talkInput.trim()} style={{ whiteSpace: 'nowrap' }}>
              {talkBusy ? '...' : tx('ask', '询问')}
            </button>
          </div>
          {freebies.length > 0 && (
            <div style={{ fontSize: 11, color: 'var(--mint)', marginTop: 6 }}>
              {tx('gift', '🎁 店主赠送：')} {freebies.map((f) => displayOf(f).name).join(', ')}
            </div>
          )}
        </div>

        {highlighted.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, fontSize: 11.5 }}>
            <span style={{ color: 'var(--mint)' }}>{tx('introducedPrefix', '✨ 店主刚刚介绍了')} {highlighted.length} {tx('introducedSuffix', '件商品。')}</span>
            <button
              className="btn"
              style={{ padding: '2px 10px', fontSize: 11, ...(onlyHighlighted ? { borderColor: 'var(--mint)', color: 'var(--mint)' } : {}) }}
              onClick={() => setOnlyHighlighted((v) => !v)}
            >
              {onlyHighlighted ? tx('showAll', '正在筛选 — 显示全部') : tx('onlyRecommended', '只显示推荐商品')}
            </button>
          </div>
        )}
        <div style={{ overflowY: 'auto', flex: 1, paddingRight: 4 }}>
          {Object.entries(grouped)
            .map(([cat, grpItems]) => [cat, onlyHighlighted ? grpItems.filter((it) => highlighted.includes(it.id)) : grpItems])
            .filter(([, grpItems]) => grpItems.length > 0)
            .map(([cat, grpItems]) => (
            <div key={cat} style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.1em', color: 'var(--amber)', marginBottom: 6 }}>
                ◆ {shopCategoryLabel(cat, uiLanguage, ALL_CATEGORY_LABELS[cat] ?? cat)} <span style={{ color: 'var(--text-dim)', fontWeight: 400 }}>({grpItems.length})</span>
              </div>
              {grpItems.map((it) => {
                const isRec = highlighted.includes(it.id)
                return (
                <div
                  key={it.id}
                  ref={(el) => { if (el) itemRefs.current[it.id] = el }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    border: `1px solid ${isRec ? 'var(--mint)' : 'var(--line)'}`,
                    background: isRec ? 'rgba(95,215,232,0.08)' : 'transparent',
                    borderRadius: 8,
                    padding: '7px 10px',
                    marginBottom: 6,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12.5 }}>
                      {displayOf(it).name}{' '}
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--amber)' }}>
                        ₽{it.price.toLocaleString(numberLocale)}
                      </span>
                    </div>
                    <div style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>{displayOf(it).desc}</div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                    <button className="btn" style={{ padding: '2px 9px' }} onClick={() => bump(it.id, -1)} disabled={!(qty[it.id] > 0)}>
                      −
                    </button>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12.5, width: 20, textAlign: 'center' }}>
                      {qty[it.id] ?? 0}
                    </span>
                    <button className="btn" style={{ padding: '2px 9px' }} onClick={() => bump(it.id, 1)}>
                      +
                    </button>
                  </div>
                </div>
                )
              })}
            </div>
          ))}
        </div>

        <div style={{ borderTop: '1px solid var(--line)', paddingTop: 10, marginTop: 4 }}>
          {discount > 0 && subtotal > 0 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: 'var(--text-dim)', marginBottom: 2 }}>
              <span>{tx('subtotal', '小计')}</span>
              <span style={{ fontFamily: 'var(--font-mono)', textDecoration: 'line-through' }}>₽{subtotal.toLocaleString(numberLocale)}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 8 }}>
            <span>{tx('total', '合计')}{discount > 0 ? ` (−${discount}%)` : ''}</span>
            <strong style={{ color: overBudget ? '#d94f4f' : 'var(--mint)', fontFamily: 'var(--font-mono)' }}>
              ₽{total.toLocaleString(numberLocale)}
              {overBudget && ` ${tx('insufficient', '（余额不足！）')}`}
            </strong>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn--primary" style={{ flex: 1 }} onClick={buy} disabled={!anyPicked || overBudget}>
              {tx('buyContinue', '购买并继续故事')}
            </button>
            <button
              className="btn"
              onClick={() => onFinish([], 0)}
              title={tx('noBuyTitle', '确认不购买任何东西，并让故事继续描写你离开商店。')}
            >
              {tx('noBuyContinue', '不购买并继续')}
            </button>
          </div>
          <div style={{ fontSize: 10.5, color: 'var(--text-dim)', marginTop: 6, lineHeight: 1.5 }}>
            {tx('footer', '“隐藏”只收起商店，剧情暂停且可重新打开；“不购买并继续”会确认离店并继续剧情。')}
          </div>
        </div>
      </div>
    </div>
  )
}
