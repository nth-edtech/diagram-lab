import type { Circle, Line, Plane, Sphere, Value } from './model.ts'
import { EPS, TAU, add, basis, center, clamp, cross, distance, dot, length, lerp, nearZero, rad, rotate2, scale, sub, unit, type Vec } from './vector.ts'

export function line(a: Vec, b: Vec, extent: Line['extent'] = 'line'): Line {
  unit(sub(b, a))
  return { kind: 'line', a, b, extent }
}

export function plane(origin: Vec, normal: Vec): Plane {
  return { kind: 'plane', origin, normal: unit(normal) }
}

export function positive(value: number) {
  if (!Number.isFinite(value) || value <= EPS) throw new Error('Nhập số đo lớn hơn 0.')
  return value
}

export function circle(center: Vec, radius: number, normal: Vec = [0, 0, 1]): Circle {
  return { kind: 'circle', center, radius: positive(radius), normal: unit(normal) }
}

export function parameter(p: Vec, { a, b }: Line) {
  const direction = sub(b, a)
  return dot(sub(p, a), direction) / dot(direction, direction)
}

export function project(p: Vec, onto: Line | Plane) {
  return onto.kind === 'plane' ? sub(p, scale(onto.normal, dot(sub(p, onto.origin), onto.normal)))
    : lerp(onto.a, onto.b, parameter(p, onto))
}

export function altitudeSegment(vertex: Vec, base: Line) {
  return line(vertex, project(vertex, base), 'segment')
}

export function medianSegment(vertex: Vec, base: Line) {
  return line(vertex, lerp(base.a, base.b, 0.5), 'segment')
}

export function includesParameter(value: Line, t: number) {
  if (value.extent === 'line') return true
  if (value.extent === 'ray') return t >= -EPS
  return t >= -EPS && t <= 1 + EPS
}

export function circleBasis(value: Circle): [Vec, Vec] {
  const [u, v] = basis(value.normal)
  return value.u ? [value.u, cross(value.normal, value.u)] : [u, v]
}

export function circleAngle(value: Circle, point: Vec) {
  const [u, v] = circleBasis(value)
  const d = sub(point, value.center)
  if (nearZero(Math.hypot(dot(d, u), dot(d, v)))) throw new Error('Chọn một hướng khác tâm.')
  return Math.atan2(dot(d, v), dot(d, u))
}

export function circlePoint(value: Circle, angle: number) {
  const [u, v] = circleBasis(value)
  return add(value.center, add(scale(u, value.radius * Math.cos(angle)), scale(v, value.radius * Math.sin(angle))))
}

export function includesAngle(value: Circle, angle: number) {
  if (!value.sweep) return true
  const [from, to] = value.sweep
  return ((angle - from + EPS) % TAU + TAU) % TAU <= to - from + 2 * EPS
}

export function intersectLines(first: Line, second: Line): Vec[] {
  const u = sub(first.b, first.a)
  const v = sub(second.b, second.a)
  const n = cross(u, v)
  const square = dot(n, n)
  if (square <= EPS * EPS * dot(u, u) * dot(v, v)) return []
  const gap = sub(second.a, first.a)
  if (Math.abs(dot(gap, n)) > EPS * Math.sqrt(square) * Math.max(1, length(gap))) return []
  const t = dot(cross(gap, v), n) / square
  const s = dot(cross(gap, u), n) / square
  return includesParameter(first, t) && includesParameter(second, s) ? [lerp(first.a, first.b, t)] : []
}

export function intersectLinePlane(value: Line, surface: Plane): Vec[] {
  const d = sub(value.b, value.a)
  const divisor = dot(d, surface.normal)
  if (nearZero(divisor, length(d))) return []
  const t = dot(sub(surface.origin, value.a), surface.normal) / divisor
  return includesParameter(value, t) ? [lerp(value.a, value.b, t)] : []
}

export function intersectPlanes(first: Plane, second: Plane) {
  const d = cross(first.normal, second.normal)
  const denominator = dot(d, d)
  if (denominator <= EPS * EPS) throw new Error('Hai mặt phẳng song song hoặc trùng nhau.')
  const a = dot(first.origin, first.normal)
  const b = dot(second.origin, second.normal)
  const p = scale(cross(sub(scale(second.normal, a), scale(first.normal, b)), d), 1 / denominator)
  return line(p, add(p, unit(d)))
}

