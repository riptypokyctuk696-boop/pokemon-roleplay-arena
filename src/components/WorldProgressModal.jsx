import React, { useEffect, useState } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { getNotebook, subscribeNotebook } from '../utils/storyNotebook.js'
import { getGameMode, normalizeGameMode } from '../data/gameModes.js'

const statusLabel = { active: '进行中', completed: '已完成', failed: '失败', paused: '暂停' }

export default function WorldProgressModal({ onClose }) {
  const { worldProgress, setWorldProgress, storyTone, trainerCode } = useGame()
  const [tab, setTab] = useState('quests')
  const [notebook, setNotebook] = useState(() => getNotebook())
  const realistic = normalizeGameMode(storyTone) === 'realistic'
  useEffect(() => subscribeNotebook(() => setNotebook(getNotebook())), [])
  const tabs = [['quests', '任务'], ['badges', '徽章'], ['factions', '势力'], ['law', '法律'], ['npcs', 'NPC']]

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 96, padding: 16, display: 'grid', placeItems: 'center', background: 'rgba(2,7,11,.82)', backdropFilter: 'blur(8px)' }}>
      <div onClick={(event) => event.stopPropagation()} className="panel" style={{ width: 'min(900px, 97vw)', maxHeight: '92vh', overflow: 'hidden', padding: 0, borderRadius: 16 }}>
        <div style={{ padding: '15px 18px', borderBottom: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <div style={{ color: 'var(--amber)', fontSize: 10, fontWeight: 800, letterSpacing: '.14em' }}>世界进度 · {trainerCode}</div>
            <div className="page-title" style={{ margin: '3px 0 0' }}>旅程日志</div>
            <div style={{ fontSize: 10.5, color: 'var(--text-dim)' }}>{getGameMode(storyTone).label} · 按存档固定的数据</div>
          </div>
          <button className="btn" onClick={onClose}>✕ 关闭</button>
        </div>
        <div style={{ display: 'flex', gap: 6, padding: '10px 14px', borderBottom: '1px solid var(--line)', overflowX: 'auto' }}>
          {tabs.map(([key, label]) => <button key={key} className="btn" onClick={() => setTab(key)} style={{ color: tab === key ? 'var(--amber)' : undefined, whiteSpace: 'nowrap' }}>{label}</button>)}
        </div>
        <div style={{ padding: 16, overflowY: 'auto', maxHeight: 'calc(92vh - 145px)' }}>
          {tab === 'quests' && (
            <div style={{ display: 'grid', gap: 9 }}>
              {worldProgress.quests.length === 0 && <Empty text="暂无任务。正文中接受委托后，日志会自动记录目标、委托人和奖励。" />}
              {worldProgress.quests.map((quest) => (
                <Card key={quest.id} title={quest.title} badge={statusLabel[quest.status] ?? quest.status}>
                  {quest.objective && <div>目标： {quest.objective}</div>}
                  {quest.giver && <div>发布者： {quest.giver}</div>}
                  {quest.reward && <div>预计奖励： {quest.reward}</div>}
                  <select disabled={realistic} title={realistic ? '现实模式只会根据正文剧情更新任务。' : '沙盒模式允许手动调整。'} value={quest.status} onChange={(event) => setWorldProgress((cur) => ({ ...cur, quests: cur.quests.map((item) => item.id === quest.id ? { ...item, status: event.target.value } : item) }))} style={{ marginTop: 8 }}>
                    {Object.entries(statusLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select>
                </Card>
              ))}
            </div>
          )}
          {tab === 'badges' && (
            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, color: 'var(--text-mid)', fontSize: 12 }}>
                <input type="checkbox" checked={worldProgress.badgeTracking} onChange={(event) => setWorldProgress((cur) => ({ ...cur, badgeTracking: event.target.checked }))} />
                在沙盒旅程中追踪徽章（可以关闭并完全忽略）
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(190px,1fr))', gap: 9 }}>
                {worldProgress.badges.length === 0 && <Empty text="尚未记录任何徽章。" />}
                {worldProgress.badges.map((badge) => <Card key={badge.id} title={`🏅 ${badge.name}`} badge={badge.region || '地区未知'}>{badge.gym && <div>{badge.gym}</div>}{badge.leader && <div>道馆馆主： {badge.leader}</div>}</Card>)}
              </div>
            </div>
          )}
          {tab === 'factions' && <div style={{ display: 'grid', gap: 9 }}>{worldProgress.factions.length === 0 ? <Empty text="尚未与任何势力形成显著声望。" /> : worldProgress.factions.map((faction) => <Card key={faction.id} title={faction.name} badge={`${faction.reputation > 0 ? '+' : ''}${faction.reputation}`}><meter min="-100" max="100" value={faction.reputation} style={{ width: '100%' }} />{faction.note && <div>{faction.note}</div>}</Card>)}</div>}
          {tab === 'law' && (
            <Card title={`通缉等级 ${worldProgress.wanted.level}/5`} badge={`${worldProgress.wanted.bounty || 0} 悬赏金额`}>
              <div>适用地区： {worldProgress.wanted.regions.join(', ') || '没有'}</div>
              <div style={{ marginTop: 8, color: 'var(--text-dim)' }}>{worldProgress.wanted.level ? '警方、居民和各势力会根据该等级作出反应；现实模式的后果最严格。' : '法律记录清白。'}</div>
              {worldProgress.wanted.history.slice().reverse().map((event, index) => <div key={`${event.turn}-${index}`} style={{ marginTop: 7, paddingTop: 7, borderTop: '1px solid var(--line)' }}>{event.delta > 0 ? '▲' : '▼'} {event.reason} {event.region && `· ${event.region}`}</div>)}
            </Card>
          )}
          {tab === 'npcs' && <div style={{ display: 'grid', gap: 9 }}>{notebook.npcs.length === 0 ? <Empty text="尚未遇到有名字的 NPC。" /> : notebook.npcs.map((npc) => <Card key={npc.id || npc.name} title={npc.name} badge={npc.id}><div>已遇见 {npc.encounters || 0} 次 · 对战 {npc.battles || 0} 场</div>{npc.team?.length > 0 && <div style={{ marginTop: 5 }}>固定队伍： {npc.team.map((mon) => `${mon.species} Lv${mon.level}`).join(', ')}</div>}</Card>)}</div>}
        </div>
      </div>
    </div>
  )
}

function Empty({ text }) { return <div style={{ border: '1px dashed var(--line)', borderRadius: 10, padding: 14, color: 'var(--text-dim)', fontSize: 12 }}>{text}</div> }
function Card({ title, badge, children }) { return <div style={{ border: '1px solid var(--line)', borderRadius: 11, padding: 12, background: 'var(--bg-deep)', color: 'var(--text-mid)', fontSize: 11.5, lineHeight: 1.65 }}><div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 5 }}><b style={{ color: 'var(--text-hi)', fontSize: 13 }}>{title}</b>{badge && <span style={{ color: 'var(--amber)', fontFamily: 'var(--font-mono)', fontSize: 10 }}>{badge}</span>}</div>{children}</div> }
