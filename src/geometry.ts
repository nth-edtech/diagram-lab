import type { Coordinate, TriangleDrawing } from './triangleDrawing.ts'
import { intersectCircles, intersectLineCircle } from './intersections.ts'

export type ShapeTool = 'segment' | 'circle'
export type LineTool = 'parallel' | 'perpendicular'
export type ToolbarTool = 'point' | 'circle' | LineTool
export type DrawingTool = ToolbarTool | 'segment'
export type LegacySide = 'AB' | 'BC' | 'CA'
export type LineRef = LegacySide | number
export type DrawingSelection = { kind: 'point'; id: number } | { kind: 'segment'; id: LineRef }
  | { kind: 'line'; id: number } | { kind: 'circle'; id: number }
export type Anchor = number | Coordinate
type TwoPointShape = ShapeTool | 'ray'
export type Shape = { kind: TwoPointShape; start: number; end: number }
  | { kind: LineTool; point: number; base: LineRef }

export type PointConstraint = { kind: 'midpoint'; base: LineRef; ends?: [number, number]; fixed?: true }
  | { kind: 'projection'; base: LineRef; from: number }
  | { kind: 'bisector'; base: LineRef; from: number; arms: [LineRef, LineRef] }
  | { kind: 'angleBisector'; base: LineRef; other: LineRef; from: number }
  | { kind: 'triangleVertex'; base: LineRef; ends: [number, number]; along: 0 | 0.5 | 1; height: number }
  | { kind: 'intersection'; base: LineRef; other: LineRef; branch?: 0 | 1 }
  | { kind: 'extensionMidpoint'; base: LineRef; along: -1 | 2 }
  | { kind: 'split'; base: LineRef; outer: number; along: number }
  | { kind: 'axis'; base: LineRef; along: number }
  | { kind: 'onSegment' | 'onLine'; base: LineRef; along: number }
  | { kind: 'onCircle'; base: LineRef; angle: number }
type SpecialConstraint = Extract<PointConstraint, { kind: 'midpoint' | 'projection' | 'bisector' }>
type Axis = [Coordinate, Coordinate]
export type EqualSidesMark = { vertex: number; ends: [number, number]; bases: [LineRef, LineRef] }
export type SegmentNote = { base: LineRef; ends: [number, number]; text: string }
export type Geometry = {
  points: (Coordinate | null)[]; shapes: Shape[]; constraints?: Record<number, PointConstraint>; axes?: Partial<Record<LineRef, Axis>>
  equalSides?: EqualSidesMark[]
  segmentNotes?: SegmentNote[]
  hiddenShapes?: LineRef[]
}

export const triangleSides = ['AB', 'BC', 'CA'] as const
export const extraPointStart = 3
const sideVertices: Record<LegacySide, [number, number]> = { AB: [0, 1], BC: [1, 2], CA: [2, 0] }
export const limit = 200
export const coordinateLimit = 100
export const snapRadius = 14
export const segmentNoteLimit = 80

function isConstructionSnap(snap: PointConstraint): snap is SpecialConstraint {
  return snap.kind === 'midpoint' || snap.kind === 'projection' || snap.kind === 'bisector'
}

export const toolLabels: Record<ToolbarTool, string> = {
  point: 'Điểm',
  circle: 'Đường tròn',
  parallel: 'Song song',
  perpendicular: 'Vuông góc',
}

export const extraGeometry = (drawing: TriangleDrawing): Geometry => drawing.geometry ?? { points: [], shapes: [] }

export const isShapeHidden = (drawing: TriangleDrawing, id: LineRef) => Boolean(drawing.geometry?.hiddenShapes?.includes(id))

export function withHiddenShapes(drawing: TriangleDrawing, hiddenShapes: LineRef[]): TriangleDrawing {
  const geometry = { ...extraGeometry(drawing) }
  if (hiddenShapes.length) geometry.hiddenShapes = hiddenShapes
  else delete geometry.hiddenShapes
  return { ...drawing, geometry }
}

export function withEqualSidesMark(drawing: TriangleDrawing, mark: EqualSidesMark): TriangleDrawing {
  const geometry = extraGeometry(drawing)
  const marks = geometry.equalSides ?? []
  if (marks.some((other) => other.vertex === mark.vertex && mark.ends.every((id) => other.ends.includes(id)))) return drawing
  return { ...drawing, geometry: { ...geometry, equalSides: [...marks, mark] } }
}

function storedPosition(drawing: TriangleDrawing, index: number) {
  return index < extraPointStart ? drawing.vertices[index] : drawing.geometry?.points[index - extraPointStart]
}

export function pointOnSegment(start: Coordinate, end: Coordinate, along: number): Coordinate {
  if (along === 0) return start
  if (along === 1) return end
  return [start[0] + along * (end[0] - start[0]), start[1] + along * (end[1] - start[1])]
}

export function segmentProjection([x, y]: Coordinate, start: Coordinate, end: Coordinate) {
  const dx = end[0] - start[0]
  const dy = end[1] - start[1]
  const along = ((x - start[0]) * dx + (y - start[1]) * dy) / (dx * dx + dy * dy)
  return { along, position: pointOnSegment(start, end, along) }
}

export function projectOntoLine(point: Coordinate, start: Coordinate, end: Coordinate) {
  return segmentProjection(point, start, end).position
}

export function midpoint(start: Coordinate, end: Coordinate): Coordinate {
  return [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2]
}

export function triangleVertex(a: Coordinate, b: Coordinate, along: number, height: number): Coordinate {
  const [x, y] = pointOnSegment(a, b, along)
  return [x - height * (b[1] - a[1]), y + height * (b[0] - a[0])]
}

export function bisectorTip(vertex: Coordinate, first: Coordinate, second: Coordinate): Coordinate | undefined {
  const a = Math.hypot(first[0] - vertex[0], first[1] - vertex[1])
  const b = Math.hypot(second[0] - vertex[0], second[1] - vertex[1])
  if (a < 1e-9 || b < 1e-9) return undefined
  const cosine = ((first[0] - vertex[0]) * (second[0] - vertex[0]) + (first[1] - vertex[1]) * (second[1] - vertex[1])) / (a * b)
  if (Math.abs(cosine) >= 1 - 1e-10) return undefined
  return pointOnSegment(first, second, a / (a + b))
}

export function intersectLines([a, b]: Axis, [c, d]: Axis): Coordinate | undefined {
  const ux = b[0] - a[0]
  const uy = b[1] - a[1]
  const vx = d[0] - c[0]
  const vy = d[1] - c[1]
  const det = ux * vy - uy * vx
  if (!(Math.abs(det) > 1e-9 * Math.hypot(ux, uy) * Math.hypot(vx, vy))) return undefined
  const along = ((c[0] - a[0]) * vy - (c[1] - a[1]) * vx) / det
  const point = pointOnSegment(a, b, along)
  return point.every((value) => Math.abs(value) <= coordinateLimit) ? point : undefined
}

