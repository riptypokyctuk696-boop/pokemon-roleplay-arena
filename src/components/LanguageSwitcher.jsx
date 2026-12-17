import React from 'react'
import { UI_LANGUAGES } from '../i18n/uiLanguage.js'

// 此发行版使用单一界面语言，剧情预设仍可指定其他输出语言。
export default function LanguageSwitcher({ compact = false, fixed = false }) {
  const current = UI_LANGUAGES[0]
  return (
    <div className={`language-switcher${fixed ? ' language-switcher--fixed' : ''}`} data-ui-language-control="true" translate="no">
      <span lang={current.htmlLang} title="界面语言为简体中文，剧情语言可在预设中指定">
        {compact ? current.short : current.label}
      </span>
    </div>
  )
}
