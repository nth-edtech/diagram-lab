import type JXG from 'jsxgraph'
import { constructionExtensions, constructionMarks } from './constructionMarks'
import { canSlidePoint, drawingLine, drawingPositions, extraGeometry, extraPointStart, isShapeHidden, midpoint, segmentEndpoints, type DrawingSelection, type DrawingTool, type LineRef, type ShapeTool } from './geometry'
import type { LineSpan } from './straightLine'
import type { Coordinate, TriangleDrawing } from './triangleDrawing'

const ink = '#44405d'
const violet = '#5d42af'
export const selectedLineColor = '#08756a'
const quiet = { fixed: true, highlight: false }
const geometryLine = { ...quiet, strokeColor: ink, strokeWidth: 2 }
const defaultLabelOffset: Coordinate = [8, 11]
const nearbyLabelDistance = 12
const labelSpacing = 28
type PreviewGuide = string | Coordinate[][]

function pointAppearance(selected: boolean): JXG.PointAttributes {
  const color = selected ? selectedLineColor : '#18181b'
  const weight = selected ? 'font-weight: 700' : 'font-weight: 400'
  const label = {
    fontSize: 14,
    strokeColor: color, highlightStrokeColor: color,
    cssStyle: weight, highlightCssStyle: weight,
  }
  return {
    size: selected ? 5.5 : 2,
    strokeColor: color,
    fillColor: color,
    highlightStrokeColor: color,
    highlightFillColor: color,
    label,
  }
}

export function editorPointStyle(offset: Coordinate | (() => Coordinate) = defaultLabelOffset) {
  const appearance = pointAppearance(false)
  return {
    ...appearance,
    label: { ...appearance.label, offset, display: 'internal', parse: false },
    strokeWidth: 1,
    precision: { mouse: 12, pen: 12, touch: 16 },
  }
}

export function applyPointName(point: JXG.Point, name: string | undefined) {
  if (name !== undefined) (point as JXG.Point & { label?: JXG.Text }).label?.setText(name)
}

export type BoardGeometry = {
  board: JXG.Board
  points: Map<number, JXG.Point>
  lines: Map<LineRef, JXG.Line>
  segments: Map<LineRef, JXG.Line>
  circles: Map<number, JXG.Circle>
  extensions: Map<LineRef, JXG.Curve>
  getDrawing: () => TriangleDrawing
  canSlide: (index: number) => boolean
  pointVisible: (index: number) => boolean
  showPreview: (start: Coordinate | null, end?: Coordinate, guide?: PreviewGuide) => void
  showSegmentPreview: (start: Coordinate | null, end?: Coordinate, guide?: PreviewGuide) => void
  showSlideGuide: (position?: Coordinate, marks?: Coordinate[][]) => void
  showConstructionPreview: (paths?: Coordinate[][], marks?: Coordinate[][]) => void
  showLineGuide: (ends?: [Coordinate, Coordinate], target?: Coordinate, label?: string) => void
  select: (selection: DrawingSelection | null) => void
  showSpan: (span: LineSpan | null) => void
}

