import type { Solid, Value } from './model.ts'
import { polygonArea, positive } from './geometry.ts'
import { EPS, TAU, Z, add, center, cross, distance, dot, scale, sub, unit, type Vec } from './vector.ts'

export function regularPoints(origin: Vec, radius: number, count: number, z = 0): Vec[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = i * TAU / count - Math.PI / 2
    return add(origin, [radius * Math.cos(angle), radius * Math.sin(angle), z])
  })
}

export function box(at: Vec, width: number, depth: number, height: number): Solid {
  positive(width); positive(depth); positive(height)
  const points: Vec[] = [[0, 0, 0], [width, 0, 0], [width, depth, 0], [0, depth, 0]]
  return solidFromBase(points.map((point) => add(at, point)), height, 1)
}

export function solidFromBase(base: Vec[], height: number, topFactor: number): Solid {
  positive(height)
  const area = positive(polygonArea(base))
  const o = center(base)
  const top = topFactor === 0 ? [add(o, [0, 0, height])]
    : base.map((p) => add(add(o, scale([p[0] - o[0], p[1] - o[1], p[2] - o[2]], topFactor)), scale(Z, height)))
  return assembleSolid(base, top, area * height * (1 + topFactor + topFactor ** 2) / 3)
}

function assembleSolid(base: Vec[], top: Vec[], volume: number): Solid {
  const count = base.length
  const points = [...base, ...top]
  const faces = [base.map((_, i) => count - 1 - i)]
  base.forEach((_, i) => {
    const next = (i + 1) % count
    faces.push(top.length === 1 ? [i, next, count] : [i, next, next + count, i + count])
  })
  if (top.length > 1) faces.push(top.map((_, i) => count + i))
  return { kind: 'solid', points, faces, volume,
    surface: faces.reduce((sum, face) => sum + polygonArea(face.map((i) => points[i])), 0) }
}

export function solidOnPolygon(points: Vec[], through: Vec, apex: boolean) {
  const [a, b, c] = points
  const normal = unit(cross(sub(b, a), sub(c, a)))
  const height = dot(normal, apex ? sub(through, a) : through)
  if (Math.abs(height) <= EPS) throw new Error('Chiều cao của khối phải khác 0.')
  if (points.some((p) => Math.abs(dot(sub(p, a), normal)) > EPS)) throw new Error('Các điểm đáy phải đồng phẳng.')
  if (points.some((p, i) => {
    const edge = sub(points[(i + 1) % points.length], p)
    return distance(points[(i + 1) % points.length], p) <= EPS
      || points.some((q) => dot(cross(edge, sub(q, p)), normal) < -EPS)
  })) throw new Error('Chọn đa giác lồi có các đỉnh theo thứ tự quanh đáy.')
  const base = height > 0 ? points : points.slice().reverse()
  return assembleSolid(base, apex ? [through] : base.map((p) => add(p, through)),
    polygonArea(base) * Math.abs(height) / (apex ? 3 : 1))
}

export function roundSolid(at: Vec, bottom: number, height: number, top: number): Solid {
  positive(bottom); positive(height)
  if (top < 0) throw new Error('Bán kính mặt trên phải không âm.')
  return { ...solidFromBase(regularPoints(at, bottom, 32), height, top / bottom), smooth: true,
    volume: Math.PI * height * (bottom ** 2 + bottom * top + top ** 2) / 3,
    surface: Math.PI * (bottom + top) * Math.hypot(height, bottom - top) + Math.PI * (bottom ** 2 + top ** 2) }
}

export function boxNet(width: number, depth: number, height: number, fold: number): Value {
  const t = fold * Math.PI / 2
  const c = Math.cos(t)
  const s = Math.sin(t)
  const e: Vec = [-height * c, 0, height * s]
  const w: Vec = [height * c, 0, height * s]
  const n: Vec = [0, -height * c, height * s]
  const q: Vec = [0, height * c, height * s]
  const A: Vec = [0, 0, 0], B: Vec = [width, 0, 0], C: Vec = [width, depth, 0], D: Vec = [0, depth, 0]
  const a = add(A, n), b = add(B, n)
  const lid: Vec = [0, -depth * Math.cos(2 * t), depth * Math.sin(2 * t)]
  return { kind: 'group', items: [[A, B, C, D], [A, B, b, a], [D, C, add(C, q), add(D, q)],
    [A, D, add(D, e), add(A, e)], [B, C, add(C, w), add(B, w)], [a, b, add(b, lid), add(a, lid)]]
    .map((points) => ({ kind: 'polygon', points, closed: true })) }
}

export function cylinderNet(radius: number, height: number, fold: number): Value {
  const count = 64
  const vertex = (i: number, z: number): Vec => {
    const u = (i / count - 0.5) * TAU
    if (fold < 1e-6) return [u * radius, 0, z]
    const r = radius / fold
    return [r * Math.sin(u * fold), r * (1 - Math.cos(u * fold)), z]
  }
  const base = Array.from({ length: count + 1 }, (_, i) => vertex(i, 0))
  const top = Array.from({ length: count + 1 }, (_, i) => vertex(i, height))
  const angle = fold * Math.PI / 2
  const caps = [-1, 1].map((side): Value => {
    const heightOffset = side < 0 ? 0 : height
    return { kind: 'polygon', closed: true, points: Array.from({ length: count }, (_, i) => {
      const a = i * TAU / count
      const span = radius * (1 + Math.sin(a))
      return [radius * Math.cos(a), span * Math.sin(angle), heightOffset + side * span * Math.cos(angle)] as Vec
    }) }
  })
  return { kind: 'group', items: [{ kind: 'polygon', closed: true, points: [...base, ...top.reverse()] }, ...caps] }
}

export function meshEdges(solid: Solid) {
  const edges = new Map<string, { a: number; b: number; faces: number[] }>()
  solid.faces.forEach((face, i) => face.forEach((from, j) => {
    const to = face[(j + 1) % face.length]
    const [a, b] = from < to ? [from, to] : [to, from]
    const key = `${a}:${b}`
    const edge = edges.get(key)
    if (edge) edge.faces.push(i)
    else if (distance(solid.points[a], solid.points[b]) > 0) edges.set(key, { a, b, faces: [i] })
  }))
  return [...edges.values()]
}
