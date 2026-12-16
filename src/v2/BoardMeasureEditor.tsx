import { useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { TriangleLine } from './angleEdit.ts'
import type { DocumentV2 } from './model.ts'
import type { Pixel } from './scene.ts'
import { StudioIcon } from './StudioIcon.tsx'
import { clamp } from './vector.ts'

export type MeasureSide = 0 | 1
export const measurementTouchQuery = '(max-width: 650px), (pointer: coarse)'
export type BoardMeasureEditorProps = {
  label: readonly [string, string]
  fixed: MeasureSide
  draft: string
  onDraft: (draft: string) => void
  onFixed: (side: MeasureSide) => void
  onApply: () => void
  onMeasure: () => void
  onBisect?: () => void
  onTriangleLine?: (kind: TriangleLine) => void
  onClose: () => void
  onFitPreview?: () => void
  error?: string
  alternate?: boolean
  lock?: { label: string; onUnlock: () => void }
  caption?: string
  preset?: string
  angles?: {
    current: string; choices: { id: string; label: string }[]; vertex: string; choosing: boolean
    onChoose: (id: string) => void; onShow?: () => void
  }
} & ({ kind: 'angle' } | { kind: 'length'; unit: DocumentV2['unit'] })

export function BoardMeasureEditor(props: BoardMeasureEditorProps & {
  board: RefObject<SVGSVGElement | null>; anchor: Pixel; vertex: Pixel; avoid: Pixel[]
}) {
  const { board, anchor, vertex, avoid, label, fixed, draft, onDraft, onFixed, onApply, onMeasure, onBisect, onTriangleLine, onClose, angles, lock } = props
  const isLength = props.kind === 'length'
  const panel = useRef<HTMLFormElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLElement>(null)
  const [error, setError] = useState('')
  const [position, setPosition] = useState<Pixel>([8, 8])
  const [x, y] = anchor
  const preferLeft = x > vertex[0]
  const choosing = angles?.choosing ?? false
  const canShowList = Boolean(angles?.onShow)

  useLayoutEffect(() => {
    if (canShowList) {
      heading.current?.focus({ preventScroll: true })
      return
    }
    if (matchMedia(measurementTouchQuery).matches) return
    const focus = () => {
      field.current?.focus({ preventScroll: true })
      field.current?.select()
    }
    focus()
    const frame = requestAnimationFrame(() => {
      const owner = field.current?.ownerDocument
      if (owner && (owner.activeElement === board.current || owner.activeElement === owner.body)) focus()
    })
    return () => cancelAnimationFrame(frame)
  }, [board, canShowList, choosing])

  useLayoutEffect(() => {
    const area = board.current?.parentElement
    if (!area) return
    const viewport = window.visualViewport
    if (!viewport) return
    const update = () => {
      area.style.setProperty('--v2-visible-height', `${viewport.height}px`)
      area.style.setProperty('--v2-visible-top', `${viewport.offsetTop}px`)
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      area.style.removeProperty('--v2-visible-height')
      area.style.removeProperty('--v2-visible-top')
    }
  }, [board])

  useLayoutEffect(() => {
    const svg = board.current, form = panel.current
    const area = svg?.parentElement
    if (!svg || !form || !area) return
    const place = () => {
      if (matchMedia('(max-width: 650px)').matches) return
      const matrix = svg.getScreenCTM()
      if (!matrix) return
      const point = new DOMPoint(x, y).matrixTransform(matrix)
      const { left, top, width, height } = area.getBoundingClientRect()
      const u = point.x - left, v = point.y - top
      const w = form.offsetWidth, h = form.offsetHeight
      const obstacles = avoid.map(([x, y]) => {
        const p = new DOMPoint(x, y).matrixTransform(matrix)
        return [p.x - left, p.y - top]
      })
      const leftSide = u - w - 24, rightSide = u + 24
      const sides = [...(preferLeft ? [leftSide, rightSide] : [rightSide, leftSide]), 8, width - w - 8]
      const rows = [v + 26, v - h - 26, 8, height - h - 8]
      let best: Pixel = [8, 8], bestCovered = Infinity, bestDistance = Infinity
      for (const x of sides) for (const y of rows) {
        const a = clamp(x, 8, Math.max(8, width - w - 8))
        const b = clamp(y, 8, Math.max(8, height - h - 8))
        const covered = obstacles.filter(([px, py]) => px >= a - 8 && px <= a + w + 8 && py >= b - 8 && py <= b + h + 8).length
        const distance = Math.hypot(Math.max(a - u, u - a - w, 0), Math.max(b - v, v - b - h, 0))
        if (covered < bestCovered || (covered === bestCovered && distance < bestDistance)) {
          best = [a, b]
          bestCovered = covered
          bestDistance = distance
        }
      }
      setPosition(best)
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(area)
    observer.observe(form)
    return () => observer.disconnect()
  }, [board, x, y, preferLeft, avoid])

  function act(action: () => void) {
    setError('')
    try { action(); board.current?.focus({ preventScroll: true }) }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Chưa áp dụng được số đo.') }
  }

  return <form className="v2-measure-editor" aria-label={choosing ? 'Chọn góc tại đỉnh' : isLength ? 'Chỉnh độ dài trên hình' : 'Chỉnh góc trên hình'} ref={panel}
    style={{ left: position[0], top: position[1] }} onSubmit={(event) => { event.preventDefault(); if (!choosing && !props.error) act(onApply) }}>
    <div className="v2-measure-heading">
      <strong ref={heading} tabIndex={canShowList ? -1 : undefined}>{choosing ? `Chọn góc tại ${angles?.vertex}` : props.caption ?? (isLength ? label.join('–') : 'Chỉnh góc')}</strong>
      <button className="v2-measure-editor-close" aria-label={choosing ? 'Đóng danh sách góc' : 'Đóng ô nhập số đo'} type="button" onClick={() => { onClose(); board.current?.focus({ preventScroll: true }) }}>×</button>
    </div>
    {choosing && angles ? <ul className="v2-angle-choices">
      {angles.choices.map((option) => <li key={option.id}>
        <button type="button" onClick={() => { setError(''); angles.onChoose(option.id) }}>{option.label}</button>
      </li>)}
    </ul> : <>
    {angles && !angles.onShow && <label>Góc tại đỉnh<select value={angles.current} onChange={(e) => { setError(''); angles.onChoose(e.target.value) }}>
      {angles.choices.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}
    </select></label>}
    {(angles?.onShow || onBisect || onTriangleLine) && <div className="v2-measure-options v2-angle-actions">
      {onBisect && <button type="button" onClick={() => act(onBisect)}><StudioIcon name="bisector" />Dựng phân giác trong</button>}
      {onTriangleLine && <>
        <button type="button" onClick={() => act(() => onTriangleLine('altitude'))}><StudioIcon name="altitude" />Dựng đường cao</button>
        <button type="button" onClick={() => act(() => onTriangleLine('median'))}><StudioIcon name="median" />Dựng trung tuyến</button>
      </>}
      {angles?.onShow && <button type="button" onClick={angles.onShow}>Đổi góc</button>}
    </div>}
    <div className="v2-measure-fields">
    <label>{isLength ? `Độ dài (${props.unit})` : 'Số đo góc (°)'}<input ref={field}
      value={draft} inputMode="decimal" maxLength={24} onChange={(e) => { onDraft(e.target.value); setError('') }} /></label>
    <label>{isLength ? 'Giữ đầu mút' : 'Giữ cạnh'}<select value={fixed} onChange={(e) => { onFixed(e.target.value === '0' ? 0 : 1); setError('') }}>
      <option value={0}>{label[0]}</option><option value={1}>{label[1]}</option>
    </select></label>
    </div>
    <p className="v2-measure-motion">Giữ {label[fixed]} · {isLength ? 'Dịch' : 'Xoay'} {label[1 - fixed]}</p>
    {props.preset && <p>{props.preset}</p>}
    {lock && <div className="v2-measure-options"><small>{lock.label}</small><button type="button" onClick={() => act(lock.onUnlock)}>Bỏ khóa</button></div>}
    {(props.error || error) && <p role="alert" className="v2-error">{props.error || error}</p>}
    {props.alternate && <button type="button" onClick={() => { onFixed(fixed === 0 ? 1 : 0); setError('') }}>Đổi sang giữ {label[1 - fixed]}</button>}
    {props.onFitPreview && <div className="v2-measure-options v2-fit-preview">
      <p role="status">Khóa góc này sẽ đưa đỉnh ra ngoài khung vẽ.</p>
      <button type="button" onClick={() => { props.onFitPreview?.(); field.current?.focus({ preventScroll: true }) }}>Vừa hình</button>
    </div>}
    <div className="v2-measure-options">
      <button type="button" title="Hiện số đo tự cập nhật trên hình" onClick={() => act(onMeasure)}>Ghi số đo hiện tại</button>
      <button type="submit" className="v2-primary">{isLength ? 'Khóa độ dài' : 'Khóa góc'}</button>
    </div>
    </>}
  </form>
}