export function drawGeometry(
  board: JXG.Board, drawing: TriangleDrawing, tool: DrawingTool,
  points: BoardGeometry['points'], lines: BoardGeometry['lines'],
  onDrag: (index: number, point: JXG.Point) => void,
  getDrawing: () => TriangleDrawing,
  active: DrawingSelection | null,
): BoardGeometry {
  const geometry = extraGeometry(drawing)
  let lastDrawing = drawing
  let resolve = drawingPositions(drawing)
  function livePosition(index: number) {
    const current = getDrawing()
    if (current !== lastDrawing) {
      lastDrawing = current
      resolve = drawingPositions(current)
    }
    return resolve(index)
  }
  const canSlide = (index: number) => canSlidePoint(getDrawing(), index)
  const pointVisible = (index: number) => Boolean(livePosition(index))

  function labelOffset(index: number): Coordinate {
    const position = livePosition(index)
    if (!position) return defaultLabelOffset
    let nearby = 0
    for (const id of points.keys()) {
      if (id >= index) break
      const other = livePosition(id)
      if (other && Math.hypot((other[0] - position[0]) * board.unitX, (other[1] - position[1]) * board.unitY) < nearbyLabelDistance) {
        nearby++
      }
    }
    if (!nearby) return defaultLabelOffset

    const [x, y] = defaultLabelOffset
    const distance = nearby * labelSpacing
    const screenY = board.origin.scrCoords[2] - position[1] * board.unitY
    return [x, screenY - y + distance < board.canvasHeight - 10 ? y - distance : y + distance]
  }

  geometry.points.forEach((position, order) => {
    if (!position) return
    const index = order + extraPointStart
    const constraint = geometry.constraints?.[index]
    const parents = constraint ? [() => livePosition(index) ?? position] : position
    const point = board.create<JXG.Point>('point', parents, {
      name: `P${index - extraPointStart + 1}`, fixed: Boolean(constraint) || tool !== 'point', tabindex: tool === 'point' ? 0 : -1,
      visible: () => pointVisible(index),
      ...editorPointStyle(() => labelOffset(index)),
    })
    applyPointName(point, drawing.pointNames?.[index])
    if (!constraint) point.on('drag', () => onDrag(index, point))
    points.set(index, point)
  })
  const circles: BoardGeometry['circles'] = new Map()
  geometry.shapes.forEach((shape, index) => {
    if ('base' in shape) {
      const parents = [lines.get(shape.base)!, points.get(shape.point)!]
      const line = board.create<JXG.Line>(shape.kind, parents, {
        ...geometryLine, straightFirst: true, straightLast: true, dash: 2, point: { visible: false, name: '' },
        visible: () => !isShapeHidden(getDrawing(), index) && Boolean(drawingLine(getDrawing(), index, livePosition)),
      })
      lines.set(index, line)
    } else {
      const parents = [points.get(shape.start)!, points.get(shape.end)!]
      const visible = () => {
        if (isShapeHidden(getDrawing(), index)) return false
        const a = livePosition(shape.start)
        const b = livePosition(shape.end)
        return Boolean(a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-9)
      }
      if (shape.kind === 'circle') circles.set(index, board.create('circle', parents, {
        ...geometryLine, visible, strokeColor: violet, fillColor: violet, fillOpacity: 0.05,
        hasInnerPoints: false, precision: { mouse: 7, pen: 7, touch: 12 },
      }))
      else lines.set(index, board.create('line', parents, {
        ...geometryLine, visible, straightFirst: false, straightLast: shape.kind === 'ray',
      }))
    }
  })

  const segments = new Map([...lines].filter(([id]) => segmentEndpoints(drawing, id)))
  for (const { base, ends: [first, second], text } of geometry.segmentNotes ?? []) {
    const position = (): Coordinate | undefined => {
      const a = livePosition(first)
      const b = livePosition(second)
      if (!a || !b) return undefined
      const dx = (b[0] - a[0]) * board.unitX
      const dy = (b[1] - a[1]) * board.unitY
      const length = Math.hypot(dx, dy)
      if (length < 1e-8) return undefined
      const [x, y] = midpoint(a, b)
      const offset = (dx > 0 || (dx === 0 && dy < 0) ? 15 : -15) / length
      return [x - dy * offset / board.unitX, y + dx * offset / board.unitY]
    }
    board.create('text', [() => position()?.[0] ?? 0, () => position()?.[1] ?? 0, text], {
      ...quiet, anchorX: 'middle', anchorY: 'middle', display: 'internal', parse: false,
      cssClass: 'segment-note', fontSize: 14, strokeColor: ink, layer: 9,
      visible: () => !isShapeHidden(getDrawing(), base) && Boolean(position()),
    })
  }
  const extensions: BoardGeometry['extensions'] = new Map()
  let extensionDrawing = drawing
  let extensionPaths = constructionExtensions(drawing, livePosition)
  const extended = Object.values(geometry.constraints ?? {}).flatMap((constraint) => constraint.kind === 'intersection'
    ? [constraint.base, constraint.other] : [constraint.base])
  for (const base of new Set(extended)) {
    const line = segments.get(base)
    if (!line) continue
    extensions.set(base, drawPaths(board, () => {
      const current = getDrawing()
      if (current !== extensionDrawing) {
        extensionDrawing = current
        extensionPaths = constructionExtensions(current, livePosition)
      }
      return extensionPaths.get(base) ?? []
    }, {
      name: 'Đường kéo dài', layer: 7,
      visible: () => !isShapeHidden(getDrawing(), base),
      strokeColor: () => line.getAttribute('strokeColor'),
      strokeWidth: () => Number(line.getAttribute('strokeWidth')),
    }))
  }
  let markedDrawing: TriangleDrawing | undefined
  let markedUnit = 0
  let marks: Coordinate[][] = []
  drawPaths(board, () => {
    const current = getDrawing()
    const unit = 1 / board.unitX
    if (current !== markedDrawing || unit !== markedUnit) {
      marks = constructionMarks(current, unit, livePosition)
      markedDrawing = current
      markedUnit = unit
    }
    return marks
  }, {
    name: 'Ký hiệu dựng hình', strokeColor: selectedLineColor, strokeWidth: 1.6, layer: 8,
  })
  let span: LineSpan | null = null
  drawPaths(board, () => {
    const a = span && livePosition(span[0])
    const b = span && livePosition(span[1])
    return a && b ? [[a, b]] : []
  }, { name: 'Đoạn đang chọn', strokeColor: selectedLineColor, strokeWidth: 4, layer: 7 })

  let suggestedMarks: Coordinate[][] = []
  drawPaths(board, () => suggestedMarks, {
    name: 'Ký hiệu gợi ý', strokeColor: violet, strokeWidth: 2.5, layer: 9,
    visible: () => suggestedMarks.length > 0,
  })
  const placeMarks = (paths: Coordinate[][]) => { suggestedMarks = paths }
  let constructionPaths: Coordinate[][] = []
  let constructionMarksPreview: Coordinate[][] = []
  drawPaths(board, () => constructionPaths, {
    name: 'Hình xem trước', strokeColor: violet, strokeWidth: 2, dash: 2, layer: 9,
    visible: () => constructionPaths.length > 0,
  })
  drawPaths(board, () => constructionMarksPreview, {
    name: 'Ký hiệu xem trước', strokeColor: violet, strokeWidth: 2.5, layer: 9,
    visible: () => constructionMarksPreview.length > 0,
  })
  const showConstructionPreview = (paths: Coordinate[][] = [], marks: Coordinate[][] = []) => {
    constructionPaths = paths
    constructionMarksPreview = marks
    board.update()
  }
  const showSegmentPreview = makePreview(board, 'segment', placeMarks)
  const showPreview = tool === 'segment' ? showSegmentPreview
    : tool === 'circle' ? makePreview(board, 'circle', placeMarks) : () => {}
  const slideGuide = makePointGuide(board)
  const showSlideGuide = (position?: Coordinate, marks: Coordinate[][] = []) => {
    slideGuide.place(position, position ? '' : undefined)
    placeMarks(marks)
    board.update()
  }
  const showLineGuide = makeLineGuide(board)
  let selection: DrawingSelection | null = null
  let outline: { shape: JXG.Line | JXG.Circle; style: { strokeColor: string; strokeWidth: number } } | undefined
  const select = (next: DrawingSelection | null) => {
    span = null
    if (selection?.kind === next?.kind && selection?.id === next?.id) return
    if (selection?.kind === 'point') points.get(selection.id)?.setAttribute(pointAppearance(false))
    if (outline) {
      outline.shape.setAttribute(outline.style)
      outline = undefined
    }

    selection = next
    if (next?.kind === 'point') points.get(next.id)?.setAttribute(pointAppearance(true))
    const shape = next?.kind === 'circle' ? circles.get(next.id) : next && next.kind !== 'point' ? lines.get(next.id) : undefined
    if (!shape) return
    const style = { strokeColor: shape.getAttribute('strokeColor'), strokeWidth: Number(shape.getAttribute('strokeWidth')) }
    outline = { shape, style }
    shape.setAttribute({ strokeColor: selectedLineColor, strokeWidth: style.strokeWidth + 2 })
  }
  const showSpan = (next: LineSpan | null) => {
    if (next) select(null)
    span = next
    board.update()
  }
  select(active)
  board.update()
  return { board, points, lines, segments, circles, extensions, getDrawing, canSlide, pointVisible, showPreview,
    showSegmentPreview, showSlideGuide, showConstructionPreview, showLineGuide, select, showSpan }
}

