import { axisSuggestion, drawingPositions, isShapeHidden, midpoint, pointOnSegment, rayTip, segmentEndpoints, segmentProjection, splitEndpoints, visibleSides,
  type EqualSidesMark, type LineRef, type PointConstraint,
} from './geometry.ts'
import { angleTolerance, isRightAngle, specialAngles } from './specialAngles.ts'
import type { Coordinate, TriangleDrawing } from './triangleDrawing.ts'

const distance = (a: Coordinate, b: Coordinate) => Math.hypot(b[0] - a[0], b[1] - a[1])
// Cung xem trước nằm ngoài cung đã chốt để dễ nhận ra khi hai góc dùng chung tia.
export const previewMarkScale = 1.25

function offset(from: Coordinate, toward: Coordinate, length: number): Coordinate {
  return pointOnSegment(from, toward, length / distance(from, toward))
}

export function sideTick(start: Coordinate, end: Coordinate, unit: number, along = 0.5): [Coordinate, Coordinate] {
  const length = distance(start, end)
  const halfTick = Math.min(5 * unit, length * 0.16) / length
  const dx = (start[1] - end[1]) * halfTick
  const dy = (end[0] - start[0]) * halfTick
  const [x, y] = pointOnSegment(start, end, along)
  return [[x - dx, y - dy], [x + dx, y + dy]]
}

function midpointTicks(start: Coordinate, end: Coordinate, unit: number): Coordinate[][] {
  return [sideTick(start, end, unit, 0.25), sideTick(start, end, unit, 0.75)]
}

function hasTick(paths: Coordinate[][], [a, b]: Coordinate[]) {
  const same = (point: Coordinate, other: Coordinate) => distance(point, other) < 1e-8
  return paths.some((path) => path.length === 2 && (
    (same(path[0], a) && same(path[1], b)) || (same(path[0], b) && same(path[1], a))
  ))
}

export function rightAngleSquare(foot: Coordinate, from: Coordinate, start: Coordinate, end: Coordinate, unit: number): Coordinate[] {
  const side = distance(foot, start) < distance(foot, end) ? end : start
  const length = Math.min(12 * unit, 0.4 * distance(foot, side), 0.4 * distance(foot, from))
  if (length <= 0) return []
  const baseAngle = Math.atan2(side[1] - foot[1], side[0] - foot[0])
  const rayAngle = Math.atan2(from[1] - foot[1], from[0] - foot[0])
  if (!isRightAngle(Math.acos(Math.cos(baseAngle - rayAngle)))) return []
  const along = offset(foot, side, length)
  const up = offset(foot, from, length)
  return [foot, along, [along[0] + up[0] - foot[0], along[1] + up[1] - foot[1]], up, foot]
}

function angleArc(vertex: Coordinate, start: number, sweep: number, radius: number): Coordinate[] {
  return Array.from({ length: 13 }, (_, i) => {
    const theta = start + sweep * i / 12
    return [vertex[0] + radius * Math.cos(theta), vertex[1] + radius * Math.sin(theta)]
  })
}

function bisectorSector(vertex: Coordinate, first: Coordinate, second: Coordinate, foot?: Coordinate) {
  const angle = (point: Coordinate) => Math.atan2(point[1] - vertex[1], point[0] - vertex[0])
  const start = angle(first)
  const turn = angle(second) - start
  const half = Math.atan2(Math.sin(turn), Math.cos(turn)) / 2
  const maxRadius = 0.56 * Math.min(distance(vertex, first), distance(vertex, second), foot ? distance(vertex, foot) : Infinity)
  return { vertex, start, half, maxRadius }
}

type BisectorSector = ReturnType<typeof bisectorSector>

function drawBisectorArcs({ vertex, start, half }: BisectorSector, unit: number, radius: number): Coordinate[][] {
  if (radius <= 0) return []
  const gap = Math.sign(half) * Math.min(2 * unit / radius, Math.abs(half) / 4)
  return [angleArc(vertex, start, half - gap, radius), angleArc(vertex, start + half + gap, half - gap, radius)]
}

export function bisectorArcs(vertex: Coordinate, first: Coordinate, second: Coordinate, unit: number) {
  const sector = bisectorSector(vertex, first, second)
  return drawBisectorArcs(sector, unit, Math.min(25 * unit, sector.maxRadius))
}

function visibleBisector(drawing: TriangleDrawing, constraint: Extract<PointConstraint, { kind: 'bisector' | 'angleBisector' }>,
  point: Coordinate, resolve: (id: number) => Coordinate | undefined, index?: number) {
  const arms = constraint.kind === 'bisector' ? constraint.arms : [constraint.base, constraint.other]
  if (isShapeHidden(drawing, constraint.base) || arms.some((arm) => isShapeHidden(drawing, arm))) return
  if (constraint.kind === 'angleBisector' && !drawing.geometry?.shapes.some((shape, id) => (
    shape.kind === 'ray' && shape.end === index && !isShapeHidden(drawing, id)
  ))) return
  const vertex = resolve(constraint.from)
  const [a, b] = arms.map((edge) => {
    const arm = rayTip(drawing, edge, constraint.from)
    return arm === undefined ? undefined : resolve(arm)
  })
  if (!vertex || !a || !b) return
  // Tia phân giác còn kéo dài qua điểm dùng để xác định hướng.
  const sector = bisectorSector(vertex, a, b, constraint.kind === 'bisector' ? point : undefined)
  return sector.maxRadius > 0 ? sector : undefined
}

