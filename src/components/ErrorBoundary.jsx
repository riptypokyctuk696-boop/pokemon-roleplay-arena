import React from 'react'

// 第 39 版，错误边界
// 捕获运行时异常，显示错误详情和重试按钮，避免对战等页面出错后 React 卸载整棵组件树造成黑屏。

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { error: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    console.error('[ErrorBoundary] 运行时错误：', error, info)
  }

  render() {
    if (this.state.error) {
      return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div className="panel" style={{ maxWidth: 560 }}>
            <h2 className="page-title" style={{ color: '#d94f4f' }}>发生错误</h2>
            <p style={{ fontSize: 13, color: 'var(--text-mid)', lineHeight: 1.6 }}>
              部分界面出现运行时错误。故事和配置仍保存在浏览器的 localStorage 中，点击“重试”即可重新加载界面。
            </p>
            <pre style={{ fontSize: 11, color: '#d94f4f', background: 'var(--bg-deep)', border: '1px solid var(--line)', borderRadius: 8, padding: 10, overflowX: 'auto', whiteSpace: 'pre-wrap' }}>
              {String(this.state.error?.message ?? this.state.error)}
            </pre>
            <div className="btn-row" style={{ marginTop: 12 }}>
              <button className="btn btn--primary" onClick={() => this.setState({ error: null })}>
                重试
              </button>
              <button className="btn" onClick={() => window.location.reload()}>
                重新加载页面
              </button>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
