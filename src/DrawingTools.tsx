import { useCallback, useEffect, useRef, useState, type FocusEvent, type FormEvent, type KeyboardEvent, type PointerEvent, type RefObject, type ReactNode, type MouseEvent } from 'react'
import type JXG from 'jsxgraph'
import { constraintMarks, previewMarkScale } from './constructionMarks'
import { selectedLineColor, type BoardGeometry } from './GeometryBoard'
import {
  drawingCircle, drawingLine, drawingPositions, intersectionPoints, isRay, isShapeHidden, pointOnCircle, segmentProjection, segmentSnaps, snapRadius, toolLabels, type Anchor, type DrawingSelection, type DrawingTool,
  type GeometryEdit, type LineRef, type PointConstraint, type ShapeTool, type ToolbarTool,
} from './geometry'
import { pointNameIssue, pointNameLimit, type Coordinate } from './triangleDrawing'

type ToolProps = {
  tool: DrawingTool
  layer: RefObject<BoardGeometry | null>
  commit: (edit: GeometryEdit) => { segmentEnd?: number } | null
  undoSegment: () => { startPoint: number | null } | null
  segmentSource: number | null
  activePoint: number | null
  pointLabel: (index: number) => string
  renamePoint: (index: number, name: string) => boolean
  moveIntersection: (index: number, pointer: Coordinate | null, showGuide: boolean, acceptGuide?: boolean) => void
  startSegment: (point: number) => void
  stopSegment: () => void
  selectPoint: (index: number | null) => void
  select: (selection: DrawingSelection | null) => void
  constructionMode?: {
    hint: string
    tap: (position: Coordinate, line?: LineRef) => void
    preview?: (position: Coordinate) => void
  }
  children: ReactNode
}

const tolerance = 14
const movement = 5
const doubleTapDelay = 500
const doubleTapDistance = 10
const intersectionLabel = 'Giao điểm'

export function DrawingToolbar({ tool, onChange, children }: { tool: DrawingTool; onChange: (tool: ToolbarTool) => void; children?: ReactNode }) {
  return (
    <div className="drawing-toolbar" role="group" aria-label="Công cụ hình học">
      {(Object.keys(toolLabels) as ToolbarTool[]).map((value) => (
        <button key={value} type="button" aria-pressed={tool === value} onClick={() => onChange(value)}>
          {toolLabels[value]}
        </button>
      ))}
      {children}
    </div>
  )
}

function screen(board: BoardGeometry['board'], [x, y]: Coordinate): Coordinate {
  return [board.origin.scrCoords[1] + x * board.unitX, board.origin.scrCoords[2] - y * board.unitY]
}

function boardCoordinate(board: BoardGeometry['board'], [x, y]: Coordinate): Coordinate {
  return [(x - board.origin.scrCoords[1]) / board.unitX, (board.origin.scrCoords[2] - y) / board.unitY]
}

function pointerPosition(board: BoardGeometry['board'], event: { clientX: number; clientY: number }) {
  const { left, top } = board.containerObj.getBoundingClientRect()
  return boardCoordinate(board, [event.clientX - left, event.clientY - top])
}

function pickPoint(layer: BoardGeometry, position: Coordinate): Anchor {
  let selected: Anchor = position
  let nearest = tolerance
  for (const [index, point] of layer.points) {
    if (!layer.pointVisible(index)) continue
    const distance = Math.hypot((point.X() - position[0]) * layer.board.unitX, (point.Y() - position[1]) * layer.board.unitY)
    if (distance >= nearest) continue
    selected = index
    nearest = distance
  }
  return selected
}

function lineHasPoint(layer: BoardGeometry, id: LineRef, line: JXG.Line, x: number, y: number) {
  // JSXGraph có phương thức này trên Line, nhưng kiểu TypeScript 1.14.3 chưa khai báo.
  const hit = line as typeof line & { hasPoint: (x: number, y: number) => boolean }
  return hit.hasPoint(x, y) || layer.extensions.get(id)?.hasPoint(x, y)
}

function pickLine(layer: BoardGeometry, position: Coordinate, segmentsOnly = false) {
  const [x, y] = screen(layer.board, position)
  const drawing = layer.getDrawing()
  const offsets: Coordinate[] = [[0, 0], [6, 0], [0, 6], [-6, 0], [0, -6], [9, 9], [-9, 9], [9, -9], [-9, -9]]
  for (const [dx, dy] of offsets) {
    for (const [id, line] of segmentsOnly ? layer.segments : layer.lines) {
      if (!isShapeHidden(drawing, id) && lineHasPoint(layer, id, line, x + dx, y + dy) && drawingLine(drawing, id)) return { id, line }
    }
  }
  return null
}