export function quadratic(a: number, b: number, c: number) {
  const factor = Math.max(Math.abs(a), Math.abs(b), Math.abs(c))
  if (!factor) return []
  a /= factor
  b /= factor
  c /= factor
  if (Math.abs(a) <= EPS) return Math.abs(b) <= EPS ? [] : [-c / b]
  const disc = b * b - 4 * a * c
  const tolerance = EPS * Math.max(b * b, Math.abs(4 * a * c))
  if (disc < -tolerance) return []
  if (Math.abs(disc) <= tolerance) return [-b / (2 * a)]
  const q = -(b + (b < 0 ? -1 : 1) * Math.sqrt(disc)) / 2
  return [q / a, c / q].sort((x, y) => x - y)
}

type Roots = Array<Vec | undefined>
const defined = (point: Vec | undefined): point is Vec => point !== undefined

function lineRoots(value: Line, roots: number[], repeated = false): Roots {
  return (repeated && roots.length === 1 ? [roots[0], roots[0]] : roots)
    .map((t) => includesParameter(value, t) ? lerp(value.a, value.b, t) : undefined)
}

function lineSphereRoots(value: Line, surface: Sphere | Circle) {
  const d = sub(value.b, value.a)
  const span = length(d)
  const direction = scale(d, 1 / span)
  const delta = sub(surface.center, value.a)
  const along = dot(delta, direction)
  const offset = length(sub(delta, scale(direction, along)))
  const gap = surface.radius - offset
  const tolerance = EPS * Math.max(1, surface.radius, offset)
  if (gap < -tolerance) return []
  const reach = Math.abs(gap) <= tolerance ? 0 : Math.sqrt(gap * (surface.radius + offset))
  return lineRoots(value, [(along - reach) / span, (along + reach) / span])
}

function lineCircleRoots(value: Line, surface: Circle): Roots {
  const d = sub(value.b, value.a)
  const offPlane = dot(sub(value.a, surface.center), surface.normal)
  const candidates = nearZero(dot(d, surface.normal), length(d))
    ? nearZero(offPlane) ? lineSphereRoots(value, surface) : []
    : intersectLinePlane(value, plane(surface.center, surface.normal)).filter((p) => nearZero(distance(p, surface.center) - surface.radius, surface.radius))
  return candidates.map((p) => p && includesAngle(surface, circleAngle(surface, p)) ? p : undefined)
}

export function angleCircleRoots(fixed: Vec, vertex: Vec, center: Vec, degrees: number, radius: number, side: number): Roots {
  const direction = rotate2(unit(sub(fixed, vertex)), (side < 0 ? -1 : 1) * rad(degrees))
  const ray = line(vertex, add(vertex, direction), 'ray')
  // Giữ nguyên chỉ số nghiệm để điểm không tự nhảy sang giao điểm còn lại khi kéo.
  return lineCircleRoots(ray, circle(center, radius)).map((hit) => hit && distance(vertex, hit) > EPS ? hit : undefined)
}

function circleRoots(first: Circle, second: Circle): Roots {
  if (length(cross(first.normal, second.normal)) > EPS) {
    return lineCircleRoots(intersectPlanes(plane(first.center, first.normal), plane(second.center, second.normal)), first)
      .map((p) => p && nearZero(distance(p, second.center) - second.radius, second.radius) && includesAngle(second, circleAngle(second, p)) ? p : undefined)
  }
  const delta = sub(second.center, first.center)
  const separation = length(delta)
  if (nearZero(separation) || !nearZero(dot(delta, first.normal))) return []
  if (separation > first.radius + second.radius + EPS || separation < Math.abs(first.radius - second.radius) - EPS) return []
  const u = unit(delta)
  const along = (first.radius ** 2 - second.radius ** 2 + separation ** 2) / (2 * separation)
  const midpoint = add(first.center, scale(u, along))
  const height = Math.sqrt(Math.max(0, first.radius ** 2 - along ** 2))
  const offset = scale(cross(first.normal, u), height)
  return (nearZero(height, first.radius) ? [midpoint, midpoint] : [add(midpoint, offset), sub(midpoint, offset)])
    .map((p) => includesAngle(first, circleAngle(first, p)) && includesAngle(second, circleAngle(second, p)) ? p : undefined)
}

export const lineCircle = (value: Line, surface: Circle) => lineCircleRoots(value, surface).filter(defined)
  .filter((point, i, all) => !i || distance(point, all[i - 1]) > EPS)
