import { circlePoint, intersectLines } from './geometry.ts'
import { edgeKey, endpoints } from './boundary.ts'
import { decorations } from './decorations.ts'
import { unitInCm, type Construction, type DocumentV2, type Line, type Polygon, type Result, type Solid, type Style, type Value } from './model.ts'
import { polygonVertexIds } from './polygonEdit.ts'
import { meshEdges } from './solids.ts'
import { format, polygonCorner, valueAnchor } from './tools/common.ts'
import { EPS, TAU, add, basis, cross, distance, dot, lerp, rad, scale, sub, type Vec } from './vector.ts'

export const width = 900
export const height = 580
export type Pixel = readonly [number, number]
type ScreenPoint = readonly [number, number, number]
export type CameraFrame = Pick<DocumentV2['view'], 'azimuth' | 'elevation'> & { horizontal: Vec; vertical: Vec }
export type Primitive =
  | { kind: 'path'; id: string; points: Pixel[]; closed?: boolean; interior?: boolean; outline?: boolean; style: Style }
  | { kind: 'dot'; id: string; at: Pixel; style: Style }
  | { kind: 'text'; id: string; at: Pixel; text: string; style: Style }

export function camera(view: DocumentV2['view'], mode: DocumentV2['mode'], frame?: CameraFrame) {
  const az = rad(view.azimuth), el = rad(view.elevation)
  const live = mode === 'space' && frame?.azimuth === view.azimuth && frame.elevation === view.elevation ? frame : undefined
  const horizontal: Vec = mode === 'plane' ? [1, 0, 0] : live?.horizontal ?? [Math.cos(az), Math.sin(az), 0]
  const vertical: Vec = mode === 'plane' ? [0, 1, 0] : live?.vertical ?? [-Math.sin(az) * Math.sin(el), Math.cos(az) * Math.sin(el), Math.cos(el)]
  const normal = cross(horizontal, vertical)
  return {
    normal,
    project(value: Vec): ScreenPoint {
      const delta = sub(value, view.center)
      return [width / 2 + dot(horizontal, delta) * view.zoom, height / 2 - dot(vertical, delta) * view.zoom, dot(normal, delta)]
    },
    unproject([x, y]: Pixel, anchor = view.center): Vec {
      const delta = sub(anchor, view.center)
      return add(view.center, add(add(scale(horizontal, (x - width / 2) / view.zoom),
        scale(vertical, (height / 2 - y) / view.zoom)), scale(normal, dot(normal, delta))))
    },
  }
}

function pointInTriangle(p: ScreenPoint, [a, b, c]: [ScreenPoint, ScreenPoint, ScreenPoint]) {
  const [x, y] = p
  const den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
  if (Math.abs(den) < EPS) return false
  const u = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / den
  const v = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / den
  const w = 1 - u - v
  return u >= -EPS && v >= -EPS && w >= -EPS && u * a[2] + v * b[2] + w * c[2] > p[2] + 1e-7
}

function edgeCut(a: ScreenPoint, b: ScreenPoint, p: ScreenPoint, q: ScreenPoint) {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = q[0] - p[0], sy = q[1] - p[1]
  const den = rx * sy - ry * sx
  if (Math.abs(den) < EPS) return 0
  const x = p[0] - a[0], y = p[1] - a[1]
  const u = (x * ry - y * rx) / den
  return u >= -EPS && u <= 1 + EPS ? (x * sy - y * sx) / den : 0
}