function pickEditable(layer: BoardGeometry, position: Coordinate): DrawingSelection | null {
  const anchor = pickPoint(layer, position)
  const point = typeof anchor === 'number' ? layer.points.get(anchor) : undefined
  const [x, y] = screen(layer.board, position)
  if (point && typeof anchor === 'number') {
    const [, px, py] = point.coords.scrCoords
    if (Math.hypot(px - x, py - y) <= 8) return { kind: 'point', id: anchor }
  }

  const segment = pickLine(layer, position, true)
  if (segment) return { kind: 'segment', id: segment.id }
  const drawing = layer.getDrawing()
  const resolve = drawingPositions(drawing)
  for (const [id, circle] of layer.circles) {
    if (!isShapeHidden(drawing, id) && circle.hasPoint(x, y) && drawingCircle(drawing, id, resolve)) return { kind: 'circle', id }
  }
  const line = pickLine(layer, position)
  if (typeof line?.id === 'number') return { kind: 'line', id: line.id }
  return typeof anchor === 'number' ? { kind: 'point', id: anchor } : null
}

function anchorPosition(layer: BoardGeometry, anchor: Anchor): Coordinate {
  if (typeof anchor !== 'number') return anchor
  const point = layer.points.get(anchor)!
  return [point.X(), point.Y()]
}

function lineCoordinates(layer: BoardGeometry, base: LineRef): [Coordinate, Coordinate] | undefined {
  return drawingLine(layer.getDrawing(), base)
}

function guideProjection(layer: BoardGeometry, base: LineRef, pointer: Coordinate) {
  const ends = lineCoordinates(layer, base)
  if (!ends) return undefined
  const target = segmentProjection(pointer, ...ends)
  const offset = Math.hypot((target.position[0] - pointer[0]) * layer.board.unitX, (target.position[1] - pointer[1]) * layer.board.unitY)
  if (offset < snapRadius) return { ...target, ends }
}

function lineAttachment(base: LineRef, along: number): PointConstraint {
  return { kind: along < 0 || along > 1 ? 'onLine' : 'onSegment', base, along }
}

function objectTarget(layer: BoardGeometry, pointer: Coordinate) {
  const drawing = layer.getDrawing()
  const resolve = drawingPositions(drawing)
  const { unitX, unitY } = layer.board
  const distance = (end: Coordinate) => Math.hypot((end[0] - pointer[0]) * unitX, (end[1] - pointer[1]) * unitY)
  let nearest = snapRadius
  let target: { end: Coordinate; snap: PointConstraint; guide: string } | undefined
  const line = pickLine(layer, pointer)
  if (line) {
    const hit = guideProjection(layer, line.id, pointer)
    if (hit && (!isRay(drawing, line.id) || hit.along >= 0)) {
      nearest = distance(hit.position)
      const snap = layer.segments.has(line.id) ? lineAttachment(line.id, hit.along)
        : { kind: 'onLine' as const, base: line.id, along: hit.along }
      target = { end: hit.position, snap, guide: '' }
    }
  }
  for (const id of layer.circles.keys()) {
    if (isShapeHidden(drawing, id)) continue
    const circle = drawingCircle(drawing, id, resolve)
    if (!circle) continue
    const angle = Math.atan2(pointer[1] - circle.center[1], pointer[0] - circle.center[0])
    const end = pointOnCircle(circle, angle)
    const offset = distance(end)
    if (offset >= nearest) continue
    nearest = offset
    target = { end, snap: { kind: 'onCircle', base: id, angle }, guide: '' }
  }
  return target
}