function bisectorIntersection(vertex: Coordinate, first: Coordinate, second: Coordinate, start: Coordinate, end: Coordinate, infinite = false) {
  const unit = ([x, y]: Coordinate): Coordinate => {
    const dx = x - vertex[0]
    const dy = y - vertex[1]
    const length = Math.hypot(dx, dy)
    return [dx / length, dy / length]
  }
  const u = unit(first)
  const v = unit(second)
  if (!(Math.abs(u[0] * v[1] - u[1] * v[0]) > 1e-9)) return undefined
  const rx = u[0] + v[0]
  const ry = u[1] + v[1]
  const dx = end[0] - start[0]
  const dy = end[1] - start[1]
  const det = rx * dy - ry * dx
  if (!(Math.abs(det) > 1e-9 * Math.hypot(dx, dy))) return undefined
  const sx = start[0] - vertex[0]
  const sy = start[1] - vertex[1]
  const ray = (sx * dy - sy * dx) / det
  const along = (sx * ry - sy * rx) / det
  if (ray > 1e-9 && (infinite || (along >= -1e-9 && along <= 1 + 1e-9))) {
    return pointOnSegment(start, end, infinite ? along : Math.max(0, Math.min(1, along)))
  }
}

export function segmentSnaps(drawing: TriangleDrawing, base: LineRef, sources: Iterable<number>,
  distance: (position: Coordinate) => number, excludedPoint?: number, axis?: Axis) {
  const candidates: { end: Coordinate; snap: SpecialConstraint; distance: number }[] = []
  const endpoints = segmentEndpoints(drawing, base)
  if (!endpoints) return candidates
  const resolve = drawingPositions(drawing)
  const [start, end] = axis ?? endpoints.map(resolve)
  if (!start || !end) return candidates
  const offer = (position: Coordinate, snap: SpecialConstraint) => {
    const offset = distance(position)
    if (offset < snapRadius) candidates.push({ end: position, snap, distance: offset })
  }
  if (!axis) offer(midpoint(start, end), { kind: 'midpoint', base })
  for (const id of sources) {
    const position = resolve(id)
    if (!position) continue
    const foot = segmentProjection(position, start, end)
    if ((axis || (foot.along >= 0 && foot.along <= 1)) && Math.hypot(foot.position[0] - position[0], foot.position[1] - position[1]) > 1e-9) {
      offer(foot.position, { kind: 'projection', base, from: id })
    }

    const arms = [...incidentSegments(drawing, id)].flatMap(([point, edge]) => {
      const arm = point === excludedPoint ? undefined : resolve(point)
      return arm ? [{ edge, arm }] : []
    })
    arms.forEach(({ edge, arm }, i) => {
      for (let j = i + 1; j < arms.length; j++) {
        const other = arms[j]
        const hit = bisectorIntersection(position, arm, other.arm, start, end, Boolean(axis))
        if (hit) offer(hit, { kind: 'bisector', base, from: id, arms: [edge, other.edge] })
      }
    })
  }
  return candidates.sort((a, b) => Math.abs(a.distance - b.distance) < 1e-7
    ? Number(b.snap.kind === 'bisector') - Number(a.snap.kind === 'bisector')
    : a.distance - b.distance)
}

export function drawingPositions(drawing: TriangleDrawing) {
  const constraints = drawing.geometry?.constraints
  const cache = new Map<number, Coordinate | undefined>()
  const unavailable = new Set<number>()
  function resolve(index: number): Coordinate | undefined {
    if (cache.has(index)) return cache.get(index)
    const position = storedPosition(drawing, index)
    if (!position) return undefined
    const constraint = constraints?.[index]
    if (!constraint) return position
    // Đặt trước giá trị trống để phát hiện vòng tham chiếu trong tệp nhập.
    cache.set(index, undefined)
    let missing = false
    let hidden = false
    function dependency(id: number) {
      const value = resolve(id)
      if (!value) {
        if (unavailable.has(id)) hidden = true
        else missing = true
      }
      return value
    }
    const result = evaluateConstraint(drawing, index, constraint, dependency)
    if (!result && !missing && (hidden || constraint.kind === 'intersection' || constraint.kind === 'onCircle'
        || constraint.kind === 'angleBisector' || constraint.kind === 'triangleVertex'
        || (constraint.kind === 'onLine' && isConstructedLine(drawing, constraint.base)) || isConstructionSnap(constraint))) unavailable.add(index)
    cache.set(index, result)
    return result
  }
  function isUnavailable(index: number) {
    resolve(index)
    return unavailable.has(index)
  }
  return Object.assign(resolve, { isUnavailable })
}

function evaluateConstraint(drawing: TriangleDrawing, index: number, constraint: PointConstraint,
  resolve: (index: number) => Coordinate | undefined): Coordinate | undefined {
  if (constraint.kind === 'intersection') {
    return intersectionPoints(drawing, constraint.base, constraint.other, resolve)[constraint.branch ?? 0]
  }
  if (constraint.kind === 'angleBisector') {
    const vertex = resolve(constraint.from)
    const [first, second] = [constraint.base, constraint.other].map((ref) => {
      const id = rayTip(drawing, ref, constraint.from)
      return id === undefined ? undefined : resolve(id)
    })
    return vertex && first && second ? bisectorTip(vertex, first, second) : undefined
  }
  if (constraint.kind === 'triangleVertex') {
    const [a, b] = constraint.ends.map(resolve)
    if (!a || !b || Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9) return undefined
    const point = triangleVertex(a, b, constraint.along, constraint.height)
    return point.every((value) => Math.abs(value) <= coordinateLimit) ? point : undefined
  }
  if (constraint.kind === 'onCircle') {
    const circle = drawingCircle(drawing, constraint.base, resolve)
    const point = circle && pointOnCircle(circle, constraint.angle)
    return point?.every((value) => Math.abs(value) <= coordinateLimit) ? point : undefined
  }
  if (constraint.kind === 'onLine' && isConstructedLine(drawing, constraint.base)) {
    const line = drawingLine(drawing, constraint.base, resolve)
    const point = line && pointOnSegment(...line, constraint.along)
    return point?.every((value) => Math.abs(value) <= coordinateLimit) ? point : undefined
  }
  if (constraint.kind === 'axis') {
    const axis = drawing.geometry?.axes?.[constraint.base]
    if (!axis) return undefined
    const resolved = pointOnSegment(...axis, constraint.along)
    return resolved.every((value) => Math.abs(value) <= coordinateLimit) ? resolved : undefined
  }
  const endpoints = constraint.kind === 'split' ? splitEndpoints(drawing, index, constraint)
    : constraint.kind === 'midpoint' && constraint.ends ? constraint.ends : segmentEndpoints(drawing, constraint.base)
  if (!endpoints) return undefined
  const axis = constraint.kind === 'projection' || constraint.kind === 'bisector' ? drawing.geometry?.axes?.[constraint.base] : undefined
  const [start, end] = axis ?? endpoints.map(resolve)
  const from = 'from' in constraint ? resolve(constraint.from) : undefined
  const [first, second] = constraint.kind === 'bisector' ? constraint.arms.map((edge) => {
    const point = otherEndpoint(segmentEndpoints(drawing, edge), constraint.from)
    return point === undefined ? undefined : resolve(point)
  }) : []
  if (!start || !end || (start[0] === end[0] && start[1] === end[1])) return undefined
  if (constraint.kind === 'midpoint') return midpoint(start, end)
  if ('along' in constraint) {
    const resolved = pointOnSegment(start, end, constraint.along)
    return constraint.kind === 'onSegment' || resolved.every((axis) => Math.abs(axis) <= coordinateLimit) ? resolved : undefined
  }
  if (!from) return undefined
  const point = constraint.kind === 'projection' ? projectOntoLine(from, start, end)
    : first && second ? bisectorIntersection(from, first, second, start, end, true) : undefined
  if (point?.every((value) => Math.abs(value) <= coordinateLimit)) return point
}

