import React from 'react'
import type { AppContextValue } from '../App'

export default function MobileCenter({ ctx }: { ctx: AppContextValue }) {
  const status = ctx.gateway
  const copy = async () => {
    if (!status) return
    await navigator.clipboard.writeText(status.url)
    ctx.notify('移动端地址已复制')
  }
  return (
    <div className="page mobile-page">
      <section className="panel pair-panel">
        <div className="panel-head"><div><h3>手机扫码控制</h3><p>仅局域网访问；手机与电脑需连接同一 Wi-Fi</p></div><span className={`status-chip ${status?.running ? 'ok' : ''}`}>{status?.running ? 'RUNNING' : 'STOPPED'}</span></div>
        <div className="qr-block">
          <div className="qr-frame">{status?.qrDataUrl ? <img src={status.qrDataUrl} alt="mobile pairing QR" /> : <div className="qr-placeholder">QR<br />LOADING</div>}</div>
          <div className="pair-info">
            <h4>扫码后即可控制</h4>
            <ul>
              <li>查看和上传素材</li>
              <li>创建与修改营销计划</li>
              <li>运行任务与生成内容</li>
              <li>导出 Word / PDF / PPT / MP4</li>
              <li>调用 AI 助手指令</li>
            </ul>
            <code>{status?.url || '网关未启动'}</code>
            <div className="pair-actions">
              <button className="ghost-btn" onClick={() => void copy()}>复制地址</button>
              <button className="ghost-btn" onClick={() => void window.agent.gateway.start().then(ctx.setGateway).then(ctx.refresh)}>启动网关</button>
              <button className="danger-btn" onClick={() => void window.agent.gateway.stop().then(ctx.setGateway).then(ctx.refresh)}>停止网关</button>
            </div>
            <div className="pair-token"><small>配对令牌</small><b>{status?.token || '-'}</b><span>端口 {status?.port || '-'} · {status?.lanIp || '-'}</span></div>
          </div>
        </div>
      </section>
      <section className="panel">
        <div className="panel-head"><h3>移动端能力映射</h3></div>
        <div className="capability-grid">
          {['素材管理', '计划管理', '任务控制', '内容生成', '视频中心', '模板拆解', '导出中心', '模型配置', 'AI 助手', '状态监控'].map((item) => (
            <div className="capability-card" key={item}><span>▦</span><b>{item}</b><small>REMOTE READY</small></div>
          ))}
        </div>
      </section>
    </div>
  )
}
