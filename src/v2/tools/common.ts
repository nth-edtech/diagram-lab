import { altitudeSegment, angleCircleRoots, closestOnLines, intersectLines, intersectionRoots, line, medianSegment, polygonArea, positive, project } from '../geometry.ts'
import { meshEdges } from '../solids.ts'
import { typed, type DocumentV2, type Label, type Mark, type Polygon, type Value } from '../model.ts'
import { EPS, TAU, add, angle, center, cross, deg, distance, dot, length, lerp, nearZero, rad, rotate2, scale, sub, unit, type Vec } from '../vector.ts'
import { field, input, lineAt, lineInput, point, pointAt, pointInput, position, type Tool } from './types.ts'

const measurements = 'Đo và ký hiệu'
const points = 'Điểm và đường'
const construction = 'Dựng hình'
const A = pointInput('Điểm A'), B = pointInput('Đỉnh hoặc điểm B'), C = pointInput('Điểm C')
const figure = input('Đối tượng', 'point', 'line', 'circle', 'polygon', 'plane', 'solid', 'sphere', 'curve', 'label', 'group')
const measurementKinds = input('Hình cần đo', 'circle', 'polygon', 'solid', 'sphere', 'line')
const nf = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 })
export const format = (value: number) => nf.format(Math.abs(value) < 1e-10 ? 0 : value)

export function valueAnchor(value: Value): Vec {
  switch (value.kind) {
    case 'point': case 'label': return value.at
    case 'line': return lerp(value.a, value.b, 0.5)
    case 'circle': case 'sphere': return value.center
    case 'plane': return value.origin
    case 'polygon': case 'solid': return center(value.points)
    case 'curve': return value.paths[0]?.[Math.floor(value.paths[0].length / 2)] ?? [0, 0, 0]
    case 'mark': return value.at ?? value.paths[0]?.[0] ?? [0, 0, 0]
    case 'group': return value.items.length ? center(value.items.map(valueAnchor)) : [0, 0, 0]
  }
}

export function equation(value: Value, dimension: DocumentV2['mode']) {
  const term = (k: number, variable: string) => `${format(k)}${variable}`
  const signed = (expression: string) => expression.replaceAll(' + -', ' − ')
  if (value.kind === 'line') {
    const [x, y, z] = value.a
    const [u, v, w] = sub(value.b, value.a)
    if (dimension === 'plane' && value.extent === 'line') {
      const n = Math.hypot(u, v)
      return signed(`${term(-v / n, 'x')} + ${term(u / n, 'y')} + ${format((v * x - u * y) / n)} = 0`)
    }
    if (value.extent === 'vector') return `(${[u, v, ...(dimension === 'space' ? [w] : [])].map(format).join('; ')})`
    if (value.extent !== 'line') return ''
    return signed(`x = ${format(x)} + ${term(u, 't')}; y = ${format(y)} + ${term(v, 't')}; z = ${format(z)} + ${term(w, 't')}`)
  }
  if (value.kind === 'plane') {
    const [a, b, c] = value.normal
    return signed(`${term(a, 'x')} + ${term(b, 'y')} + ${term(c, 'z')} + ${format(-dot(value.normal, value.origin))} = 0`)
  }
  if (value.kind === 'circle' && dimension === 'space') return ''
  if (value.kind === 'circle' || value.kind === 'sphere') {
    const vars = value.kind === 'sphere' ? ['x', 'y', 'z'] : ['x', 'y']
    const terms = vars.map((key, i) => `(${key} ${value.center[i] < 0 ? '+' : '−'} ${format(Math.abs(value.center[i]))})²`)
    return `${terms.join(' + ')} = ${format(value.radius ** 2)}`
  }
  if (value.kind === 'curve' && value.quadratic) return signed(`${value.quadratic.map((k, i) => term(k, ['x²', 'xy', 'y²', 'x', 'y', ''][i])).join(' + ')} = 0`)
  return ''
}

function label(at: Vec, text: string): Label { return { kind: 'label', at, text } }
function quantity(at: Vec, value: number, power: 1 | 2 | 3): Label { return { kind: 'label', at, text: '', quantity: { value, power } } }

function around(circle: { radius: number; sweep?: [number, number] }) {
  return circle.radius * (circle.sweep ? circle.sweep[1] - circle.sweep[0] : TAU)
}