export function positionOf(drawing: TriangleDrawing, index: number) {
  return drawingPositions(drawing)(index)
}

export function visibleSides(drawing: TriangleDrawing) {
  return triangleSides.filter((side) => drawing.vertices.length >= (side === 'AB' ? 2 : 3)
    && !drawing.hiddenSides?.includes(side))
}

export function segmentEndpoints(drawing: TriangleDrawing, id: LineRef): [number, number] | undefined {
  if (typeof id !== 'number') return visibleSides(drawing).includes(id) ? sideVertices[id] : undefined
  const shape = drawing.geometry?.shapes[id]
  return shape?.kind === 'segment' ? [shape.start, shape.end] : undefined
}

function shapeAt(drawing: TriangleDrawing, id: LineRef) {
  return typeof id === 'number' && Number.isInteger(id) ? drawing.geometry?.shapes[id] : undefined
}

export function isRay(drawing: TriangleDrawing, id: LineRef) {
  return shapeAt(drawing, id)?.kind === 'ray'
}

export function rayEndpoints(drawing: TriangleDrawing, id: LineRef): [number, number] | undefined {
  const shape = shapeAt(drawing, id)
  return shape?.kind === 'ray' ? [shape.start, shape.end] : segmentEndpoints(drawing, id)
}

export function rayTip(drawing: TriangleDrawing, id: LineRef, vertex: number) {
  const ends = rayEndpoints(drawing, id)
  return isRay(drawing, id) && ends?.[0] !== vertex ? undefined : otherEndpoint(ends, vertex)
}

export function isLineMember(constraint: PointConstraint | undefined, base: LineRef) {
  if (constraint?.kind === 'intersection') return constraint.base === base || constraint.other === base
  return constraint && constraint.kind !== 'angleBisector' && constraint.kind !== 'triangleVertex' && constraint.base === base
}

export function segmentMembers(drawing: TriangleDrawing, base: LineRef, endpoints: [number, number]) {
  const members = new Set(endpoints)
  for (const [id, constraint] of Object.entries(drawing.geometry?.constraints ?? {})) {
    if (!isLineMember(constraint, base)) continue
    members.add(Number(id))
    if (constraint.kind === 'split') members.add(constraint.outer)
  }
  return members
}

function validNoteSpan(drawing: TriangleDrawing, base: LineRef, ends: [number, number]) {
  const endpoints = segmentEndpoints(drawing, base)
  if (!endpoints || ends[0] === ends[1]) return false
  const members = segmentMembers(drawing, base, endpoints)
  return ends.every((id) => members.has(id))
}

function sameNoteSpan(note: SegmentNote, base: LineRef, ends: [number, number]) {
  return note.base === base && ends.every((id) => note.ends.includes(id))
}

export function segmentNote(drawing: TriangleDrawing, base: LineRef, ends: [number, number]) {
  return drawing.geometry?.segmentNotes?.find((note) => sameNoteSpan(note, base, ends))?.text ?? ''
}

export function withSegmentNote(drawing: TriangleDrawing, base: LineRef, ends: [number, number], input: string) {
  const text = input.trim()
  if (text.length > segmentNoteLimit || /[\p{Cc}\p{Cf}]/u.test(text) || !validNoteSpan(drawing, base, ends)) return undefined
  const geometry = { ...extraGeometry(drawing) }
  const notes = geometry.segmentNotes ?? []
  const index = notes.findIndex((note) => sameNoteSpan(note, base, ends))
  if ((notes[index]?.text ?? '') === text) return drawing
  if (index < 0 && notes.length >= limit) return undefined
  const next = [...notes]
  if (index < 0) next.push({ base, ends, text })
  else if (text) next[index] = { base, ends, text }
  else next.splice(index, 1)
  if (next.length) geometry.segmentNotes = next
  else delete geometry.segmentNotes
  return { ...drawing, geometry }
}

function isConstructedLine(drawing: TriangleDrawing, id: LineRef) {
  const shape = shapeAt(drawing, id)
  return shape?.kind === 'parallel' || shape?.kind === 'perpendicular' || shape?.kind === 'ray'
}

function curveExists(drawing: TriangleDrawing, id: LineRef) {
  return Boolean(shapeAt(drawing, id) || segmentEndpoints(drawing, id))
}

export function drawingLine(drawing: TriangleDrawing, id: LineRef,
  resolve: (index: number) => Coordinate | undefined = drawingPositions(drawing)): Axis | undefined {
  const endpoints = rayEndpoints(drawing, id)
  if (endpoints) {
    const axis = drawing.geometry?.axes?.[id]
    if (axis) return axis
    const [a, b] = endpoints.map(resolve)
    return a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-9 ? [a, b] : undefined
  }
  const shape = shapeAt(drawing, id)
  if (!shape || !('base' in shape)) return undefined
  const position = resolve(shape.point)
  const base = drawingLine(drawing, shape.base, resolve)
  if (!position || !base) return undefined
  const [[x1, y1], [x2, y2]] = base
  return [position, shape.kind === 'parallel' ? [position[0] + x2 - x1, position[1] + y2 - y1]
    : [position[0] + y1 - y2, position[1] + x2 - x1]]
}

function circleShape(drawing: TriangleDrawing, id: LineRef) {
  const shape = shapeAt(drawing, id)
  return shape?.kind === 'circle' ? shape : undefined
}

export function pointOnCircle({ center, radius }: { center: Coordinate; radius: number }, angle: number): Coordinate {
  return [center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)]
}

export function drawingCircle(drawing: TriangleDrawing, id: LineRef, resolve: (index: number) => Coordinate | undefined) {
  const circle = circleShape(drawing, id)
  if (!circle) return undefined
  const center = resolve(circle.start)
  const edge = resolve(circle.end)
  if (!center || !edge) return undefined
  const radius = Math.hypot(edge[0] - center[0], edge[1] - center[1])
  return radius > 1e-9 ? { center, radius } : undefined
}

export function intersectionPoints(drawing: TriangleDrawing, base: LineRef, other: LineRef,
  resolve: (index: number) => Coordinate | undefined = drawingPositions(drawing)): (Coordinate | undefined)[] {
  const firstCircle = drawingCircle(drawing, base, resolve)
  const secondCircle = drawingCircle(drawing, other, resolve)
  const firstLine = drawingLine(drawing, base, resolve)
  const secondLine = drawingLine(drawing, other, resolve)
  const points = firstLine && secondLine ? [intersectLines(firstLine, secondLine)]
    : firstLine && secondCircle ? intersectLineCircle(firstLine, secondCircle)
      : secondLine && firstCircle ? intersectLineCircle(secondLine, firstCircle)
        : firstCircle && secondCircle ? intersectCircles(firstCircle, secondCircle) : []
  return points.map((point) => point?.every((value) => Math.abs(value) <= coordinateLimit)
    && !(firstLine && isRay(drawing, base) && segmentProjection(point, ...firstLine).along < -1e-9)
    && !(secondLine && isRay(drawing, other) && segmentProjection(point, ...secondLine).along < -1e-9) ? point : undefined)
}