export function solidEdges(solid: Solid, project: (p: Vec) => ScreenPoint, normal?: Vec) {
  const projected = solid.points.map(project)
  return meshEdges(solid).flatMap(({ a, b, faces }) => {
    const first = projected[a], second = projected[b]
    if (solid.smooth && normal && faces.length === 2 && a < solid.points.length - 1) {
      const [f, g] = faces.map((id) => solid.faces[id])
      if (f.length === 4 && g.length === 4 && faces.every((id) => id > 0 && id < solid.faces.length - 1)) {
        const facing = (face: number[]) => dot(cross(sub(solid.points[face[1]], solid.points[face[0]]), sub(solid.points[face[2]], solid.points[face[0]])), normal)
        if (Math.sign(facing(f)) === Math.sign(facing(g))) return []
      }
    }
    const occluders = solid.faces.filter((_, i) => !faces.includes(i)).map((face) => face.map((i) => projected[i]))
    const stops = [0, ...occluders.flatMap((face) => face.map((p, i) => edgeCut(first, second, p, face[(i + 1) % face.length])))
      .filter((t) => t > EPS && t < 1 - EPS).sort((a, b) => a - b), 1]
    const at = (t: number) => lerp(first as Vec, second as Vec, t)
    return stops.slice(1).flatMap((t, i) => {
      const start = stops[i]
      if (t - start < EPS) return []
      const middle = at((t + start) / 2)
      const hidden = occluders.some((f) => f.slice(2).some((p, j) => pointInTriangle(middle, [f[0], f[j + 1], p])))
      return [{ points: [at(start), at(t)], hidden }]
    })
  })
}

