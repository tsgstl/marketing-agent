import React, { useState } from 'react'
import type { AssistantIntent } from '../../shared/types'
import type { AppContextValue } from '../App'

type Message = { role: 'user' | 'agent'; text: string; at: string }

export default function AIAssistant({ ctx, onClose }: { ctx: AppContextValue; onClose: () => void }) {
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState<Message[]>([
    { role: 'agent', text: '我是全站智能助手。可以说：打开视频中心 / 创建计划 / 生成计划 / 运行任务 / 导出PDF / 切换模型 / 搜索素材。', at: new Date().toISOString() }
  ])

  const send = async () => {
    const text = input.trim()
    if (!text) return
    setInput('')
    setMessages((items) => [...items, { role: 'user', text, at: new Date().toISOString() }])
    try {
      const result = await window.agent.assistant.command(text)
      setMessages((items) => [...items, { role: 'agent', text: result.message, at: new Date().toISOString() }])
      if ((result as { intent?: AssistantIntent }).intent === 'navigate') {
        const page = (result as { page?: string }).page
        if (['dashboard', 'materials', 'plans', 'content', 'video', 'capture', 'settings', 'mobile'].includes(page || '')) ctx.setPage(page as never)
      }
      await ctx.refresh()
    } catch (error) {
      setMessages((items) => [...items, { role: 'agent', text: error instanceof Error ? error.message : String(error), at: new Date().toISOString() }])
    }
  }

  return (
    <aside className="assistant-panel">
      <div className="assistant-head"><div><span className="pulse-dot" /><b>AI ASSISTANT</b><small>FULL SITE CONTROL</small></div><button className="icon-btn" onClick={onClose}>×</button></div>
      <div className="assistant-messages">
        {messages.map((message, index) => <div className={`bubble ${message.role}`} key={`${message.at}-${index}`}>{message.text}</div>)}
      </div>
      <div className="assistant-suggestions">
        {['打开视频中心', '创建一个新品推广计划', '生成计划', '导出PDF', '搜索产品'].map((item) => (
          <button key={item} onClick={() => setInput(item)}>{item}</button>
        ))}
      </div>
      <div className="assistant-input">
        <input value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void send() }} placeholder="输入控制指令…" />
        <button className="primary-btn small" onClick={() => void send()}>发送</button>
      </div>
    </aside>
  )
}
