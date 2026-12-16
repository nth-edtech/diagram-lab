import { circle, closestOnLines, intersectPlanes, line, plane, positive, project, section } from '../geometry.ts'
import { typed, type Value } from '../model.ts'
import { box, boxNet, cylinderNet, regularPoints, roundSolid, solidFromBase, solidOnPolygon } from '../solids.ts'
import { EPS, add, cross, distance, dot, scale, sub, unit, type Vec } from '../vector.ts'
import { field, input, lineAt, lineInput, planeAt, point, pointAt, pointInput, polygonAt, position, type Tool } from './types.ts'

const group = 'Không gian và Oxyz'
const shape = 'Hình khối và khai triển'
const A = pointInput('Điểm A'), B = pointInput('Điểm B'), C = pointInput('Điểm C')
const line1 = lineInput('Đường thẳng thứ nhất'), line2 = lineInput('Đường thẳng thứ hai')
const surface = input('Mặt phẳng', 'plane')
const length = (name: string, value: number) => field(name, value, 0.000001, 10000)
const height = length('Chiều cao', 4)
const bottom = length('Bán kính đáy', 2)
const vertices = field('Số cạnh đáy', 4, 3, 24, 1)

function spatial(id: string, label: string, inputs: Tool['inputs'], evaluate: Tool['evaluate'], options: Partial<Tool> = {}): Tool {
  return { id, label, group, inputs, evaluate, mode: 'space', grades: [11, 12], ...options }
}

function preset(id: string, label: string, fields: Tool['fields'], evaluate: (at: Vec, v: number[]) => Value, parts = true) {
  return spatial(id, label, [], (_, values) => evaluate(position(values), values.slice(3)),
    { group: shape, fields, anchor: true, grades: [1, 12], parts })
}

function planeThrough(a: Vec, b: Vec, c: Vec) {
  return plane(a, cross(sub(b, a), sub(c, a)))
}