function clipped(a: ScreenPoint, b: ScreenPoint, extent: 'line' | 'ray' | 'segment' | 'vector'): Pixel[] {
  let min = extent === 'line' ? -Infinity : 0
  let max = extent === 'segment' || extent === 'vector' ? 1 : Infinity
  for (const [axis, size] of [[0, width], [1, height]] as const) {
    const d = b[axis] - a[axis]
    if (Math.abs(d) < EPS) {
      if (a[axis] < 0 || a[axis] > size) return []
    } else {
      const at0 = -a[axis] / d, at1 = (size - a[axis]) / d
      min = Math.max(min, Math.min(at0, at1))
      max = Math.min(max, Math.max(at0, at1))
    }
  }
  if (min > max || !Number.isFinite(min) || !Number.isFinite(max)) return []
  return [min, max].map((t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
}

const pixel = ([x, y]: ScreenPoint): Pixel => [x, y]

function bisectorWithinPolygon(ray: Line, polygon: Polygon): Line | undefined {
  let nearest: Vec | undefined, best = Infinity
  for (const [index, a] of polygon.points.entries()) {
    const b = polygon.points[(index + 1) % polygon.points.length]
    if (distance(a, b) <= EPS) continue
    const [hit] = intersectLines(ray, { kind: 'line', a, b, extent: 'segment' })
    if (!hit) continue
    const gap = distance(ray.a, hit)
    if (gap > EPS && gap < best) { nearest = hit; best = gap }
  }
  if (nearest) return { ...ray, b: nearest, extent: 'segment' }
}

function bisectorCornerRefs(object: Construction, byId: Map<string, Construction>) {
  if (object.op === 'bisector') return object.refs
  if (object.op !== 'bisectorRays' || object.values[0] !== 0) return
  const first = byId.get(object.refs[0]), second = byId.get(object.refs[1])
  const a = first && endpoints(first), b = second && endpoints(second)
  const vertex = a?.find((id) => b?.includes(id))
  if (vertex && a && b) return [a.find((id) => id !== vertex), vertex, b.find((id) => id !== vertex)]
}

export function sceneAxes(document: DocumentV2, frame?: CameraFrame): Primitive[] {
  if (!document.view.axes) return []
  const projection = camera(document.view, document.mode, frame)
  const [x, y] = projection.project([0, 0, 0])
  const lineStyle = { color: '#8090a4', width: 1 }
  const textStyle = { color: '#526a83' }
  const axis = (points: Pixel[]): Primitive => ({ kind: 'path', id: '__axis', points, style: lineStyle })
  const label = (at: Pixel, text: string): Primitive => ({ kind: 'text', id: '__axis', at, text, style: textStyle })
  if (document.mode === 'space') return ([[1, 0, 0, 'x'], [0, 1, 0, 'y'], [0, 0, 1, 'z']] as const).flatMap(([a, b, c, name]) => {
    const end = pixel(projection.project([a * 7, b * 7, c * 7]))
    return distance([x, y, 0], [end[0], end[1], 0]) <= EPS ? [] : [axis([[x, y], end]), label([end[0] + 5, end[1] - 5], name)]
  })
  const horiz = y >= 0 && y <= height
  const vert = x >= 0 && x <= width
  const paths = [
    ...(horiz ? [axis([[0, y], [width, y]]), label([width - 16, Math.max(14, y - 7)], 'x')] : []),
    ...(vert ? [axis([[x, 0], [x, height]]), label([Math.min(width - 12, x + 7), 16], 'y')] : []),
  ]
  const step = 10 ** Math.ceil(Math.log10(35 / document.view.zoom))
  const pixels = step * document.view.zoom
  if (horiz && vert) paths.push(label([Math.max(5, x - 14), Math.min(height - 6, y + 16)], 'O'))
  if (horiz) for (let i = Math.ceil((8 - x) / pixels); x + i * pixels < width - 20; i++) if (i) {
    const u = x + i * pixels
    paths.push(axis([[u, y - 3], [u, y + 3]]), label([u - 5, Math.min(height - 6, y + 17)], format(i * step)))
  }
  if (vert) for (let i = Math.ceil((y - height + 6) / pixels); y - i * pixels > 19; i++) if (i) {
    const v = y - i * pixels
    paths.push(axis([[x - 3, v], [x + 3, v]]), label([Math.max(5, x - 27), v + 4], format(i * step)))
  }
  return paths
}

export function makeScene(document: DocumentV2, results: Map<string, Result>, frame?: CameraFrame): Primitive[] {
  const { project, normal } = camera(document.view, document.mode, frame)
  const primitives: Primitive[] = []
  const occupied: Pixel[] = []
  const hiddenSides = new Map<string, Set<number>>()
  for (const entry of document.objects) if (entry.hidden && entry.op === 'part' && entry.values[0] === 1) {
    const sides = hiddenSides.get(entry.refs[0]) ?? new Set<number>()
    sides.add(entry.values[1]); hiddenSides.set(entry.refs[0], sides)
  }
  const segmentEdges = new Set<string>()
  for (const item of document.objects) {
    const ends = endpoints(item), resolved = results.get(item.id)
    if (ends && resolved && 'value' in resolved && resolved.value.kind === 'line' && resolved.value.extent === 'segment') {
      segmentEdges.add(edgeKey(...ends))
    }
  }
  const polygonsWithSegments = new Map<string, Set<number>>()
  for (const item of document.objects) if (item.op === 'polygon') {
    const shared = item.refs.flatMap((id, i) => segmentEdges.has(edgeKey(id, item.refs[(i + 1) % item.refs.length])) ? [i] : [])
    if (shared.length) polygonsWithSegments.set(item.id, new Set(shared))
  }
  function paint(value: Value, id: string, style: Style, name = '') {
    const path = (points: Pixel[], closed = false, paintStyle = style, interior = false, outline = true) => {
      if (points.length >= 2 && points.every((p) => p.every(Number.isFinite))) primitives.push({ kind: 'path', id, points, closed, interior, outline, style: paintStyle })
    }
    const text = (at: Pixel, content: string) => {
      if (!content || !at.every(Number.isFinite)) return
      const [x, y] = at
      let pos: Pixel = [x + 8, y - 9]
      if (pos[1] < 13) pos = [x + 8, y + 19]
      if (pos[0] + Math.min(380, content.split('\n')[0].length * 7) > width - 6) pos = [Math.max(6, x - Math.min(380, content.split('\n')[0].length * 7) - 8), pos[1]]
      for (const level of [0, -14, 14, -28, 28]) {
        const y = pos[1] + level
        if (y >= 13 && y <= height - 5 && !occupied.some(([x, yy]) => Math.abs(x - pos[0]) < 34 && Math.abs(yy - y) < 12)) { pos = [pos[0], y]; break }
      }
      occupied.push(pos)
      primitives.push({ kind: 'text', id, at: pos, text: content.replaceAll('\u0001', document.unit), style })
    }
    switch (value.kind) {
      case 'point': {
        const at = pixel(project(value.at))
        primitives.push({ kind: 'dot', id, at, style })
        if (style.showLabel !== false) text(at, name)
        break
      }
      case 'line': {
        const points = clipped(project(value.a), project(value.b), value.extent)
        path(points)
        if (value.extent === 'vector' && points.length === 2) {
          const [a, b] = points
          const theta = Math.atan2(b[1] - a[1], b[0] - a[0])
          const tip = [b, ...[-0.48, 0.48].map((t): Pixel => [b[0] - 13 * Math.cos(theta + t), b[1] - 13 * Math.sin(theta + t)])]
          path(tip, true, { ...style, fill: style.color ?? '#304757' })
        }
        if (style.showLabel && points.length) text(points[0], name)
        break
      }
      case 'polygon': {
        const points = value.points.map((p) => pixel(project(p)))
        const hidden = hiddenSides.get(id)
        const shared = polygonsWithSegments.get(id)
        path(points, value.closed, style, value.closed, !hidden?.size && !shared?.size)
        if (hidden?.size || shared?.size) points.forEach((at, index) => {
          if (!hidden?.has(index) && !shared?.has(index)) path([at, points[(index + 1) % points.length]])
        })
        break
      }
      case 'circle': {
        const [from, to] = value.sweep ?? [0, TAU]
        const samples = Array.from({ length: 121 }, (_, i) => pixel(project(circlePoint(value, from + (to - from) * i / 120))))
        if (value.sector) samples.push(pixel(project(value.center)))
        path(samples, value.sector || !value.sweep)
        break
      }
      case 'solid': {
        for (const edge of solidEdges(value, project, normal).sort((a, b) => Number(b.hidden) - Number(a.hidden))) {
          path(edge.points.map((p): Pixel => [p[0], p[1]]), false, { ...style, dash: edge.hidden || style.dash })
        }
        break
      }
      case 'sphere': {
        const [u, v] = basis(normal)
        const r = value.radius
        const outline = Array.from({ length: 121 }, (_, i) => {
          const t = i * TAU / 120
          return pixel(project(add(value.center, add(scale(u, r * Math.cos(t)), scale(v, r * Math.sin(t))))))
        })
        path(outline, true)
        const equator = Array.from({ length: 81 }, (_, i) => add(value.center, [r * Math.cos(i * TAU / 80), r * Math.sin(i * TAU / 80), 0]))
        equator.slice(1).forEach((p, i) => path([pixel(project(equator[i])), pixel(project(p))], false,
          { ...style, dash: dot(sub(lerp(equator[i], p, 0.5), value.center), normal) < 0 }))
        break
      }
      case 'plane': {
        const [u, v] = basis(value.normal)
        const corners: Pixel[] = [[-4, -3], [4, -3], [4, 3], [-4, 3]].map(([x, y]) => pixel(project(add(value.origin, add(scale(u, x), scale(v, y))))))
        path(corners, true, { ...style, fill: style.fill || '#d7e9f1' })
        if (style.showLabel !== false) text(corners[0], name)
        break
      }
      case 'curve': {
        value.paths.forEach((line) => path(line.map((p) => pixel(project(p)))))
        if (style.showLabel !== false) {
          value.guides?.forEach(({ a, b }) => path(clipped(project(a), project(b), 'line'), false, { ...style, dash: true }))
          value.foci?.forEach((p, i) => paint({ kind: 'point', at: p }, id, style, `F${i + 1}`))
        }
        break
      }
      case 'label': {
        const quantity = value.quantity
        const measured = quantity && `${format(quantity.value / unitInCm[document.unit] ** quantity.power)} ${document.unit}${['', '', '²', '³'][quantity.power]}`
        text(pixel(project(value.at)), measured || value.text)
        break
      }
      case 'mark': value.paths.forEach((line) => path(line.map((p) => pixel(project(p))))); if (value.at && value.text) text(pixel(project(value.at)), value.text); break
      case 'group': value.items.forEach((item) => paint(item, id, style)); break
    }
    if (style.showLabel && ['polygon', 'circle', 'sphere', 'solid', 'group'].includes(value.kind)) text(pixel(project(valueAnchor(value))), name)
  }

  const hidden = new Set(document.objects.filter((object) => object.hidden).map((object) => object.id))
  const bundled = document.objects.filter((object) => object.hidden && object.hideRelated)
  const bundledIds = new Set(bundled.map((object) => object.id))
  const linked = (object: DocumentV2['objects'][number]) => {
    const result = results.get(object.id)
    if (!result || !('value' in result) || !['label', 'mark'].includes(result.value.kind)) return false
    if (object.refs.some((id) => bundledIds.has(id))) return true
    return bundled.some((other) => {
      if (object.op === 'polygonAngle' && other.op === 'part' && other.values[0] === 1 && other.refs[0] === object.refs[0]) {
        const polygon = results.get(object.refs[0])
        const count = polygon && 'value' in polygon && polygon.value.kind === 'polygon' ? polygon.value.points.length : 1
        return object.values[0] === other.values[1] || object.values[0] === (other.values[1] + 1) % count
      }
      if (!['degree', 'rightMark', 'angleMark'].includes(object.op) || !['segment', 'subsegment', 'ray'].includes(other.op)) return false
      const pair = other.op === 'subsegment' ? other.refs.slice(1) : other.refs
      return pair.includes(object.refs[1]) && (pair.includes(object.refs[0]) || pair.includes(object.refs[2]))
    })
  }
  const visible = document.objects.filter((object) => !hidden.has(object.id) && !linked(object)
    && (object.op !== 'part' || !hidden.has(object.refs[0])))
    .sort((a, b) => (a.layer ?? 0) - (b.layer ?? 0))
  const byId = new Map(document.objects.map((object) => [object.id, object]))
  const hasDetachedBisectors = visible.some((object) => object.op === 'bisector' || object.op === 'bisectorRays')
  const polygons = hasDetachedBisectors ? visible.flatMap((object) => {
    const result = results.get(object.id)
    const value = result && 'value' in result ? result.value : undefined
    return value?.kind === 'polygon' && value.closed
      ? [{ polygon: value, ids: polygonVertexIds(document, results, object, value) }] : []
  }).reverse() : []
  const marks = document.mode === 'plane' ? decorations(visible, results) : new Map<string, Value[]>()
  for (const labels of [false, true]) for (const object of visible) {
    const result = results.get(object.id)
    if (!result || 'error' in result || ['point', 'label', 'mark'].includes(result.value.kind) !== labels) continue
    let drawable: Value | undefined = result.value
    if (drawable.kind === 'line' && drawable.extent === 'ray') {
      const parent = object.op === 'polygonBisector' ? results.get(object.refs[0]) : undefined
      let polygon = parent && 'value' in parent && parent.value.kind === 'polygon' ? parent.value : undefined
      const refs = !polygon && bisectorCornerRefs(object, byId)
      if (refs) {
        const [a, vertex, b] = refs
        polygon = polygons.find(({ polygon, ids }) => {
          if (!a || !b) return false
          const i = ids.indexOf(vertex), n = ids.length
          if (i < 0) return false
          const prev = ids[(i + n - 1) % n], next = ids[(i + 1) % n]
          return ((prev === a && next === b) || (prev === b && next === a)) && !polygonCorner(polygon, i).reflex
        })?.polygon
      }
      // Chỉ cắt nét vẽ để các điểm đã dựng từ tia cũ vẫn giữ nguyên vị trí.
      if (polygon) drawable = bisectorWithinPolygon(drawable, polygon)
    }
    if (!drawable) continue
    paint(drawable, object.id, object.style ?? {}, object.name)
    const hideMarks = object.refs.some((id) => bundledIds.has(id)) || bundled.some((other) => other.op === 'part' && other.refs[0] === object.id)
    if (!hideMarks) marks.get(object.id)?.forEach((mark) => paint(mark, object.id, mark.kind === 'line'
      ? { color: object.style?.color ?? '#737b96', dash: true, width: 1 }
      : { color: object.style?.color ?? '#08756a' }))
  }
  return primitives
}

export function selectionBox(start: Pixel, end: Pixel) {
  const x = Math.min(start[0], end[0]), y = Math.min(start[1], end[1])
  return { x, y, width: Math.abs(start[0] - end[0]), height: Math.abs(start[1] - end[1]) }
}

export function objectsInBox(primitives: Primitive[], box: ReturnType<typeof selectionBox>) {
  const geometry = new Set(primitives.filter((item) => item.kind !== 'text').map((item) => item.id))
  const included = new Set<string>(), outside = new Set<string>()
  for (const item of primitives) {
    if (item.kind === 'text' && geometry.has(item.id)) continue
    const points = item.kind === 'path' ? item.points : [item.at]
    const inside = points.every(([x, y]) => x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height)
    if (inside) included.add(item.id)
    else outside.add(item.id)
  }
  return [...included].filter((id) => !outside.has(id))
}

export const pathData = (points: Pixel[], closed = false) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(3)},${y.toFixed(3)}`).join(' ') + (closed ? ' Z' : '')

function escapeXml(text: string) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;')
}

export function sceneSvg(document: DocumentV2, primitives: Primitive[], transparent: boolean) {
  const paint = primitives.map((item) => {
    const color = item.style.color ?? '#304757'
    if (item.kind === 'dot') return `<circle cx="${item.at[0]}" cy="${item.at[1]}" r="4" fill="${color}"/>`
    if (item.kind === 'text') return `<text x="${item.at[0]}" y="${item.at[1]}" fill="${color}">${item.text.split('\n').map((line, i) => `<tspan x="${item.at[0]}" dy="${i ? 17 : 0}">${escapeXml(line)}</tspan>`).join('')}</text>`
    const fill = item.closed ? item.style.fill ?? 'none' : 'none'
    return `<path d="${pathData(item.points, item.closed)}" stroke="${item.outline === false ? 'none' : color}" stroke-width="${item.style.width ?? 2}" fill="${fill}" stroke-linejoin="round" stroke-linecap="round"${item.style.dash ? ' stroke-dasharray="6 5"' : ''}/>`
  }).join('')
  const background = transparent ? '' : `<rect width="${width}" height="${height}" fill="${document.view.background}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="system-ui, sans-serif" font-size="14"><title>${escapeXml(document.title)}</title>${background}${paint}</svg>`
}