function measure(value: Value, what: 'length' | 'area' | 'volume' | 'radius') {
  if (what === 'radius' && (value.kind === 'circle' || value.kind === 'sphere')) return value.radius
  if (what === 'length') {
    if (value.kind === 'line' && (value.extent === 'segment' || value.extent === 'vector')) return distance(value.a, value.b)
    if (value.kind === 'circle') return around(value) + (value.sector ? 2 * value.radius : 0)
    if (value.kind === 'polygon') return value.points.slice(value.closed ? 0 : 1).reduce((sum, p, i) => sum + distance(p, value.points[value.closed ? (i + 1) % value.points.length : i]), 0)
  }
  if (what === 'area') {
    if (value.kind === 'circle' && (!value.sweep || value.sector)) return around(value) * value.radius / 2
    if (value.kind === 'polygon' && value.closed) return polygonArea(value.points)
    if (value.kind === 'solid') return value.surface
    if (value.kind === 'sphere') return 4 * Math.PI * value.radius ** 2
  }
  if (what === 'volume') {
    if (value.kind === 'solid') return value.volume
    if (value.kind === 'sphere') return 4 * Math.PI * value.radius ** 3 / 3
  }
  throw new Error('Không có số đo này cho đối tượng đã chọn.')
}

function generic(id: string, name: string, inputs: Tool['inputs'], evaluate: Tool['evaluate'], options: Partial<Tool> = {}): Tool {
  return { id, label: name, inputs, evaluate, group: measurements, grades: [1, 12], mode: 'both', ...options }
}

export function markAngle(a: Vec, o: Vec, b: Vec, right: boolean, count: number, display: boolean, sizeOverride?: number, reflex = false): Mark {
  const u = unit(sub(a, o)), v = unit(sub(b, o))
  const size = reflex ? TAU - angle(u, v) : angle(u, v)
  if (right && Math.abs(dot(u, v)) > EPS) throw new Error('Hai tia chưa vuông góc.')
  const radius = sizeOverride ?? Math.min(0.75, distance(a, o) / 3, distance(b, o) / 3)
  const along = scale(u, radius), to = scale(v, radius)
  const paths: Vec[][] = []
  if (right) paths.push([add(o, along), add(add(o, along), to), add(o, to)])
  else {
    const perpendicular = sub(v, scale(u, dot(u, v)))
    if (length(perpendicular) < EPS) throw new Error('Hai tia tạo góc bẹt hoặc trùng nhau.')
    const orthogonal = scale(unit(perpendicular), reflex ? -1 : 1)
    for (let i = 0; i < count; i++) {
      const r = radius * (1 - 0.2 * i)
      paths.push(Array.from({ length: 21 }, (_, j) => {
        const t = j * size / 20
        return add(o, add(scale(u, Math.cos(t) * r), scale(orthogonal, Math.sin(t) * r)))
      }))
    }
  }
  const bisector = scale(add(u, v), reflex ? -1 : 1)
  return { kind: 'mark', paths, at: display && length(bisector) > EPS ? add(o, scale(unit(bisector), radius * 1.55)) : undefined,
    text: display ? `${format(deg(size))}°` : undefined }
}

export function polygonCorner({ closed, points }: Polygon, index: number) {
  const count = points.length
  if (!closed || index < 0 || index >= count) throw new Error('Đỉnh đã chọn không còn thuộc đa giác.')
  const a = points[(index + count - 1) % count], o = points[index], b = points[(index + 1) % count]
  const origin = points[0]
  const winding = points.reduce((sum, p, i) => sum + cross(sub(p, origin), sub(points[(i + 1) % count], origin))[2], 0)
  return { arms: [a, o, b] as [Vec, Vec, Vec], reflex: winding * cross(sub(o, a), sub(b, o))[2] < 0 }
}

export function bisectorRay([a, vertex, b]: [Vec, Vec, Vec], mode: 'inner' | 'outer' | 'reflex' = 'inner') {
  const u = unit(sub(a, vertex)), v = unit(sub(b, vertex))
  const size = angle(u, v)
  if (size < EPS || Math.PI - size < EPS) throw new Error('Hai tia cần tạo thành một góc khác 0° và 180°.')
  const direction = mode === 'outer' ? sub(u, v) : scale(add(u, v), mode === 'reflex' ? -1 : 1)
  return line(vertex, add(vertex, unit(direction)), 'ray')
}

