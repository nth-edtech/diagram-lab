import { endpoints } from './boundary.ts'
import { polygonVertexIds } from './polygonEdit.ts'
import type { DocumentV2, Result } from './model.ts'
import { camera, type Pixel } from './scene.ts'
import { markAngle, polygonCorner } from './tools/common.ts'
import { EPS, TAU, clamp, cross, distance, sub, type Vec } from './vector.ts'

export type AnglePick =
  | { polygon: string; index: number }
  | { refs: [string, string, string] }

export type HoverAngle = { pick: AnglePick; vertexId?: string; vertex: Pixel; rays: [Pixel, Pixel]; arc: Pixel[]; text: string }
type Arm = { id: string; at: Vec; direction: number }

export function hoverAngles(document: DocumentV2, results: Map<string, Result>) {
  if (document.mode !== 'plane') return []
  const { project } = camera(document.view, document.mode)
  const screen = (p: Vec): Pixel => {
    const [x, y] = project(p)
    return [x, y]
  }
  const angles: HoverAngle[] = []
  const polygonAngles = new Set<string>()
  const vertices = new Map<string, { at: Vec; arms: Arm[] }>()
  const visible = new Map(document.objects.filter((object) => !object.hidden).map((object) => [object.id, object]))

  function add(pick: AnglePick, vertexId: string | undefined, [a, o, b]: [Vec, Vec, Vec], reflex = false, primary = true) {
    const u = sub(a, o), v = sub(b, o)
    const first = distance(a, o), second = distance(b, o)
    const radius = Math.min((primary ? 34 : 44) / document.view.zoom, first / 3, second / 3)
    if (Math.abs(cross(u, v)[2]) <= EPS * first * second) return
    const mark = markAngle(a, o, b, false, 1, true, radius, reflex)
    angles.push({ pick, vertexId, vertex: screen(o), rays: [screen(a), screen(b)], arc: mark.paths[0].map(screen), text: mark.text! })
  }

  function arm(id: string | undefined, other: string | undefined, at: Vec, toward: Vec) {
    if (!id || !other || !visible.has(id) || !visible.has(other) || distance(at, toward) <= EPS) return
    const vertex = vertices.get(id) ?? { at, arms: [] }
    const bearing = Math.atan2(toward[1] - at[1], toward[0] - at[0])
    if (vertex.arms.some((arm) => Math.abs(Math.sin((arm.direction - bearing) / 2)) < EPS)) return
    vertex.arms.push({ id: other, at: toward, direction: bearing })
    vertices.set(id, vertex)
  }

  for (const object of visible.values()) {
    const result = results.get(object.id)
    if (!result || 'error' in result) continue
    const { value } = result
    if (value.kind === 'polygon' && value.closed) {
      const ids = polygonVertexIds(document, results, object, value)
      const count = value.points.length
      const hidden = new Set(document.objects.filter((entry) => entry.hidden && entry.op === 'part'
        && entry.refs[0] === object.id && entry.values[0] === 1).map((entry) => entry.values[1]))
      value.points.forEach((_, index) => {
        const prev = (index + count - 1) % count, next = (index + 1) % count
        const { arms, reflex } = polygonCorner(value, index)
        if (!hidden.has(prev)) arm(ids[index], ids[prev], arms[1], arms[0])
        if (!hidden.has(index)) arm(ids[index], ids[next], arms[1], arms[2])
        if (!hidden.has(prev) && !hidden.has(index)) {
          add({ polygon: object.id, index }, ids[index], arms, reflex)
          if (ids[index] && !reflex) polygonAngles.add(`${ids[index]}:${raySignature(arms, false)}`)
        }
      })
    } else if (value.kind === 'line') {
      const ends = endpoints(object)
      if (!ends) continue
      const [a, b] = ends
      arm(a, b, value.a, value.b)
      if (value.extent === 'segment') arm(b, a, value.b, value.a)
    }
  }

  for (const [id, { at, arms }] of vertices) {
    if (arms.length < 2) continue
    arms.sort((a, b) => a.direction - b.direction)
    for (let i = 0; i < arms.length; i++) for (let j = i + 1; j < arms.length; j++) {
      const a = arms[i], b = arms[j], gap = b.direction - a.direction
      const adjacent = (j === i + 1 && gap < Math.PI - EPS) || (i === 0 && j === arms.length - 1 && TAU - gap < Math.PI - EPS)
      const pair: [Vec, Vec, Vec] = [a.at, at, b.at]
      if ((adjacent || arms.length <= 16) && !polygonAngles.has(`${id}:${raySignature(pair, false)}`)) {
        add({ refs: [a.id, id, b.id] }, id, pair, false, adjacent)
      }
    }
  }
  return angles
}

export function angleNear(angles: HoverAngle[], point: Pixel, tolerance: number) {
  let closest: HoverAngle | undefined
  let best = tolerance
  for (const candidate of angles) {
    if (Math.hypot(point[0] - candidate.vertex[0], point[1] - candidate.vertex[1]) > 44 + tolerance) continue
    for (let i = 1; i < candidate.arc.length; i++) {
      const [x, y] = candidate.arc[i - 1]
      const dx = candidate.arc[i][0] - x, dy = candidate.arc[i][1] - y
      const t = clamp(((point[0] - x) * dx + (point[1] - y) * dy) / (dx * dx + dy * dy), 0, 1)
      const gap = Math.hypot(point[0] - x - t * dx, point[1] - y - t * dy)
      if (gap < best) { closest = candidate; best = gap }
    }
  }
  return closest
}

export function angleNearVertex(angles: HoverAngle[], point: Pixel, tolerance: number) {
  let closest: HoverAngle | undefined
  let best = tolerance
  for (const candidate of angles) {
    const gap = Math.hypot(point[0] - candidate.vertex[0], point[1] - candidate.vertex[1])
    if (gap < best) { closest = candidate; best = gap }
  }
  return closest
}

export function raySignature([a, vertex, b]: [Vec, Vec, Vec], reflex: boolean) {
  const rays = [a, b].map((end) => {
    const x = end[0] - vertex[0], y = end[1] - vertex[1], length = Math.hypot(x, y)
    return [Math.round(1e5 * x / length), Math.round(1e5 * y / length)].join(',')
  })
  return [reflex, ...rays.sort()].join(':')
}
