import React, { useState } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { buildMonSmart } from '../data/pokemonSpecies.js'
import { detectMentionedArea, getArea, getRegion } from '../data/regions.js'
import { BODY_PARTS, bodyPartLabel } from './BodyFigure.jsx'
import BodyFigure from './BodyFigure.jsx'
import PlayerHUD from './PlayerHUD.jsx'
import RegionMap from './RegionMap.jsx'
import SidePicker from './SidePicker.jsx'
import ShopModal from './ShopModal.jsx'

// 开发者模式，界面测试
// 实时预览正式游戏的左侧状态栏，支持修改档案、各部位伤势、队伍和 NPC 关系，查看宝可梦详情并测试正文地点识别。
// 所有修改都直接写入 GameContext，在正式游戏中同样生效。

function Row({ label, children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
      <span style={{ fontSize: 11.5, color: 'var(--text-dim)', width: 78, flexShrink: 0 }}>{label}</span>
      {children}
    </div>
  )
}

export default function UiTester() {
  const {
    playerName,
    setPlayerName,
    playerProfile,
    setPlayerProfile,
    bodyStatus,
    setBodyStatus,
    party,
    setParty,
    relationships,
    setRelationships,
    playerLocation,
    setPlayerLocation,
    pokedexSpecies,
    movesDb,
    inventory,
    setInventory,
  } = useGame()

  // 队伍
  const [pickSpecies, setPickSpecies] = useState(null)
  const [pickLevel, setPickLevel] = useState(20)

  // 关系
  const [npcName, setNpcName] = useState('')
  const [npcAffinity, setNpcAffinity] = useState(0)
  const [npcNote, setNpcNote] = useState('')

  // 地点识别测试
  const [locText, setLocText] = useState('')
  const [locResult, setLocResult] = useState(null) // {found, moved, area, region} | null

  // 商店测试
  const [shopOpen, setShopOpen] = useState(false)
  const [lastShopResult, setLastShopResult] = useState(null)

  function addToParty() {
    if (!pickSpecies || party.length >= 6) return
    setParty([...party, buildMonSmart(pickSpecies, pickLevel, movesDb)])
  }

  function addNpc() {
    const name = npcName.trim()
    if (!name) return
    setRelationships([
      ...relationships,
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name, affinity: npcAffinity, note: npcNote.trim() },
    ])
    setNpcName('')
    setNpcNote('')
    setNpcAffinity(0)
  }

  function runLocTest() {
    const detected = detectMentionedArea(locText, playerLocation)
    if (detected) {
      setPlayerLocation(detected)
      const area = getArea(detected.regionKey, detected.areaKey)
      const region = getRegion(detected.regionKey)
      setLocResult({ found: true, area, region })
    } else {
      setLocResult({ found: false })
    }
  }

  return (
    <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
      {/* 与正式游戏共用的状态栏实时预览 */}
      <div style={{ flexShrink: 0, border: '1px dashed var(--amber)', borderRadius: 10, overflow: 'hidden' }}>
        <div style={{ fontSize: 10, color: 'var(--amber)', textAlign: 'center', padding: '4px 0', borderBottom: '1px dashed var(--amber)' }}>
          状态栏预览（点击宝可梦格子查看详情）
        </div>
        <PlayerHUD />
      </div>

      {/* 控制面板 */}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="panel">
          <h3 style={{ margin: '0 0 10px', fontSize: 14 }}>玩家档案</h3>
          <Row label="姓名">
            <input value={playerName} onChange={(e) => setPlayerName(e.target.value)} placeholder="训练家姓名" />
          </Row>
          <Row label="年龄">
            <input
              type="number"
              value={playerProfile.age}
              onChange={(e) => setPlayerProfile({ ...playerProfile, age: Number(e.target.value) || 0 })}
              style={{ width: 90 }}
            />
          </Row>
          <Row label="金钱（₽）">
            <input
              type="number"
              value={playerProfile.money}
              onChange={(e) => setPlayerProfile({ ...playerProfile, money: Number(e.target.value) || 0 })}
              style={{ width: 140 }}
            />
          </Row>
          <Row label="头像地址">
            <input
              value={playerProfile.avatarUrl}
              onChange={(e) => setPlayerProfile({ ...playerProfile, avatarUrl: e.target.value })}
              placeholder="https://...（建议使用正方形图片）"
              style={{ flex: 1 }}
            />
          </Row>
        </div>

        <div className="panel">
          <h3 style={{ margin: '0 0 4px', fontSize: 14 }}>各部位生命状态（写实模式）</h3>
          <p style={{ fontSize: 11, color: 'var(--text-dim)', margin: '0 0 10px' }}>
            拖动滑块，或直接点击图中的身体部位，使伤势增加 25 点，达到上限后循环回到 0。灰色表示健康，黄色轻伤，橙色中伤，红色重伤，深红色危重，黑色表示部位缺失。
          </p>
          <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
            <BodyFigure
              bodyStatus={bodyStatus}
              size={110}
              onPartClick={(k) => setBodyStatus({ ...bodyStatus, [k]: bodyStatus[k] >= 100 ? 0 : Math.min(100, bodyStatus[k] + 25) })}
            />
            <div style={{ flex: 1 }}>
              {BODY_PARTS.map((p) => (
                <div key={p.key} style={{ marginBottom: 6 }}>
                  <label style={{ fontSize: 11 }}>
                    {p.label}: {bodyStatus[p.key]}/100 ({bodyPartLabel(bodyStatus[p.key])})
                  </label>
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={bodyStatus[p.key]}
                    onChange={(e) => setBodyStatus({ ...bodyStatus, [p.key]: Number(e.target.value) })}
                  />
                </div>
              ))}
              <div className="btn-row" style={{ marginTop: 8 }}>
                <button
                  className="btn"
                  onClick={() => setBodyStatus({ head: 0, torso: 0, leftArm: 0, rightArm: 0, leftLeg: 0, rightLeg: 0 })}
                >
                  全部恢复
                </button>
                <button
                  className="btn"
                  onClick={() =>
                    setBodyStatus(
                      Object.fromEntries(BODY_PARTS.map((p) => [p.key, Math.floor(Math.random() * 101)])),
                    )
                  }
                >
                  随机伤势
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="panel">
          <h3 style={{ margin: '0 0 10px', fontSize: 14 }}>队伍（{party.length}/6)</h3>
          <SidePicker
            label="添加宝可梦到队伍"
            species={pickSpecies}
            onChangeSpecies={setPickSpecies}
            level={pickLevel}
            onChangeLevel={setPickLevel}
            pokedexSpecies={pokedexSpecies}
          />
          <div className="btn-row">
            <button className="btn btn--primary" onClick={addToParty} disabled={!pickSpecies || party.length >= 6}>
              加入队伍
            </button>
            <button className="btn" onClick={() => setParty([])} disabled={party.length === 0}>
              清空队伍
            </button>
          </div>
          {party.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 10 }}>
              {party.map((mon, i) => (
                <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                  <span>
                    {i + 1}. {mon.name} Lv{mon.level}
                  </span>
                  <button className="btn" style={{ fontSize: 10, padding: '2px 8px' }} onClick={() => setParty(party.filter((_, j) => j !== i))}>
                    移除
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="panel">
          <h3 style={{ margin: '0 0 10px', fontSize: 14 }}>NPC 关系（好感度 -100 至 100）</h3>
          <Row label="NPC 姓名">
            <input value={npcName} onChange={(e) => setNpcName(e.target.value)} placeholder="例如 小霞" />
          </Row>
          <Row label={`好感度： ${npcAffinity}`}>
            <input type="range" min="-100" max="100" value={npcAffinity} onChange={(e) => setNpcAffinity(Number(e.target.value))} style={{ flex: 1 }} />
          </Row>
          <Row label="备注">
            <input value={npcNote} onChange={(e) => setNpcNote(e.target.value)} placeholder="例如 华蓝道馆馆主" style={{ flex: 1 }} />
          </Row>
          <div className="btn-row">
            <button className="btn btn--primary" onClick={addNpc} disabled={!npcName.trim()}>
              添加 NPC
            </button>
            <button className="btn" onClick={() => setRelationships([])} disabled={relationships.length === 0}>
              全部删除
            </button>
          </div>
          {relationships.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 10 }}>
              {relationships.map((r) => (
                <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12 }}>
                  <span>
                    {r.name} ({r.affinity > 0 ? '+' : ''}
                    {r.affinity})
                  </span>
                  <button
                    className="btn"
                    style={{ fontSize: 10, padding: '2px 8px' }}
                    onClick={() => setRelationships(relationships.filter((x) => x.id !== r.id))}
                  >
                    移除
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="panel">
          <h3 style={{ margin: '0 0 10px', fontSize: 14 }}>商店测试（购物车）</h3>
          <p style={{ fontSize: 11, color: 'var(--text-dim)', margin: '0 0 8px' }}>
            打开剧情中使用的购物车界面。正式游玩时，玩家进入商店后，AI 会插入 [[SHOP 店名]] 标签，界面随即显示 🛒 按钮。为了测试整个购买流程，这里会实际扣除玩家的金钱并将商品加入背包。
          </p>
          <div className="btn-row">
            <button className="btn btn--primary" onClick={() => setShopOpen(true)}>
              打开测试商店（余额 ₽{Number(playerProfile.money).toLocaleString('zh-CN')})
            </button>
            <button className="btn" onClick={() => setInventory([])} disabled={inventory.length === 0}>
              清空背包
            </button>
          </div>
          {lastShopResult && (
            <div className="status-pill status-pill--ok" style={{ display: 'block', width: 'fit-content', marginTop: 10 }}>
              {lastShopResult}
            </div>
          )}
          {inventory.length > 0 && (
            <div style={{ marginTop: 10, fontSize: 12 }}>
              背包： {inventory.map((it) => `${it.name} x${it.qty}`).join(', ')}
            </div>
          )}
          {shopOpen && (
            <ShopModal
              shopName="友好商店（开发测试）"
              money={Number(playerProfile.money)}
              onClose={() => setShopOpen(false)}
              onFinish={(bought, total) => {
                setShopOpen(false)
                if (bought.length === 0) {
                  setLastShopResult('未购买商品，已离开商店。')
                  return
                }
                setPlayerProfile({ ...playerProfile, money: Math.max(0, Number(playerProfile.money) - total) })
                let inv = [...inventory]
                for (const b of bought) {
                  const i = inv.findIndex((x) => x.id === b.id)
                  if (i >= 0) inv[i] = { ...inv[i], qty: inv[i].qty + b.qty }
                  else inv.push({ id: b.id, name: b.name, qty: b.qty })
                }
                setInventory(inv)
                setLastShopResult(`已购买 ${bought.map((b) => `${b.name} x${b.qty}`).join(', ')} — 合计 ₽${total.toLocaleString('zh-CN')}.`)
              }}
            />
          )}
        </div>

        <div className="panel">
          <h3 style={{ margin: '0 0 4px', fontSize: 14 }}>地图位置识别测试</h3>
          <p style={{ fontSize: 11, color: 'var(--text-dim)', margin: '0 0 8px' }}>
            粘贴一段正文并点击“识别位置”，检查应用识别出的地区和区域。结果会直接应用到实际位置和状态栏。下方的完整地图可供对照及手动调整。
          </p>
          <textarea
            value={locText}
            onChange={(e) => setLocText(e.target.value)}
            placeholder='例如“一行人穿过岩山隧道（Rock Tunnel），手电筒的光束扫过潮湿的岩壁……”'
            style={{ width: '100%', minHeight: 60, marginBottom: 8 }}
          />
          <button className="btn btn--primary" onClick={runLocTest} disabled={!locText.trim()}>
            识别位置
          </button>
          {locResult && (
            <div
              className={`status-pill ${locResult.found ? 'status-pill--ok' : 'status-pill--error'}`}
              style={{ display: 'block', width: 'fit-content', marginTop: 10 }}
            >
              {locResult.found
                ? `识别结果： ${locResult.area.name} — 地区 ${locResult.region.name} (第 ${locResult.region.gen})，野生 Lv${locResult.area.level[0]}-${locResult.area.level[1]}`
                : '没有识别到地名，或角色仍在当前区域。'}
            </div>
          )}
          <div style={{ marginTop: 12 }}>
            <RegionMap location={playerLocation} onSetLocation={setPlayerLocation} />
          </div>
        </div>
      </div>
    </div>
  )
}
