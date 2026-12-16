import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { angleNear, angleNearVertex, type AnglePick, type HoverAngle } from './angleHover.ts'
import { BoardMeasureEditor, measurementTouchQuery } from './BoardMeasureEditor.tsx'
import { BoardButton } from './BoardButton.tsx'
import type { CanvasMeasurement } from './useMeasurementEditor.ts'
import type { DocumentV2 } from './model.ts'
import { camera, height, objectsInBox, pathData, sceneAxes, selectionBox, width, type CameraFrame, type Pixel, type Primitive } from './scene.ts'
import { ViewCompass } from './ViewCompass.tsx'
import { clamp, type Vec } from './vector.ts'

type BoardInput = { at: Vec; id?: string; shift: boolean; append: boolean }
type Props = {
  document: DocumentV2; primitives: Primitive[]; preview: Primitive[]; selected: string[]; instruction: string
  frame?: CameraFrame
  onFrame: (frame: CameraFrame) => void
  orbitEnabled: boolean
  selecting: boolean
  areaMode: boolean
  pickInterior: boolean
  onBoxSelect: (ids: string[], append: boolean) => void
  angleCorners: Pixel[]
  onAngleCorner: (index: number) => void
  hoverAngles: HoverAngle[]
  onHoverAngle: (pick: AnglePick, preferList: boolean) => void
  measureEditor?: CanvasMeasurement
  measurePreview: Primitive[]
  measureReading: Primitive[]
  dragFeedback: string
  toolbar: ReactNode
  toolOptions?: ReactNode
  empty: ReactNode
  suggestion: ReactNode
  onOrbitPreview: (patch: Partial<DocumentV2['view']> | null) => void
  onPointer: (input: BoardInput) => void
  onActivate: (input: BoardInput) => void
  onDragStart: (input: BoardInput) => boolean
  onDrag: (input: BoardInput) => void
  onDragEnd: (cancel: boolean) => void
  onFit: () => void
  onView: (patch: Partial<DocumentV2['view']>) => void
  onViewSettings: () => void
  propertiesExpanded: boolean
  onPropertiesToggle: () => void
}

const views: Record<string, [number, number]> = { front: [0, 0], top: [0, 90], side: [90, 0], school: [-35, 26] }

function Items({ primitives, selected, pickInterior = false }: { primitives: Primitive[]; selected: string[]; pickInterior?: boolean }) {
  return <>{primitives.map((item, i) => {
    if (item.kind !== 'path' || !item.interior) return null
    return <path key={i} d={pathData(item.points, true)} data-object={item.id}
      data-interior="" pointerEvents={pickInterior ? 'fill' : 'none'}
      fill={item.style.fill && item.style.fill !== 'none' ? item.style.fill : 'transparent'} />
  })}
  {primitives.map((item, i) => {
    if (item.kind === 'dot') return null
    const pressed = selected.includes(item.id)
    const color = pressed ? '#066e63' : item.style.color ?? '#304757'
    const attrs = { 'data-object': item.id, className: 'v2-shape' }
    if (item.kind === 'text') return <text key={`${item.id}-${i}`} x={item.at[0]} y={item.at[1]} fill={color} {...attrs}>
      {item.text.split('\n').map((line, j) => <tspan key={j} x={item.at[0]} dy={j ? 17 : 0}>{line}</tspan>)}
    </text>
    const path = pathData(item.points, item.closed)
    return <g key={`${item.id}-${i}`} {...attrs}>
      {item.outline !== false && <path d={path} fill="none" stroke="transparent" strokeWidth="17" />}
      <path d={path} fill={item.closed && !item.interior ? item.style.fill ?? 'none' : 'none'} stroke={item.outline === false ? 'none' : color} strokeWidth={(item.style.width ?? 2) + (pressed ? 1.5 : 0)}
        strokeDasharray={item.style.dash ? '6 5' : undefined} strokeLinecap="round" strokeLinejoin="round" />
      {pressed && item.interior && <path d={path} fill="#08756a" fillOpacity={0.10} pointerEvents="none" />}
    </g>
  })}
  {primitives.map((item, i) => {
    if (item.kind !== 'dot') return null
    const pressed = selected.includes(item.id)
    const color = pressed ? '#066e63' : item.style.color ?? '#304757'
    return <g key={`${item.id}-${i}`} className="v2-shape" data-object={item.id} data-point="">
      <circle cx={item.at[0]} cy={item.at[1]} r="12" fill="transparent" />
      <circle cx={item.at[0]} cy={item.at[1]} r={pressed ? 6 : 4} fill={color} stroke="#fff" strokeWidth={1} />
    </g>
  })}</>
}

