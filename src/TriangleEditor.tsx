import { useCallback, useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent, type PointerEvent } from 'react'
import JXG from 'jsxgraph'
import { DiagramBoard } from './DiagramBoard'
import { EditorCoordinates } from './EditorCoordinates'
import { isoscelesSuggestion } from './isoscelesSuggestion'
import { StraightLineSegments } from './StraightLineSegments'
import { DrawingToolbar, DrawingToolSurface } from './DrawingTools'
import { applyPointName, drawGeometry, editorPointStyle, type BoardGeometry } from './GeometryBoard'
import { bisectorArcs, constraintMarks, equalSidesTicks, previewMarkScale, rightAngleSquare, sideTick } from './constructionMarks'
import { constructBisector, constructMidpoint, constructTriangle, previewBisector, previewTriangle, previewTrianglePreset, type Edge, type TriangleKind } from './contextConstruction'
import { axisSuggestion, drawingPositions, extraGeometry, extraPointStart, geometryIssue, isRay, isShapeHidden, makeStraightLine, pointOnSegment, positionOf, prepareLineSlide, segmentEndpoints, segmentNote, segmentNoteLimit, slidePoint, visibleSides, withEqualSidesMark, withGeometry, withHiddenShapes, withPointConstraint, withSegmentNote, withoutCircle, withoutPoint, withoutRay, withoutSegment,
  type DrawingSelection, type GeometryEdit, type LineRef, type ToolbarTool,
} from './geometry'
import {
  drawingBounds, emptyDrawing, isCoordinate, pointName, projectOntoLine, readDrawing, vertexIssue, vertexNames, withPointName,
  type Coordinate, type TriangleDrawing,
} from './triangleDrawing'
import type { LineSpan } from './straightLine'

export type EditorState = { drawing: TriangleDrawing; dirty: boolean }

type TriangleEditorProps = {
  state: EditorState
  onChange: (state: EditorState) => void
  draftSaved: boolean
}

const violet = '#5d42af'
const teal = '#08756a'

const quiet = { fixed: true, highlight: false }
const edge = { strokeColor: violet, strokeWidth: 2.5, highlight: false }
const altitudeLine = { ...quiet, strokeColor: teal, strokeWidth: 2, dash: 2 }
const dragThreshold = 5
const triangleLabels: Record<TriangleKind, string> = {
  right: 'Tam giác vuông', rightIsosceles: 'Tam giác vuông cân', equilateral: 'Tam giác đều',
}
type ConstructionMode = { kind: 'triangle'; triangle: TriangleKind; edge: Edge }
  | { kind: 'trianglePreset'; triangle: TriangleKind }
  | { kind: 'bisector'; first: LineRef; second?: LineRef }

function drawBase(board: JXG.Board, b: JXG.Point, c: JXG.Point, visible: boolean | (() => boolean) = true) {
  return board.create('line', [b, c], {
    ...quiet, visible, strokeColor: '#77718a', strokeWidth: 1.2, dash: 2, layer: 3,
  })
}

function drawAltitude(board: JXG.Board, [a, b, c]: JXG.Point[]) {
  const base = drawBase(board, b, c)
  const foot = board.create<JXG.Point>('orthogonalprojection', [a, base], {
    ...quiet, name: 'H', size: 3, strokeColor: teal, fillColor: teal, tabindex: -1,
    label: { offset: [-4, -17], fontSize: 16, strokeColor: teal },
  })
  board.create('segment', [a, foot], altitudeLine)

  // Dùng hướng BC để vẽ dấu vuông cả khi H trùng B hoặc C.
  const guide = board.create('point', [
    () => foot.X() + c.X() - b.X(),
    () => foot.Y() + c.Y() - b.Y(),
  ], { visible: false, name: '' })
  board.create('nonreflexangle', [a, foot, guide], {
    ...quiet, withLabel: false, orthoType: 'square', radius: 0.26,
    strokeColor: teal, strokeWidth: 1.6, fillOpacity: 0,
  })
}

function SegmentNoteEditor({ text, onSave }: { text: string; onSave: (value: string) => boolean }) {
  const [draft, setDraft] = useState<string | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  function close() {
    setDraft(null)
    trigger.current?.focus({ preventScroll: true })
  }

  return (
    <>
      <button ref={trigger} type="button" className="fit-drawing" aria-expanded={draft !== null}
        onClick={() => { if (draft === null) setDraft(text); else close() }}>
        {text ? 'Sửa ghi chú' : 'Thêm ghi chú'}
      </button>
      {draft !== null && <form className="segment-note-form" onSubmit={(event) => {
        event.preventDefault()
        if (onSave(draft)) close()
      }} onKeyDown={(event) => { if (event.key === 'Escape') close() }}>
        <input aria-label="Nội dung ghi chú" placeholder="Ví dụ 5 cm hoặc Cạnh huyền" autoFocus maxLength={segmentNoteLimit}
          value={draft} onChange={(event) => setDraft(event.currentTarget.value)} />
        <button className="editor-button" type="submit" disabled={!draft.trim()}>Lưu ghi chú</button>
        {text && <button className="delete-selection" type="button" onClick={() => { if (onSave('')) close() }}>Xóa ghi chú</button>}
        <button className="fit-drawing" type="button" onClick={close}>Hủy</button>
      </form>}
    </>
  )
}