function intersectionTarget(layer: BoardGeometry, base: LineRef | undefined, pointer: Coordinate) {
  const drawing = layer.getDrawing()
  const resolve = drawingPositions(drawing)
  const lines = [...layer.lines].filter(([id]) => !isShapeHidden(drawing, id))
  let target: { end: Coordinate; snap: Extract<PointConstraint, { kind: 'intersection' }>; guide: string } | undefined
  let nearest = snapRadius
  const { unitX, unitY } = layer.board
  const distance = (end: Coordinate) => Math.hypot((end[0] - pointer[0]) * unitX, (end[1] - pointer[1]) * unitY)
  function consider(first: LineRef, other: LineRef, visible: (end: Coordinate) => boolean = () => true) {
    const points = intersectionPoints(drawing, first, other, resolve)
    points.forEach((end, index) => {
      if (!end) return
      const offset = distance(end)
      if (offset >= nearest || !visible(end)) return
      const branch = points.length === 2 ? (index === 0 ? 0 : 1) : undefined
      nearest = offset
      target = { end, snap: { kind: 'intersection', base: first, other, branch }, guide: intersectionLabel }
    })
  }
  const hits = lines.filter(([id]) => {
    if (base !== undefined) return id === base
    const axis = drawingLine(drawing, id, resolve)
    return axis && distance(segmentProjection(pointer, ...axis).position) < snapRadius
  })
  for (const [first, from] of hits) {
    for (const [other, line] of lines) {
      if (other === first) continue
      consider(first, other, (end) => {
        const location = screen(layer.board, end)
        return Boolean((first === base || lineHasPoint(layer, first, from, ...location)) && lineHasPoint(layer, other, line, ...location))
      })
    }
  }
  const circles = drawing.geometry?.shapes.flatMap((shape, id) => {
    if (shape.kind !== 'circle' || isShapeHidden(drawing, id)) return []
    const circle = drawingCircle(drawing, id, resolve)
    if (!circle) return []
    const distance = Math.hypot(pointer[0] - circle.center[0], pointer[1] - circle.center[1])
    return Math.abs(distance - circle.radius) * Math.min(unitX, unitY) < nearest ? [id] : []
  }) ?? []
  circles.forEach((circle, i) => {
    for (let next = i + 1; next < circles.length; next++) consider(circle, circles[next])
    for (const [lineId, line] of lines) {
      consider(lineId, circle, (end) => lineId === base || Boolean(lineHasPoint(layer, lineId, line, ...screen(layer.board, end))))
    }
  })
  return target
}

function segmentTarget(layer: BoardGeometry, anchor: Anchor, pointer: Coordinate, useSuggestion: boolean,
  guideBase?: LineRef): { end: Anchor; snap?: PointConstraint; guide?: string } {
  const existing = pickPoint(layer, pointer)
  if (typeof existing === 'number') return { end: existing }
  const intersection = intersectionTarget(layer, guideBase, pointer)
  if (intersection) return intersection

  const distance = (position: Coordinate) =>
    Math.hypot((position[0] - pointer[0]) * layer.board.unitX, (position[1] - pointer[1]) * layer.board.unitY)
  const drawing = layer.getDrawing()
  const sources = typeof anchor === 'number' ? [anchor] : []
  const resolve = drawingPositions(drawing)
  let target: { base: LineRef; position: Coordinate; along: number } | undefined
  let nearest = snapRadius
  for (const [base, line] of layer.segments) {
    if (isShapeHidden(drawing, base) || !drawingLine(drawing, base, resolve)) continue
    const a: Coordinate = [line.point1.X(), line.point1.Y()]
    const b: Coordinate = [line.point2.X(), line.point2.Y()]
    const projection = segmentProjection(pointer, a, b)
    const offset = distance(projection.position)
    if (projection.along >= 0 && projection.along <= 1 && offset < nearest) {
      nearest = offset
      target = { base, ...projection }
    }
  }
  if (!target) {
    const projected = guideBase === undefined ? undefined : guideProjection(layer, guideBase, pointer)
    if (!projected || guideBase === undefined) return objectTarget(layer, pointer) ?? { end: pointer }
    const suggestion = useSuggestion ? segmentSnaps(drawing, guideBase, sources, distance, undefined, projected.ends)[0] : undefined
    return suggestion ? { end: suggestion.end, snap: suggestion.snap }
      : { end: projected.position, snap: lineAttachment(guideBase, projected.along), guide: '' }
  }

  const { base, position, along } = target
  const suggestion = useSuggestion ? segmentSnaps(drawing, base, sources, distance)[0] : undefined
  if (suggestion) return { end: suggestion.end, snap: suggestion.snap }
  return { end: position, snap: { kind: 'onSegment', base, along }, guide: '' }
}

function renderPreview(layer: BoardGeometry, anchor: Anchor, position: Coordinate, mode: ShapeTool | 'shift', guideBase?: LineRef) {
  const start = anchorPosition(layer, anchor)
  const target = mode === 'circle' ? { end: pickPoint(layer, position) } : segmentTarget(layer, anchor, position, mode === 'shift', guideBase)
  const end = anchorPosition(layer, target.end)
  if (mode === 'shift') {
    const drawing = layer.getDrawing()
    const paths = target.snap && constraintMarks(drawing, target.snap, end, previewMarkScale / layer.board.unitX, drawingPositions(drawing))
    layer.showSegmentPreview(start, end, paths?.length ? paths : target.guide)
  } else layer.showPreview(start, end, target.guide)
}

