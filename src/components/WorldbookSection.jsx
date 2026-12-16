import React, { useRef, useState } from 'react'
import { useGame } from '../context/GameContext.jsx'
import { getWorldbookBooks, normalizeWorldbookCollection, parseWorldbook } from '../utils/worldbook.js'
import { translateUiText } from '../i18n/uiLanguage.js'

function importedBookId(fileName, index) {
  const safe = String(fileName ?? 'worldbook').toLowerCase().replace(/[^a-z0-9\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '')
  return `wb-${Date.now()}-${index}-${safe || 'worldbook'}`
}

// 第 146 版，支持同时导入多本世界书。每份文件单独保存，所有启用的世界书一起参与主提示词的关键词匹配。
export default function WorldbookSection() {
  const { worldbook, setWorldbook, uiLanguage } = useGame()
  const fileRef = useRef(null)
  const [error, setError] = useState(null)
  const [ok, setOk] = useState(null)
  const books = getWorldbookBooks(worldbook)
  const totalEntries = books.reduce((sum, book) => sum + book.entries.length, 0)
  const totalConstants = books.reduce((sum, book) => sum + book.entries.filter((entry) => entry.constant && !entry.disable).length, 0)

  const tr = (text) => translateUiText(text, uiLanguage)

  async function handleFiles(event) {
    const files = Array.from(event.target.files ?? [])
    if (!files.length) return
    setError(null)
    setOk(null)
    try {
      const imported = []
      for (let index = 0; index < files.length; index += 1) {
        const file = files[index]
        const text = await file.text()
        const json = JSON.parse(text)
        const parsed = parseWorldbook(json)
        if (!parsed.entries.length) {
          throw new Error(`${file.name}: ${tr('文件中没有有效条目（需要 SillyTavern World Info 格式：{ entries: {...} }）。')}`)
        }
        imported.push({
          ...parsed,
          id: importedBookId(file.name, index),
          sourceFileName: file.name,
          disabled: false,
        })
      }

      setWorldbook((current) => {
        const currentBooks = getWorldbookBooks(current)
        const nextBooks = [...currentBooks]
        for (const incoming of imported) {
          // 重新导入同一文件时更新原书，避免重复记录。
          const at = nextBooks.findIndex((book) => book.sourceFileName && book.sourceFileName === incoming.sourceFileName)
          if (at >= 0) nextBooks[at] = { ...incoming, id: nextBooks[at].id, disabled: nextBooks[at].disabled }
          else nextBooks.push(incoming)
        }
        return normalizeWorldbookCollection({ books: nextBooks })
      })
      const entries = imported.reduce((sum, book) => sum + book.entries.length, 0)
      setOk(`已添加 ${imported.length} 本世界书，共 ${entries} 个条目。所有已启用世界书的条目都会在触发时提供给 AI。`)
    } catch (err) {
      setError(`${tr('无法读取文件')}: ${err.message}`)
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  function updateBook(bookId, updater) {
    setWorldbook((current) => ({
      books: getWorldbookBooks(current).map((book) => book.id === bookId ? updater(book) : book),
    }))
  }

  function removeBook(bookId) {
    setWorldbook((current) => ({ books: getWorldbookBooks(current).filter((book) => book.id !== bookId) }))
    setOk(tr('已删除世界书。'))
  }

  return (
    <div className="field">
      <label>{tr('世界书（World Info / Lorebook）')}</label>
      <small>
        {tr('可以同时导入多个 SillyTavern 导出的 .json 文件。系统会一起扫描所有已启用的世界书。“始终启用”的条目会固定加入提示词，关键词条目则由近期剧情触发。若世界书与 Bulbapedia 冲突，AI 优先采用世界书。')}
      </small>
      <div className="btn-row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
        <button className="btn btn--primary" onClick={() => fileRef.current?.click()}>
          {tr('添加世界书（.json）')}
        </button>
        <input ref={fileRef} type="file" accept=".json" multiple onChange={handleFiles} style={{ display: 'none' }} />
        {books.length > 0 && (
          <button className="btn" onClick={() => { setWorldbook({ books: [] }); setOk(tr('已删除全部世界书。')) }}>
            {tr('删除所有世界书')}
          </button>
        )}
      </div>

      {books.length > 0 && (
        <small style={{ display: 'block', marginTop: 5 }}>
          {tr('已载入')}: <b>{books.length}</b> worldbook · <b>{totalEntries}</b> 个条目 · <b>{totalConstants}</b> {tr('始终启用')}
        </small>
      )}
      {error && <small style={{ display: 'block', marginTop: 6, color: '#d94f4f' }}>{error}</small>}
      {ok && <small style={{ display: 'block', marginTop: 6, color: 'var(--mint)' }}>{ok}</small>}

      {books.length > 0 && (
        <div style={{ marginTop: 10, display: 'grid', gap: 8 }}>
          {books.map((book) => {
            const enabledEntries = book.entries.filter((entry) => !entry.disable).length
            const constants = book.entries.filter((entry) => entry.constant && !entry.disable).length
            return (
              <details
                key={book.id}
                style={{ border: '1px solid var(--line)', borderRadius: 8, background: 'var(--bg-deep)', opacity: book.disabled ? 0.58 : 1 }}
              >
                <summary style={{ cursor: 'pointer', padding: '9px 10px', display: 'flex', gap: 8, alignItems: 'center', listStyle: 'none' }}>
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    <b translate="no" data-ui-no-translate="true">{book.name || '世界书'}</b>
                    <span style={{ color: 'var(--text-dim)', fontSize: 11.5 }}> · {enabledEntries}/{book.entries.length} 个条目 · ★ {constants}</span>
                  </span>
                  <span className="status-pill">{book.disabled ? tr('已停用') : tr('已启用')}</span>
                </summary>
                <div style={{ borderTop: '1px solid var(--line)', padding: 9 }}>
                  <div className="btn-row" style={{ gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                    <button
                      className="btn"
                      style={{ padding: '4px 9px', fontSize: 11 }}
                      onClick={() => updateBook(book.id, (current) => ({ ...current, disabled: !current.disabled }))}
                    >
                      {book.disabled ? tr('启用世界书') : tr('停用世界书')}
                    </button>
                    <button className="btn" style={{ padding: '4px 9px', fontSize: 11 }} onClick={() => removeBook(book.id)}>
                      {tr('删除此世界书')}
                    </button>
                  </div>
                  <div style={{ maxHeight: 230, overflowY: 'auto', border: '1px solid var(--line)', borderRadius: 7 }}>
                    {book.entries.slice(0, 200).map((entry, entryIndex) => (
                      <div key={`${book.id}-${entry.uid}-${entryIndex}`} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 9px', fontSize: 11.5, borderBottom: '1px solid var(--line)', opacity: entry.disable ? 0.45 : 1 }}>
                        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {entry.constant && <span style={{ color: 'var(--amber)' }}>★ </span>}
                          {entry.comment || (entry.keys[0] ?? tr('（无名称）'))}
                          {entry.keys.length > 0 && <span style={{ color: 'var(--text-dim)' }}> · {entry.keys.slice(0, 4).join(', ')}</span>}
                        </span>
                        <button
                          className="btn"
                          style={{ padding: '1px 8px', fontSize: 10.5 }}
                          onClick={() => updateBook(book.id, (current) => ({
                            ...current,
                            entries: current.entries.map((item, index) => index === entryIndex ? { ...item, disable: !item.disable } : item),
                          }))}
                        >
                          {entry.disable ? tr('开启') : tr('关闭')}
                        </button>
                      </div>
                    ))}
                    {book.entries.length > 200 && (
                      <div style={{ padding: '6px 10px', fontSize: 11, color: 'var(--text-dim)' }}>
                        … +{book.entries.length - 200} {tr('个其他条目（仍然有效）。')}
                      </div>
                    )}
                  </div>
                </div>
              </details>
            )
          })}
        </div>
      )}
    </div>
  )
}