export function DrawingCanvas(props: Props) {
  const { document, primitives, preview, selected, instruction, frame, onFrame, orbitEnabled, onOrbitPreview,
    selecting, areaMode, pickInterior, onBoxSelect, angleCorners, onAngleCorner, hoverAngles, onHoverAngle, measureEditor,
    measurePreview, measureReading, dragFeedback, toolbar, toolOptions, empty, suggestion, onPointer, onActivate, onDragStart, onDrag, onDragEnd, onFit, onView,
    onViewSettings, propertiesExpanded, onPropertiesToggle } = props
  const svg = useRef<SVGSVGElement>(null)
  type Orbit = Pick<DocumentV2['view'], 'azimuth' | 'elevation'>
  const gesture = useRef<{ id: number; start: Pixel; moved: boolean; orbit?: Orbit; last?: Orbit; boxStart?: Pixel; append?: boolean; angle?: HoverAngle; preferList: boolean; pressed?: BoardInput }>(null)
  const cancelled = useRef<number>(null)
  const openingAngleFromTouch = useRef(false)
  const [box, setBox] = useState<ReturnType<typeof selectionBox> | null>(null)
  const [keyboard, setKeyboard] = useState<{ at: Pixel; id?: string } | null>(null)
  const [hovered, setHovered] = useState<HoverAngle>()
  const obstacles = useMemo(() => [
    ...primitives.flatMap((item) => item.kind === 'path' ? [] : [item.at]),
    ...hoverAngles.flatMap((angle) => [angle.arc[Math.floor(angle.arc.length / 2)]]),
  ], [primitives, hoverAngles])
  const projection = camera(document.view, document.mode, frame)
  const project = (point: Vec): Pixel => {
    const [x, y] = projection.project(point)
    return [x, y]
  }
  const space = document.mode === 'space'
  const hover = hovered && hoverAngles.includes(hovered) ? hovered : undefined
  const namedView = Object.keys(views).find((key) => views[key][0] === document.view.azimuth && views[key][1] === document.view.elevation) ?? ''

  function screen(event: PointerEvent<SVGSVGElement>): [number, number] {
    const transform = svg.current?.getScreenCTM()
    if (transform) {
      const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse())
      return [p.x, p.y]
    }
    return [width / 2, height / 2]
  }

  function input(event: PointerEvent<SVGSVGElement>): BoardInput {
    const at = screen(event)
    const target = event.target instanceof Element ? event.target : undefined
    let id = target?.closest('[data-object]')?.getAttribute('data-object') ?? undefined
    if (event.pointerType === 'touch' && !target?.closest('[data-point]')) {
      const scale = svg.current?.getScreenCTM()?.a ?? 1
      let best = 19 / scale
      for (const item of primitives) if (item.kind === 'dot') {
        const gap = Math.hypot(at[0] - item.at[0], at[1] - item.at[1])
        if (gap < best) { best = gap; id = item.id }
      }
    }
    return { at: projection.unproject(at), id, shift: event.shiftKey, append: event.ctrlKey || event.metaKey }
  }

  function nearbyAngle(event: PointerEvent<SVGSVGElement>, preferList = false) {
    const target = event.target instanceof Element ? event.target : undefined
    if (event.shiftKey || event.ctrlKey || event.metaKey || target?.closest('[data-measure-side]')) return
    const at = screen(event), scale = svg.current?.getScreenCTM()?.a ?? 1
    const point = target?.closest('[data-point]')
    const near = angleNearVertex(hoverAngles, at, (preferList ? 22 : 17) / scale)
    if (preferList && near?.vertexId && hoverAngles.some((angle) => angle !== near && angle.vertexId === near.vertexId)) {
      if (!point || point.getAttribute('data-object') === near.vertexId) return near
    }
    if (!point) return angleNear(hoverAngles, at, preferList ? 14 : 10) ?? near
  }

  function pointerDown(event: PointerEvent<SVGSVGElement>) {
    if (event.button !== 0 || !event.isPrimary) return
    cancelled.current = null
    openingAngleFromTouch.current = false
    event.currentTarget.focus({ preventScroll: true })
    const target = event.target
    if (target instanceof Element && target.closest('[data-corner], [data-measure-side]')) return
    const preferList = event.pointerType === 'touch' || matchMedia(measurementTouchQuery).matches
    const angle = nearbyAngle(event, preferList)
    setHovered(undefined)
    const at = input(event)
    const boxStart = !angle && selecting && !at.shift && (areaMode || (!at.id && (!space || at.append))) ? screen(event) : undefined
    const dragging = !boxStart && (!angle || (preferList && primitives.some((item) => item.kind === 'dot' && item.id === at.id))) && onDragStart(at)
    const rotating = space && orbitEnabled && !at.id && !at.shift && !at.append
    if (angle || boxStart || dragging || rotating) {
      const orbit = !boxStart && !dragging ? { azimuth: document.view.azimuth, elevation: document.view.elevation } : undefined
      gesture.current = { id: event.pointerId, start: [event.clientX, event.clientY], moved: false, angle, preferList, orbit, boxStart, append: at.append,
        pressed: dragging ? at : undefined }
      event.currentTarget.setPointerCapture(event.pointerId)
    }
  }

  function move(event: PointerEvent<SVGSVGElement>) {
    const current = gesture.current
    if (current?.id === event.pointerId) {
      if (Math.hypot(event.clientX - current.start[0], event.clientY - current.start[1]) > 3) current.moved = true
      if (current.angle && !current.pressed) {
        if (current.moved) setHovered(undefined)
      } else if (current.moved && current.boxStart) setBox(selectionBox(current.boxStart, screen(event)))
      else if (current.moved && current.orbit) {
        const x = current.orbit.azimuth + (event.clientX - current.start[0]) * 0.5
        current.last = { azimuth: ((x + 180) % 360 + 360) % 360 - 180,
          elevation: clamp(current.orbit.elevation + (event.clientY - current.start[1]) * 0.5, -89, 90) }
        onOrbitPreview(current.last)
      } else if (current.moved) onDrag(input(event))
    } else {
      setHovered(event.pointerType === 'mouse' && !event.buttons && !matchMedia(measurementTouchQuery).matches ? nearbyAngle(event) : undefined)
      onPointer(input(event))
    }
  }

  function finish(event: PointerEvent<SVGSVGElement>, cancel = false) {
    const current = gesture.current
    if (!event.isPrimary || (current && current.id !== event.pointerId)) return
    if (cancelled.current === event.pointerId) return
    gesture.current = null
    if (!cancel && !current?.moved && current?.angle && event.pointerType === 'touch') openingAngleFromTouch.current = true
    if (current?.angle && !current.pressed) {
      setHovered(undefined)
      if (!cancel && !current.moved) onHoverAngle(current.angle.pick, current.preferList)
      return
    } else if (current?.boxStart) {
      setBox(null)
      if (cancel) return
      if (current.moved) {
        onBoxSelect(objectsInBox(primitives, selectionBox(current.boxStart, screen(event))), current.append ?? false)
        return
      }
      if (areaMode) { onBoxSelect([], current.append ?? false); return }
    } else if (current?.orbit) {
      onOrbitPreview(null)
      if (!cancel && current.last) { onView(current.last); return }
    } else if (current) {
      onDragEnd(cancel || !current.moved)
      if (!cancel && !current.moved) {
        if (current.angle) onHoverAngle(current.angle.pick, current.preferList)
        else if (current.pressed) onActivate(current.pressed)
      }
      return
    }
    if (cancel || event.button !== 0) return
    const target = event.target instanceof Element ? event.target : undefined
    const side = target?.closest('[data-measure-side]')?.getAttribute('data-measure-side')
    const corner = target?.closest('[data-corner]')?.getAttribute('data-corner')
    if (side != null) measureEditor?.onFixed(side === '0' ? 0 : 1)
    else if (corner != null) {
      openingAngleFromTouch.current = event.pointerType === 'touch'
      onAngleCorner(Number(corner))
    }
    else {
      const at = screen(event)
      const scale = svg.current?.getScreenCTM()?.a ?? 1
      let best = 16 / scale, nearest = -1
      if (event.pointerType === 'touch') angleCorners.forEach(([x, y], i) => {
        const gap = Math.hypot(x - at[0], y - at[1])
        if (gap < best) { best = gap; nearest = i }
      })
      if (nearest >= 0) {
        openingAngleFromTouch.current = true
        onAngleCorner(nearest)
      }
      else onActivate(input(event))
    }
  }

  function keyboardAction(event: KeyboardEvent<SVGSVGElement>) {
    const directions: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    if (event.key === 'Escape') setHovered(undefined)
    if (event.key === 'Escape' && gesture.current?.boxStart) {
      setBox(null)
      const pointerId = gesture.current.id
      cancelled.current = pointerId
      gesture.current = null
      if (event.currentTarget.hasPointerCapture(pointerId)) event.currentTarget.releasePointerCapture(pointerId)
    } else if (event.key === 'Enter' && keyboard) {
      event.preventDefault(); event.stopPropagation()
      onActivate({ at: projection.unproject(keyboard.at), id: keyboard.id, shift: event.shiftKey, append: false })
    } else if (directions[event.key]) {
      event.preventDefault()
      const [x, y] = keyboard?.at ?? [width / 2, height / 2]
      const [dx, dy] = directions[event.key]
      const cursor: Pixel = [clamp(x + dx * 12, 10, width - 10), clamp(y + dy * 12, 10, height - 10)]
      let next: { at: Pixel; id?: string } = { at: cursor }, best = Infinity
      if (selecting && !event.shiftKey) for (const item of primitives) {
        if (item.kind === 'text' || item.id === keyboard?.id) continue
        const a = item.kind === 'path' ? item.points[0] : item.at
        const b = item.kind === 'path' ? item.points[1] : item.at
        const at: Pixel = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
        const forward = (at[0] - x) * dx + (at[1] - y) * dy
        if (keyboard && forward < 1) continue
        const score = Math.hypot(at[0] - x, at[1] - y) + (item.kind === 'path' ? 5 : 0)
        if (score < best) { best = score; next = { at, id: item.id } }
      }
      setKeyboard(next)
      onPointer({ at: projection.unproject(next.at), id: next.id, shift: event.shiftKey, append: false })
    }
  }

  const gridStep = Math.max(12, document.view.zoom / (2 ** Math.max(0, Math.floor(Math.log2(document.view.zoom / 32)))))
  const origin = projection.project([0, 0, 0])
  return <section className="v2-canvas-panel" aria-label="Bảng dựng hình">
    <div className="v2-board-tools">
      <div className="v2-quick-tools" role="group" aria-label="Công cụ vẽ">{toolbar}</div>
      <div className="v2-view-tools" role="group" aria-label="Góc nhìn">
        <BoardButton label="Vừa hình" icon="fit" onClick={onFit} />
        <div className="v2-zoom-tools" role="group" aria-label="Thu phóng">
          <button type="button" aria-label="Thu nhỏ" title="Thu nhỏ" onClick={() => onView({ zoom: Math.max(1, document.view.zoom / 1.25) })}>−</button>
          <button type="button" aria-label="Phóng to" title="Phóng to" onClick={() => onView({ zoom: Math.min(4000, document.view.zoom * 1.25) })}>+</button>
        </div>
        <BoardButton label="Lưới" icon="grid" aria-pressed={document.view.grid} onClick={() => onView({ grid: !document.view.grid })} />
        <BoardButton label={`Trục ${space ? 'Oxyz' : 'Oxy'}`} icon="axes" aria-pressed={document.view.axes} onClick={() => onView({ axes: !document.view.axes })} />
        <BoardButton label="Cài đặt bảng vẽ" icon="settings" className="v2-board-button v2-icon-button" aria-haspopup="dialog" onClick={onViewSettings} />
        <BoardButton label={propertiesExpanded ? 'Thu gọn thuộc tính' : 'Hiện thuộc tính'} icon="sidebar" className="v2-board-button v2-icon-button v2-properties-toggle"
          aria-expanded={propertiesExpanded} aria-controls="v2-properties-pane" onClick={onPropertiesToggle} />
      </div>
    </div>
    {toolOptions && <div className="v2-tool-options">{toolOptions}</div>}
    <p className="v2-instruction" id="v2-instruction" aria-live="polite">{instruction}</p>
    {suggestion}
    <div className={`v2-board-wrap${measureEditor ? ' v2-board-measuring' : ''}`}>
      <svg id="v2-canvas" ref={svg} className={`v2-canvas${areaMode ? ' v2-canvas-select' : ''}${hover ? ' v2-canvas-angle-hover' : ''}`} role="group" aria-label="Vùng vẽ V2" aria-describedby="v2-instruction" tabIndex={0} viewBox={`0 0 ${width} ${height}`}
        onPointerDown={pointerDown} onPointerMove={move} onPointerUp={(e) => finish(e)} onPointerCancel={(e) => finish(e, true)}
        onTouchEnd={(e) => {
          if (!openingAngleFromTouch.current) return
          openingAngleFromTouch.current = false
          // Cú chạm mở danh sách có thể phát thêm click vào nút vừa hiện bên dưới.
          e.preventDefault()
        }}
        onLostPointerCapture={() => {
          if (!gesture.current) return
          if (gesture.current.angle && !gesture.current.pressed) setHovered(undefined)
          else if (gesture.current.boxStart) setBox(null)
          else if (gesture.current.orbit) onOrbitPreview(null)
          else onDragEnd(true)
          gesture.current = null
        }} onKeyDown={keyboardAction}
        onPointerLeave={() => setHovered(undefined)} onBlur={() => setKeyboard(null)} onContextMenu={(e) => e.preventDefault()}>
        <defs><pattern id="v2-grid" x={origin[0] % gridStep} y={origin[1] % gridStep} width={gridStep} height={gridStep} patternUnits="userSpaceOnUse">
          <path d={`M${gridStep},0 H0 V${gridStep}`} fill="none" stroke="#e4e9ed" strokeWidth="1" />
        </pattern></defs>
        <rect width={width} height={height} fill={document.view.background} />
        {document.view.grid && !space && <rect width={width} height={height} fill="url(#v2-grid)" />}
        <g pointerEvents="none" aria-hidden="true"><Items primitives={sceneAxes(document, frame)} selected={[]} /></g>
        <Items primitives={primitives} selected={selected} pickInterior={pickInterior} />
        {measureEditor?.fixedRay && <g data-measure-rays="" pointerEvents="none" aria-hidden="true">
          <path d={pathData([project(measureEditor.vertex), project(measureEditor.handles[1 - measureEditor.fixed])])} className="v2-angle-moving" />
          <path d={pathData([project(measureEditor.vertex), project(measureEditor.fixedRay)])} className="v2-angle-fixed" />
        </g>}
        {measureEditor?.kind === 'length' && <circle cx={project(measureEditor.vertex)[0]} cy={project(measureEditor.vertex)[1]} r="7"
          className="v2-length-fixed" pointerEvents="none" aria-hidden="true" />}
        {hover && <g data-hover-angle="" pointerEvents="none" aria-hidden="true">
          <path d={pathData([hover.rays[0], hover.vertex, hover.rays[1]])} className="v2-hover-rays" />
          <path d={pathData(hover.arc)} className="v2-hover-angle" />
        </g>}
        <g className="v2-preview" pointerEvents="none"><Items primitives={[...preview, ...measureReading]} selected={[]} /></g>
        {measurePreview.length > 0 && <g className="v2-preview" data-measure-preview="" aria-hidden="true" pointerEvents="none">
          <Items primitives={measurePreview} selected={[]} />
        </g>}
        {measureEditor?.activeArc && <path d={pathData(measureEditor.activeArc)} className="v2-active-angle"
          data-active-angle={measureEditor.caption} pointerEvents="none" aria-hidden="true" />}
        {!measureEditor?.angles?.choosing && measureEditor?.handles.map((point, index) => {
          const [x, y] = project(point)
          const side = index === 0 ? 0 : 1
          return <circle key={side} cx={x} cy={y} r="11" className="v2-measure-handle" data-measure-side={side}
            role="button" tabIndex={0} aria-pressed={measureEditor.fixed === side} aria-label={`Giữ ${measureEditor.label[side]}`}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); measureEditor.onFixed(side) } }} />
        })}
        {angleCorners.map(([x, y], index) => <circle key={index} cx={x} cy={y} r="14" className="v2-angle-corner" data-corner={index}
          role="button" tabIndex={0} aria-label={`Góc tại đỉnh ${index + 1}`}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' && e.key !== ' ') return
            e.preventDefault()
            e.stopPropagation()
            onAngleCorner(index)
          }} />)}
        {box && <rect {...box} className="v2-selection-box" data-selection-box="" aria-hidden="true" pointerEvents="none" />}
        {keyboard && <circle cx={keyboard.at[0]} cy={keyboard.at[1]} r="10" fill="none" stroke="#066e63" pointerEvents="none" />}
      </svg>
      <div className="v2-drag-feedback" role="status">{dragFeedback}</div>
      {measureEditor && <BoardMeasureEditor {...measureEditor} key={measureEditor.kind} board={svg} anchor={project(measureEditor.anchor)} vertex={project(measureEditor.vertex)} avoid={obstacles} />}
      {empty}
      {space && <ViewCompass azimuth={document.view.azimuth} elevation={document.view.elevation} onFrame={onFrame} />}
    </div>
    {space && <div className="v2-orbit">
      <label>Hình chiếu<select value={namedView} onChange={(e) => {
        const view = views[e.target.value]
        if (view) onView({ azimuth: view[0], elevation: view[1] })
      }}><option value="" disabled>Tự do</option><option value="front">Đứng</option><option value="top">Bằng</option><option value="side">Cạnh</option><option value="school">Góc nhìn SGK</option></select></label>
      <label>Xoay ngang<input type="range" min={-180} max={180} value={document.view.azimuth} onChange={(e) => onView({ azimuth: Number(e.target.value) })} /></label>
      <label>Xoay dọc<input type="range" min={-89} max={90} value={document.view.elevation} onChange={(e) => onView({ elevation: Number(e.target.value) })} /></label>
    </div>}
  </section>
}