function otherEndpoint(endpoints: [number, number] | undefined, point: number) {
  if (endpoints?.[0] === point) return endpoints[1]
  if (endpoints?.[1] === point) return endpoints[0]
}

type SplitPoint = Extract<PointConstraint, { kind: 'split' }>

export function splitEndpoints(drawing: TriangleDrawing, index: number, constraint: SplitPoint): [number, number] | undefined {
  const inner = otherEndpoint(segmentEndpoints(drawing, constraint.base), index)
  if (inner !== undefined) return [inner, constraint.outer]
}

function extensionAtEnd(drawing: TriangleDrawing, index: number) {
  let largest = 0
  let selected: { base: LineRef; outer: number } | undefined
  for (const [outer, constraint] of Object.entries(drawing.geometry?.constraints ?? {})) {
    if (constraint.kind !== 'onLine' && constraint.kind !== 'extensionMidpoint') continue
    const { base, along } = constraint
    if (along >= 0 && along <= 1) continue
    const endpoints = segmentEndpoints(drawing, base)
    if (endpoints?.[along < 0 ? 0 : 1] !== index) continue
    const length = Math.abs(along < 0 ? along : along - 1)
    if (length <= largest) continue
    largest = length
    selected = { base, outer: Number(outer) }
  }
  return selected
}

export function canSlidePoint(drawing: TriangleDrawing, index: number) {
  const constraint = drawing.geometry?.constraints?.[index]
  return constraint?.kind !== 'intersection' && constraint?.kind !== 'angleBisector' && constraint?.kind !== 'triangleVertex'
    && !(constraint?.kind === 'midpoint' && constraint.fixed)
    && Boolean(constraint || extendedBaseAt(drawing, index) !== undefined)
}

function extendedBaseAt(drawing: TriangleDrawing, index: number) {
  if (index < extraPointStart) return undefined
  for (const [id, constraint] of Object.entries(drawing.geometry?.constraints ?? {})) {
    if (constraint.kind !== 'split' && constraint.kind !== 'extensionMidpoint'
        && (constraint.kind !== 'onLine' || (constraint.along >= 0 && constraint.along <= 1))) continue
    if (Number(id) === index || (constraint.kind === 'split' && constraint.outer === index)
        || segmentEndpoints(drawing, constraint.base)?.includes(index)
        || drawing.geometry?.constraints?.[index]?.base === constraint.base) return constraint.base
  }
}

export function prepareLineSlide(drawing: TriangleDrawing, index: number): TriangleDrawing {
  const current = drawing.geometry?.constraints?.[index]
  if (current?.kind === 'axis' || current?.kind === 'intersection' || current?.kind === 'onCircle') return drawing
  const base = current?.base ?? extendedBaseAt(drawing, index)
  return base === undefined ? drawing : makeStraightLine(drawing, base)
}

export function makeStraightLine(drawing: TriangleDrawing, base: LineRef): TriangleDrawing {
  const geometry = extraGeometry(drawing)
  const ends = segmentEndpoints(drawing, base)
  if (!ends || geometry.axes?.[base] || ends.some((id) => id < extraPointStart)) return drawing
  const resolve = drawingPositions(drawing)
  const [a, b] = ends.map(resolve)
  if (!a || !b || Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-9) return drawing

  const ids = new Set(ends)
  for (const [id, constraint] of Object.entries(geometry.constraints ?? {})) {
    if (constraint.kind === 'intersection' || !isLineMember(constraint, base)) continue
    ids.add(Number(id))
    if (constraint.kind === 'split') ids.add(constraint.outer)
  }
  const constraints = { ...geometry.constraints }
  for (const id of ids) {
    const constraint = constraints[id]
    if (id < extraPointStart || constraint?.kind === 'intersection' || (constraint && constraint.base !== base)) return drawing
    if (constraint && isConstructionSnap(constraint)) continue
    const position = resolve(id)
    if (!position) return drawing
    constraints[id] = { kind: 'axis', base, along: segmentProjection(position, a, b).along }
  }
  return { ...drawing, geometry: { ...geometry, constraints, axes: { ...geometry.axes, [base]: [a, b] } } }
}

export function incidentSegments(drawing: TriangleDrawing, point: number) {
  const result = new Map<number, LineRef>()
  const add = (id: LineRef, endpoints: [number, number]) => {
    if (isShapeHidden(drawing, id)) return
    const other = otherEndpoint(endpoints, point)
    if (other !== undefined && !result.has(other)) result.set(other, id)
  }
  visibleSides(drawing).forEach((side) => add(side, sideVertices[side]))
  drawing.geometry?.shapes.forEach((shape, index) => {
    if (shape.kind === 'segment') add(index, [shape.start, shape.end])
  })
  return result
}

