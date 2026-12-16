import type { Curve, Line } from './model.ts'
import { line, positive } from './geometry.ts'
import { EPS, TAU, add, normal2, scale, sub, type Vec } from './vector.ts'

function sample(fn: (t: number) => Vec, from: number, to: number, count = 120) {
  return Array.from({ length: count + 1 }, (_, i) => fn(from + (to - from) * i / count))
}

export function fitConic(points: Vec[]): number[] {
  const ox = points.reduce((sum, p) => sum + p[0], 0) / 5
  const oy = points.reduce((sum, p) => sum + p[1], 0) / 5
  const size = Math.max(...points.map(([x, y]) => Math.hypot(x - ox, y - oy)))
  positive(size)
  const matrix = points.map(([px, py]) => {
    const x = (px - ox) / size
    const y = (py - oy) / size
    return [x * x, x * y, y * y, x, y, 1]
  })
  const pivots: number[] = []
  for (let col = 0; col < 6 && pivots.length < 5; col++) {
    const i = pivots.length
    let pivot = i
    for (let j = i + 1; j < 5; j++) if (Math.abs(matrix[j][col]) > Math.abs(matrix[pivot][col])) pivot = j
    if (Math.abs(matrix[pivot][col]) < EPS) continue
    ;[matrix[i], matrix[pivot]] = [matrix[pivot], matrix[i]]
    const divisor = matrix[i][col]
    matrix[i] = matrix[i].map((v) => v / divisor)
    for (let row = 0; row < 5; row++) if (row !== i) {
      const factor = matrix[row][col]
      matrix[row] = matrix[row].map((v, j) => v - factor * matrix[i][j])
    }
    pivots.push(col)
  }
  if (pivots.length < 5) throw new Error('Năm điểm chưa xác định được một conic duy nhất.')
  const free = [0, 1, 2, 3, 4, 5].find((col) => !pivots.includes(col))!
  const coefficients = Array<number>(6).fill(0)
  coefficients[free] = 1
  pivots.forEach((col, row) => { coefficients[col] = -matrix[row][free] })
  const [a, b, c, d, e, f] = coefficients
  const dx = d * size - 2 * a * ox - b * oy
  const dy = e * size - b * ox - 2 * c * oy
  return [a, b, c, dx, dy, a * ox ** 2 + b * ox * oy + c * oy ** 2 - size * (d * ox + e * oy) + f * size ** 2]
}

export function conic(quadratic: number[]): Curve {
  const [a, b, c, d, e, f] = quadratic
  const theta = Math.atan2(b, a - c) / 2
  let u: Vec = [Math.cos(theta), Math.sin(theta), 0]
  let v = normal2(u)
  const coefficient = ([x, y]: Vec) => a * x * x + b * x * y + c * y * y
  let l = coefficient(u)
  let m = coefficient(v)
  let g = d * u[0] + e * u[1]
  let h = d * v[0] + e * v[1]
  const tolerance = EPS * Math.max(Math.abs(l), Math.abs(m))
  if (!tolerance) throw new Error('Dữ kiện chỉ xác định một đường thẳng.')
  const at = (x: number, y: number) => add(scale(u, x), scale(v, y))
  const guides: Line[] = []
  let paths: Vec[][]
  let foci: Vec[]
  if (Math.abs(l) <= tolerance || Math.abs(m) <= tolerance) {
    if (Math.abs(l) <= tolerance) { [u, v] = [v, u]; [l, m] = [m, l]; [g, h] = [h, g] }
    if (Math.abs(h) <= tolerance) throw new Error('Conic suy biến thành đường thẳng.')
    const x = -g / (2 * l)
    const y = -(f - g * g / (4 * l)) / h
    const p = -h / (4 * l)
    const span = Math.min(100, Math.max(12, Math.abs(p) * 9))
    paths = [sample((t) => at(x + t, y + t * t / (4 * p)), -span, span)]
    foci = [at(x, y + p)]
    guides.push(line(at(x, y - p), at(x + 1, y - p)))
  } else {
    const x = -g / (2 * l)
    const y = -h / (2 * m)
    const rhs = -(f + (g * x + h * y) / 2)
    if (Math.abs(rhs) <= tolerance) throw new Error('Conic suy biến.')
    const sx = rhs / l
    const sy = rhs / m
    const ax = Math.sqrt(Math.abs(sx))
    const ay = Math.sqrt(Math.abs(sy))
    if (sx > 0 && sy > 0) {
      paths = [sample((t) => at(x + ax * Math.cos(t), y + ay * Math.sin(t)), 0, TAU)]
      const offset = Math.sqrt(Math.abs(sx - sy))
      foci = offset < EPS ? [at(x, y)] : sx >= sy ? [at(x + offset, y), at(x - offset, y)] : [at(x, y + offset), at(x, y - offset)]
      if (offset >= EPS) for (const sign of [-1, 1]) {
        if (sx >= sy) guides.push(line(at(x + sign * sx / offset, y), at(x + sign * sx / offset, y + 1)))
        else guides.push(line(at(x, y + sign * sy / offset), at(x + 1, y + sign * sy / offset)))
      }
    } else if (sx * sy < 0) {
      const transversal = sx > 0
      const offset = Math.hypot(ax, ay)
      paths = [-1, 1].map((sign) => sample((t) => transversal
        ? at(x + sign * ax * Math.cosh(t), y + ay * Math.sinh(t))
        : at(x + ax * Math.sinh(t), y + sign * ay * Math.cosh(t)), -5, 5, 180))
      foci = transversal ? [at(x + offset, y), at(x - offset, y)] : [at(x, y + offset), at(x, y - offset)]
      for (const sign of [-1, 1]) {
        guides.push(line(at(x, y), at(x + ax, y + sign * ay)))
        if (transversal) guides.push(line(at(x + sign * sx / offset, y), at(x + sign * sx / offset, y + 1)))
        else guides.push(line(at(x, y + sign * sy / offset), at(x + 1, y + sign * sy / offset)))
      }
    } else throw new Error('Phương trình chưa xác định một conic thực.')
  }
  return { kind: 'curve', paths, guides, foci, quadratic }
}

export function focalConic(type: 'ellipse' | 'hyperbola', first: Vec, second: Vec, point: Vec) {
  const midpoint = scale(add(first, second), 0.5)
  const axis = sub(second, first)
  const focal = Math.hypot(...axis) / 2
  const distances = [Math.hypot(...sub(point, first)), Math.hypot(...sub(point, second))]
  const a = (type === 'ellipse' ? distances[0] + distances[1] : Math.abs(distances[0] - distances[1])) / 2
  const b = Math.sqrt(positive(type === 'ellipse' ? a * a - focal * focal : focal * focal - a * a))
  return centeredConic(type, midpoint, Math.atan2(axis[1], axis[0]), a, b)
}

export function centeredConic(type: 'ellipse' | 'hyperbola', [x, y]: Vec, theta: number, a: number, b: number) {
  const t = 1 / positive(a) ** 2
  const s = (type === 'ellipse' ? 1 : -1) / positive(b) ** 2
  const cos = Math.cos(theta)
  const sin = Math.sin(theta)
  const A = t * cos ** 2 + s * sin ** 2
  const B = 2 * (t - s) * cos * sin
  const C = t * sin ** 2 + s * cos ** 2
  return conic([A, B, C, -2 * A * x - B * y, -B * x - 2 * C * y, A * x * x + B * x * y + C * y * y - 1])
}
