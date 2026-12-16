import type { Line, Polygon, Value } from '../model.ts'
import { typed } from '../model.ts'
import { centeredConic, conic, fitConic, focalConic } from '../conic.ts'
import { altitudeSegment, circle, circleAngle, circlePoint, circumcircle, intersectLines, line, medianSegment, onLine, positive, project } from '../geometry.ts'
import { regularPoints } from '../solids.ts'
import { EPS, TAU, Z, add, angle, distance, dot, length, lerp, normal2, rad, rotate2, scale, sub, unit, type Vec } from '../vector.ts'
import { bisectorRay } from './common.ts'
import { circleAt, field, input, lineAt, lineInput, point, pointAt, pointInput, polygonAt, position, type Tool } from './types.ts'

const groupPoints = 'Điểm và đường'
const groupShapes = 'Hình mẫu'
const groupConstruct = 'Dựng hình'
const groupCircles = 'Đường tròn và cung'
const groupConics = 'Tọa độ và conic'
const groupTransforms = 'Phép biến hình'
const A = pointInput('Điểm thứ nhất')
const B = pointInput('Điểm thứ hai')
const C = pointInput('Điểm thứ ba')
const points = [A, B, C]
const lengths = (name: string, initial: number) => field(name, initial, 0.000001, 10000)
const degrees = (name: string, initial: number) => field(name, initial, 0.001, 179.999)
const poly = (points: Vec[], closed = true): Polygon => ({ kind: 'polygon', points, closed })
const child = (parents: Value[], i: number) => pointAt(parents, i)

function preset(id: string, label: string, fields: Tool['fields'], evaluate: (at: Vec, v: number[]) => Value): Tool {
  return { id, label, fields, group: groupShapes, grades: [1, 12], mode: 'plane', anchor: true, parts: true,
    evaluate: (_, values) => evaluate(position(values), values.slice(3)) }
}

function triangle(a: Vec, b: Vec, ac: number, bc: number, side: number) {
  const lengthAB = positive(distance(a, b))
  positive(ac); positive(bc)
  if (ac + bc <= lengthAB || ac + lengthAB <= bc || bc + lengthAB <= ac) throw new Error('Ba độ dài không lập được tam giác.')
  const x = (ac ** 2 + lengthAB ** 2 - bc ** 2) / (2 * lengthAB)
  const h = Math.sqrt(positive(ac ** 2 - x ** 2))
  const dir = unit(sub(b, a))
  return poly([a, b, add(add(a, scale(dir, x)), scale(normal2(dir), side * h))])
}

function triangleData(p: Value[]) {
  const [a, b, c] = points.map((_, i) => pointAt(p, i))
  circumcircle(a, b, c)
  return { a, b, c }
}

const lineTools: Tool[] = ([['segment', 'Đoạn thẳng', 'both'], ['line', 'Đường thẳng', 'both'],
  ['ray', 'Tia', 'both'], ['vector', 'Vectơ từ hai điểm', 'both']] as const).map(([id, label, mode]) => ({
  id, label, mode, group: groupPoints, grades: [2, 12], inputs: [A, B],
  evaluate: (p) => line(child(p, 0), child(p, 1), id),
}))

function planar(id: string, label: string, group: string, inputs: Tool['inputs'], evaluate: Tool['evaluate'], options: Partial<Tool> = {}): Tool {
  return { id, label, group, inputs, evaluate, mode: 'plane', grades: [6, 12], ...options }
}

function transformValue(value: Value, fn: (at: Vec) => Vec, factor: number, reverse: boolean): Value {
  if (value.kind === 'point') return point(fn(value.at))
  if (value.kind === 'line') return line(fn(value.a), fn(value.b), value.extent)
  if (value.kind === 'polygon') return poly(value.points.map(fn), value.closed)
  if (value.kind === 'circle') {
    const origin = fn(value.center)
    if (!value.sweep) return circle(origin, value.radius * factor)
    const [start, end] = value.sweep
    const u = unit(sub(fn(circlePoint(value, reverse ? end : start)), origin))
    return { ...value, center: origin, radius: value.radius * factor, normal: Z, u, sweep: [0, end - start] }
  }
  throw new Error('Phép biến hình này cần điểm, đường, đa giác hoặc đường tròn.')
}