function triangleBisectorSegment(arms: [Vec, Vec, Vec]) {
  const [a, vertex, b] = arms
  const [foot] = intersectLines(bisectorRay(arms), line(a, b, 'segment'))
  if (!foot) throw new Error('Chưa xác định được giao điểm phân giác với cạnh đối diện.')
  return line(vertex, foot, 'segment')
}

export const commonTools: Tool[] = [
  generic('intersection', 'Giao điểm', [input('Đối tượng thứ nhất', 'line', 'circle', 'plane', 'sphere', 'curve'), input('Đối tượng thứ hai', 'line', 'circle', 'plane', 'sphere', 'curve')], (p, [branch]) => {
    const hits = intersectionRoots(p[0], p[1])
    const hit = hits[branch] ?? (hits.length === 1 ? hits[0] : undefined)
    if (!hit) throw new Error('Nhánh đã chọn hiện chưa có giao điểm.')
    return point(hit)
  }, { group: points, branches: true, fields: [field('Nhánh', 0, 0, 1, 1)] }),
  generic('part', 'Thành phần của hình', [figure], (p, [kind, index]) => {
    const value = p[0]
    if (value.kind === 'line') return point(kind === 2 ? value.a : index === 0 ? value.a : value.b)
    if (value.kind === 'circle' || value.kind === 'sphere') return point(valueAnchor(value))
    if (value.kind === 'group') {
      const item = value.items[index]
      if (!item) throw new Error('Thành phần này chưa tồn tại.')
      return item
    }
    if (value.kind !== 'polygon' && value.kind !== 'solid') throw new Error('Hình không có thành phần được chọn.')
    const at = value.points[index]
    if (kind === 2) return point(center(value.points))
    if (kind === 0 && at) return point(at)
    if (kind === 1 && value.kind === 'polygon' && at) return line(at, value.points[(index + 1) % value.points.length], 'segment')
    if (kind === 1 && value.kind === 'solid') {
      const edge = meshEdges(value)[index]
      if (edge) return line(value.points[edge.a], value.points[edge.b], 'segment')
    }
    throw new Error('Thành phần này chưa tồn tại.')
  }, { hidden: true, group: construction, fields: [field('Kiểu', 0, 0, 2, 1), field('Thứ tự', 0, 0, 128, 1)] }),
  generic('angleEndpoint', 'Đầu mút giữ góc', [A, B], (p, [size, length, sign]) => {
    const a = pointAt(p, 0), o = pointAt(p, 1)
    return point(add(o, scale(rotate2(unit(sub(a, o)), (sign < 0 ? -1 : 1) * rad(size)), length)))
  }, { hidden: true, mode: 'plane', fields: [field('Góc (°)', 90, 0.001, 179.999), field('Độ dài', 1, EPS), field('Phía', 1, -1, 1, 1)] }),
  generic('angleLengthEndpoint', 'Đầu mút giữ góc và độ dài', [A, B, pointInput('Tâm giữ độ dài')], (p, [size, radius, side, branch]) => {
    const hit = angleCircleRoots(pointAt(p, 0), pointAt(p, 1), pointAt(p, 2), size, radius, side)[branch]
    if (!hit) throw new Error('Nhánh giao điểm đã khóa không còn trên tia của góc. Tia phải cắt đường tròn giữ độ dài.')
    return point(hit)
  }, { hidden: true, mode: 'plane', fields: [field('Góc (°)', 90, 0.001, 179.999), field('Độ dài', 1, EPS),
    field('Phía', 1, -1, 1, 1), field('Nhánh', 0, 0, 1, 1)] }),
  generic('note', 'Chữ tự do', [], (_, v, text) => label(position(v), text), { anchor: true, text: true }),
  generic('attachedNote', 'Ghi chú bám đối tượng', [figure], (p, _, text) => label(valueAnchor(p[0]), text), { text: true }),
  ...(['length', 'area', 'volume', 'radius'] as const).map((kind) => generic(`measure${kind}`,
    { length: 'Đo độ dài hoặc chu vi', area: 'Đo diện tích', volume: 'Đo thể tích', radius: 'Đo bán kính' }[kind], [measurementKinds],
    (p, [unknown]) => unknown ? label(valueAnchor(p[0]), '?') : quantity(valueAnchor(p[0]), measure(p[0], kind), kind === 'area' ? 2 : kind === 'volume' ? 3 : 1),
    { fields: [field('Ẩn số đo (0/1)', 0, 0, 1, 1)] })),
  generic('pointDistance', 'Khoảng cách giữa hai điểm', [A, B], (p) => quantity(lerp(pointAt(p, 0), pointAt(p, 1), 0.5), distance(pointAt(p, 0), pointAt(p, 1)), 1)),
  generic('objectDistance', 'Khoảng cách điểm, đường và mặt', [input('Đối tượng thứ nhất', 'point', 'line', 'plane'), input('Đối tượng thứ hai', 'point', 'line', 'plane')], (p) => {
    const [a, b] = p
    let value: number
    if (a.kind === 'point' && b.kind === 'point') value = distance(a.at, b.at)
    else if (a.kind === 'point' && (b.kind === 'line' || b.kind === 'plane')) value = distance(a.at, project(a.at, b))
    else if (b.kind === 'point' && (a.kind === 'line' || a.kind === 'plane')) value = distance(b.at, project(b.at, a))
    else if (a.kind === 'line' && b.kind === 'line') value = distance(...closestOnLines(a, b))
    else if (a.kind === 'plane' && b.kind === 'plane') value = nearZero(1 - Math.abs(dot(a.normal, b.normal))) ? distance(a.origin, project(a.origin, b)) : 0
    else {
      const l = a.kind === 'line' ? a : lineAt(p, 1)
      const surface = a.kind === 'plane' ? a : typed(p[1], 'plane')
      value = nearZero(dot(unit(sub(l.b, l.a)), surface.normal)) ? distance(l.a, project(l.a, surface)) : 0
    }
    return quantity(lerp(valueAnchor(a), valueAnchor(b), 0.5), value, 1)
  }),
  generic('degree', 'Đo góc qua ba điểm', [pointInput('Điểm trên cạnh thứ nhất'), pointInput('Đỉnh góc'), pointInput('Điểm trên cạnh thứ hai')], (p, [unknown]) => {
    const mark = markAngle(pointAt(p, 0), pointAt(p, 1), pointAt(p, 2), false, 1, true)
    return unknown ? { ...mark, text: '?' } : mark
  }, { fields: [field('Ẩn số đo (0/1)', 0, 0, 1, 1)] }),
  generic('polygonAngle', 'Góc trong của hình', [input('Đa giác', 'polygon')], (p, [index, unknown]) => {
    const { arms, reflex } = polygonCorner(typed(p[0], 'polygon'), index)
    const mark = markAngle(...arms, false, 1, true, undefined, reflex)
    return unknown ? { ...mark, text: '?' } : mark
  }, { mode: 'plane', hidden: true, fields: [field('Đỉnh', 0, 0, 127, 1), field('Ẩn số đo (0/1)', 0, 0, 1, 1)] }),
  generic('polygonBisector', 'Phân giác trong', [input('Đa giác', 'polygon')], (p, [index]) => {
    const { arms, reflex } = polygonCorner(typed(p[0], 'polygon'), index)
    return bisectorRay(arms, reflex ? 'reflex' : 'inner')
  }, { mode: 'plane', hidden: true, fields: [field('Đỉnh', 0, 0, 127, 1)] }),
  generic('triangleBisector', 'Phân giác trong', [input('Tam giác', 'polygon')], (p, [index]) => {
    const triangle = typed(p[0], 'polygon')
    if (triangle.points.length !== 3) throw new Error('Cần một tam giác để xác định cạnh đối diện.')
    return triangleBisectorSegment(polygonCorner(triangle, index).arms)
  }, { mode: 'plane', hidden: true, fields: [field('Đỉnh', 0, 0, 2, 1)] }),
  generic('triangleBisectorPoints', 'Phân giác trong', [A, B, C], (p) =>
    triangleBisectorSegment([pointAt(p, 0), pointAt(p, 1), pointAt(p, 2)]), { mode: 'plane', hidden: true }),
  ...([
    ['triangleAltitude', 'Đường cao', altitudeSegment],
    ['triangleMedian', 'Trung tuyến', medianSegment],
  ] as const).map(([id, label, construct]) => generic(id, label, [input('Tam giác', 'polygon')], (p, [index]) => {
    const triangle = typed(p[0], 'polygon')
    if (triangle.points.length !== 3) throw new Error('Cần một tam giác để xác định cạnh đối diện.')
    const { arms: [a, vertex, b] } = polygonCorner(triangle, index)
    return construct(vertex, line(a, b, 'segment'))
  }, { mode: 'plane', hidden: true, fields: [field('Đỉnh', 0, 0, 2, 1)] })),
  generic('rightMark', 'Ký hiệu góc vuông', [A, B, C], (p) => markAngle(pointAt(p, 0), pointAt(p, 1), pointAt(p, 2), true, 1, false)),
  generic('equalAngles', 'Ký hiệu hai góc bằng nhau', [A, B, C, pointInput('Điểm D'), pointInput('Đỉnh góc thứ hai'), pointInput('Điểm F')], (p, [count]) => {
    const a = p.map((_, i) => pointAt(p, i))
    if (Math.abs(angle(sub(a[0], a[1]), sub(a[2], a[1])) - angle(sub(a[3], a[4]), sub(a[5], a[4]))) > EPS) throw new Error('Hai góc chưa bằng nhau.')
    return { kind: 'group', items: [markAngle(a[0], a[1], a[2], false, count, false), markAngle(a[3], a[4], a[5], false, count, false)] }
  }, { fields: [field('Số cung', 1, 1, 3, 1)] }),
  generic('equalLength', 'Ký hiệu hai cạnh bằng nhau', [lineInput('Cạnh thứ nhất'), lineInput('Cạnh thứ hai')], (p, [count]) => {
    const first = lineAt(p, 0), second = lineAt(p, 1)
    const size = distance(first.a, first.b)
    if (!nearZero(size - distance(second.a, second.b), size)) throw new Error('Hai cạnh chưa bằng nhau.')
    return { kind: 'mark', paths: [first, second].flatMap(({ a, b }) => {
      const d = unit(sub(b, a)), offset: Vec = [-d[1], d[0], 0]
      return Array.from({ length: count }, (_, i) => {
        const mid = lerp(a, b, 0.5 + (i - (count - 1) / 2) * 0.065)
        return [add(mid, scale(offset, -0.12)), add(mid, scale(offset, 0.12))]
      })
    }) }
  }, { mode: 'plane', fields: [field('Số vạch', 1, 1, 3, 1)] }),
  generic('parallelMark', 'Ký hiệu hai đường song song', [lineInput('Đường thứ nhất'), lineInput('Đường thứ hai')], (p, [count]) => {
    const first = lineAt(p, 0), second = lineAt(p, 1)
    if (!nearZero(1 - Math.abs(dot(unit(sub(first.b, first.a)), unit(sub(second.b, second.a)))))) throw new Error('Hai đường chưa song song.')
    return { kind: 'mark', paths: [first, second].flatMap(({ a, b }) => {
      const raw = unit(sub(b, a)), d = raw[0] < 0 || (nearZero(raw[0]) && raw[1] < 0) ? scale(raw, -1) : raw
      const side: Vec = [-d[1] * 0.11, d[0] * 0.11, 0]
      return Array.from({ length: count }, (_, i) => {
        const tip = add(lerp(a, b, 0.5), scale(d, (i - (count - 1) / 2) * 0.19))
        const back = sub(tip, scale(d, 0.14))
        return [add(back, side), tip, sub(back, side)]
      })
    }) }
  }, { mode: 'plane', fields: [field('Số mũi tên', 1, 1, 3, 1)] }),
  generic('objectAngle', 'Đo góc giữa đường và mặt', [input('Đường hoặc mặt thứ nhất', 'line', 'plane'), input('Đường hoặc mặt thứ hai', 'line', 'plane')], (p) => {
    const normal = (v: Value) => v.kind === 'plane' ? v.normal : unit(sub(typed(v, 'line').b, typed(v, 'line').a))
    const cosine = Math.min(1, Math.abs(dot(normal(p[0]), normal(p[1]))))
    return label(lerp(valueAnchor(p[0]), valueAnchor(p[1]), 0.5), `${format(deg(p[0].kind === p[1].kind ? Math.acos(cosine) : Math.asin(cosine)))}°`)
  }),
  generic('relation', 'Quan hệ song song, vuông góc và chéo nhau', [input('Đường hoặc mặt thứ nhất', 'line', 'plane'), input('Đường hoặc mặt thứ hai', 'line', 'plane')], ([a, b]) => {
    const direction = ({ a, b }: Extract<Value, { kind: 'line' }>) => unit(sub(b, a))
    const where = lerp(valueAnchor(a), valueAnchor(b), 0.5)
    if (a.kind === 'line' && b.kind === 'line') {
      const [u, v] = [direction(a), direction(b)]
      const d = distance(...closestOnLines(a, b))
      return label(where, length(cross(u, v)) <= EPS ? d <= EPS ? 'Hai đường trùng nhau' : 'Hai đường song song'
        : d > EPS ? Math.abs(dot(u, v)) <= EPS ? 'Hai đường chéo nhau, phương vuông góc' : 'Hai đường chéo nhau'
          : Math.abs(dot(u, v)) <= EPS ? 'Hai đường vuông góc' : 'Hai đường cắt nhau')
    }
    if (a.kind === 'plane' && b.kind === 'plane') {
      return label(where, length(cross(a.normal, b.normal)) <= EPS
        ? nearZero(dot(sub(b.origin, a.origin), a.normal)) ? 'Hai mặt phẳng trùng nhau' : 'Hai mặt phẳng song song'
        : nearZero(dot(a.normal, b.normal)) ? 'Hai mặt phẳng vuông góc' : 'Hai mặt phẳng cắt nhau')
    }
    const edge = a.kind === 'line' ? a : typed(b, 'line')
    const surface = b.kind === 'plane' ? b : typed(a, 'plane')
    const d = direction(edge)
    if (nearZero(dot(d, surface.normal))) return label(where, nearZero(dot(sub(edge.a, surface.origin), surface.normal))
      ? 'Đường nằm trong mặt phẳng' : 'Đường song song mặt phẳng')
    return label(where, length(cross(d, surface.normal)) <= EPS ? 'Đường vuông góc mặt phẳng' : 'Đường cắt mặt phẳng')
  }, { grades: [4, 12] }),
  generic('dihedral', 'Góc phẳng nhị diện', [pointInput('Điểm trên mặt thứ nhất'), pointInput('Điểm trên mặt thứ hai'), lineInput('Cạnh nhị diện')], (p) => {
    const edge = lineAt(p, 2), origin = lerp(edge.a, edge.b, 0.5)
    const a = pointAt(p, 0), b = pointAt(p, 1)
    return markAngle(add(origin, sub(a, project(a, edge))), origin, add(origin, sub(b, project(b, edge))), false, 1, true)
  }, { mode: 'space', grades: [11, 12] }),
  generic('dotProduct', 'Tích vô hướng', [lineInput('Vectơ thứ nhất'), lineInput('Vectơ thứ hai')], (p) => {
    const a = lineAt(p, 0), b = lineAt(p, 1)
    return label(lerp(valueAnchor(a), valueAnchor(b), 0.5), `u · v = ${format(dot(sub(a.b, a.a), sub(b.b, b.a)))}`)
  }, { grades: [10, 12] }),
  generic('trig', 'Tỉ số lượng giác và hệ thức lượng', [A, B, C], (p) => {
    const [a, b, c] = p.map((_, i) => pointAt(p, i))
    const size = angle(sub(a, b), sub(c, b))
    const sine = Math.sin(size), cosine = Math.cos(size)
    const tangent = Math.abs(cosine) <= EPS ? 'không xác định' : format(sine / cosine)
    const area = polygonArea([a, b, c])
    return label(lerp(b, lerp(a, c, 0.5), 0.33), `sin = ${format(sine)} · cos = ${format(cosine)} · tan = ${tangent}\nAC² = AB² + BC² − 2AB·BC·cos(B)\nS = ½ AB·BC·sin(B) = ${format(area)} \u0001²`)
  }, { grades: [9, 12], mode: 'plane' }),
  generic('triangleLaws', 'Hệ thức sin, cos và diện tích tam giác', [A, B, C], (p) => {
    const [a, b, c] = p.map((_, i) => pointAt(p, i))
    const area = positive(polygonArea([a, b, c]))
    const sides = [distance(b, c), distance(a, c), distance(a, b)]
    const diameter = sides.reduce((value, side) => value * side, 1) / (2 * area)
    const halfPerimeter = sides.reduce((sum, side) => sum + side, 0) / 2
    return label(center([a, b, c]), `a/sin A = b/sin B = c/sin C = 2R = ${format(diameter)} \u0001\na² = b² + c² − 2bc·cos A\np = ${format(halfPerimeter)} \u0001 · S = ${format(area)} \u0001²`)
  }, { grades: [10, 12], mode: 'plane' }),
]