export function slidePoint(drawing: TriangleDrawing, index: number, pointer: Coordinate,
  pixels?: (a: Coordinate, b: Coordinate) => number): TriangleDrawing {
  const geometry = extraGeometry(drawing)
  const constraint = geometry.constraints?.[index]
  if (!canSlidePoint(drawing, index)) return drawing
  if (constraint?.kind === 'onCircle') {
    const circle = drawingCircle(drawing, constraint.base, drawingPositions(drawing))
    if (!circle) return drawing
    const dx = pointer[0] - circle.center[0]
    const dy = pointer[1] - circle.center[1]
    if (Math.hypot(dx, dy) < 1e-9) return drawing
    const angle = Math.atan2(dy, dx)
    const next = pointOnCircle(circle, angle)
    return next.every((value) => Math.abs(value) <= coordinateLimit) && Math.abs(angle - constraint.angle) > 1e-9
      ? withPointConstraint(drawing, index, { ...constraint, angle }) : drawing
  }
  if (constraint?.kind === 'onLine' && isConstructedLine(drawing, constraint.base)) {
    const line = drawingLine(drawing, constraint.base)
    if (!line) return drawing
    const projection = segmentProjection(pointer, ...line)
    const along = isRay(drawing, constraint.base) ? Math.max(0, projection.along) : projection.along
    const position = pointOnSegment(...line, along)
    return position.every((value) => Math.abs(value) <= coordinateLimit) && Math.abs(along - constraint.along) > 1e-9
      ? withPointConstraint(drawing, index, { ...constraint, along }) : drawing
  }
  const axis = constraint && geometry.axes?.[constraint.base]
  if (constraint && axis) {
    const { along } = segmentProjection(pointer, ...axis)
    const current = positionOf(drawing, index)
    if (!Number.isFinite(along) || !current || Math.abs(along - segmentProjection(current, ...axis).along) < 1e-9) return drawing
    return withPointConstraint(drawing, index, { kind: 'axis', base: constraint.base, along })
  }
  if (constraint?.kind === 'split' || (!constraint && index >= extraPointStart)) {
    const split = constraint ?? extensionAtEnd(drawing, index)
    if (!split) return drawing
    const ends = splitEndpoints(drawing, index, { ...split, kind: 'split', along: 0 })
    if (!ends) return drawing
    const resolve = drawingPositions(drawing)
    const [a, b] = ends.map(resolve)
    const current = resolve(index)
    if (!a || !b || !current) return drawing
    const length = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (length < 0.16) return drawing
    const { along: projected, position } = segmentProjection(pointer, a, b)
    if (!Number.isFinite(projected)) return drawing
    const padding = 0.08 / length
    const along = pixels && pixels(position, midpoint(a, b)) < snapRadius ? 0.5
      : Math.min(1 - padding, Math.max(padding, projected))
    if (Math.abs(along - segmentProjection(current, a, b).along) < 1e-9 && (constraint || along !== 0.5)) return drawing

    const points = [...geometry.points]
    const constraints = { ...geometry.constraints, [index]: { kind: 'split' as const, base: split.base, outer: split.outer, along } }
    if (!constraint) {
      // Giữ nguyên đầu ngoài ở vị trí hiện tại trước khi đổi điểm điều khiển.
      points[split.outer - extraPointStart] = b
      delete constraints[split.outer]
    }
    return { ...drawing, geometry: { ...geometry, points, constraints } }
  }
  if (!constraint) return drawing

  const endpoints = segmentEndpoints(drawing, constraint.base)
  if (!endpoints) return drawing
  const resolve = drawingPositions(drawing)
  const [start, end] = endpoints.map(resolve)
  const current = resolve(index)
  if (!start || !end || !current) return drawing

  const { along, position: target } = segmentProjection(pointer, start, end)
  if (!Number.isFinite(along)) return drawing
  const inside = along >= 0 && along <= 1

  const attach = (snap: PointConstraint): TriangleDrawing => ({
    ...drawing, geometry: { ...geometry, constraints: { ...geometry.constraints, [index]: snap } },
  })
  if (pixels && inside) {
    const sources = incidentSegments(drawing, index).keys()
    for (const { snap } of segmentSnaps(drawing, constraint.base, sources, (position) => pixels(position, target), index)) {
      if (snap.kind === constraint.kind && (snap.kind === 'midpoint'
          || (constraint.kind === 'projection' && snap.from === constraint.from))) return drawing
      if (snap.kind === 'bisector' && constraint.kind === 'bisector' && snap.from === constraint.from
          && snap.arms.every((edge, i) => edge === constraint.arms[i])) return drawing
      const snapped = attach(snap)
      // Một điểm nối có thể phụ thuộc vào chính điểm đang kéo.
      if (!geometryIssue(snapped)) return snapped
    }
  } else if (pixels) {
    const reflectedAlong = along < 0 ? -1 : 2
    const reflected = pointOnSegment(start, end, reflectedAlong)
    if (pixels(target, reflected) < snapRadius) {
      if (constraint.kind === 'extensionMidpoint' && constraint.along === reflectedAlong) return drawing
      const snapped = attach({ kind: 'extensionMidpoint', base: constraint.base, along: reflectedAlong })
      if (!geometryIssue(snapped)) return snapped
    }
  }
  if (Math.abs(along - segmentProjection(current, start, end).along) < 1e-9) return drawing
  return attach({ kind: inside ? 'onSegment' : 'onLine', base: constraint.base, along })
}

export function withPointConstraint(drawing: TriangleDrawing, index: number, snap: PointConstraint): TriangleDrawing {
  const geometry = extraGeometry(drawing)
  return { ...drawing, geometry: { ...geometry, constraints: { ...geometry.constraints, [index]: snap } } }
}

type AxisSuggestion = { end: Coordinate; snap: SpecialConstraint }

export function axisSuggestion(drawing: TriangleDrawing, index: number, pointer: Coordinate,
  pixels: (a: Coordinate, b: Coordinate) => number): AxisSuggestion | undefined {
  const constraint = drawing.geometry?.constraints?.[index]
  if (!constraint || constraint.kind === 'intersection') return undefined
  const axis = drawing.geometry?.axes?.[constraint.base]
  if (!axis) return undefined
  const target = projectOntoLine(pointer, ...axis)
  const distance = (point: Coordinate) => pixels(point, target)
  const sources = incidentSegments(drawing, index).keys()
  const special = segmentSnaps(drawing, constraint.base, sources, distance, index, axis)
    .find(({ snap }) => !geometryIssue(withPointConstraint(drawing, index, snap)))
  let nearest = special?.distance ?? snapRadius
  let best: AxisSuggestion | undefined = special && special.snap.kind !== 'midpoint'
    ? { end: special.end, snap: special.snap } : undefined
  const resolve = drawingPositions(drawing)
  const others = Object.entries(drawing.geometry?.constraints ?? {}).flatMap(([key, peer]) => {
    const id = Number(key)
    if (id === index || !isLineMember(peer, constraint.base) || peer.kind === 'intersection') return []
    const position = resolve(id)
    return position ? [{ id, position, along: segmentProjection(position, ...axis).along }] : []
  }).sort((a, b) => a.along - b.along)
  const targetAlong = segmentProjection(target, ...axis).along
  let left = 0
  let right = others.length - 1
  while (left < right && others[left].along < others[right].along) {
    const first = others[left]
    const second = others[right]
    const end = midpoint(first.position, second.position)
    const offset = distance(end)
    const snap = { kind: 'midpoint' as const, base: constraint.base, ends: [first.id, second.id] as [number, number] }
    if (offset < nearest && !geometryIssue(withPointConstraint(drawing, index, snap))) {
      nearest = offset
      best = { end, snap }
    }
    if ((first.along + second.along) / 2 < targetAlong) left++
    else right--
  }
  return best
}

function minimumShapeLength(shape: Extract<Shape, { kind: TwoPointShape }>, constraints: Geometry['constraints']) {
  const first = constraints?.[shape.start]
  const second = constraints?.[shape.end]
  if ([first, second].some((constraint) => constraint && (constraint.kind === 'intersection'
      || constraint.kind === 'triangleVertex' || constraint.kind === 'angleBisector' || isConstructionSnap(constraint)))) return 0
  return shape.kind === 'segment' && first?.kind === 'axis' && second?.kind === 'axis' && first.base === second.base ? 1e-9 : 0.08
}

export function geometryIssue(drawing: TriangleDrawing) {
  const geometry = extraGeometry(drawing)
  if (geometry.shapes.length > limit || geometry.points.length > limit * 2) {
    return 'Bản vẽ đã đạt giới hạn đối tượng.'
  }
  const resolve = drawingPositions(drawing)
  if (Object.keys(geometry.constraints ?? {}).some((id) => !resolve(Number(id)) && !resolve.isUnavailable(Number(id)))) {
    return 'Không tính được điểm phụ thuộc.'
  }
  for (const shape of geometry.shapes) {
    if ('base' in shape) continue
    const start = resolve(shape.start)
    const end = resolve(shape.end)
    if ((!start && resolve.isUnavailable(shape.start)) || (!end && resolve.isUnavailable(shape.end))) continue
    if (!start || !end || Math.hypot(start[0] - end[0], start[1] - end[1]) < minimumShapeLength(shape, geometry.constraints)) {
      return 'Hai điểm của đoạn thẳng hoặc đường tròn phải cách nhau.'
    }
  }
  return null
}