export function fitView(document: DocumentV2, results: Map<string, Result>) {
  const points: Vec[] = []
  function collect(value: Value) {
    switch (value.kind) {
      case 'point': case 'label': points.push(value.at); break
      case 'line': if (value.extent === 'line') points.push(value.a); else points.push(value.a, value.b); break
      case 'polygon': case 'solid': points.push(...value.points); break
      case 'circle': case 'sphere': {
        for (let i = 0; i < 3; i++) {
          const offset: Vec = [0, 0, 0]; offset[i] = value.radius
          points.push(add(value.center, offset), sub(value.center, offset))
        }
        break
      }
      case 'curve': points.push(...(value.foci ?? value.paths[0]?.slice(0, 40) ?? [])); break
      case 'group': value.items.forEach(collect); break
      case 'plane': points.push(value.origin); break
      case 'mark': break
    }
  }
  document.objects.forEach((o) => {
    const result = results.get(o.id)
    if (!o.hidden && result && 'value' in result) collect(result.value)
  })
  if (!points.length) return document.view
  const min: Vec = [0, 1, 2].map((i) => Math.min(...points.map((p) => p[i]))) as Vec
  const max: Vec = [0, 1, 2].map((i) => Math.max(...points.map((p) => p[i]))) as Vec
  const center = lerp(min, max, 0.5)
  const base = { ...document.view, center, zoom: 1 }
  const project = camera(base, document.mode).project
  const projected = points.map(project)
  const dx = Math.max(...projected.map((p) => Math.abs(p[0] - width / 2)), 0.1)
  const dy = Math.max(...projected.map((p) => Math.abs(p[1] - height / 2)), 0.1)
  return { ...base, zoom: Math.min(250, Math.max(1, Math.min((width - 140) / (2 * dx), (height - 110) / (2 * dy)))) }
}

export const zoomLabel = (zoom: number) => `${format(zoom / 48 * 100)}%`
