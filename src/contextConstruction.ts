import {
  bisectorTip, drawingPositions, extraGeometry, extraPointStart, isRay, midpoint, rayEndpoints, rayTip, segmentEndpoints,
  triangleVertex, withEqualSidesMark, withGeometry, withPointConstraint, type LineRef, type PointConstraint,
} from './geometry.ts'
import type { LineSpan } from './straightLine.ts'
import type { Coordinate, TriangleDrawing } from './triangleDrawing.ts'

export type Edge = { base: LineRef; ends: LineSpan }
export type TriangleKind = 'right' | 'rightIsosceles' | 'equilateral'
type TriangleVertex = Extract<PointConstraint, { kind: 'triangleVertex' }>
type AngleBisector = Extract<PointConstraint, { kind: 'angleBisector' }>

function addPoint(drawing: TriangleDrawing, at: Coordinate, relation: PointConstraint) {
  const next = withGeometry(drawing, { kind: 'point', at })
  const point = extraGeometry(next).points.indexOf(at) + extraPointStart
  return { drawing: withPointConstraint(next, point, relation), point }
}

export function constructMidpoint(drawing: TriangleDrawing, { base, ends }: Edge, perpendicular = false) {
  const [a, b] = ends.map(drawingPositions(drawing))
  if (!a || !b || Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-9) return undefined
  const geometry = extraGeometry(drawing)
  const original = segmentEndpoints(drawing, base)
  const existing = Object.entries(geometry.constraints ?? {}).find(([, relation]) => {
    if (relation.kind !== 'midpoint' || !relation.fixed || relation.base !== base) return false
    return ends.every((end) => (relation.ends ?? original)?.includes(end))
  })
  const result = existing ? { drawing, point: Number(existing[0]) }
    : addPoint(drawing, midpoint(a, b), { kind: 'midpoint', base, ends, fixed: true })
  if (!perpendicular || geometry.shapes.some((shape) => (
    shape.kind === 'perpendicular' && shape.point === result.point && shape.base === base
  ))) return result.drawing
  return withGeometry(result.drawing, { kind: 'perpendicular', base, point: result.point })
}

export function previewTriangle(drawing: TriangleDrawing, { base, ends }: Edge, kind: TriangleKind, pointer?: Coordinate) {
  const [a, b] = ends.map(drawingPositions(drawing))
  if (!a || !b) return undefined
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const length = Math.hypot(dx, dy)
  if (length < 1e-9) return undefined
  const px = pointer ? pointer[0] - a[0] : 0
  const py = pointer ? pointer[1] - a[1] : 0
  const offset = pointer ? (py * dx - px * dy) / (length * length) : 0.7
  const side = offset < 0 ? -1 : 1
  const along = kind === 'equilateral' ? 0.5 : px * dx + py * dy > length * length / 2 ? 1 : 0
  const height = side * (kind === 'equilateral' ? Math.sqrt(3) / 2 : kind === 'rightIsosceles' ? 1 : Math.max(0.08 / length, Math.abs(offset)))
  const relation: TriangleVertex = { kind: 'triangleVertex', base, ends, along, height }
  return { a, b, apex: triangleVertex(a, b, along, height), relation }
}

export function previewTrianglePreset(drawing: TriangleDrawing, kind: TriangleKind, [x, y]: Coordinate) {
  const width = 2.8
  const height = width * (kind === 'equilateral' ? Math.sqrt(3) / 2 : kind === 'rightIsosceles' ? 1 : 0.7)
  const start: Coordinate = [x - width / 2, y - height / 2]
  const end: Coordinate = [x + width / 2, y - height / 2]
  const source = withGeometry(drawing, { kind: 'segment', start, end })
  const base = extraGeometry(source).shapes.length - 1
  const ends = segmentEndpoints(source, base)
  const preview = ends && previewTriangle(source, { base, ends }, kind)
  return preview && { source, preview }
}

export function constructTriangle(drawing: TriangleDrawing, kind: TriangleKind, preview: NonNullable<ReturnType<typeof previewTriangle>>) {
  const { relation, apex } = preview
  const [a, b] = relation.ends
  const firstSide = extraGeometry(drawing).shapes.length
  const created = addPoint(drawing, apex, relation)
  const c = created.point
  const first = withGeometry(created.drawing, { kind: 'segment', start: a, end: c })
  let result = withGeometry(first, { kind: 'segment', start: b, end: c })
  if (kind === 'rightIsosceles') {
    const atFirst = relation.along === 0
    result = withEqualSidesMark(result, { vertex: atFirst ? a : b, ends: [atFirst ? b : a, c],
      bases: [relation.base, atFirst ? firstSide : firstSide + 1] })
  } else if (kind === 'equilateral') {
    result = withEqualSidesMark(result, { vertex: a, ends: [b, c], bases: [relation.base, firstSide] })
    result = withEqualSidesMark(result, { vertex: c, ends: [a, b], bases: [firstSide, firstSide + 1] })
  }
  return result
}

export function previewBisector(drawing: TriangleDrawing, base: LineRef, other: LineRef) {
  if (base === other) return undefined
  const firstEnds = rayEndpoints(drawing, base)
  const secondEnds = rayEndpoints(drawing, other)
  const from = firstEnds?.find((id) => rayTip(drawing, base, id) !== undefined
    && rayTip(drawing, other, id) !== undefined && secondEnds?.includes(id))
  if (from === undefined) return undefined
  const resolve = drawingPositions(drawing)
  const vertex = resolve(from)
  const a = resolve(rayTip(drawing, base, from)!)
  const b = resolve(rayTip(drawing, other, from)!)
  if (!vertex || !a || !b) return undefined
  const tip = bisectorTip(vertex, a, b)
  if (!tip) return undefined
  const relation: AngleBisector = { kind: 'angleBisector', base, other, from }
  return { vertex, a, b, tip, relation }
}

export function constructBisector(drawing: TriangleDrawing, { tip, relation }: NonNullable<ReturnType<typeof previewBisector>>) {
  const existing = drawing.geometry?.shapes.some((shape, id) => {
    if (!isRay(drawing, id) || !('end' in shape)) return false
    const point = drawing.geometry?.constraints?.[shape.end]
    return point?.kind === 'angleBisector' && point.from === relation.from
      && [point.base, point.other].includes(relation.base) && [point.base, point.other].includes(relation.other)
  })
  if (existing) return drawing
  const created = addPoint(drawing, tip, relation)
  return withGeometry(created.drawing, { kind: 'ray', start: relation.from, end: created.point })
}
