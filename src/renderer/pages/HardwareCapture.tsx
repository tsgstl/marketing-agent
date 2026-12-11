import React, { useEffect, useRef, useState } from 'react'
import type { AppContextValue } from '../App'

export default function HardwareCapture({ ctx }: { ctx: AppContextValue }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const mediaRef = useRef<MediaStream | null>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<BlobPart[]>([])
  const [ready, setReady] = useState(false)
  const [recording, setRecording] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => () => mediaRef.current?.getTracks().forEach((track) => track.stop()), [])

  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: Boolean(ctx.config?.hardware.microphoneEnabled) })
      mediaRef.current = stream
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play() }
      setReady(true)
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  const capturePhoto = async () => {
    if (!videoRef.current) return
    const canvas = document.createElement('canvas')
    canvas.width = videoRef.current.videoWidth || 1280
    canvas.height = videoRef.current.videoHeight || 720
    canvas.getContext('2d')?.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!blob) return
    await ctx.runWithBusy('正在保存采集图片…', async () => {
      await window.agent.hardware.saveCapture({ name: `camera-${Date.now()}.png`, type: 'image/png', data: new Uint8Array(await blob.arrayBuffer()) })
      await ctx.refresh()
    })
  }

  const toggleRecord = async () => {
    if (!mediaRef.current) await start()
    if (!mediaRef.current) return
    if (recording) { recorderRef.current?.stop(); setRecording(false); return }
    const recorder = new MediaRecorder(mediaRef.current, { mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus') ? 'video/webm;codecs=vp9,opus' : 'video/webm' })
    chunksRef.current = []
    recorder.ondataavailable = (event) => { if (event.data.size) chunksRef.current.push(event.data) }
    recorder.onstop = async () => {
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType })
      await ctx.runWithBusy('正在保存采集视频…', async () => {
        await window.agent.hardware.saveCapture({ name: `camera-${Date.now()}.webm`, type: 'video/webm', data: new Uint8Array(await blob.arrayBuffer()), withAudio: true })
        await ctx.refresh()
      })
    }
    recorder.start()
    recorderRef.current = recorder
    setRecording(true)
  }

  return (
    <div className="page two-column">
      <section className="panel">
        <div className="panel-head"><h3>本机摄像头采集</h3><span className="hint">图片与视频进入素材库后可二次创作</span></div>
        <div className="camera-frame">
          <video ref={videoRef} muted playsInline />
          {!ready && <div className="camera-placeholder">CAMERA STANDBY</div>}
        </div>
        <div className="camera-actions">
          <button className="ghost-btn" onClick={() => void start()}>启用摄像头</button>
          <button className="primary-btn" onClick={() => void capturePhoto()}>采集图片</button>
          <button className={`record-btn ${recording ? 'recording' : ''}`} onClick={() => void toggleRecord()}>{recording ? '停止录制' : '开始录制'}</button>
        </div>
        {error && <div className="error-box">摄像头访问失败：{error}</div>}
      </section>
      <section className="panel">
        <div className="panel-head"><h3>采集素材</h3></div>
        <div className="asset-list">
          {ctx.materials.filter((material) => material.category === 'capture').map((material) => (
            <div className="list-row" key={material.id}><span className="status-chip">CAPTURE</span><div><b>{material.name}</b><small>{material.type}</small></div></div>
          ))}
          {!ctx.materials.some((material) => material.category === 'capture') && <div className="empty">启用摄像头后可采集图片和带声音视频。</div>}
        </div>
      </section>
    </div>
  )
}
