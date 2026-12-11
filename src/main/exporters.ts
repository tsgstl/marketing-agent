import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { Document, Packer, Paragraph } from 'docx'
import PDFDocument from 'pdfkit'
import PptxGenJS from 'pptxgenjs'
import ffmpegPath from 'ffmpeg-static'
import { safeFileName } from '../shared/logic'
import type { Asset, ExportFormat } from '../shared/types'

const xmlEscape = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

async function writeDocx(asset: Asset, outputPath: string): Promise<string> {
  const doc = new Document({
    sections: [{
      children: [
        new Paragraph({ text: asset.title, heading: 'HeadingOne' as never }),
        new Paragraph({ text: `生成时间：${asset.createdAt}` }),
        new Paragraph({ text: asset.meta })
      ]
    }]
  })
  const buffer = await Packer.toBuffer(doc)
  fs.writeFileSync(outputPath, buffer)
  return outputPath
}

async function writePdf(asset: Asset, outputPath: string): Promise<string> {
  await new Promise<void>((resolve, reject) => {
    const stream = fs.createWriteStream(outputPath)
    const doc = new PDFDocument()
    doc.pipe(stream)
    doc.fontSize(20).text(asset.title)
    doc.moveDown().fontSize(10).text(`生成时间：${asset.createdAt}`)
    doc.moveDown().text(asset.meta)
    doc.end()
    stream.on('finish', resolve)
    stream.on('error', reject)
  })
  return outputPath
}

async function writePptx(asset: Asset, outputPath: string): Promise<string> {
  const pptx = new PptxGenJS()
  const slide = pptx.addSlide()
  slide.addText(asset.title, { x: 0.8, y: 0.7, w: 8.5, h: 1, fontSize: 30, bold: true, color: '34E7FF' })
  slide.addText(asset.meta, { x: 0.8, y: 2, w: 8.5, h: 3, fontSize: 16, color: 'E6F1FF' })
  await pptx.writeFile({ fileName: outputPath })
  return outputPath
}

function writeMp4(asset: Asset, outputPath: string): string {
  if (!ffmpegPath) throw new Error('ffmpeg-static is unavailable')
  const seconds = 5
  const result = spawnSync(ffmpegPath, [
    '-y', '-f', 'lavfi', '-i', `color=c=0x07101F:s=720x1280:d=${seconds}`,
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outputPath
  ], { encoding: 'utf8', timeout: 30000 })
  if (result.status !== 0) throw new Error(result.stderr?.slice(-500) || 'ffmpeg failed')
  if (!fs.existsSync(outputPath)) throw new Error('MP4 output was not created')
  return outputPath
}

export async function exportAsset(asset: Asset, format: ExportFormat, exportsDir: string): Promise<string> {
  fs.mkdirSync(exportsDir, { recursive: true })
  const base = safeFileName(`${asset.title}-${asset.id.slice(0, 8)}`)
  const outputPath = path.join(exportsDir, `${base}.${format}`)
  if (format === 'docx') return writeDocx(asset, outputPath)
  if (format === 'pdf') return writePdf(asset, outputPath)
  if (format === 'pptx') return writePptx(asset, outputPath)
  if (format === 'mp4') return writeMp4(asset, outputPath)
  throw new Error(`Unsupported export format: ${format}`)
}

export function buildSvgAsset(title: string, subtitle: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1440" viewBox="0 0 1080 1440">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#07101f"/><stop offset="1" stop-color="#24105a"/></linearGradient></defs>
    <rect width="1080" height="1440" fill="url(#g)"/>
    <circle cx="540" cy="520" r="300" fill="none" stroke="#34E7FF" stroke-width="8" opacity="0.8"/>
    <circle cx="540" cy="520" r="220" fill="none" stroke="#8B5CF6" stroke-width="4" opacity="0.7"/>
    <text x="540" y="920" fill="#34E7FF" font-size="56" font-family="Segoe UI, Microsoft YaHei" text-anchor="middle">${xmlEscape(title)}</text>
    <text x="540" y="1010" fill="#E6F1FF" font-size="26" font-family="Segoe UI, Microsoft YaHei" text-anchor="middle">${xmlEscape(subtitle)}</text>
    <text x="540" y="1350" fill="#FF7A45" font-size="22" font-family="Segoe UI, Microsoft YaHei" text-anchor="middle">SuperAgent Pro · AI Generated</text>
  </svg>`
}
