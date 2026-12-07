import { drawingLine, extraPointStart, isRay, isShapeHidden, pointOnSegment, segmentEndpoints, segmentProjection, visibleSides, type LineRef } from './geometry.ts'
import type { Coordinate, TriangleDrawing } from './triangleDrawing.ts'

const fullTurn = 2 * Math.PI
export const angleTolerance = Math.PI / 144
const direction = (origin: Coordinate, point: Coordinate) => Math.atan2(point[1] - origin[1], point[0] - origin[0])
const distance = (a: Coordinate, b: Coordinate) => Math.hypot(b[0] - a[0], b[1] - a[1])
const equal = (a: number, b: number) => Math.abs(a - b) <= angleTolerance
export const isRightAngle = (sweep: number) => Math.abs(sweep - Math.PI / 2) <= 1e-9

type Angle = { vertex: number; origin: Coordinate; first: Coordinate; second: Coordinate; start: number; sweep: number }

export function specialAngles(drawing: TriangleDrawing, resolve: (id: number) => Coordinate | undefined,
  markedRight: ReadonlySet<number>, markedEqual: ReadonlySet<number>) {
  const positions = new Map<number, Coordinate>()
  drawing.vertices.forEach((point, id) => positions.set(id, point))
  drawing.geometry?.points.forEach((_, index) => {
    const id = index + extraPointStart
    const position = resolve(id)
    if (position) positions.set(id, position)
  })
  const members = new Map<LineRef, number[]>()
  const extend = (base: LineRef, id: number) => members.set(base, [...(members.get(base) ?? []), id])
  for (const [id, constraint] of Object.entries(drawing.geometry?.constraints ?? {})) {
    if (constraint.kind === 'intersection') {
      extend(constraint.base, Number(id))
      extend(constraint.other, Number(id))
    } else if (constraint.kind === 'split') extend(constraint.base, constraint.outer)
    else if (constraint.kind !== 'onSegment' && constraint.kind !== 'onCircle' && constraint.kind !== 'angleBisector'
        && constraint.kind !== 'triangleVertex') extend(constraint.base, Number(id))
  }

  const rays = new Map<number, Coordinate[]>()
  const sides = new Map<number, Set<number>>()
  const recordedSpans = new Set<string>()
  function addRay(id: number, toward: Coordinate) {
    const point = positions.get(id)!
    if (distance(point, toward) < 1e-8) return
    const current = rays.get(id) ?? []
    const bearing = direction(point, toward)
    const duplicate = current.findIndex((end) => Math.cos(direction(point, end) - bearing) > 1 - 1e-10)
    if (duplicate < 0) current.push(toward)
    else if (distance(point, current[duplicate]) < distance(point, toward)) current[duplicate] = toward
    rays.set(id, current)
  }
  function addSpan(ids: number[]) {
    if (ids.length < 2) return
    const key = ids.join(',')
    if (recordedSpans.has(key)) return
    recordedSpans.add(key)
    for (const id of ids) {
      const neighbors = sides.get(id) ?? new Set<number>()
      for (const other of ids) if (other !== id) neighbors.add(other)
      sides.set(id, neighbors)
    }
  }
  function addLine(base: LineRef) {
    if (isShapeHidden(drawing, base)) return
    const endpoints = segmentEndpoints(drawing, base)
    const ray = isRay(drawing, base)
    const [a, b] = endpoints?.map(resolve) ?? drawingLine(drawing, base, resolve) ?? []
    if (!a || !b || distance(a, b) < 1e-8) return
    const attached = (members.get(base) ?? []).flatMap((id) => positions.has(id) ? [positions.get(id)!] : [])
    const limits = attached.map((point) => segmentProjection(point, a, b).along)
    const low = Math.min(0, ...limits)
    const high = Math.max(1, ...limits)
    const start = pointOnSegment(a, b, low)
    const end = pointOnSegment(a, b, high)
    const span: number[] = []
    for (const [id, point] of positions) {
      const { along, position } = segmentProjection(point, a, b)
      if (distance(point, position) > 1e-8 || (endpoints && (along < low - 1e-8 || along > high + 1e-8)) || (ray && along < -1e-8)) continue
      if (endpoints) span.push(id)
      addRay(id, endpoints ? start : ray ? a : pointOnSegment(a, b, along - 1))
      addRay(id, endpoints ? end : pointOnSegment(a, b, along + 1))
    }
    addSpan(span)
  }
  visibleSides(drawing).forEach(addLine)
  drawing.geometry?.shapes.forEach((shape, index) => { if (shape.kind !== 'circle') addLine(index) })

  const right = new Map<number, Angle>()
  const matching = new Map<string, Angle>()
  const triangleMatches = new Map<string, Angle>()
  const corners = new Set<number>()
  function angleAt(vertex: number, a: Coordinate, b: Coordinate): Angle {
    const origin = positions.get(vertex)!
    const start = direction(origin, a)
    const end = direction(origin, b)
    const sweep = (end - start + fullTurn) % fullTurn
    return sweep <= Math.PI ? { vertex, origin, first: a, second: b, start, sweep }
      : { vertex, origin, first: b, second: a, start: end, sweep: fullTurn - sweep }
  }
  function rememberRight(angle: Angle) {
    if (markedRight.has(angle.vertex) || !isRightAngle(angle.sweep)) return
    const previous = right.get(angle.vertex)
    const nearLabel = (candidate: Angle) => {
      const center = candidate.start + candidate.sweep / 2
      return Math.sin(center) > 0 && Math.cos(center) > 0
    }
    if (!previous || (nearLabel(previous) && !nearLabel(angle))) right.set(angle.vertex, angle)
  }
  function markEqual(a: Angle, b: Angle, matches = matching) {
    if (!equal(a.sweep, b.sweep) || a.sweep < 4 * angleTolerance || a.sweep > Math.PI - 4 * angleTolerance
        || equal(a.sweep, Math.PI / 2) || equal(b.sweep, Math.PI / 2) || markedEqual.has(a.vertex) || markedEqual.has(b.vertex)) return
    for (const angle of [a, b]) {
      const key = `${angle.vertex}:${Math.round(angle.start * 1e7)}:${Math.round(angle.sweep * 1e7)}`
      matches.set(key, angle)
    }
  }
  for (const [vertex, ends] of rays) {
    if (ends.length < 2) continue
    if (ends.length > 2 || !equal(angleAt(vertex, ends[0], ends[1]).sweep, Math.PI)) corners.add(vertex)
    const origin = positions.get(vertex)!
    ends.sort((a, b) => direction(origin, a) - direction(origin, b))
    const sectors = ends.map((end, i) => angleAt(vertex, end, ends[(i + 1) % ends.length]))
    sectors.forEach(rememberRight)
    if (ends.length > 2) {
      sectors.forEach((sector, i) => {
        const next = sectors[(i + 1) % sectors.length]
        if (sector.second === next.first) markEqual(sector, next)
      })
    }
    if (ends.length === 4 && equal(angleAt(vertex, ends[0], ends[2]).sweep, Math.PI)
        && equal(angleAt(vertex, ends[1], ends[3]).sweep, Math.PI)) {
      const acute = sectors[0].sweep <= sectors[1].sweep ? 0 : 1
      markEqual(sectors[acute], sectors[acute + 2])
    }
  }
  for (const [a, neighbors] of sides) {
    if (!corners.has(a)) continue
    for (const b of neighbors) {
      if (b <= a || !corners.has(b)) continue
      for (const c of sides.get(b) ?? []) {
        if (c <= b || !corners.has(c) || !neighbors.has(c)) continue
        const [u, v, w] = [positions.get(a), positions.get(b), positions.get(c)]
        if (!u || !v || !w) continue
        const [first, second, third] = [angleAt(a, v, w), angleAt(b, w, u), angleAt(c, u, v)]
        if (Math.min(first.sweep, second.sweep, third.sweep) < 4 * angleTolerance) continue
        for (const angle of [first, second, third]) rememberRight(angle)
        markEqual(first, second, triangleMatches)
        markEqual(second, third, triangleMatches)
        markEqual(third, first, triangleMatches)
      }
    }
  }
  // Ưu tiên góc trong của tam giác trước các góc phụ do đường đi qua đỉnh tạo ra.
  const triangleCorners = new Set([...triangleMatches.values()].map((angle) => angle.vertex))
  const equalAngles = [...triangleMatches.values(), ...[...matching.values()].filter((angle) => !triangleCorners.has(angle.vertex))]
  return { right: [...right.values()], equal: equalAngles.sort((a, b) => a.sweep - b.sweep) }
}