export const intersectCircles = (a: Circle, b: Circle) => circleRoots(a, b).filter(defined)
  .filter((point, i, all) => !i || distance(point, all[i - 1]) > EPS)

export function intersectionRoots(a: Value, b: Value): Roots {
  if (a.kind === 'line' && b.kind === 'line') return intersectLines(a, b)
  if (a.kind === 'line' && b.kind === 'plane') return intersectLinePlane(a, b)
  if (a.kind === 'line' && b.kind === 'circle') return lineCircleRoots(a, b)
  if (a.kind === 'line' && b.kind === 'sphere') return lineSphereRoots(a, b)
  if (b.kind === 'line' && (a.kind === 'plane' || a.kind === 'circle' || a.kind === 'sphere')) return intersectionRoots(b, a)
  if (a.kind === 'circle' && b.kind === 'circle') return circleRoots(a, b)
  if (a.kind === 'line' && b.kind === 'curve' && b.quadratic) {
    const [a2, ab, b2, ax, by, constant] = b.quadratic
    const [x, y] = a.a
    const [u, v] = sub(a.b, a.a)
    const leading = a2 * u * u + ab * u * v + b2 * v * v
    return lineRoots(a, quadratic(leading,
      2 * a2 * x * u + ab * (x * v + y * u) + 2 * b2 * y * v + ax * u + by * v,
      a2 * x * x + ab * x * y + b2 * y * y + ax * x + by * y + constant), Math.abs(leading) > EPS)
  }
  if (a.kind === 'curve' && b.kind === 'line') return intersectionRoots(b, a)
  throw new Error('Chọn hai đối tượng có kiểu giao được hỗ trợ.')
}

export const intersections = (a: Value, b: Value) => intersectionRoots(a, b).filter(defined)
  .filter((point, i, all) => !i || distance(point, all[i - 1]) > EPS)

export function closestOnLines(first: Line, second: Line): [Vec, Vec] {
  const u = unit(sub(first.b, first.a))
  const v = unit(sub(second.b, second.a))
  const w = sub(first.a, second.a)
  const d = dot(u, v)
  const den = dot(cross(u, v), cross(u, v))
  if (den <= EPS * EPS) return [first.a, project(first.a, second)]
  const t = (d * dot(v, w) - dot(u, w)) / den
  const s = (dot(v, w) - d * dot(u, w)) / den
  return [add(first.a, scale(u, t)), add(second.a, scale(v, s))]
}

export function circumcircle(a: Vec, b: Vec, c: Vec) {
  const u = sub(b, a)
  const v = sub(c, a)
  const n = cross(u, v)
  const denominator = 2 * dot(n, n)
  if (length(n) <= EPS * length(u) * length(v)) throw new Error('Ba điểm phải phân biệt và không thẳng hàng.')
  const offset = scale(add(scale(cross(v, n), dot(u, u)), scale(cross(n, u), dot(v, v))), 1 / denominator)
  return circle(add(a, offset), length(offset), Math.abs(n[0]) + Math.abs(n[1]) < EPS ? [0, 0, 1] : n)
}

export function polygonArea(points: Vec[]) {
  const origin = points[0]
  return length(points.reduce((sum, p, i) => add(sum, cross(sub(p, origin), sub(points[(i + 1) % points.length], origin))), [0, 0, 0] as Vec)) / 2
}

export function section(points: Vec[], faces: number[][], surface: Plane) {
  const hits: Vec[] = []
  const append = (point: Vec) => { if (!hits.some((p) => distance(p, point) <= EPS)) hits.push(point) }
  for (const face of faces) for (let i = 0; i < face.length; i++) {
    const a = points[face[i]]
    const b = points[face[(i + 1) % face.length]]
    if (nearZero(dot(sub(a, surface.origin), surface.normal))) append(a)
    intersectLinePlane(line(a, b, 'segment'), surface).forEach(append)
  }
  if (hits.length < 3) throw new Error('Mặt phẳng chưa tạo thành thiết diện có diện tích.')
  const [u, v] = basis(surface.normal)
  const o = center(hits)
  const bearing = (p: Vec) => Math.atan2(dot(sub(p, o), v), dot(sub(p, o), u))
  return hits.sort((a, b) => bearing(a) - bearing(b))
}

export function onLine(p: Vec, value: Line) {
  const t = parameter(p, value)
  return value.extent === 'line' ? t : clamp(t, 0, value.extent === 'ray' ? Infinity : 1)
}