export type GeometryEdit =
  | { kind: 'point'; at: Coordinate; snap?: PointConstraint }
  | { kind: 'segment'; start: Anchor; end: Anchor; snap?: PointConstraint }
  | { kind: 'circle' | 'ray'; start: Anchor; end: Anchor }
  | { kind: LineTool; point: Anchor; base: LineRef }

export function withGeometry(drawing: TriangleDrawing, edit: GeometryEdit): TriangleDrawing {
  const geometry = extraGeometry(drawing)
  const points = [...geometry.points]
  const shapes = [...geometry.shapes]
  const addAnchor = (anchor: Anchor) => {
    if (typeof anchor === 'number') return anchor
    const vacant = points.indexOf(null)
    if (vacant === -1) return points.push(anchor) - 1 + extraPointStart
    points[vacant] = anchor
    return vacant + extraPointStart
  }

  const next: Geometry = { ...geometry, points, shapes }
  function attach(index: number, position: Coordinate, snap: PointConstraint) {
    const axis = geometry.axes?.[snap.base]
    const constraint: PointConstraint = axis && snap.kind !== 'intersection' && !isConstructionSnap(snap)
      ? { kind: 'axis', base: snap.base, along: segmentProjection(position, ...axis).along } : snap
    next.constraints = { ...geometry.constraints, [index]: constraint }
  }
  if (edit.kind === 'point') {
    const id = addAnchor(edit.at)
    if (edit.snap) {
      attach(id, edit.at, edit.snap)
      const result = { ...drawing, geometry: next }
      return edit.snap.kind === 'intersection' ? result : makeStraightLine(result, edit.snap.base)
    }
  }
  else if ('base' in edit) shapes.push({ ...edit, point: addAnchor(edit.point) })
  else {
    const start = addAnchor(edit.start)
    const end = addAnchor(edit.end)
    shapes.push({ kind: edit.kind, start, end })
    if (edit.kind === 'segment' && edit.snap && typeof edit.end !== 'number') attach(end, edit.end, edit.snap)
  }

  return { ...drawing, geometry: next }
}

export function withoutPoint(drawing: TriangleDrawing, index: number): TriangleDrawing {
  if (!storedPosition(drawing, index)) return drawing

  const legacyVertex = index < extraPointStart
  const vertices = legacyVertex ? drawing.vertices.filter((_, vertex) => vertex !== index) : drawing.vertices
  const { geometry, remapPoint, remapSide } = removeDependents(drawing, index)
  const next: TriangleDrawing = { ...drawing, vertices, stage: legacyVertex ? 'points' : drawing.stage, geometry }
  if (drawing.pointNames) {
    const names: Record<number, string> = {}
    for (const [oldId, name] of Object.entries(drawing.pointNames)) {
      const id = remapPoint(Number(oldId))
      if (id !== undefined) names[id] = name
    }
    if (Object.keys(names).length) next.pointNames = names
    else delete next.pointNames
  }
  if (legacyVertex) {
    delete next.hiddenSides
    if (vertices.length === 2 && !visibleSides(drawing).some((side) => remapSide(side) === 'AB')) {
      next.hiddenSides = ['AB']
    }
  }
  return next
}

export function withoutSegment(drawing: TriangleDrawing, id: LineRef): TriangleDrawing {
  return segmentEndpoints(drawing, id) ? withoutShape(drawing, id) : drawing
}

export function withoutRay(drawing: TriangleDrawing, id: number): TriangleDrawing {
  const ray = shapeAt(drawing, id)
  if (ray?.kind !== 'ray') return drawing
  return drawing.geometry?.constraints?.[ray.end]?.kind === 'angleBisector'
    ? withoutPoint(drawing, ray.end) : withoutShape(drawing, id)
}

export function withoutCircle(drawing: TriangleDrawing, id: number): TriangleDrawing {
  return circleShape(drawing, id) ? withoutShape(drawing, id) : drawing
}

function withoutShape(drawing: TriangleDrawing, id: LineRef): TriangleDrawing {
  const { geometry, removedPoints } = removeDependents(drawing, undefined, id)
  const next: TriangleDrawing = { ...drawing, geometry }
  if (drawing.pointNames && removedPoints.size) {
    next.pointNames = Object.fromEntries(Object.entries(drawing.pointNames)
      .filter(([point]) => !removedPoints.has(Number(point))))
    if (!Object.keys(next.pointNames).length) delete next.pointNames
  }
  if (typeof id !== 'number') {
    next.hiddenSides = [...(drawing.hiddenSides ?? []), id]
    if (id === 'BC' && next.stage === 'altitude') next.stage = 'triangle'
  }
  return next
}