export function constraintMarks(drawing: TriangleDrawing, constraint: PointConstraint, point: Coordinate, unit: number,
  resolve: (id: number) => Coordinate | undefined, index?: number): Coordinate[][] {
  if (constraint.kind === 'bisector' || constraint.kind === 'angleBisector') {
    const sector = visibleBisector(drawing, constraint, point, resolve, index)
    return sector ? drawBisectorArcs(sector, unit, Math.min(25 * unit, sector.maxRadius)) : []
  }
  if (isShapeHidden(drawing, constraint.base)) return []
  if (constraint.kind !== 'midpoint' && constraint.kind !== 'projection' && constraint.kind !== 'extensionMidpoint'
      && (constraint.kind !== 'split' || constraint.along !== 0.5)) return []
  const endpoints = constraint.kind === 'split' ? (index === undefined ? undefined : splitEndpoints(drawing, index, constraint))
    : constraint.kind === 'midpoint' && constraint.ends ? constraint.ends : segmentEndpoints(drawing, constraint.base)
  const [a, b] = endpoints?.map(resolve) ?? []
  if (!a || !b || distance(a, b) === 0) return []
  if (constraint.kind === 'midpoint' || constraint.kind === 'split') return midpointTicks(a, b, unit)
  if (constraint.kind === 'extensionMidpoint') return midpointTicks(constraint.along < 0 ? b : a, point, unit)
  const from = resolve(constraint.from)
  const square = from ? rightAngleSquare(point, from, a, b, unit) : []
  return square.length ? [square] : []
}

export function equalSidesTicks({ vertex, ends }: EqualSidesMark, unit: number,
  resolve: (id: number) => Coordinate | undefined): Coordinate[][] {
  const start = resolve(vertex)
  const [a, b] = ends.map(resolve)
  if (!start || !a || !b) return []
  const first = distance(start, a)
  const second = distance(start, b)
  if (Math.min(first, second) < 1e-8 || Math.abs(first - second) > 1e-8 * Math.max(1, first, second)) return []
  return [sideTick(start, a, unit), sideTick(start, b, unit)]
}

export function constructionMarks(drawing: TriangleDrawing, unit: number,
  resolve: (id: number) => Coordinate | undefined = drawingPositions(drawing)): Coordinate[][] {
  const paths: Coordinate[][] = []
  const markedRight = new Set<number>()
  const bisectors = new Map<number, BisectorSector[]>()
  for (const [id, constraint] of Object.entries(drawing.geometry?.constraints ?? {})) {
    const index = Number(id)
    const point = resolve(index)
    if (!point) continue
    const relation = constraint.kind === 'axis'
      ? axisSuggestion(drawing, index, point, (a, b) => distance(a, b) < 1e-8 ? 0 : Infinity)?.snap : constraint
    if (!relation) continue
    if (relation.kind === 'bisector' || relation.kind === 'angleBisector') {
      const sector = visibleBisector(drawing, relation, point, resolve, index)
      if (sector) {
        const atVertex = bisectors.get(relation.from) ?? []
        atVertex.push(sector)
        bisectors.set(relation.from, atVertex)
      }
      continue
    }
    const marks = constraintMarks(drawing, relation, point, unit, resolve, index)
    if (!marks.length) continue
    paths.push(...marks)
    if (relation.kind === 'projection') markedRight.add(index)
  }
  for (const atVertex of bisectors.values()) {
    atVertex.sort((a, b) => Math.abs(b.half) - Math.abs(a.half))
    let limit = 25 * unit
    atVertex.forEach((sector, index) => {
      const radius = Math.min(limit, sector.maxRadius)
      paths.push(...drawBisectorArcs(sector, unit, radius))
      limit = radius - Math.min(8 * unit, radius / (atVertex.length - index))
    })
  }
  for (const mark of drawing.geometry?.equalSides ?? []) {
    if (mark.bases.some((base) => isShapeHidden(drawing, base))) continue
    for (const tick of equalSidesTicks(mark, unit, resolve)) {
      // Một nửa đoạn đã đánh dấu trung điểm có thể trùng với một cạnh cân.
      if (!hasTick(paths, tick)) paths.push(tick)
    }
  }
  const angles = specialAngles(drawing, resolve, markedRight, new Set(bisectors.keys()))
  for (const angle of angles.right) {
    paths.push(rightAngleSquare(angle.origin, angle.first, angle.origin, angle.second, unit))
    markedRight.add(angle.vertex)
  }
  const rightPoints = [...markedRight].map(resolve).filter((point) => point !== undefined)
  if (rightPoints.length) {
    const segments: LineRef[] = [...visibleSides(drawing)]
    drawing.geometry?.shapes.forEach((shape, index) => { if (shape.kind === 'segment') segments.push(index) })
    for (const segment of segments) {
      if (isShapeHidden(drawing, segment)) continue
      const [a, b] = segmentEndpoints(drawing, segment)?.map(resolve) ?? []
      if (!a || !b) continue
      const length = distance(a, b)
      if (length < 1e-8) continue
      const center = midpoint(a, b)
      if (!rightPoints.some((point) => distance(point, center) < 1e-8)) continue
      if (midpointTicks(a, b, unit).every((tick) => hasTick(paths, tick))) continue
      // Hai vạch trên mỗi nửa để phân biệt với cặp cạnh cân đã có một vạch.
      const gap = Math.min(2 * unit / length, 1 / 16)
      for (const along of [0.25 - gap, 0.25 + gap, 0.75 - gap, 0.75 + gap]) {
        const tick = sideTick(a, b, unit, along)
        if (!hasTick(paths, tick)) paths.push(tick)
      }
    }
  }
  let group = -Infinity
  let count = bisectors.size ? 1 : 0
  for (const angle of angles.equal) {
    if (angle.sweep - group > angleTolerance) count++
    group = angle.sweep
    const radius = Math.min(25 * unit, 0.52 * Math.min(distance(angle.origin, angle.first), distance(angle.origin, angle.second)))
    const gap = Math.min(2 * unit / radius, angle.sweep / 6)
    const spacing = Math.min(4 * unit, radius / (count + 1))
    for (let i = 0; i < count; i++) {
      paths.push(angleArc(angle.origin, angle.start + gap, angle.sweep - 2 * gap, radius - spacing * i))
    }
  }
  return paths
}

