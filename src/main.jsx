import { recoverGameplay } from './services/gameplayLedger.js'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import MusicController from './components/MusicController.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import UiLanguageRuntime from './components/UiLanguageRuntime.jsx'
import { GameProvider } from './context/GameContext.jsx'
import './index.css'
import './broadcast.css'

recoverGameplay()
ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
    <GameProvider>
      {/** 在应用根节点管理背景音乐，使标题、剧情、开发和设置页都能播放，避免受 App 提前返回影响。 */}
      <MusicController />
      <UiLanguageRuntime />
      <App />
    </GameProvider>
    </ErrorBoundary>
  </React.StrictMode>,
)