const object = input('Hình cần biến đổi', 'point', 'line', 'polygon', 'circle')
const steps = (from: Vec, to: Vec, count: number) => Array.from({ length: count + 1 }, (_, i) => lerp(from, to, i / count))
const branch = field('Phía đặt đỉnh', 1, -1, 1, 1)
const sideSign = (n: number) => n < 0 ? -1 : 1

export function bisectorArms(first: Line, second: Line): [Vec, Vec, Vec] {
  const directions = (l: Line): [Vec, Vec][] => l.extent === 'segment' ? [[l.a, l.b], [l.b, l.a]] : [[l.a, l.b]]
  for (const [origin, a] of directions(first)) {
    for (const [vertex, b] of directions(second)) {
      if (distance(origin, vertex) <= EPS) {
        const size = angle(sub(a, origin), sub(b, origin))
        if (size > EPS && Math.PI - size > EPS) return [origin, a, b]
      }
    }
  }
  throw new Error('Chọn hai tia hoặc hai đoạn chung đỉnh, tạo góc khác 0° và 180°.')
}

export const planeTools: Tool[] = [
  { id: 'point', label: 'Điểm tự do', group: groupPoints, grades: [1, 12], mode: 'both', anchor: true, evaluate: (_, v) => point(position(v)) },
  planar('pointXY', 'Điểm theo tọa độ Oxy', groupConics, [], (_, [x, y]) => point([x, y, 0]),
    { fields: [field('Tọa độ x', 0), field('Tọa độ y', 0)], grades: [7, 12] }),
  ...lineTools,
  planar('extension', 'Đường kéo dài', groupPoints, [lineInput('Đoạn hoặc tia')], (p) => line(lineAt(p, 0).a, lineAt(p, 0).b)),
  planar('subsegment', 'Đoạn con trên đường', groupPoints, [lineInput('Đường chứa đoạn'), pointInput('Đầu mút thứ nhất'), pointInput('Đầu mút thứ hai')], (p) => {
    const base = lineAt(p, 0), a = child(p, 1), b = child(p, 2)
    if ([a, b].some((point) => distance(project(point, base), point) > EPS)) throw new Error('Hai đầu mút phải cùng nằm trên đường chứa đoạn.')
    return line(a, b, 'segment')
  }, { mode: 'both', grades: [6, 12] }),
  planar('path', 'Đường gấp khúc', groupPoints, [A, B], (p) => poly(p.map((_, i) => child(p, i)), false), { repeat: pointInput('Đỉnh tiếp theo'), grades: [2, 12] }),
  planar('polygon', 'Đa giác tự do', groupShapes, points, (p) => poly(p.map((_, i) => child(p, i))), { repeat: pointInput('Đỉnh tiếp theo'), grades: [1, 12] }),
  planar('smooth', 'Đường cong qua các điểm', groupPoints, points, (p) => {
    const controls = p.map((_, i) => child(p, i))
    return { kind: 'curve', paths: [controls.slice(0, -1).flatMap((b, i) => {
      const a = controls[Math.max(0, i - 1)], c = controls[i + 1], d = controls[Math.min(controls.length - 1, i + 2)]
      return Array.from({ length: 16 }, (_, j) => {
        const t = j / 16
        const v0 = scale(b, 2)
        const v1 = scale(sub(c, a), t)
        const v2 = scale(add(sub(scale(a, 2), scale(b, 5)), sub(scale(c, 4), d)), t * t)
        const v3 = scale(add(sub(scale(b, 3), a), sub(d, scale(c, 3))), t ** 3)
        return scale(add(add(v0, v1), add(v2, v3)), 0.5)
      })
    }).concat([controls.at(-1)!])] }
  }, { repeat: pointInput('Điểm điều khiển tiếp theo'), grades: [2, 12] }),
  planar('midpoint', 'Trung điểm', groupPoints, [input('Đoạn thẳng', 'line')], (p) => point(lerp(lineAt(p, 0).a, lineAt(p, 0).b, 0.5)), { mode: 'both', grades: [3, 12] }),
  planar('midpointPair', 'Trung điểm của hai điểm', groupPoints, [A, B], (p) => point(lerp(child(p, 0), child(p, 1), 0.5)), { mode: 'both', grades: [3, 12] }),
  planar('onLine', 'Điểm trượt trên đường', groupPoints, [lineInput('Đường, tia hoặc đoạn')], (p, [t]) => {
    const l = lineAt(p, 0)
    return point(lerp(l.a, l.b, l.extent === 'line' ? t : l.extent === 'ray' ? Math.max(0, t) : Math.max(0, Math.min(1, t))))
  }, { mode: 'both', fields: [field('Vị trí theo đường', 0.5)] }),
  planar('onCircle', 'Điểm trượt trên đường tròn hoặc cung', groupCircles, [input('Đường tròn hoặc cung', 'circle')], (p, [t]) => {
    const c = circleAt(p, 0)
    const bearing = c.sweep ? c.sweep[0] + Math.max(0, Math.min(360, t)) / 360 * (c.sweep[1] - c.sweep[0]) : rad(t)
    return point(circlePoint(c, bearing))
  }, { mode: 'both', fields: [field('Vị trí góc (°)', 45)] }),
  planar('endpointLength', 'Điểm theo độ dài và hướng', groupPoints, [pointInput('Điểm gốc')], (p, [size, bearing]) => point(add(child(p, 0), rotate2([positive(size), 0, 0], rad(bearing)))),
    { fields: [lengths('Độ dài', 6), field('Hướng (°)', 0)], hidden: true }),
  planar('fixedSegment', 'Đoạn có độ dài', groupPoints, [pointInput('Điểm đầu')], (p, [size, bearing]) => {
    const start = child(p, 0)
    return line(start, add(start, rotate2([positive(size), 0, 0], rad(bearing))), 'segment')
  }, { fields: [lengths('Độ dài', 6), field('Hướng (°)', 0)], grades: [2, 12], parts: true }),
  planar('setLength', 'Đặt và giữ độ dài', groupConstruct, [pointInput('Đầu giữ nguyên'), pointInput('Đầu cần chỉnh')], (p, [size]) => {
    const start = child(p, 0), end = child(p, 1)
    return point(add(start, scale(unit(sub(end, start)), size)))
  }, { fields: [lengths('Độ dài', 6)], grades: [3, 12] }),
  planar('setAngle', 'Đặt và giữ góc', groupConstruct, [pointInput('Đầu tia giữ nguyên'), pointInput('Đỉnh góc'), pointInput('Đầu tia chỉnh')], (p, [size]) => {
    const [a, o, b] = p.map((_, i) => child(p, i))
    const direction = unit(sub(a, o))
    const sign = Math.sign(dot(normal2(direction), sub(b, o))) || 1
    return point(add(o, rotate2(scale(direction, positive(distance(o, b))), sign * rad(size))))
  }, { fields: [degrees('Số đo góc (°)', 90)] }),
  preset('triangle', 'Tam giác', [lengths('Rộng', 6), lengths('Cao', 4)], (a, [w, h]) => poly([a, add(a, [w, 0, 0]), add(a, [w * 0.32, h, 0])])),
  preset('rightTriangle', 'Tam giác vuông', [lengths('Cạnh góc vuông thứ nhất', 6), lengths('Cạnh góc vuông thứ hai', 8)], (a, [w, h]) => poly([a, add(a, [w, 0, 0]), add(a, [0, h, 0])])),
  preset('isosceles', 'Tam giác cân', [lengths('Đáy', 6), lengths('Cao', 4)], (a, [w, h]) => poly([a, add(a, [w, 0, 0]), add(a, [w / 2, h, 0])])),
  preset('rightIsosceles', 'Tam giác vuông cân', [lengths('Cạnh góc vuông', 5)], (a, [s]) => poly([a, add(a, [s, 0, 0]), add(a, [0, s, 0])])),
  preset('equilateral', 'Tam giác đều', [lengths('Cạnh', 5)], (a, [s]) => poly([a, add(a, [s, 0, 0]), add(a, [s / 2, s * Math.sqrt(3) / 2, 0])])),
  preset('quadrilateral', 'Tứ giác', [lengths('Rộng', 6), lengths('Cao', 4)], (a, [w, h]) =>
    poly([a, add(a, [w, 0, 0]), add(a, [w * 0.82, h * 0.73, 0]), add(a, [w * 0.22, h, 0])])),
  preset('square', 'Hình vuông', [lengths('Cạnh', 4)], (a, [s]) => poly([a, add(a, [s, 0, 0]), add(a, [s, s, 0]), add(a, [0, s, 0])])),
  preset('rectangle', 'Hình chữ nhật', [lengths('Rộng', 6), lengths('Cao', 4)], (a, [w, h]) => poly([a, add(a, [w, 0, 0]), add(a, [w, h, 0]), add(a, [0, h, 0])])),
  preset('parallelogram', 'Hình bình hành', [lengths('Đáy', 6), lengths('Cao', 4), field('Độ lệch', 2)], (a, [w, h, s]) => poly([a, add(a, [w, 0, 0]), add(a, [w + s, h, 0]), add(a, [s, h, 0])])),
  preset('trapezoid', 'Hình thang', [lengths('Đáy dưới', 6), lengths('Đáy trên', 4), lengths('Cao', 3)], (a, [w, t, h]) => poly([a, add(a, [w, 0, 0]), add(a, [(w + t) / 2, h, 0]), add(a, [(w - t) / 2, h, 0])])),
  preset('rhombus', 'Hình thoi', [lengths('Đường chéo ngang', 6), lengths('Đường chéo đứng', 4)], (a, [w, h]) => poly([[0, h / 2, 0], [w / 2, 0, 0], [w, h / 2, 0], [w / 2, h, 0]].map((p) => add(a, p as Vec)))),
  preset('regular', 'Đa giác đều', [field('Số cạnh', 6, 3, 32, 1), lengths('Bán kính', 4)], (a, [n, r]) => poly(regularPoints(a, r, n))),
  preset('circlePreset', 'Hình tròn mẫu', [lengths('Bán kính', 3)], (a, [r]) => circle(a, r)),
  ...(['rightOn', 'rightIsoscelesOn', 'equilateralOn'] as const).map((id) => planar(id,
    { rightOn: 'Tam giác vuông trên cạnh', rightIsoscelesOn: 'Tam giác vuông cân trên cạnh', equilateralOn: 'Tam giác đều trên cạnh' }[id],
    groupConstruct, [lineInput('Cạnh làm đáy')], (p, [side, size]) => {
      const { a, b } = lineAt(p, 0)
      const d = sub(b, a)
      const next = id === 'equilateralOn' ? add(lerp(a, b, 0.5), scale(normal2(d), sideSign(side) * Math.sqrt(3) / 2))
        : add(a, scale(unit(normal2(d)), sideSign(side) * (id === 'rightOn' ? size : length(d))))
      return poly([a, b, next])
    }, { fields: id === 'rightOn' ? [branch, lengths('Cạnh góc vuông thứ hai', 4)] : [branch], parts: true })),
  planar('sss', 'Tam giác theo ba cạnh', groupConstruct, [A, B], (p, [ac, bc, side]) => triangle(child(p, 0), child(p, 1), ac, bc, sideSign(side)),
    { fields: [lengths('Cạnh AC', 8), lengths('Cạnh BC', 10), branch], parts: true }),
  planar('sas', 'Tam giác theo hai cạnh và góc xen giữa', groupConstruct, [A, B], (p, [ac, a, side]) => {
    const o = child(p, 0), b = child(p, 1)
    return poly([o, b, add(o, rotate2(scale(unit(sub(b, o)), ac), sideSign(side) * rad(a)))])
  }, { fields: [lengths('Cạnh AC', 8), degrees('Góc A (°)', 90), branch], parts: true }),
  planar('asa', 'Tam giác theo cạnh và hai góc kề', groupConstruct, [A, B], (p, [a, b, side]) => {
    const first = child(p, 0), second = child(p, 1)
    if (a + b >= 180) throw new Error('Tổng hai góc phải nhỏ hơn 180°.')
    const ac = distance(first, second) * Math.sin(rad(b)) / Math.sin(rad(180 - a - b))
    return poly([first, second, add(first, rotate2(scale(unit(sub(second, first)), ac), sideSign(side) * rad(a)))])
  }, { fields: [degrees('Góc A (°)', 50), degrees('Góc B (°)', 60), branch], parts: true }),
  planar('parallel', 'Đường song song', groupConstruct, [lineInput('Đường chuẩn'), pointInput('Điểm đi qua')], (p) => {
    const base = lineAt(p, 0), through = child(p, 1)
    return line(through, add(through, sub(base.b, base.a)))
  }, { mode: 'both', grades: [4, 12] }),
  planar('perpendicular', 'Đường vuông góc', groupConstruct, [lineInput('Đường chuẩn'), pointInput('Điểm đi qua')], (p) => {
    const base = lineAt(p, 0), through = child(p, 1)
    return line(through, add(through, normal2(sub(base.b, base.a))))
  }, { grades: [3, 12] }),
  planar('projection', 'Chân hình chiếu', groupConstruct, [pointInput('Điểm cần chiếu'), input('Đường hoặc mặt phẳng', 'line', 'plane')], (p) => {
    const surface = p[1].kind === 'plane' ? typed(p[1], 'plane') : lineAt(p, 1)
    return point(project(child(p, 0), surface))
  }, { mode: 'both' }),
  planar('altitude', 'Đường cao', groupConstruct, [pointInput('Đỉnh'), lineInput('Cạnh đáy')],
    (p) => altitudeSegment(child(p, 0), lineAt(p, 1)), { parts: true, grades: [5, 12] }),
  planar('median', 'Trung tuyến', groupConstruct, [pointInput('Đỉnh'), lineInput('Cạnh đối diện')],
    (p) => medianSegment(child(p, 0), lineAt(p, 1)), { parts: true }),
  planar('midline', 'Đường trung bình', groupConstruct, [lineInput('Cạnh thứ nhất'), lineInput('Cạnh thứ hai')], (p) => {
    const a = lineAt(p, 0), b = lineAt(p, 1)
    return line(lerp(a.a, a.b, 0.5), lerp(b.a, b.b, 0.5), 'segment')
  }, { parts: true }),
  planar('perpBisector', 'Đường trung trực', groupConstruct, [lineInput('Cạnh')], (p) => {
    const base = lineAt(p, 0), middle = lerp(base.a, base.b, 0.5)
    return line(middle, add(middle, normal2(sub(base.b, base.a))))
  }),
  ...([false, true] as const).map((outer) => planar(outer ? 'outerBisector' : 'bisector', outer ? 'Phân giác ngoài' : 'Phân giác trong', groupConstruct,
    [pointInput('Điểm trên tia thứ nhất'), pointInput('Đỉnh góc'), pointInput('Điểm trên tia thứ hai')],
    (p) => bisectorRay([child(p, 0), child(p, 1), child(p, 2)], outer ? 'outer' : 'inner'))),
  planar('bisectorRays', 'Phân giác từ hai tia', groupConstruct, [lineInput('Tia thứ nhất'), lineInput('Tia thứ hai')], (p, [outer]) => {
    const [o, a, b] = bisectorArms(lineAt(p, 0), lineAt(p, 1))
    return bisectorRay([a, o, b], outer ? 'outer' : 'inner')
  }, { fields: [field('Phân giác ngoài (0/1)', 0, 0, 1, 1)] }),
  planar('centroid', 'Trọng tâm', groupConstruct, points, (p) => {
    const { a, b, c } = triangleData(p)
    return point(scale(add(add(a, b), c), 1 / 3))
  }),
  planar('orthocenter', 'Trực tâm', groupConstruct, points, (p) => {
    const { a, b, c } = triangleData(p)
    return point(intersectLines(line(a, add(a, normal2(sub(b, c)))), line(b, add(b, normal2(sub(c, a)))))[0])
  }),
  planar('circumcenter', 'Tâm ngoại tiếp', groupConstruct, points, (p) => point(circumcircle(child(p, 0), child(p, 1), child(p, 2)).center)),
  ...([false, true] as const).map((drawCircle) => planar(drawCircle ? 'incircle' : 'incenter', drawCircle ? 'Đường tròn nội tiếp' : 'Tâm nội tiếp', groupConstruct, points, (p) => {
    const { a, b, c } = triangleData(p)
    const x = distance(b, c), y = distance(a, c), z = distance(a, b)
    const o = scale(add(add(scale(a, x), scale(b, y)), scale(c, z)), 1 / (x + y + z))
    return drawCircle ? circle(o, distance(o, project(o, line(a, b)))) : point(o)
  })),
  planar('circleThrough', 'Tròn tâm và điểm', groupCircles, [pointInput('Tâm'), pointInput('Điểm trên đường tròn')], (p) => circle(child(p, 0), distance(child(p, 0), child(p, 1))), { grades: [3, 12] }),
  planar('radius', 'Tròn tâm và bán kính', groupCircles, [pointInput('Tâm')], (p, [r]) => circle(child(p, 0), r), { grades: [3, 12], fields: [lengths('Bán kính', 3)] }),
  planar('circleDiameter', 'Tròn theo đường kính', groupCircles, [A, B], (p) => circle(lerp(child(p, 0), child(p, 1), 0.5), distance(child(p, 0), child(p, 1)) / 2), { grades: [3, 12] }),
  planar('compass', 'Compa lấy độ dài', groupCircles, [pointInput('Tâm cần vẽ'), lineInput('Đoạn lấy bán kính')], (p) => circle(child(p, 0), distance(lineAt(p, 1).a, lineAt(p, 1).b)), { grades: [3, 12] }),
  planar('circumcircle', 'Đường tròn qua ba điểm · Ngoại tiếp', groupCircles, points, (p) => circumcircle(child(p, 0), child(p, 1), child(p, 2))),
  planar('semicircle', 'Nửa đường tròn', groupCircles, [A, B], (p) => {
    const a = child(p, 0), b = child(p, 1)
    return { ...circle(lerp(a, b, 0.5), distance(a, b) / 2), u: unit(sub(a, b)), sweep: [0, Math.PI] }
  }),
  ...([false, true] as const).map((sector) => planar(sector ? 'sector' : 'arc', sector ? 'Hình quạt' : 'Cung tròn qua ba điểm', groupCircles,
    sector ? [pointInput('Tâm'), pointInput('Điểm bắt đầu'), pointInput('Hướng kết thúc')] : [pointInput('Điểm bắt đầu'), pointInput('Điểm nằm trên cung'), pointInput('Điểm kết thúc')], (p) => {
      const [a, b, c] = p.map((_, i) => child(p, i))
      const value = sector ? circle(a, distance(a, b)) : circumcircle(a, b, c)
      const wrap = (x: number) => (x + TAU) % TAU
      const from = circleAngle(value, sector ? b : a)
      const to = wrap(circleAngle(value, c) - from)
      if (to < EPS) throw new Error('Chọn hai đầu cung khác nhau.')
      const sweep: [number, number] = sector || wrap(circleAngle(value, b) - from) <= to ? [from, from + to] : [from + to, from + TAU]
      return { ...value, sweep, sector }
    })),
  planar('chord', 'Dây cung', groupCircles, [input('Đường tròn', 'circle'), A, B], (p) => {
    const c = circleAt(p, 0), a = child(p, 1), b = child(p, 2)
    if ([a, b].some((x) => Math.abs(distance(c.center, x) - c.radius) > EPS * Math.max(1, c.radius))) throw new Error('Hai đầu dây phải thuộc đường tròn.')
    return line(a, b, 'segment')
  }),
  planar('tangent', 'Tiếp tuyến đường tròn', groupCircles, [input('Đường tròn', 'circle'), pointInput('Điểm tiếp xúc hoặc điểm ngoài')], (p, [branch]) => {
    const c = circleAt(p, 0), q = child(p, 1), d = distance(q, c.center)
    if (d < c.radius - EPS) throw new Error('Điểm nằm trong đường tròn, không có tiếp tuyến thực.')
    const u = unit(sub(q, c.center))
    const t = Math.abs(d - c.radius) <= EPS ? q : add(c.center, scale(rotate2(u, branch ? -Math.acos(c.radius / d) : Math.acos(c.radius / d)), c.radius))
    return line(t, add(t, normal2(sub(t, c.center))))
  }, { branches: true, parts: true, fields: [field('Nhánh', 0, 0, 1, 1)] }),
  planar('lineEquation', 'Đường thẳng theo phương trình Oxy', groupConics, [], (_, [a, b, c]) => {
    const d = unit([-b, a, 0]), n = a * a + b * b
    const p: Vec = [-a * c / n, -b * c / n, 0]
    return line(p, add(p, d))
  }, { grades: [10, 12], fields: [field('Hệ số a', 1), field('Hệ số b', -1), field('Hệ số c', 0)] }),
  planar('circleEquation', 'Đường tròn theo phương trình Oxy', groupConics, [], (_, [a, b, c]) => circle([a, b, 0], Math.sqrt(positive(a * a + b * b - c))),
    { grades: [10, 12], fields: [field('Tâm a', 0), field('Tâm b', 0), field('Hằng số c trong x² + y² − 2ax − 2by + c = 0', -9)] }),
  ...(['ellipse', 'hyperbola'] as const).flatMap((kind) => {
    const label = kind === 'ellipse' ? 'Elip' : 'Hypebol'
    return [planar(`${kind}Axes`, `${label} theo tham số`, groupConics, [pointInput('Tâm')], (p, [a, b, turn]) => centeredConic(kind, child(p, 0), rad(turn), a, b),
      { grades: [10, 12], fields: [lengths('Bán trục a', 4), lengths('Bán trục b', 2), field('Góc xoay (°)', 0)] }),
    planar(`${kind}Foci`, `${label} theo hai tiêu điểm`, groupConics, [pointInput('Tiêu điểm F₁'), pointInput('Tiêu điểm F₂'), pointInput('Điểm thuộc conic')],
      (p) => focalConic(kind, child(p, 0), child(p, 1), child(p, 2)), { grades: [10, 12] })]
  }),
  planar('parabola', 'Parabol theo tham số', groupConics, [pointInput('Đỉnh')], (p, [factor]) => {
    const [x, y] = child(p, 0)
    return conic([factor, 0, 0, -2 * factor * x, -1, factor * x * x + y])
  }, { grades: [10, 12], fields: [field('Hệ số của (x − x₀)²', 0.5)] }),
  planar('parabolaFocus', 'Parabol theo tiêu điểm và đường chuẩn', groupConics, [pointInput('Tiêu điểm'), lineInput('Đường chuẩn')], (p) => {
    const [fx, fy] = child(p, 0), base = lineAt(p, 1)
    const [a, b] = normal2(unit(sub(base.b, base.a)))
    const c = -a * base.a[0] - b * base.a[1]
    if (Math.abs(a * fx + b * fy + c) < EPS) throw new Error('Tiêu điểm phải nằm ngoài đường chuẩn.')
    return conic([1 - a * a, -2 * a * b, 1 - b * b, -2 * fx - 2 * a * c, -2 * fy - 2 * b * c, fx * fx + fy * fy - c * c])
  }, { grades: [10, 12] }),
  planar('conic', 'Conic qua năm điểm', groupConics, [...points, pointInput('Điểm thứ tư'), pointInput('Điểm thứ năm')],
    (p) => conic(fitConic(p.map((_, i) => child(p, i)))), { grades: [10, 12] }),
  planar('addVectors', 'Cộng hoặc trừ vectơ', groupConics, [lineInput('Vectơ thứ nhất'), lineInput('Vectơ thứ hai')], (p, [sign]) => {
    const a = lineAt(p, 0), b = lineAt(p, 1), d = add(sub(a.b, a.a), scale(sub(b.b, b.a), sideSign(sign)))
    return length(d) < EPS ? { kind: 'label', at: a.a, text: 'Vectơ không' } : line(a.a, add(a.a, d), 'vector')
  }, { mode: 'both', grades: [10, 12], fields: [field('Cộng 1 · Trừ −1', 1, -1, 1, 1)] }),
  planar('scaleVector', 'Nhân vectơ với số', groupConics, [lineInput('Vectơ')], (p, [factor]) => {
    const a = lineAt(p, 0)
    return Math.abs(factor) < EPS ? { kind: 'label', at: a.a, text: 'Vectơ không' } : line(a.a, lerp(a.a, a.b, factor), 'vector')
  }, { mode: 'both', grades: [10, 12], fields: [field('Hệ số', 2)] }),
  planar('reflectLine', 'Đối xứng trục', groupTransforms, [object, lineInput('Trục đối xứng')], (p) => transformValue(p[0], (v) => sub(scale(project(v, lineAt(p, 1)), 2), v), 1, true), { grades: [6, 12] }),
  planar('reflectPoint', 'Đối xứng tâm', groupTransforms, [object, pointInput('Tâm')], (p) => transformValue(p[0], (v) => sub(scale(child(p, 1), 2), v), 1, false)),
  planar('translate', 'Tịnh tiến', groupTransforms, [object, lineInput('Vectơ tịnh tiến')], (p) => {
    const t = lineAt(p, 1)
    return transformValue(p[0], (v) => add(v, sub(t.b, t.a)), 1, false)
  }, { grades: [11, 12] }),
  planar('rotate', 'Phép quay', groupTransforms, [object, pointInput('Tâm quay')], (p, [degrees]) => {
    const o = child(p, 1)
    return transformValue(p[0], (v) => add(o, rotate2(sub(v, o), rad(degrees))), 1, false)
  }, { grades: [11, 12], fields: [field('Góc quay (°)', 45)] }),
  planar('dilate', 'Vị tự và quay · Đồng dạng', groupTransforms, [object, pointInput('Tâm')], (p, [factor, turn]) => {
    const o = child(p, 1)
    return transformValue(p[0], (v) => add(o, scale(rotate2(sub(v, o), rad(turn)), factor)), positive(Math.abs(factor)), false)
  }, { grades: [11, 12], fields: [field('Tỉ số vị tự', 2), field('Góc quay sau vị tự (°)', 0)] }),
  planar('divide', 'Chia đều đoạn', groupConstruct, [lineInput('Đoạn thẳng')], (p, [n]) => {
    const a = lineAt(p, 0)
    return { kind: 'group', items: steps(a.a, a.b, n).slice(1, -1).map(point) }
  }, { grades: [3, 12], fields: [field('Số phần bằng nhau', 4, 2, 30, 1)] }),
  planar('splitRegion', 'Chia tam giác thành hai miền', groupConstruct, [A, B, C, pointInput('Điểm chia trên cạnh BC')], (p) => {
    const [a, b, c, m] = p.map((_, i) => child(p, i))
    const base = line(b, c, 'segment')
    if (distance(m, lerp(b, c, onLine(m, base))) > EPS * distance(b, c)) throw new Error('Điểm chia phải nằm trên BC.')
    return { kind: 'group', items: [poly([a, b, m]), poly([a, m, c])] }
  }, { grades: [3, 12] }),
  planar('splitPolygon', 'Chia đa giác lồi bằng đường thẳng', groupConstruct, [input('Đa giác cần chia', 'polygon'), lineInput('Đường chia')], (p) => {
    const polygon = polygonAt(p, 0), cut = lineAt(p, 1)
    const signed = (point: Vec) => dot(normal2(unit(sub(cut.b, cut.a))), sub(point, cut.a))
    if (!polygon.closed || polygon.points.some((vertex, index, points) => {
      const inward = unit(normal2(sub(points[(index + 1) % points.length], vertex)))
      const signs = points.map((point) => dot(inward, sub(point, vertex)))
      return signs.some((distance) => distance > EPS) && signs.some((distance) => distance < -EPS)
    })) throw new Error('Chọn một đa giác lồi khép kín.')
    const pieces = [-1, 1].map((side) => polygon.points.flatMap((a, i, vertices) => {
      const b = vertices[(i + 1) % vertices.length]
      const d = signed(a), e = signed(b)
      if (d * side < -EPS) return e * side > EPS ? [lerp(a, b, d / (d - e))] : []
      return d * side > EPS && e * side < -EPS ? [a, lerp(a, b, d / (d - e))] : [a]
    }))
    if (pieces.some((piece) => piece.length < 3) || !polygon.points.some((p) => signed(p) > EPS) || !polygon.points.some((p) => signed(p) < -EPS)) {
      throw new Error('Đường chia phải đi qua phần trong của đa giác.')
    }
    return { kind: 'group', items: pieces.map((piece) => poly(piece)) }
  }, { grades: [3, 12] }),
]