function drawPaths(board: JXG.Board, paths: () => Coordinate[][], style: JXG.CurveAttributes) {
  const curve = board.create<JXG.Curve>('curve', [[], []], { ...quiet, withLabel: false, ...style })
  curve.updateDataArray = function () {
    this.dataX = []
    this.dataY = []
    for (const path of paths()) {
      for (const [x, y] of path) {
        this.dataX.push(x)
        this.dataY.push(y)
      }
      this.dataX.push(NaN)
      this.dataY.push(NaN)
    }
  }
  return curve
}

function makePointGuide(board: JXG.Board, offset: Coordinate = [9, 11]) {
  let end: Coordinate = [0, 0]
  let guide: string | undefined
  const point = board.create('point', [() => end[0], () => end[1]], {
    ...quiet, visible: () => guide !== undefined, name: () => guide ?? '',
    fillColor: selectedLineColor, strokeColor: selectedLineColor, size: 3, tabindex: -1,
    label: { offset, fontSize: 13, strokeColor: selectedLineColor },
  })
  function place(position?: Coordinate, label?: string) {
    end = position ?? [0, 0]
    guide = label
  }
  return { point, place }
}

function makeLineGuide(board: JXG.Board) {
  let ends: [Coordinate, Coordinate] | undefined
  let target: Coordinate | undefined
  let label: string | undefined
  const point = makePointGuide(board)
  const from = board.create('point', [() => ends?.[0] ?? [0, 0]], { ...quiet, visible: false, withLabel: false })
  const to = board.create('point', [() => ends?.[1] ?? [1, 0]], { ...quiet, visible: false, withLabel: false })
  board.create('line', [from, to], {
    ...quiet, name: 'Đường thẳng xem trước', withLabel: false, visible: () => Boolean(ends),
    strokeColor: '#787287', strokeWidth: 1.3, strokeOpacity: 0.5, dash: 2, layer: 6,
  })
  return (next?: [Coordinate, Coordinate], nextTarget?: Coordinate, nextLabel?: string) => {
    if (next?.[0][0] === ends?.[0][0] && next?.[0][1] === ends?.[0][1]
        && next?.[1][0] === ends?.[1][0] && next?.[1][1] === ends?.[1][1]
        && nextTarget?.[0] === target?.[0] && nextTarget?.[1] === target?.[1] && nextLabel === label) return
    ends = next
    target = nextTarget
    label = nextLabel
    point.place(target, target ? label ?? '' : undefined)
    board.update()
  }
}

function makePreview(board: JXG.Board, tool: ShapeTool, placeMarks: (marks: Coordinate[][]) => void) {
  let start: Coordinate | null = null
  const from = board.create('point', [() => start?.[0] ?? 0, () => start?.[1] ?? 0], { visible: false, name: '' })
  const to = makePointGuide(board)
  board.create(tool, [from, to.point], {
    ...geometryLine, strokeColor: selectedLineColor, dash: 2, visible: () => start !== null,
  })
  return (next: Coordinate | null, target?: Coordinate, guide?: PreviewGuide) => {
    start = next
    const paths = next && Array.isArray(guide) ? guide : []
    const label = typeof guide === 'string' ? guide : paths.length ? '' : undefined
    to.place(target ?? next ?? undefined, next ? label : undefined)
    placeMarks(paths)
    board.update()
  }
}
