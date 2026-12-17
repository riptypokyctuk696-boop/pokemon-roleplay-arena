import { useEffect } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { UI_LANGUAGES } from '../i18n/uiLanguage.js'

export default function UiLanguageRuntime() {
  const { uiLanguage } = useGame()

  useEffect(() => {
    const info = UI_LANGUAGES.find((entry) => entry.key === uiLanguage) ?? UI_LANGUAGES[0]
    document.documentElement.lang = info.htmlLang
    document.documentElement.dataset.uiLanguage = uiLanguage
    // 界面由组件提供中文。只在已知的目录字段上查译名，以保留玩家原文和自定义名称。
  }, [uiLanguage])

  return null
}