function removeDependents(drawing: TriangleDrawing, point?: number, shapeId?: LineRef) {
  const previous = extraGeometry(drawing)
  const removedPoints = new Set<number>(point === undefined ? [] : [point])
  const removedShapes = new Set<number>(typeof shapeId === 'number' ? [shapeId] : [])
  const legacyPoint = point !== undefined && point < extraPointStart
  const remapSide = (side: LegacySide): LegacySide | undefined => {
    if (side === shapeId || (legacyPoint && sideVertices[side].includes(point))) return undefined
    return legacyPoint ? 'AB' : side
  }
  const missingBase = (base: LineRef) => typeof base === 'number' ? removedShapes.has(base) : !remapSide(base)
  const attachments = Object.entries(previous.constraints ?? {}).map(([id, constraint]) => [Number(id), constraint] as const)
  const detached = new Map<number, Coordinate>()
  if (shapeId !== undefined && circleShape(drawing, shapeId)) {
    const resolve = drawingPositions(drawing)
    const retainedConstraints = { ...previous.constraints }
    for (const [id, constraint] of attachments) {
      const usesCircle = constraint.kind === 'onCircle' ? constraint.base === shapeId
        : constraint.kind === 'intersection' && (constraint.base === shapeId || constraint.other === shapeId)
      if (!usesCircle) continue
      const position = resolve(id)
      if (position) {
        detached.set(id, position)
        delete retainedConstraints[id]
      }
    }
    // Tại tiếp xúc, hai nhánh có thể trùng nhau và đoạn nối giữa chúng đã co lại.
    previous.shapes.forEach((shape, index) => {
      if ('base' in shape || (!detached.has(shape.start) && !detached.has(shape.end))) return
      const a = resolve(shape.start)
      const b = resolve(shape.end)
      if (a && b && Math.hypot(a[0] - b[0], a[1] - b[1]) < minimumShapeLength(shape, retainedConstraints)) removedShapes.add(index)
    })
  }

  let deleted: number
  do {
    deleted = removedPoints.size + removedShapes.size
    for (const [id, constraint] of attachments) {
      if (detached.has(id) || constraint.kind === 'split' || constraint.kind === 'axis') continue
      if (missingBase(constraint.base) || ('from' in constraint && removedPoints.has(constraint.from))
          || ('ends' in constraint && constraint.ends?.some((end) => removedPoints.has(end)))
          || (constraint.kind === 'bisector' && constraint.arms.some(missingBase))
          || ('other' in constraint && missingBase(constraint.other))) {
        removedPoints.add(id)
      }
    }
    previous.shapes.forEach((shape, i) => {
      if ('base' in shape ? removedPoints.has(shape.point) || missingBase(shape.base)
        : removedPoints.has(shape.start) || removedPoints.has(shape.end)) removedShapes.add(i)
    })
  } while (removedPoints.size + removedShapes.size !== deleted)

  const remapPoint = (id: number) => {
    if (removedPoints.has(id)) return undefined
    return legacyPoint && id < extraPointStart && id > point ? id - 1 : id
  }
  const points = previous.points.map((position, i) => {
    const id = i + extraPointStart
    return removedPoints.has(id) ? null : detached.get(id) ?? position
  })
  // Giữ số hiệu của các điểm còn lại dù điểm ở giữa bị xóa.
  while (points.at(-1) === null) points.pop()

  const retained = new Map<number, number>()
  const shapes: Shape[] = []
  const remapBase = (base: LineRef) => typeof base === 'number' ? retained.get(base) : remapSide(base)
  previous.shapes.forEach((shape, index) => {
    if (removedShapes.has(index)) return
    retained.set(index, shapes.length)
    if ('base' in shape) shapes.push({ ...shape, point: remapPoint(shape.point)!, base: remapBase(shape.base)! })
    else shapes.push({ ...shape, start: remapPoint(shape.start)!, end: remapPoint(shape.end)! })
  })
  const constraints: Record<number, PointConstraint> = {}
  const axes: NonNullable<Geometry['axes']> = {}
  for (const [id, constraint] of attachments) {
    if (removedPoints.has(id) || detached.has(id)) continue
    if ((constraint.kind === 'split' || constraint.kind === 'axis')
        && (missingBase(constraint.base) || (constraint.kind === 'split' && removedPoints.has(constraint.outer)))) {
      points[id - extraPointStart] = positionOf(drawing, id)!
      continue
    }
    const base = remapBase(constraint.base)!
    if ('ends' in constraint && constraint.ends) {
      constraints[id] = { ...constraint, base, ends: [remapPoint(constraint.ends[0])!, remapPoint(constraint.ends[1])!] }
    } else if (constraint.kind === 'bisector') {
      const [first, second] = constraint.arms
      constraints[id] = { ...constraint, base, from: remapPoint(constraint.from)!, arms: [remapBase(first)!, remapBase(second)!] }
    } else if (constraint.kind === 'angleBisector') constraints[id] = { ...constraint, base, other: remapBase(constraint.other)!, from: remapPoint(constraint.from)! }
    else if (constraint.kind === 'projection') constraints[id] = { ...constraint, base, from: remapPoint(constraint.from)! }
    else if (constraint.kind === 'split') constraints[id] = { ...constraint, base, outer: remapPoint(constraint.outer)! }
    else if (constraint.kind === 'intersection') constraints[id] = { ...constraint, base, other: remapBase(constraint.other)! }
    else {
      constraints[id] = { ...constraint, base }
      if (constraint.kind === 'axis') axes[base] = previous.axes?.[constraint.base]
    }
  }
  const geometry: Geometry = { points, shapes }
  if (Object.keys(constraints).length) geometry.constraints = constraints
  if (Object.keys(axes).length) geometry.axes = axes
  const equalSides = previous.equalSides?.flatMap((mark): EqualSidesMark[] => {
    const vertex = remapPoint(mark.vertex)
    const [first, second] = mark.ends.map(remapPoint)
    const [a, b] = mark.bases.map(remapBase)
    if (vertex === undefined || first === undefined || second === undefined || a === undefined || b === undefined) return []
    return [{ vertex, ends: [first, second], bases: [a, b] }]
  })
  if (equalSides?.length) geometry.equalSides = equalSides
  const hiddenShapes = previous.hiddenShapes?.flatMap((id) => {
    const ref = remapBase(id)
    return ref === undefined ? [] : [ref]
  })
  if (hiddenShapes?.length) geometry.hiddenShapes = hiddenShapes
  if (previous.segmentNotes?.length) {
    const remaining = legacyPoint ? {
      ...drawing, vertices: drawing.vertices.filter((_, index) => index !== point), hiddenSides: undefined, geometry,
    } : { ...drawing, geometry }
    const notes = previous.segmentNotes.flatMap(({ base, ends: [first, second], text }): SegmentNote[] => {
      const source = remapBase(base)
      const a = remapPoint(first)
      const b = remapPoint(second)
      return source !== undefined && a !== undefined && b !== undefined && validNoteSpan(remaining, source, [a, b])
        ? [{ base: source, ends: [a, b], text }] : []
    })
    if (notes.length) geometry.segmentNotes = notes
  }
  return { geometry, remapPoint, remapSide, removedPoints }
}

