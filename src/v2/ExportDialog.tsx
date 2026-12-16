import { useState } from 'react'
import type { DocumentV2, Result } from './model.ts'
import { fitView, height, makeScene, sceneAxes, sceneSvg, width } from './scene.ts'

export function downloadFile(content: Blob, name: string) {
  const href = URL.createObjectURL(content)
  const link = document.createElement('a')
  link.href = href
  link.download = name
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(href), 1000)
}

export function ExportDialog({ drawing, results, onClose }: { drawing: DocumentV2; results: Map<string, Result>; onClose: () => void }) {
  const [transparent, setTransparent] = useState(false)
  const [status, setStatus] = useState('')
  const name = drawing.title.trim().replace(/[\\/:*?"<>|]/g, '-') || 'ban-ve-v2'
  const [framing, setFraming] = useState('fit')
  const svg = () => {
    const output = framing === 'fit' ? { ...drawing, view: fitView(drawing, results) } : drawing
    return new Blob([sceneSvg(output, [...sceneAxes(output), ...makeScene(output, results)], transparent)], { type: 'image/svg+xml;charset=utf-8' })
  }

  async function png(copy: boolean) {
    const canvas = document.createElement('canvas')
    canvas.width = width * 2
    canvas.height = height * 2
    const href = URL.createObjectURL(svg())
    try {
      const image = new Image()
      image.src = href
      await image.decode()
      const context = canvas.getContext('2d')
      if (!context) throw new Error('Trình duyệt không hỗ trợ xuất PNG.')
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (!blob) throw new Error('Không tạo được tệp PNG.')
      if (copy) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
        setStatus('Đã sao chép hình PNG.')
      } else downloadFile(blob, `${name}.png`)
    } catch {
      setStatus(copy ? 'Trình duyệt chưa cho sao chép ảnh. Bạn có thể tải PNG.' : 'Không tạo được PNG. Bạn có thể tải SVG.')
    } finally { URL.revokeObjectURL(href) }
  }

  return <div className="v2-export" role="region" aria-label="Xuất bản vẽ">
    <h3>Xuất bản vẽ</h3>
    <label>Khung xuất ảnh<select value={framing} onChange={(event) => setFraming(event.target.value)}>
      <option value="fit">Vừa hình</option><option value="current">Góc nhìn hiện tại</option>
    </select></label>
    <label className="v2-check"><input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} /> Nền trong suốt</label>
    <button type="button" onClick={() => downloadFile(svg(), `${name}.svg`)}>Tải SVG</button>
    <button type="button" onClick={() => void png(false)}>Tải PNG</button>
    <button type="button" onClick={() => void png(true)}>Sao chép PNG</button>
    <button type="button" onClick={() => downloadFile(new Blob([JSON.stringify(drawing, null, 2)], { type: 'application/json' }), `${name}.json`)}>Tải JSON</button>
    <button type="button" onClick={onClose}>Đóng</button>
    {status && <p role="status">{status}</p>}
  </div>
}
