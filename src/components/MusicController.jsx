import { useEffect } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { musicManager } from '../utils/musicManager.js'
import {
  resolveAreaTrackKeys,
  resolveBattleTrackKeys,
  resolveSceneTrackKeys,
  resolveTimeOfDayTrackKeys,
  TITLE_TRACK_KEYS,
} from '../data/musicTracks.js'

// 第 28 版，后台音乐控制组件
// 在 App 中挂载一次，根据全局状态调用 musicManager。
// 主界面、开发者页面和设置页播放标题音乐。
// 游戏中按位置选择音乐，曲目相同时不中断播放。
// 进入对战后按对手等级和类型覆盖音乐。pushOverride 按曲目键去重，敌方 HP 改变不会重启播放。
// 商店和动画式对战在各自组件中管理临时音乐。

export default function MusicController() {
  const { gameStarted, battleOpen, enemyMon, playerLocation, messages, storyDate } = useGame()

  // 默认音乐在主界面和地图区域之间切换。
  useEffect(() => {
    musicManager.setBase(gameStarted ? resolveAreaTrackKeys(playerLocation) : TITLE_TRACK_KEYS)
  }, [gameStarted, playerLocation])

  // 第 67 版，根据最新剧情切换宝可梦中心、露营、道馆和冠军战音乐。无法识别场景时先按时段选择，再按地点选择。
  const lastAiText = (() => {
    for (let i = (messages?.length ?? 0) - 1; i >= 0; i--) {
      if (messages[i].role === 'assistant') return messages[i].content ?? ''
    }
    return ''
  })()

  useEffect(() => {
    if (!gameStarted || battleOpen) {
      musicManager.popOverride('scene')
      return
    }
    const scene = resolveSceneTrackKeys(lastAiText) ?? resolveTimeOfDayTrackKeys(storyDate?.part)
    if (scene) musicManager.pushOverride('scene', scene)
    else musicManager.popOverride('scene')
  }, [gameStarted, battleOpen, lastAiText, storyDate?.part])

  // 回合制对战打开时切换战斗音乐，关闭时恢复。
  useEffect(() => {
    if (battleOpen && enemyMon) {
      // 传入正文以区分道馆战、冠军战和野外对战。
      musicManager.pushOverride('turn-battle', resolveBattleTrackKeys(enemyMon, lastAiText))
    } else {
      musicManager.popOverride('turn-battle')
    }
  }, [battleOpen, enemyMon, lastAiText])

  // 整个应用卸载或热更新时清除对战音乐覆盖。
  useEffect(() => () => { musicManager.popOverride('turn-battle'); musicManager.popOverride('scene') }, [])

  return null
}