export function readGeometry(value: unknown, drawing: TriangleDrawing, isCoordinate: (value: unknown) => value is Coordinate): Geometry {
  const invalid = () => { throw new Error('Dữ liệu dựng hình không hợp lệ.') }
  if (typeof value !== 'object' || value === null) return invalid()
  const { points, shapes, constraints, axes, equalSides, hiddenShapes, segmentNotes } = value as Partial<Geometry>
  if (!Array.isArray(points) || points.length > limit * 2 || !points.every((point) => point === null || isCoordinate(point))
      || !Array.isArray(shapes) || shapes.length > limit) return invalid()

  function isPoint(index: number) {
    return Number.isInteger(index) && index >= 0
      && (index < extraPointStart ? index < drawing.vertices.length : Boolean(points![index - extraPointStart]))
  }

  const validGeometry: Geometry = { points, shapes: [] }
  for (const shape of shapes) {
    if (!shape || typeof shape !== 'object') return invalid()
    if (shape.kind === 'segment' || shape.kind === 'circle' || shape.kind === 'ray') {
      if (!isPoint(shape.start) || !isPoint(shape.end)) return invalid()
      validGeometry.shapes.push({ kind: shape.kind, start: shape.start, end: shape.end })
      continue
    }
    if ((shape.kind !== 'parallel' && shape.kind !== 'perpendicular') || !isPoint(shape.point)) return invalid()
    const base = shape.base
    if (typeof base === 'number') {
      const source = validGeometry.shapes[base]
      if (!Number.isInteger(base) || !source || source.kind === 'circle') return invalid()
    } else if (!visibleSides(drawing).includes(base)) return invalid()
    validGeometry.shapes.push({ kind: shape.kind, point: shape.point, base })
  }
  const withShapes = { ...drawing, geometry: validGeometry }
  if (hiddenShapes !== undefined) {
    if (!Array.isArray(hiddenShapes) || new Set(hiddenShapes).size !== hiddenShapes.length
        || !hiddenShapes.every((id) => curveExists(withShapes, id))) return invalid()
    if (hiddenShapes.length) validGeometry.hiddenShapes = hiddenShapes
  }
  if (axes !== undefined) {
    if (typeof axes !== 'object' || axes === null || Array.isArray(axes)) return invalid()
    const validated: NonNullable<Geometry['axes']> = {}
    for (const [key, axis] of Object.entries(axes)) {
      const base = /^\d+$/.test(key) ? Number(key) : key as LegacySide
      if (String(base) !== key || !segmentEndpoints(withShapes, base) || !Array.isArray(axis) || axis.length !== 2
          || !isCoordinate(axis[0]) || !isCoordinate(axis[1]) || Math.hypot(axis[1][0] - axis[0][0], axis[1][1] - axis[0][1]) < 1e-9) return invalid()
      validated[base] = axis
    }
    validGeometry.axes = validated
  }
  if (constraints !== undefined) {
    if (typeof constraints !== 'object' || constraints === null || Array.isArray(constraints)) return invalid()
    const validated: Record<number, PointConstraint> = {}
    for (const [id, constraint] of Object.entries(constraints)) {
      const index = Number(id)
      if (String(index) !== id || index < extraPointStart || !isPoint(index) || !constraint) return invalid()
      const { base } = constraint
      if (constraint.kind === 'intersection') {
        const { other, branch } = constraint
        const hasCircle = circleShape(withShapes, base) || circleShape(withShapes, other)
        if (base === other || !curveExists(withShapes, base) || !curveExists(withShapes, other)
            || (hasCircle ? branch !== 0 && branch !== 1 : branch !== undefined)) return invalid()
        validated[index] = { kind: 'intersection', base, other, ...(branch === undefined ? {} : { branch }) }
        continue
      }
      if (constraint.kind === 'onCircle') {
        if (!circleShape(withShapes, base) || !Number.isFinite(constraint.angle) || Math.abs(constraint.angle) > Math.PI) return invalid()
        validated[index] = { kind: 'onCircle', base, angle: constraint.angle }
        continue
      }
      if (constraint.kind === 'onLine' && isConstructedLine(withShapes, base)) {
        if (!Number.isFinite(constraint.along) || (isRay(withShapes, base) && constraint.along < 0)) return invalid()
        validated[index] = { kind: 'onLine', base, along: constraint.along }
        continue
      }
      if (constraint.kind === 'angleBisector') {
        const { from, other } = constraint
        if (!isPoint(from) || base === other || [base, other].some((ref) => rayTip(withShapes, ref, from) === undefined)) return invalid()
        validated[index] = { kind: 'angleBisector', base, other, from }
        continue
      }
      if (!segmentEndpoints(withShapes, base)) return invalid()
      const validEnds = (ends: unknown): ends is [number, number] => Array.isArray(ends) && ends.length === 2
        && ends[0] !== ends[1] && !ends.includes(index) && ends.every(isPoint)
      if (constraint.kind === 'midpoint') {
        const { ends, fixed } = constraint
        if ((ends !== undefined && !validEnds(ends)) || (fixed !== undefined && fixed !== true)) return invalid()
        validated[index] = { kind: 'midpoint', base, ...(ends && { ends }), ...(fixed && { fixed }) }
      } else if (constraint.kind === 'triangleVertex') {
        const { ends, along, height } = constraint
        if (!validEnds(ends) || (along !== 0 && along !== 0.5 && along !== 1) || !Number.isFinite(height) || !height) return invalid()
        validated[index] = { kind: 'triangleVertex', base, ends, along, height }
      }
      else if (constraint.kind === 'projection' && isPoint(constraint.from)) {
        validated[index] = { kind: constraint.kind, base: constraint.base, from: constraint.from }
      } else if (constraint.kind === 'bisector' && isPoint(constraint.from) && Array.isArray(constraint.arms)
          && constraint.arms.length === 2 && constraint.arms[0] !== constraint.arms[1]
          && constraint.arms.every((edge) => otherEndpoint(segmentEndpoints(withShapes, edge), constraint.from) !== undefined)) {
        validated[index] = { kind: constraint.kind, base: constraint.base, from: constraint.from, arms: constraint.arms }
      } else if (constraint.kind === 'extensionMidpoint' && (constraint.along === -1 || constraint.along === 2)) {
        validated[index] = { kind: constraint.kind, base: constraint.base, along: constraint.along }
      } else if (constraint.kind === 'axis' && validGeometry.axes?.[constraint.base] && Number.isFinite(constraint.along)) {
        validated[index] = { kind: constraint.kind, base: constraint.base, along: constraint.along }
      } else if (constraint.kind === 'split' && isPoint(constraint.outer) && Number.isFinite(constraint.along)
          && constraint.along > 0 && constraint.along < 1) {
        const endpoints = splitEndpoints(withShapes, index, constraint)
        if (!endpoints || endpoints[0] === constraint.outer || index === constraint.outer) return invalid()
        validated[index] = { kind: constraint.kind, base: constraint.base, outer: constraint.outer, along: constraint.along }
      } else if ((constraint.kind === 'onSegment' || constraint.kind === 'onLine') && Number.isFinite(constraint.along)
          && (constraint.kind === 'onLine' || (constraint.along >= 0 && constraint.along <= 1))) {
        validated[index] = { kind: constraint.kind, base: constraint.base, along: constraint.along }
      } else return invalid()
    }
    const splitEnds = new Map<LineRef, Set<number>>()
    for (const constraint of Object.values(validated)) {
      if (constraint.kind !== 'split') continue
      const ends = splitEnds.get(constraint.base) ?? new Set<number>()
      ends.add(constraint.outer)
      splitEnds.set(constraint.base, ends)
    }
    for (const constraint of Object.values(validated)) {
      if ('ends' in constraint && constraint.ends?.some((end) => (
        !segmentEndpoints(withShapes, constraint.base)?.includes(end) && !isLineMember(validated[end], constraint.base)
          && !splitEnds.get(constraint.base)?.has(end)
      ))) return invalid()
    }
    validGeometry.constraints = validated
  }
  if (equalSides !== undefined) {
    if (!Array.isArray(equalSides)) return invalid()
    validGeometry.equalSides = equalSides.map((mark) => {
      if (!mark || !isPoint(mark.vertex) || !Array.isArray(mark.ends) || mark.ends.length !== 2
          || !mark.ends.every(isPoint) || new Set([mark.vertex, ...mark.ends]).size !== 3
          || !Array.isArray(mark.bases) || mark.bases.length !== 2 || !mark.bases.every((base) => segmentEndpoints(withShapes, base))) return invalid()
      return { vertex: mark.vertex, ends: mark.ends, bases: mark.bases }
    })
  }
  if (segmentNotes !== undefined) {
    if (!Array.isArray(segmentNotes) || segmentNotes.length > limit) return invalid()
    const notes: SegmentNote[] = []
    for (const note of segmentNotes) {
      if (!note || typeof note !== 'object') return invalid()
      const { base, ends, text } = note
      if (!Array.isArray(ends) || ends.length !== 2 || !ends.every(isPoint) || !validNoteSpan(withShapes, base, ends)
          || typeof text !== 'string' || text.length > segmentNoteLimit || !text.trim() || /[\p{Cc}\p{Cf}]/u.test(text)
          || notes.some((other) => sameNoteSpan(other, base, ends))) return invalid()
      notes.push({ base, ends, text: text.trim() })
    }
    if (notes.length) validGeometry.segmentNotes = notes
  }
  return validGeometry
}