export const spaceTools: Tool[] = [
  spatial('pointXYZ', 'Điểm theo tọa độ Oxyz', [], (_, v) => point(position(v)),
    { fields: [field('Tọa độ x', 0), field('Tọa độ y', 0), field('Tọa độ z', 0)], grades: [10, 12] }),
  preset('cube', 'Khối lập phương', [length('Cạnh', 3)], (a, [size]) => box(a, size, size, size)),
  preset('box', 'Hộp chữ nhật', [length('Dài', 4), length('Rộng', 3), height], (a, [w, d, h]) => box(a, w, d, h)),
  preset('prism', 'Lăng trụ đứng', [vertices, bottom, height], (a, [n, r, h]) => solidFromBase(regularPoints(a, r, n), h, 1)),
  preset('pyramid', 'Hình chóp đều', [vertices, bottom, height], (a, [n, r, h]) => solidFromBase(regularPoints(a, r, n), h, 0)),
  preset('tetrahedron', 'Tứ diện đều', [length('Cạnh', 4)], (a, [s]) => solidFromBase(regularPoints(a, s / Math.sqrt(3), 3), Math.sqrt(2 / 3) * s, 0)),
  preset('frustum', 'Chóp cụt đều', [vertices, bottom, height, field('Tỉ số mặt trên', 0.5, 0.001, 0.999)],
    (a, [n, r, h, k]) => solidFromBase(regularPoints(a, r, n), h, k)),
  preset('cylinder', 'Hình trụ', [bottom, height], (a, [r, h]) => roundSolid(a, r, h, r), false),
  preset('cone', 'Hình nón', [bottom, height], (a, [r, h]) => roundSolid(a, r, h, 0), false),
  preset('coneFrustum', 'Hình nón cụt', [bottom, height, length('Bán kính mặt trên', 1)], (a, [r, h, t]) => roundSolid(a, r, h, t), false),
  spatial('spacePolygon', 'Đa giác phẳng trong không gian', [A, B, C], (p) => {
    const points = p.map((_, i) => pointAt(p, i))
    const [a, b, c] = points
    const normal = unit(cross(sub(b, a), sub(c, a)))
    if (points.some((pt) => Math.abs(dot(sub(pt, a), normal)) > EPS)) throw new Error('Các điểm phải đồng phẳng.')
    return { kind: 'polygon', points, closed: true }
  }, { group: shape, repeat: pointInput('Điểm tiếp theo') }),
  spatial('pyramidBase', 'Hình chóp theo đáy và đỉnh', [input('Đa giác đáy', 'polygon'), pointInput('Đỉnh chóp')],
    (p) => solidOnPolygon(polygonAt(p, 0).points, pointAt(p, 1), true), { group: shape, parts: true }),
  spatial('prismBase', 'Lăng trụ theo đáy và cạnh bên', [input('Đa giác đáy', 'polygon'), lineInput('Vectơ cạnh bên')],
    (p) => { const edge = lineAt(p, 1); return solidOnPolygon(polygonAt(p, 0).points, sub(edge.b, edge.a), false) },
    { group: shape, parts: true }),
  preset('sphere', 'Mặt cầu theo tâm và bán kính', [length('Bán kính', 3)], (a, [radius]) => ({ kind: 'sphere', center: a, radius: positive(radius) }), false),
  spatial('spherePoints', 'Mặt cầu qua điểm cho trước', [pointInput('Tâm'), pointInput('Điểm trên mặt cầu')], (p) => ({
    kind: 'sphere', center: pointAt(p, 0), radius: positive(distance(pointAt(p, 0), pointAt(p, 1))),
  })),
  spatial('plane3', 'Mặt phẳng qua ba điểm', [A, B, C], (p) => planeThrough(pointAt(p, 0), pointAt(p, 1), pointAt(p, 2))),
  spatial('planeLine', 'Mặt phẳng qua điểm và đường', [A, line1], (p) => planeThrough(pointAt(p, 0), lineAt(p, 1).a, lineAt(p, 1).b)),
  spatial('planeLines', 'Mặt phẳng qua hai đường đồng phẳng', [line1, line2], (p) => {
    const a = lineAt(p, 0), b = lineAt(p, 1)
    const u = sub(a.b, a.a), v = sub(b.b, b.a)
    let n = cross(u, v)
    if (Math.hypot(...n) < EPS) n = cross(u, sub(b.a, a.a))
    const result = plane(a.a, n)
    if (Math.abs(dot(sub(b.a, a.a), result.normal)) > EPS) throw new Error('Hai đường chéo nhau.')
    return result
  }),
  spatial('planeNormal', 'Mặt phẳng qua điểm và pháp tuyến', [A, lineInput('Vectơ pháp tuyến')], (p) => plane(pointAt(p, 0), sub(lineAt(p, 1).b, lineAt(p, 1).a))),
  spatial('planeVectors', 'Mặt phẳng qua điểm và hai vectơ chỉ phương', [A, line1, line2], (p) => {
    const u = lineAt(p, 1), v = lineAt(p, 2)
    return plane(pointAt(p, 0), cross(sub(u.b, u.a), sub(v.b, v.a)))
  }),
  spatial('planeEquation', 'Mặt phẳng Ax + By + Cz + D = 0', [], (_, [a, b, c, d]) => {
    const n: Vec = [a, b, c]
    return plane(scale(n, -d / positive(dot(n, n))), n)
  }, { fields: [field('A', 0), field('B', 0), field('C', 1), field('D', -1)], grades: [12, 12] }),
  spatial('spaceLine', 'Đường thẳng tham số Oxyz', [], (_, [x, y, z, dx, dy, dz]) => {
    const a: Vec = [x, y, z]
    return line(a, add(a, [dx, dy, dz]))
  }, { fields: [field('x₀', 0), field('y₀', 0), field('z₀', 0), field('uₓ', 1), field('uᵧ', 1), field('u𝓏', 1)], grades: [12, 12] }),
  spatial('sphereEquation', 'Mặt cầu theo phương trình Oxyz', [], (_, [a, b, c, d]) => ({ kind: 'sphere', center: [a, b, c], radius: Math.sqrt(positive(a * a + b * b + c * c - d)) }),
    { fields: [field('Tâm a', 0), field('Tâm b', 0), field('Tâm c', 0), field('D trong x² + y² + z² − 2ax − 2by − 2cz + D = 0', -9)], grades: [12, 12] }),
  spatial('planeIntersection', 'Giao tuyến hai mặt phẳng', [surface, input('Mặt phẳng thứ hai', 'plane')], (p) => intersectPlanes(planeAt(p, 0), planeAt(p, 1))),
  spatial('lineProjection', 'Hình chiếu của đường lên mặt phẳng', [line1, surface], (p) => {
    const a = lineAt(p, 0), b = planeAt(p, 1)
    const first = project(a.a, b), second = project(a.b, b)
    return distance(first, second) < EPS ? point(first) : line(first, second, a.extent)
  }),
  spatial('parallelProjection', 'Chiếu song song lên mặt phẳng', [input('Điểm, đường hoặc đa giác cần chiếu', 'point', 'line', 'polygon'),
    surface, lineInput('Phương chiếu')], ([object, target, axis]) => {
    const plane = typed(target, 'plane'), direction = typed(axis, 'line')
    const d = unit(sub(direction.b, direction.a)), divisor = dot(plane.normal, d)
    if (Math.abs(divisor) <= EPS) throw new Error('Phương chiếu không được song song với mặt phẳng đích.')
    const cast = (p: Vec) => add(p, scale(d, dot(sub(plane.origin, p), plane.normal) / divisor))
    if (object.kind === 'point') return point(cast(object.at))
    if (object.kind === 'polygon') return { ...object, points: object.points.map(cast) }
    const edge = typed(object, 'line')
    const [a, b] = [cast(edge.a), cast(edge.b)]
    return distance(a, b) <= EPS ? point(a) : line(a, b, edge.extent)
  }),
  spatial('perpSpace', 'Đường vuông góc với mặt phẳng', [A, surface], (p) => line(pointAt(p, 0), add(pointAt(p, 0), planeAt(p, 1).normal))),
  spatial('parallelPlane', 'Mặt phẳng song song qua điểm', [A, surface], (p) => plane(pointAt(p, 0), planeAt(p, 1).normal)),
  spatial('commonPerp', 'Đường vuông góc chung', [line1, line2], (p) => {
    const [a, b] = closestOnLines(lineAt(p, 0), lineAt(p, 1))
    if (distance(a, b) < EPS) throw new Error('Hai đường cắt nhau hoặc trùng nhau.')
    return line(a, b, 'segment')
  }, { parts: true }),
  spatial('section', 'Thiết diện khối lồi', [input('Khối cần cắt', 'solid'), surface], (p) => {
    const solid = typed(p[0], 'solid')
    return { kind: 'polygon', points: section(solid.points, solid.faces, planeAt(p, 1)), closed: true }
  }, { parts: true }),
  spatial('sphereSection', 'Thiết diện mặt cầu', [input('Mặt cầu', 'sphere'), surface], (p) => {
    const s = typed(p[0], 'sphere'), surface = planeAt(p, 1), foot = project(s.center, surface)
    const square = s.radius ** 2 - distance(s.center, foot) ** 2
    if (Math.abs(square) < EPS) return point(foot)
    if (square < 0) throw new Error('Mặt phẳng không cắt mặt cầu.')
    return circle(foot, Math.sqrt(square), surface.normal)
  }),
  spatial('sphereTangent', 'Mặt phẳng tiếp xúc mặt cầu', [input('Mặt cầu', 'sphere'), pointInput('Điểm trên mặt cầu')], (p) => {
    const s = typed(p[0], 'sphere'), at = pointAt(p, 1)
    if (Math.abs(distance(s.center, at) - s.radius) > EPS * Math.max(1, s.radius)) throw new Error('Tiếp điểm phải nằm trên mặt cầu.')
    return plane(at, sub(at, s.center))
  }, { grades: [12, 12] }),
  spatial('onPlane', 'Điểm trượt trên mặt phẳng', [surface], (p, values) => point(project(position(values), planeAt(p, 0))),
    { anchor: true }),
  spatial('netCube', 'Khai triển và gấp lập phương', [], (_, [a, t]) => boxNet(a, a, a, t),
    { group: shape, grades: [1, 8], fields: [length('Cạnh', 2), field('Mức gấp', 0, 0, 1, 0.01)] }),
  spatial('netBox', 'Khai triển và gấp hộp chữ nhật', [], (_, [w, d, h, t]) => boxNet(w, d, h, t),
    { group: shape, grades: [1, 8], fields: [length('Dài', 3), length('Rộng', 2), height, field('Mức gấp', 0, 0, 1, 0.01)] }),
  spatial('netCylinder', 'Khai triển và gấp hình trụ', [], (_, [r, h, t]) => cylinderNet(r, h, t),
    { group: shape, grades: [5, 9], fields: [bottom, height, field('Mức gấp', 0, 0, 1, 0.01)] }),
  spatial('vectorCoordinates', 'Vectơ theo thành phần', [A], (p, v) => line(pointAt(p, 0), add(pointAt(p, 0), position(v)), 'vector'),
    { group: 'Tọa độ và conic', mode: 'both', grades: [10, 12], fields: [field('uₓ', 3), field('uᵧ', 2), field('u𝓏', 0)] }),
]