export function constructionExtensions(drawing: TriangleDrawing, resolve: (id: number) => Coordinate | undefined = drawingPositions(drawing)) {
  const paths = new Map<LineRef, Coordinate[][]>()
  const bounds = new Map<LineRef, [number, number]>()
  function extend(base: LineRef, edge: Coordinate, point: Coordinate) {
    const extensions = paths.get(base)
    if (extensions) extensions.push([edge, point])
    else paths.set(base, [[edge, point]])
  }
  for (const [id, constraint] of Object.entries(drawing.geometry?.constraints ?? {})) {
    if (constraint.kind === 'axis') {
      const [min, max] = bounds.get(constraint.base) ?? [constraint.along, constraint.along]
      bounds.set(constraint.base, [Math.min(min, constraint.along), Math.max(max, constraint.along)])
      continue
    }
    if (constraint.kind === 'intersection') {
      const point = resolve(Number(id))
      if (!point) continue
      for (const base of [constraint.base, constraint.other]) {
        const endpoints = segmentEndpoints(drawing, base)
        const [a, b] = endpoints?.map(resolve) ?? []
        if (!a || !b) continue
        const { along } = segmentProjection(point, a, b)
        if (along < -1e-9 || along > 1 + 1e-9) extend(base, along < 0 ? a : b, point)
      }
      continue
    }
    let edge: Coordinate | undefined
    let point: Coordinate | undefined
    if (constraint.kind === 'split') {
      edge = resolve(Number(id))
      point = resolve(constraint.outer)
    } else if ((constraint.kind === 'onLine' || constraint.kind === 'extensionMidpoint') && (constraint.along < 0 || constraint.along > 1)) {
      const endpoints = segmentEndpoints(drawing, constraint.base)
      edge = endpoints && resolve(endpoints[constraint.along < 0 ? 0 : 1])
      point = resolve(Number(id))
    } else if (constraint.kind === 'midpoint' || constraint.kind === 'projection' || constraint.kind === 'bisector') {
      const [a, b] = segmentEndpoints(drawing, constraint.base)?.map(resolve) ?? []
      point = resolve(Number(id))
      if (a && b && point) {
        const { along } = segmentProjection(point, a, b)
        if (along < -1e-9 || along > 1 + 1e-9) edge = along < 0 ? a : b
      }
    }
    if (edge && point) extend(constraint.base, edge, point)
  }
  for (const [base, [min, max]] of bounds) {
    const axis = drawing.geometry?.axes?.[base]
    const endpoints = segmentEndpoints(drawing, base)
    const [a, b] = endpoints?.map(resolve) ?? []
    if (!axis || !a || !b) continue
    const first = segmentProjection(a, ...axis).along
    const second = segmentProjection(b, ...axis).along
    const parts: Coordinate[][] = []
    if (min < Math.min(first, second)) parts.push([pointOnSegment(...axis, min), first < second ? a : b])
    if (max > Math.max(first, second)) parts.push([first > second ? a : b, pointOnSegment(...axis, max)])
    for (const [edge, point] of parts) extend(base, edge, point)
  }
  return paths
}