export function TriangleEditor({ state, onChange, draftSaved }: TriangleEditorProps) {
  const snapshot = useRef(state)
  const activeBoard = useRef<JXG.Board>(null)
  const construction = useRef<BoardGeometry>(null)
  const workspace = useRef<HTMLDivElement>(null)
  const activeSelection = useRef<DrawingSelection | null>(null)
  const [selected, setSelected] = useState<DrawingSelection | null>(null)
  const [selectedSpan, setSelectedSpan] = useState<LineSpan | null>(null)
  const [mode, setMode] = useState<ConstructionMode | null>(null)
  const [undoAction, setUndoAction] = useState<{ drawing: TriangleDrawing; selection: DrawingSelection | null; message: string } | null>(null)
  const segmentHistory = useRef<{ before: TriangleDrawing; after: TriangleDrawing; startPoint: number | null }[]>([])
  const [selectedTool, setTool] = useState<ToolbarTool>('point')
  const [segmentSource, setSegmentSource] = useState<number | null>(null)
  const tool = segmentSource === null ? selectedTool : 'segment'
  const handle = useRef<HTMLButtonElement>(null)
  const gesture = useRef<{ pointerId: number; start: Coordinate } | null>(null)
  const preview = useRef<Coordinate | null>(null)
  const splitPreview = useRef<TriangleDrawing | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const mounted = useRef(false)
  const [bounds, setBounds] = useState(() => drawingBounds(state.drawing))
  const [documentRevision, setDocumentRevision] = useState(0)
  const [issue, setIssue] = useState('')
  const [status, setStatus] = useState('')
  const { drawing } = state
  const empty = drawing.vertices.length === 0 && !drawing.geometry?.points.some(Boolean)
  const altitudeName = `${pointName(drawing, 0)}H`
  const altitudeBase = `${pointName(drawing, 1)}${pointName(drawing, 2)}`
  const baseEndpoints = selected?.kind === 'segment' ? segmentEndpoints(drawing, selected.id) : undefined
  const straightPreview = selected?.kind === 'segment' && !drawing.geometry?.axes?.[selected.id]
    ? makeStraightLine(drawing, selected.id) : drawing
  const virtualSpan = selectedSpan && !selectedSpan.every((id) => baseEndpoints?.includes(id))
  const selectedEdge = selected?.kind === 'segment' && baseEndpoints
    ? { base: selected.id, ends: selectedSpan ?? baseEndpoints } : undefined
  const selectedRay = selected?.kind === 'line' && isRay(drawing, selected.id)

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const change = useCallback((next: TriangleDrawing, dirty: boolean) => {
    if (next !== snapshot.current.drawing) setUndoAction(null)
    const latestSegment = segmentHistory.current.at(-1)
    if (latestSegment && latestSegment.after !== next) segmentHistory.current.length = 0
    snapshot.current = { drawing: next, dirty }
    onChange(snapshot.current)
    setIssue('')
    setStatus('')
  }, [onChange])

  const setup = useCallback((board: JXG.Board) => {
    activeBoard.current = board
    splitPreview.current = null
    const { drawing: current } = snapshot.current
    const ready = current.vertices.length === 3
    const movable = tool === 'point'
    const drag = (index: number, point: JXG.Point) => {
      const { drawing: latest } = snapshot.current
      const vertex = index < extraPointStart
      const geometry = extraGeometry(latest)
      const order = vertex ? index : index - extraPointStart
      const original = vertex ? latest.vertices[order] : geometry.points[order]
      if (!original) return
      const [x, y] = original
      const [left, top, right, bottom] = board.getBoundingBox()
      const next: Coordinate = [
        Math.max(left + 0.12, Math.min(right - 0.12, point.X())),
        Math.max(bottom + 0.12, Math.min(top - 0.12, point.Y())),
      ]
      const changed = vertex
        ? { ...latest, vertices: latest.vertices.map((position, i) => i === order ? next : position) }
        : { ...latest, geometry: { ...geometry, points: geometry.points.map((position, i) => i === order ? next : position) } }
      const invalid = vertexIssue(changed.vertices) || (!isCoordinate(next) && 'Tọa độ nằm ngoài phạm vi vẽ.')
        || geometryIssue(changed)
      if (invalid) {
        point.setPosition(JXG.COORDS_BY_USER, [x, y])
        setIssue(invalid)
        return
      }
      if (point.X() !== next[0] || point.Y() !== next[1]) point.setPosition(JXG.COORDS_BY_USER, next)
      if (next[0] !== x || next[1] !== y) change(changed, true)
    }
    const points = current.vertices.map((coordinate, index) => {
      const point = board.create<JXG.Point>('point', coordinate, {
        name: vertexNames[index], fixed: !movable, tabindex: movable ? 0 : -1,
        ...editorPointStyle(),
      })

      applyPointName(point, current.pointNames?.[index])
      if (movable) point.on('drag', () => drag(index, point))
      return point
    })

    const lines = new Map<LineRef, JXG.Line>()
    const sides = visibleSides(current)
    if (ready && sides.length === 3 && !sides.some((side) => isShapeHidden(current, side))) {
      const polygon = board.create<JXG.Polygon & { borders: JXG.Line[] }>('polygon', points, {
        ...quiet, fillColor: violet, fillOpacity: 0.13, borders: edge,
      })
      sides.forEach((side, i) => lines.set(side, polygon.borders[i]))
    } else {
      sides.forEach((side) => {
        const endpoints = segmentEndpoints(current, side)!
        lines.set(side, board.create('segment', endpoints.map((index) => points[index]), {
          ...quiet, ...edge, visible: !isShapeHidden(current, side),
        }))
      })
    }
    construction.current = drawGeometry(board, current, tool, new Map(points.entries()), lines, drag,
      () => splitPreview.current ?? snapshot.current.drawing, activeSelection.current)

    if (!ready || !sides.includes('BC')) return
    if (current.stage === 'altitude') {
      drawAltitude(board, points)
      return
    }
    if (tool !== 'point') return

    const [a, b, c] = points
    const isPreviewing = () => preview.current !== null
    drawBase(board, b, c, isPreviewing)
    const cursor = board.create('point', [
      () => preview.current?.[0] ?? a.X(),
      () => preview.current?.[1] ?? a.Y(),
    ], { visible: false, name: '' })
    board.create('segment', [a, cursor], { ...altitudeLine, visible: isPreviewing })

    const placeHandle = () => {
      const button = handle.current
      if (!button) return
      const [, x, y] = a.coords.scrCoords
      const width = button.offsetWidth
      const height = button.offsetHeight
      const candidates = [
        [x + 28, y - height / 2],
        [x - width - 24, y - height / 2],
        [x - width / 2, y - height - 24],
        [x - width / 2, y + 24],
      ].map(([left, top]) => [
        Math.max(0, Math.min(board.canvasWidth - width, left)),
        Math.max(0, Math.min(board.canvasHeight - height, top)),
      ])
      const [left, top] = candidates.find(([left, top]) => points.every((point) => {
        const [, px, py] = point.coords.scrCoords
        return px < left - 8 || px > left + width + 8 || py < top - 8 || py > top + height + 8
      })) ?? candidates[0]
      button.style.left = `${left}px`
      button.style.top = `${top}px`
    }
    board.on('update', placeHandle)
    placeHandle()
  }, [change, tool])

  useEffect(() => {
    if (selectedSpan) construction.current?.showSpan(selectedSpan)
  }, [bounds, documentRevision, selectedSpan, tool])

  const constructionKind = mode?.kind
  useEffect(() => {
    if (constructionKind) workspace.current?.querySelector<HTMLElement>('.drawing-tool-surface')?.focus({ preventScroll: true })
  }, [constructionKind, tool])

  function replace(next: TriangleDrawing, dirty: boolean) {
    cancelConstruction()
    gesture.current = null
    preview.current = null
    splitPreview.current = null
    change(next, dirty)
    setBounds(drawingBounds(next))
  }

  function cancelConstruction() {
    setMode(null)
    setIssue('')
    construction.current?.showConstructionPreview()
  }

  function beginConstruction(next: ConstructionMode) {
    cancelConstruction()
    setMode(next)
    workspace.current?.querySelector<HTMLElement>('.drawing-tool-surface')?.focus({ preventScroll: true })
  }

  function applyContext(next: TriangleDrawing | undefined, presetName?: string) {
    if (!next) return
    const invalid = !extraGeometry(next).points.every((point) => point === null || isCoordinate(point))
      ? 'Tọa độ nằm ngoài phạm vi vẽ.' : geometryIssue(next)
    if (invalid) {
      setIssue(invalid)
      return
    }
    const previous = snapshot.current.drawing
    const selection = activeSelection.current
    cancelConstruction()
    select(null)
    if (next !== previous) {
      change(next, true)
      if (presetName) {
        setBounds(drawingBounds(next))
        setUndoAction({ drawing: previous, selection, message: `Đã hoàn tác đặt ${presetName.toLowerCase()}.` })
        setStatus(`Đã đặt ${presetName.toLowerCase()}.`)
      } else setBounds((previousBounds) => [...previousBounds])
    }
  }

  function triangleAt(current: Extract<ConstructionMode, { triangle: TriangleKind }>, position?: Coordinate, confirm = false) {
    const layer = construction.current
    if (!layer) return
    const drawing = snapshot.current.drawing
    const preset = current.kind === 'trianglePreset' && position ? previewTrianglePreset(drawing, current.triangle, position) : undefined
    const result = current.kind === 'triangle' ? previewTriangle(drawing, current.edge, current.triangle, position) : preset?.preview
    if (!result) return
    if (confirm) {
      applyContext(constructTriangle(preset?.source ?? drawing, current.triangle, result), preset ? triangleLabels[current.triangle] : undefined)
      return
    }
    const { a, b, apex, relation } = result
    const unit = previewMarkScale / layer.board.unitX
    const marks = current.triangle === 'equilateral'
      ? [sideTick(a, b, unit), sideTick(a, apex, unit), sideTick(b, apex, unit)]
      : [rightAngleSquare(relation.along === 0 ? a : b, apex, a, b, unit)]
    if (current.triangle === 'rightIsosceles') {
      marks.push(sideTick(a, b, unit), sideTick(relation.along === 0 ? a : b, apex, unit))
    }
    layer.showConstructionPreview([preset ? [a, apex, b, a] : [a, apex, b]], marks)
  }

  function bisectorAt(first: LineRef, second?: LineRef, confirm = false) {
    const layer = construction.current
    if (!layer || second === undefined) return
    const source = snapshot.current.drawing
    const result = previewBisector(source, first, second)
    if (!result) {
      setIssue('Chọn hai tia khác hướng, chung một đỉnh.')
      return
    }
    if (confirm) {
      applyContext(constructBisector(source, result))
      return
    }
    setIssue('')
    setMode({ kind: 'bisector', first, second })
    const { vertex, a, b, tip } = result
    const [left, top, right, bottom] = layer.board.getBoundingBox()
    const extent = Math.hypot(right - left, top - bottom)
    const end = pointOnSegment(vertex, tip, extent / Math.hypot(tip[0] - vertex[0], tip[1] - vertex[1]))
    layer.showConstructionPreview([[vertex, end]], bisectorArcs(vertex, a, b, previewMarkScale / layer.board.unitX))
  }

  function moveIntersection(index: number, pointer: Coordinate | null, showGuide: boolean, acceptGuide = false) {
    const layer = construction.current
    if (!layer) return
    const current = snapshot.current.drawing
    const { unitX, unitY } = layer.board
    const pixels = (a: Coordinate, b: Coordinate) => Math.hypot((a[0] - b[0]) * unitX, (a[1] - b[1]) * unitY)
    const prepared = pointer ? prepareLineSlide(current, index) : current
    let candidate = pointer ? slidePoint(prepared, index, pointer) : current
    let guide: { point: Coordinate; marks: Coordinate[][] } | undefined
    if (pointer && (showGuide || acceptGuide)) {
      const unit = previewMarkScale / unitX
      const isosceles = isoscelesSuggestion(prepared, index, pointer, pixels)
      const axis = axisSuggestion(prepared, index, pointer, pixels)
      if (isosceles && (!axis || pixels(pointer, isosceles.point) < pixels(pointer, axis.end) - 1e-7)) {
        const snapped = slidePoint(prepared, index, isosceles.point)
        if (showGuide) guide = { point: isosceles.point, marks: equalSidesTicks(isosceles.mark, unit, drawingPositions(snapped)) }
        if (acceptGuide) candidate = withEqualSidesMark(snapped, isosceles.mark)
      } else if (axis) {
        if (showGuide) guide = { point: axis.end, marks: constraintMarks(prepared, axis.snap, axis.end, unit, drawingPositions(prepared), index) }
        if (acceptGuide) candidate = withPointConstraint(prepared, index, axis.snap)
      } else if (prepared.geometry?.constraints?.[index]?.kind !== 'axis') {
        const recommended = slidePoint(prepared, index, pointer, pixels)
        const snap = recommended.geometry?.constraints?.[index]
        if (snap && (snap.kind === 'midpoint' || snap.kind === 'projection' || snap.kind === 'bisector'
            || snap.kind === 'extensionMidpoint' || (snap.kind === 'split' && snap.along === 0.5))) {
          const resolve = drawingPositions(recommended)
          const point = resolve(index)
          if (point) {
            if (showGuide) guide = { point, marks: constraintMarks(recommended, snap, point, unit, resolve, index) }
            if (acceptGuide) candidate = recommended
          }
        }
      }
    }
    const invalid = candidate !== current && geometryIssue(candidate)
    const next = invalid ? (splitPreview.current ?? current) : candidate
    const groupChanged = next.geometry?.axes !== current.geometry?.axes
      || (next.geometry?.constraints?.[index]?.kind === 'split' && !current.geometry?.constraints?.[index])
    if (groupChanged || splitPreview.current) {
      splitPreview.current = groupChanged && showGuide ? next : null
      if (!current.geometry?.constraints?.[index]) {
        const position = positionOf(next, index)
        if (position) layer.points.get(index)?.setPosition(JXG.COORDS_BY_USER, position)
      }
    }
    if (invalid) setIssue(invalid)
    if (next !== current && (!groupChanged || !showGuide)) {
      change(next, true)
      if (groupChanged) setBounds((previous) => [...previous])
    }
    if (!invalid && guide?.marks.length) layer.showSlideGuide(guide.point, guide.marks)
    else layer.showSlideGuide()
  }

  function move(index: number, coordinate: Coordinate) {
    const latest = snapshot.current.drawing
    const vertices = latest.vertices.map((vertex, i) => i === index ? coordinate : vertex)
    const next = { ...latest, vertices }
    const invalid = vertexIssue(vertices) || geometryIssue(next)
    if (invalid) {
      setIssue(invalid)
      return false
    }
    replace(next, true)
    return true
  }

  function selectionLabel(selection: DrawingSelection, source: TriangleDrawing, includeKind = false) {
    if (selection.kind === 'point') return (includeKind ? 'điểm ' : '') + pointName(source, selection.id)
    if (selection.kind === 'circle') {
      const circle = source.geometry?.shapes[selection.id]
      return circle?.kind === 'circle' ? `đường tròn tâm ${pointName(source, circle.start)} qua ${pointName(source, circle.end)}` : 'đường tròn'
    }
    if (selection.kind === 'line') {
      const line = source.geometry?.shapes[selection.id]
      if (line?.kind === 'ray') return `tia ${pointName(source, line.start)}–${pointName(source, line.end)}`
      return line?.kind === 'parallel' ? 'đường song song' : 'đường vuông góc'
    }
    const endpoints = segmentEndpoints(source, selection.id)
    return endpoints ? `đoạn ${endpoints.map((index) => pointName(source, index)).join('–')}` : 'đoạn thẳng'
  }

  function renamePoint(index: number, name: string) {
    const current = snapshot.current.drawing
    const next = withPointName(current, index, name)
    if (!next) return false
    if (next !== current) {
      replace(next, true)
      setStatus(`Đã đổi tên điểm thành ${pointName(next, index)}.`)
    }
    return true
  }

  function select(selection: DrawingSelection | null) {
    const previous = activeSelection.current
    if (previous?.kind === selection?.kind && previous?.id === selection?.id) return
    activeSelection.current = selection
    setSelected(selection)
    setSelectedSpan(null)
    construction.current?.select(selection)
  }

  function selectPoint(index: number | null) {
    select(index === null ? null : { kind: 'point', id: index })
  }

  function deleteSelection() {
    const selection = activeSelection.current
    if (!selection || virtualSpan) return
    const current = snapshot.current.drawing
    const next = selection.kind === 'point' ? withoutPoint(current, selection.id)
      : selection.kind === 'circle' ? withoutCircle(current, selection.id)
        : selection.kind === 'line' ? withoutRay(current, selection.id) : withoutSegment(current, selection.id)
    if (current === next) return
    select(null)
    setSegmentSource(null)
    replace(next, true)
    setDocumentRevision((revision) => revision + 1)
    setUndoAction({ drawing: current, selection, message: `Đã khôi phục ${selectionLabel(selection, current, true)}.` })
    setStatus(`Đã xóa ${selection.kind === 'circle' ? 'đường tròn' : selectionLabel(selection, current, true)}.`)
    workspace.current?.focus({ preventScroll: true })
  }

  function changeHiddenShapes(ids: LineRef[]) {
    const current = snapshot.current.drawing
    cancelConstruction()
    select(null)
    change(withHiddenShapes(current, ids), true)
    setBounds((previous) => [...previous])
    setDocumentRevision((revision) => revision + 1)
  }

  function saveSegmentNote({ base, ends }: Edge, text: string) {
    const current = snapshot.current.drawing
    const next = withSegmentNote(current, base, ends, text)
    if (!next) {
      setIssue('Không lưu được ghi chú. Kiểm tra nội dung và đoạn đang chọn.')
      return false
    }
    if (next !== current) {
      change(next, true)
      setBounds((previous) => [...previous])
      setStatus(text.trim() ? 'Đã lưu ghi chú.' : 'Đã xóa ghi chú.')
    }
    return true
  }

  function restoreAction() {
    if (!undoAction) return
    setSegmentSource(null)
    replace(undoAction.drawing, true)
    select(undoAction.selection)
    setDocumentRevision((revision) => revision + 1)
    setStatus(undoAction.message)
    workspace.current?.focus({ preventScroll: true })
  }

  function keyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape' && mode) {
      cancelConstruction()
      return
    }
    if (mode || event.key !== 'Delete' || event.repeat || activeSelection.current === null
        || (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable="true"]'))) return
    event.preventDefault()
    deleteSelection()
  }

  function undoSegment() {
    const entry = segmentHistory.current.at(-1)
    if (!entry || entry.after !== snapshot.current.drawing) return null
    segmentHistory.current.pop()
    setSegmentSource(null)
    replace(entry.before, true)
    selectPoint(entry.startPoint)
    setStatus('Đã hoàn tác đoạn thẳng.')
    return { startPoint: entry.startPoint }
  }

  function commitGeometry(edit: GeometryEdit) {
    const before = snapshot.current.drawing
    const next = withGeometry(before, edit)
    const geometry = extraGeometry(next)
    const invalid = !geometry.points.every((point) => point === null || isCoordinate(point)) ? 'Tọa độ nằm ngoài phạm vi vẽ.' : geometryIssue(next)
    if (invalid) {
      setIssue(invalid)
      return null
    }
    if (edit.kind === 'segment') {
      segmentHistory.current.push({ before, after: next, startPoint: typeof edit.start === 'number' ? edit.start : null })
    }
    replace(next, true)
    if (edit.kind === 'point') selectPoint(geometry.points.indexOf(edit.at) + extraPointStart)
    const shape = geometry.shapes.at(-1)
    return { segmentEnd: edit.kind === 'segment' && shape?.kind === 'segment' ? shape.end : undefined }
  }

  function constructAltitude() {
    const current = snapshot.current.drawing
    if (current.vertices.length === 3 && current.stage !== 'altitude' && visibleSides(current).includes('BC')) {
      replace({ ...current, stage: 'altitude' }, true)
    }
  }

  function getDrop(event: PointerEvent<HTMLButtonElement>) {
    const board = activeBoard.current!
    const position = board.getUsrCoordsOfMouse(event.nativeEvent)
    const [, b, c] = snapshot.current.drawing.vertices
    const foot = projectOntoLine(position, b, c)
    const distance = Math.hypot((position[0] - foot[0]) * board.unitX, (position[1] - foot[1]) * board.unitY)
    const [left, top, right, bottom] = board.getBoundingBox()
    const [x, y] = position
    const nearBase = distance <= 24 && x >= left && x <= right && y >= bottom && y <= top
    return { position: nearBase ? foot : position, nearBase }
  }

  function startAltitude(event: PointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return
    gesture.current = { pointerId: event.pointerId, start: [event.clientX, event.clientY] }
    event.currentTarget.setPointerCapture(event.pointerId)
    setIssue('')
  }

  function isDrag(event: PointerEvent<HTMLButtonElement>, start: Coordinate) {
    return Math.hypot(event.clientX - start[0], event.clientY - start[1]) >= dragThreshold
  }

  function previewAltitude(event: PointerEvent<HTMLButtonElement>) {
    const current = gesture.current
    if (current?.pointerId !== event.pointerId || !isDrag(event, current.start)) return
    preview.current = getDrop(event).position
    activeBoard.current?.update()
  }

  function cancelAltitude(event: PointerEvent<HTMLButtonElement>) {
    if (gesture.current?.pointerId !== event.pointerId) return
    gesture.current = null
    preview.current = null
    activeBoard.current?.update()
  }

  function finishAltitude(event: PointerEvent<HTMLButtonElement>) {
    const current = gesture.current
    if (current?.pointerId !== event.pointerId) return
    const tapped = !preview.current && !isDrag(event, current.start)
    const nearBase = tapped || getDrop(event).nearBase
    cancelAltitude(event)
    if (nearBase) constructAltitude()
    else setIssue(`Thả tay nắm ${altitudeName} gần đường thẳng ${altitudeBase} để dựng đường cao.`)
  }

  function save() {
    const current = snapshot.current.drawing
    const url = URL.createObjectURL(new Blob([JSON.stringify(current, null, 2)], { type: 'application/json' }))
    const download = document.createElement('a')
    download.href = url
    const name = current.geometry?.points.some(Boolean) ? 'ban-ve.json' : 'tam-giac.json'
    download.download = name
    download.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
    change(current, false)
    setStatus(`Đã tải tệp ${name}.`)
  }

  function canReplace() {
    return !snapshot.current.dirty || window.confirm('Hình hiện tại chưa được lưu. Thay thế hình này?')
  }

  async function open(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return

    let next: TriangleDrawing
    try {
      if (file.size > 131072) throw new Error('Tệp quá lớn.')
      next = readDrawing(await file.text())
    } catch {
      if (mounted.current) {
        setIssue('Không đọc được hình. Hãy chọn tệp JSON đã lưu từ Diagram Lab.')
        setStatus('')
      }
      return
    }
    if (!mounted.current || !canReplace()) return
    selectPoint(null)
    replace(next, false)
    setSegmentSource(null)
    setTool('point')
    setDocumentRevision((revision) => revision + 1)
    setStatus(`Đã mở ${file.name}.`)
  }

  return (
    <div ref={workspace} className="workspace" tabIndex={-1} onKeyDownCapture={keyDown}>
      <figure className="diagram-card">
        <DrawingToolbar tool={tool} onChange={(next) => {
          cancelConstruction()
          gesture.current = null
          preview.current = null
          setIssue('')
          setSegmentSource(null)
          setTool(next)
        }}>
          <select className="construction-picker quick-construction" aria-label="Đặt tam giác mẫu"
            value={mode?.kind === 'trianglePreset' ? mode.triangle : ''} onChange={(event) => {
              const triangle = event.target.value as TriangleKind
              if (!triangle) { cancelConstruction(); return }
              setSegmentSource(null)
              setTool('point')
              beginConstruction({ kind: 'trianglePreset', triangle })
            }}>
            <option value="">Đặt tam giác mẫu</option>
            {Object.entries(triangleLabels).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
          </select>
        </DrawingToolbar>
        <DrawingToolSurface key={`${tool}-${segmentSource}-${documentRevision}`} tool={tool}
          layer={construction} commit={commitGeometry} undoSegment={undoSegment} segmentSource={segmentSource}
          moveIntersection={moveIntersection}
          constructionMode={mode && mode.kind !== 'bisector' ? {
            hint: mode.kind === 'trianglePreset' ? 'Chọn vị trí đặt hình trên bảng. Nhấn Esc để hủy.' : 'Chọn vị trí đỉnh thứ ba trên bảng vẽ.',
            tap: (position) => triangleAt(mode, position, true),
            preview: (position) => triangleAt(mode, position),
          } : mode?.kind === 'bisector' ? {
            hint: mode.second === undefined ? 'Chọn tia thứ hai chung đỉnh.' : 'Xem hai cung góc rồi bấm Dựng phân giác.',
            tap: (_, line) => bisectorAt(mode.first, line),
          } : undefined}
          activePoint={selected?.kind === 'point' ? selected.id : null}
          pointLabel={(index) => pointName(drawing, index)} renamePoint={renamePoint}
          startSegment={(index) => { setIssue(''); setSegmentSource(index) }}
          stopSegment={() => setSegmentSource(null)} selectPoint={selectPoint} select={select}>
          <DiagramBoard label="Vùng vẽ hình học" bounds={bounds} setup={setup} />
          {tool === 'point' && drawing.vertices.length === 3 && drawing.stage !== 'altitude' && visibleSides(drawing).includes('BC') && (
            <button ref={handle} type="button" className="altitude-handle"
              aria-label={`Dựng đường cao ${altitudeName}`} title={`Kéo tới ${altitudeBase} hoặc bấm để dựng đường cao`}
              onPointerDown={startAltitude} onPointerMove={previewAltitude} onPointerUp={finishAltitude}
              onPointerCancel={cancelAltitude} onLostPointerCapture={cancelAltitude}
              onClick={(event) => { if (event.detail === 0) constructAltitude() }}>
              <span>{altitudeName}</span>
            </button>
          )}
        </DrawingToolSurface>
        <figcaption className="legend">
          {selected && <div className="selection-status">
            <span aria-live="polite">Đang chọn <strong>{selectedSpan ? `đoạn ${selectedSpan.map((id) => pointName(drawing, id)).join('–')}` : selectionLabel(selected, drawing)}</strong></span>
            {!mode && selected.kind === 'segment' && <StraightLineSegments drawing={drawing} base={selected.id} selected={selectedSpan} onSelect={setSelectedSpan}
              onEnable={straightPreview !== drawing ? () => replace(straightPreview, true) : undefined} />}
            {!mode && tool === 'point' && selectedEdge && <>
              <SegmentNoteEditor key={`${documentRevision}-${selectedEdge.base}-${selectedEdge.ends.join('-')}`}
                text={segmentNote(drawing, selectedEdge.base, selectedEdge.ends)} onSave={(text) => saveSegmentNote(selectedEdge, text)} />
              <button type="button" className="fit-drawing" onClick={() => applyContext(constructMidpoint(drawing, selectedEdge))}>Trung điểm</button>
              <button type="button" className="fit-drawing" onClick={() => applyContext(constructMidpoint(drawing, selectedEdge, true))}>Trung trực</button>
              <select className="construction-picker" aria-label="Dựng tam giác" value="" onChange={(event) => {
                const triangle = event.target.value as TriangleKind
                if (!triangle) return
                const next = { kind: 'triangle' as const, triangle, edge: selectedEdge }
                beginConstruction(next)
                triangleAt(next)
              }}>
                <option value="">Dựng tam giác</option>
                {Object.entries(triangleLabels).map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
              </select>
            </>}
            {!mode && tool === 'point' && ((selectedEdge && !virtualSpan) || selectedRay) &&
              <button type="button" className="fit-drawing" onClick={() => {
                if (selected.kind === 'segment' || selected.kind === 'line') beginConstruction({ kind: 'bisector', first: selected.id })
              }}>Chọn tia thứ hai</button>}
            {mode?.kind === 'bisector' && mode.second !== undefined && <button type="button" className="fit-drawing"
              onClick={() => bisectorAt(mode.first, mode.second, true)}>Dựng phân giác</button>}
            {!mode && selected.kind !== 'point' && !virtualSpan && <button type="button" className="fit-drawing"
              onClick={() => changeHiddenShapes([...(drawing.geometry?.hiddenShapes ?? []), selected.id])}>Ẩn hình phụ</button>}
            {!mode && !virtualSpan && (selected.kind !== 'line' || selectedRay) && <button type="button" className="delete-selection" onClick={deleteSelection} title="Phím tắt Delete">
              {selected.kind === 'point' ? 'Xóa điểm' : selected.kind === 'circle' ? 'Xóa đường tròn' : selectedRay ? 'Xóa tia' : 'Xóa đoạn thẳng'}
            </button>}
          </div>}
          {mode && <button type="button" className="fit-drawing" onClick={cancelConstruction}>Hủy dựng</button>}
          {!!drawing.geometry?.hiddenShapes?.length && <button type="button" className="fit-drawing"
            onClick={() => changeHiddenShapes([])}>Hiện hình phụ ({drawing.geometry.hiddenShapes.length})</button>}
          {drawing.stage === 'altitude' && <span><i className="swatch height-line" />{altitudeName} ⟂ {altitudeBase}</span>}
          {!empty && <button className="fit-drawing" type="button" onClick={() => {
            cancelConstruction()
            setSegmentSource(null)
            setBounds(drawingBounds(drawing))
            setDocumentRevision((revision) => revision + 1)
          }}>Căn hình</button>}
        </figcaption>
      </figure>
      <aside className="controls editor-controls" aria-label="Tệp và tọa độ">
        {tool === 'point' && drawing.vertices.length > 0 && (
          <EditorCoordinates key={documentRevision} vertices={drawing.vertices}
            labels={drawing.vertices.map((_, index) => pointName(drawing, index))} onMove={move} />
        )}
        <div className="editor-files">
          <h2>Bản vẽ</h2>
          <div className="file-actions">
            <button className="editor-button" type="button" disabled={empty} onClick={save}>Lưu hình</button>
            <button className="editor-button" type="button" onClick={() => fileInput.current?.click()}>Mở tệp</button>
            <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={open} />
          </div>
          <button className="editor-button new-drawing" type="button" disabled={empty}
            onClick={() => {
              if (!canReplace()) return
              selectPoint(null)
              replace(emptyDrawing, false)
              setSegmentSource(null)
              setTool('point')
              setDocumentRevision((revision) => revision + 1)
            }}>
            Vẽ hình mới
          </button>
          {issue && <p className="editor-error" role="alert">{issue}</p>}
          {status && <p className="editor-status" role="status">{status}</p>}
          {!empty && draftSaved && <p className="editor-status">Bản nháp đã lưu trên trình duyệt.</p>}
          {undoAction && <button className="editor-button undo-deletion" type="button" onClick={restoreAction}>Hoàn tác</button>}
        </div>
      </aside>
    </div>
  )
}