export function DrawingToolSurface({ tool, layer, commit, undoSegment, segmentSource, activePoint, startSegment, stopSegment,
  selectPoint, select, pointLabel, renamePoint, moveIntersection, constructionMode, children }: ToolProps) {
  const [message, setMessage] = useState('')
  const [menu, setMenu] = useState<{ point: number; position: Coordinate; rename: boolean } | null>(null)
  const [nameDraft, setNameDraft] = useState('')
  const [nameError, setNameError] = useState('')
  const menuPanel = useRef<HTMLDivElement>(null)
  const menuButton = useRef<HTMLButtonElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  const surface = useRef<HTMLDivElement>(null)
  const [keyboardCursor, setKeyboardCursor] = useState<Coordinate | null>(null)
  const pending = useRef<Anchor | null>(segmentSource)
  const reference = useRef<(NonNullable<ReturnType<typeof pickLine>> & { color: string }) | null>(null)
  const press = useRef<{
    id: number; screen: Coordinate; anchor: Anchor; moved: boolean; shiftSegment: boolean; intersection: number | null
  } | null>(null)
  const shiftAnchor = useRef<number | null>(null)
  const lineGuide = useRef<{ owner: BoardGeometry; base: LineRef } | null>(null)
  const cursor = useRef<{ clientX: number; clientY: number } | null>(null)
  const lastPointTap = useRef<{ x: number; y: number; time: number; pointer: string; selection: DrawingSelection | null } | null>(null)
  const pointMode = tool === 'point'
  const primitive = tool === 'segment' || tool === 'circle'
  const help = pointMode
    ? 'Nhấp đúp để thêm điểm, bắt giao hoặc đổi tên. Nhấp đúp trên đường hay mép đường tròn để đặt điểm trượt. Rê lên đoạn để hiện đường kéo dài. Giữ Shift khi thả để chốt quan hệ. Chọn điểm rồi giữ Shift và nhấp để nối đoạn, Ctrl+Z để hoàn tác.'
    : tool === 'segment' ? 'Kéo tới điểm cuối hoặc bấm vị trí muốn nối. Nhấn Esc để hủy.'
      : tool === 'circle' ? 'Kéo từ tâm ra mép đường tròn, hoặc bấm tâm rồi bấm mép.'
        : 'Chọn đoạn thẳng hoặc đường làm chuẩn, rồi chọn điểm đi qua.'

  useEffect(() => {
    if (tool === 'segment') surface.current?.focus({ preventScroll: true })
  }, [tool])

  function activeGuide(board: BoardGeometry) {
    return lineGuide.current?.owner === board ? lineGuide.current.base : undefined
  }

  const hideLineGuide = useCallback(() => {
    layer.current?.showLineGuide()
    lineGuide.current = null
  }, [layer])

  function updateLineGuide(board: BoardGeometry, position: Coordinate) {
    const hit = pickLine(board, position, true)
    const previous = activeGuide(board)
    const previousGuide = previous === undefined ? undefined : guideProjection(board, previous, position)
    // Giữ hướng đang rê qua cả những đoạn khác cắt ngang đường mờ.
    const base = previousGuide ? previous : hit?.id
    const guide = previousGuide ?? (base === undefined ? undefined : guideProjection(board, base, position))
    const existingPoint = typeof pickPoint(board, position) === 'number'
    lineGuide.current = base === undefined || !guide ? null : { owner: board, base }
    const showPoint = pointMode && shiftAnchor.current === null && !existingPoint
    const intersection = showPoint ? intersectionTarget(board, base, position) : undefined
    const point = showPoint ? intersection?.end ?? (guide ? (hit?.id !== base ? guide.position : undefined) : objectTarget(board, position)?.end) : undefined
    board.showLineGuide(guide?.ends, point, showPoint ? intersection?.guide : undefined)
  }

  const releaseShift = useCallback(() => {
    if (shiftAnchor.current === null) return
    shiftAnchor.current = null
    if (press.current?.shiftSegment) press.current = null
    layer.current?.showSegmentPreview(null)
  }, [layer])

  const constructing = Boolean(constructionMode)
  useEffect(() => {
    if (constructing) {
      releaseShift()
      hideLineGuide()
      setMenu(null)
      return
    }
    if (shiftAnchor.current !== activePoint) releaseShift()
    const current = layer.current
    if (activePoint !== null && shiftAnchor.current === activePoint && cursor.current && current?.points.has(activePoint)) {
      renderPreview(current, activePoint, pointerPosition(current.board, cursor.current), 'shift', activeGuide(current))
    }

    function drawingShortcut(event: globalThis.KeyboardEvent) {
      if (!surface.current?.closest('.workspace')?.contains(document.activeElement)
          || (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable="true"]'))) return

      if (event.key === 'Escape') {
        hideLineGuide()
        releaseShift()
      }
      if (event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'z'
          && (!event.shiftKey || shiftAnchor.current !== null)) {
        const restored = undoSegment()
        if (!restored) return
        event.preventDefault()
        if (event.shiftKey && restored.startPoint !== null) {
          shiftAnchor.current = restored.startPoint
          press.current = null
          layer.current?.showSegmentPreview(null)
        } else releaseShift()
        return
      }

      const board = layer.current
      if (event.key !== 'Shift' || event.repeat || event.ctrlKey || tool === 'segment' || press.current
          || activePoint === null || !board?.points.has(activePoint)) return
      shiftAnchor.current = activePoint
      lastPointTap.current = null
      setMenu(null)
      board.showPreview(null)
      if (cursor.current) renderPreview(board, activePoint, pointerPosition(board.board, cursor.current), 'shift', activeGuide(board))
    }

    function keyUp(event: globalThis.KeyboardEvent) {
      if (event.key === 'Shift' && !event.shiftKey) releaseShift()
    }

    window.addEventListener('keydown', drawingShortcut, true)
    window.addEventListener('keyup', keyUp, true)
    const blur = () => { hideLineGuide(); releaseShift() }
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', drawingShortcut, true)
      window.removeEventListener('keyup', keyUp, true)
      window.removeEventListener('blur', blur)
    }
  }, [activePoint, constructing, hideLineGuide, layer, releaseShift, tool, undoSegment])

  useEffect(() => {
    if (!menu) return
    if (menu.rename) {
      nameInput.current?.focus({ preventScroll: true })
      nameInput.current?.select()
    } else menuButton.current?.focus({ preventScroll: true })
    const dismiss = (event: globalThis.PointerEvent) => {
      if (!menuPanel.current?.contains(event.target as Node)) setMenu(null)
    }
    document.addEventListener('pointerdown', dismiss, true)
    return () => document.removeEventListener('pointerdown', dismiss, true)
  }, [menu])

  function showMenu(point: number, rename = false) {
    if (!layer.current) return
    hideLineGuide()
    selectPoint(point)
    if (rename) {
      setNameDraft(pointLabel(point))
      setNameError('')
    }
    setMenu({ point, position: screen(layer.current.board, coordinates(point)), rename })
  }

  function closeMenu() {
    setMenu(null)
    surface.current?.focus({ preventScroll: true })
  }

  function savePointName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!menu) return
    const error = pointNameIssue(nameDraft.trim())
    if (error) {
      setNameError(error)
      return
    }
    if (renamePoint(menu.point, nameDraft)) closeMenu()
  }

  function beginSegment(point: number) {
    selectPoint(point)
    startSegment(point)
    setMenu(null)
  }

  function pointFromTarget(target: EventTarget | null) {
    if (!(target instanceof Element)) return undefined
    return [...(layer.current?.points ?? [])].find(([, point]) => (
      (point as typeof point & { rendNode?: Element }).rendNode === target
    ))?.[0]
  }

  function focusPoint(event: FocusEvent<HTMLDivElement>) {
    if (constructionMode) return
    const point = pointFromTarget(event.target)
    if (point !== undefined) selectPoint(point)
  }

  function context(event: MouseEvent<HTMLDivElement>) {
    if (constructionMode) return
    const current = layer.current
    if (!current) return
    const point = pointFromTarget(event.target) ?? pickPoint(current, pointerPosition(current.board, event))
    if (typeof point !== 'number') return
    event.preventDefault()
    showMenu(point)
  }

  function pointMenuShortcut(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) return
    const point = pointFromTarget(event.target)
    if (point === undefined) return
    event.preventDefault()
    showMenu(point)
  }

  function clear() {
    lastPointTap.current = null
    pending.current = segmentSource
    if (reference.current) {
      reference.current.line.setAttribute({ strokeColor: reference.current.color })
      reference.current = null
    }
    layer.current?.showPreview(null)
    hideLineGuide()
    setMessage('')
  }

  function coordinates(anchor: Anchor): Coordinate {
    return anchorPosition(layer.current!, anchor)
  }

  function preview(anchor: Anchor, position: Coordinate) {
    const board = layer.current
    if (board && (tool === 'segment' || tool === 'circle')) renderPreview(board, anchor, position, tool, activeGuide(board))
  }

  function commitShape(board: BoardGeometry, kind: ShapeTool, start: Anchor, position: Coordinate, useSuggestion = false) {
    if (kind === 'circle') return commit({ kind, start, end: pickPoint(board, position) })
    const { end, snap } = segmentTarget(board, start, position, useSuggestion, activeGuide(board))
    return commit({ kind, start, end, snap })
  }

  function placePoint(board: BoardGeometry, position: Coordinate) {
    const base = activeGuide(board)
    const target = base === undefined ? undefined : guideProjection(board, base, position)
    const hit = intersectionTarget(board, base, position) ?? (!target ? objectTarget(board, position) : undefined)
    const edit: GeometryEdit = hit ? { kind: 'point', at: hit.end, snap: hit.snap }
      : { kind: 'point', at: target?.position ?? position,
        snap: target && base !== undefined ? lineAttachment(base, target.along) : undefined }
    if (commit(edit)) clear()
  }

  function choose(position: Coordinate, openPointMenu = false) {
    const board = layer.current
    if (!board) return
    if (tool === 'point') {
      const selection = pickEditable(board, position)
      if (selection?.kind === 'point') {
        selectPoint(selection.id)
        if (openPointMenu) showMenu(selection.id)
      } else if (selection) select(selection)
      else placePoint(board, position)
      return
    }
    const anchor = pickPoint(board, position)
    if (tool === 'segment' || tool === 'circle') {
      if (pending.current === null) {
        pending.current = anchor
        setMessage('Chọn một điểm trên đường tròn.')
        preview(anchor, position)
      } else if (commitShape(board, tool, pending.current, position)) {
        clear()
        if (tool === 'segment') stopSegment()
      }
      return
    }
    if (reference.current) {
      if (commit({ kind: tool, base: reference.current.id, point: anchor })) clear()
      return
    }
    const candidate = pickLine(board, position)
    if (!candidate) {
      setMessage('Bấm trực tiếp lên đoạn thẳng hoặc đường làm chuẩn.')
      return
    }
    reference.current = { ...candidate, color: candidate.line.getAttribute('strokeColor') }
    candidate.line.setAttribute({ strokeColor: selectedLineColor })
    setMessage('Đã chọn đường chuẩn. Bấm điểm mà đường mới đi qua.')
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    const board = layer.current
    if (!board || !event.isPrimary || event.button !== 0) return
    if (pointMode && !(event.target instanceof Element && event.target.closest('.diagram-board'))) return
    setKeyboardCursor(null)
    const position = pointerPosition(board.board, event)
    if (constructionMode) {
      hideLineGuide()
      lastPointTap.current = null
      press.current = { id: event.pointerId, screen: [event.clientX, event.clientY], anchor: position,
        moved: false, intersection: null, shiftSegment: false }
      event.preventDefault()
      event.stopPropagation()
      event.currentTarget.setPointerCapture(event.pointerId)
      return
    }
    const point = pointFromTarget(event.target) ?? pickPoint(board, position)
    const held = event.shiftKey ? shiftAnchor.current : null
    const anchor = held ?? pending.current ?? point
    const intersection = held === null && pointMode && typeof point === 'number' && board.canSlide(point) ? point : null
    press.current = {
      id: event.pointerId,
      screen: [event.clientX, event.clientY],
      anchor,
      moved: false,
      shiftSegment: held !== null,
      intersection,
    }
    if (held !== null || intersection !== null) {
      event.preventDefault()
      event.stopPropagation()
      event.currentTarget.setPointerCapture(event.pointerId)
      if (intersection !== null) {
        selectPoint(intersection)
        event.currentTarget.focus({ preventScroll: true })
      }
      return
    }
    if (pointMode) {
      select(typeof anchor === 'number' ? { kind: 'point', id: anchor } : pickEditable(board, position))
      event.currentTarget.focus({ preventScroll: true })
    } else {
      event.currentTarget.setPointerCapture(event.pointerId)
    }
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    cursor.current = { clientX: event.clientX, clientY: event.clientY }
    const current = press.current
    if (current?.id === event.pointerId
        && Math.hypot(event.clientX - current.screen[0], event.clientY - current.screen[1]) >= movement) {
      current.moved = true
    }
    const board = layer.current
    if (!board) return
    const position = pointerPosition(board.board, event)
    if (constructionMode) {
      hideLineGuide()
      constructionMode.preview?.(position)
      return
    }
    const onCanvas = event.target instanceof Element && event.target.closest('.diagram-board, .drawing-tool-surface')
    if (!menu && onCanvas && (tool === 'segment' || (pointMode && (!current?.moved || current.shiftSegment)))) updateLineGuide(board, position)
    else hideLineGuide()
    if (current?.id === event.pointerId && current.moved && current.intersection !== null) {
      moveIntersection(current.intersection, position, true)
      return
    }
    if (shiftAnchor.current !== null) {
      if (!event.shiftKey) releaseShift()
      else if (board.points.has(shiftAnchor.current)) {
        renderPreview(board, shiftAnchor.current, position, 'shift', activeGuide(board))
      }
      return
    }
    if (!primitive) return
    const anchor = current?.moved ? current.anchor : pending.current
    if (anchor !== null) preview(anchor, position)
  }

  function finishPointTap(event: PointerEvent<HTMLDivElement>, board: BoardGeometry, position: Coordinate, moved: boolean) {
    const previous = lastPointTap.current
    lastPointTap.current = null
    if (moved) return

    const selected = pickEditable(board, position)
    const tap = {
      x: event.clientX, y: event.clientY, time: event.timeStamp, pointer: event.pointerType,
      selection: selected,
    }
    const repeated = previous && previous.pointer === tap.pointer
      && previous.selection?.kind === selected?.kind && previous.selection?.id === selected?.id
      && tap.time - previous.time <= doubleTapDelay && Math.hypot(previous.x - tap.x, previous.y - tap.y) <= doubleTapDistance
    if (repeated) {
      const intersection = selected?.kind === 'point' ? undefined : intersectionTarget(board, activeGuide(board), position)
      if (intersection) {
        if (commit({ kind: 'point', at: intersection.end, snap: intersection.snap })) clear()
      } else if (!selected || selected.kind === 'circle' || selected.kind === 'line') placePoint(board, position)
      else if (selected.kind === 'point') showMenu(selected.id, true)
      else {
        const ends = lineCoordinates(board, selected.id)
        if (!ends) return
        const target = segmentProjection(position, ...ends)
        commit({ kind: 'point', at: target.position, snap: lineAttachment(selected.id, target.along) })
      }
      return
    }

    lastPointTap.current = tap
    if (!selected) setMessage('')
    else if (selected.kind !== 'point') select(selected)
    else if (event.pointerType === 'touch') showMenu(selected.id)
    else selectPoint(selected.id)
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    const current = press.current
    const board = layer.current
    if (!board || current?.id !== event.pointerId) return
    press.current = null
    const position = pointerPosition(board.board, event)
    const moved = current.moved || Math.hypot(event.clientX - current.screen[0], event.clientY - current.screen[1]) >= movement
    if (current.intersection !== null && moved) {
      lastPointTap.current = null
      moveIntersection(current.intersection, position, false, event.shiftKey)
      return
    }
    const bounds = event.currentTarget.getBoundingClientRect()
    if (event.clientX < bounds.left || event.clientX > bounds.right
        || event.clientY < bounds.top || event.clientY > bounds.bottom) {
      if (current.shiftSegment) board.showSegmentPreview(null)
      else clear()
      return
    }
    if (constructionMode) {
      if (!moved) constructionMode.tap(position, pickLine(board, position)?.id)
      return
    }
    if (current.shiftSegment) {
      if (moved || !event.shiftKey || shiftAnchor.current === null) return
      const result = commitShape(board, 'segment', current.anchor, position, true)
      if (result?.segmentEnd !== undefined) {
        board.showSegmentPreview(null)
        shiftAnchor.current = result.segmentEnd
        cursor.current = { clientX: event.clientX, clientY: event.clientY }
        selectPoint(result.segmentEnd)
      }
      return
    }
    if (tool === 'point') {
      finishPointTap(event, board, position, moved)
      return
    }
    if ((tool === 'segment' || tool === 'circle') && moved) {
      const drawn = commitShape(board, tool, current.anchor, position)
      clear()
      if (drawn && tool === 'segment') stopSegment()
    } else choose(position, event.pointerType === 'touch')
  }

  function cancel(event: PointerEvent<HTMLDivElement>) {
    const current = press.current
    if (current?.id !== event.pointerId) return
    press.current = null
    if (current.shiftSegment) layer.current?.showSegmentPreview(null)
    else if (current.intersection !== null) moveIntersection(current.intersection, null, false)
    else clear()
  }

  function leave(event: PointerEvent<HTMLDivElement>) {
    cursor.current = null
    hideLineGuide()
    if (constructionMode?.preview) layer.current?.showConstructionPreview()
    if (shiftAnchor.current !== null) layer.current?.showSegmentPreview(null)
    if (pointMode) cancel(event)
  }

  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    const current = layer.current
    if (!current) return
    const { board } = current
    const width = event.currentTarget.clientWidth
    const height = event.currentTarget.clientHeight
    const [x, y] = keyboardCursor ?? (segmentSource === null
      ? [width / 2, height / 2] : screen(board, coordinates(segmentSource)))
    const coordinate = (position: Coordinate) => boardCoordinate(board, position)
    if (event.key === 'Escape') {
      clear()
      if (tool === 'segment') stopSegment()
      return
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      const position = coordinate([x, y])
      if (constructionMode) constructionMode.tap(position, pickLine(current, position)?.id)
      else if (shiftAnchor.current === null) choose(position, true)
      return
    }
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      const point = pickPoint(current, coordinate([x, y]))
      if (typeof point === 'number') {
        event.preventDefault()
        showMenu(point)
      }
      return
    }
    const directions: Record<string, Coordinate> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    const direction = directions[event.key]
    if (!direction) return
    event.preventDefault()
    const step = event.shiftKey ? 1 : 12
    const position: Coordinate = [
      Math.min(width - 4, Math.max(4, x + direction[0] * step)),
      Math.min(height - 4, Math.max(4, y + direction[1] * step)),
    ]
    setKeyboardCursor(position)
    if (constructionMode) constructionMode.preview?.(coordinate(position))
    else if (primitive && pending.current !== null) preview(pending.current, coordinate(position))
  }

  const menuHeight = menu?.rename ? 128 : 104
  const menuBelow = menu && menu.position[1] + menuHeight + 10 <= (layer.current?.board.canvasHeight ?? 0)
  const instruction = constructionMode?.hint ?? (message || help)
  return (
    <>
      <div className="canvas-instruction">
        <p aria-live="polite">{instruction}</p>
        {constructionMode && <p className="canvas-instruction-reserve" aria-hidden="true">{help}</p>}
      </div>
      <div className="editor-canvas" tabIndex={-1} onContextMenuCapture={context}
        onPointerDownCapture={pointMode ? start : undefined} onPointerMoveCapture={move}
        onPointerUpCapture={pointMode ? finish : undefined} onPointerCancelCapture={pointMode ? cancel : undefined}
        onLostPointerCapture={pointMode ? cancel : undefined}
        onPointerLeave={leave} onFocusCapture={focusPoint} onKeyDownCapture={pointMenuShortcut}>
        {children}
        <div ref={surface} className={pointMode ? 'drawing-tool-surface keyboard-surface' : 'drawing-tool-surface'}
          role="group" tabIndex={0}
          aria-label="Dùng phím mũi tên để di chuyển con trỏ, Enter để chọn, Escape để hủy"
          onPointerDown={pointMode ? undefined : start}
          onPointerUp={pointMode ? undefined : finish} onPointerCancel={pointMode ? undefined : cancel}
          onLostPointerCapture={pointMode ? undefined : cancel}
          onKeyDown={keyboard} onBlur={() => setKeyboardCursor(null)}>
          {keyboardCursor && <i aria-hidden="true" style={{ left: keyboardCursor[0], top: keyboardCursor[1] }} />}
        </div>
        {menu && <div ref={menuPanel} className="point-menu" style={{
          left: `clamp(0.4rem, ${menu.position[0] + 10}px, calc(100% - 14rem))`,
          top: `clamp(0.4rem, ${menuBelow ? menu.position[1] + 10 : menu.position[1] - menuHeight - 10}px, calc(100% - ${menuHeight}px))`,
        }} onKeyDown={(event) => { if (event.key === 'Escape') closeMenu() }}>
          {menu.rename ? (
            <form className="point-rename" onSubmit={savePointName}>
              <label>
                Tên điểm
                <input ref={nameInput} value={nameDraft} maxLength={pointNameLimit}
                  aria-invalid={Boolean(nameError)} aria-describedby={nameError ? 'point-name-error' : undefined}
                  onChange={(event) => { setNameDraft(event.currentTarget.value); setNameError('') }} />
              </label>
              <button type="submit">Lưu tên</button>
              {nameError && <p className="editor-error" id="point-name-error" role="alert">{nameError}</p>}
            </form>
          ) : (
            <>
              <button ref={menuButton} type="button" onClick={() => beginSegment(menu.point)}>Kéo thành đoạn thẳng</button>
              <button type="button" onClick={() => showMenu(menu.point, true)}>Đổi tên điểm</button>
            </>
          )}
        </div>}
      </div>
    </>
  )
}
