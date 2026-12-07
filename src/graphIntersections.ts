import type { Bounds, Coordinate } from './triangleDrawing.ts'

type FunctionValue = (x: number) => number
type Sample = { x: number; y: number; delta: number }

const samplesPerView = 1024
const refinements = 52
const accuracy = 1e-10

export function graphIntersections(first: FunctionValue, second: FunctionValue, [left, top, right, bottom]: Bounds) {
  function sample(x: number): Sample {
    const a = first(x)
    const b = second(x)
    return { x, y: a / 2 + b / 2, delta: a - b }
  }

  const results: Coordinate[] = []
  function record({ x, y, delta }: Sample) {
    if (Number.isFinite(delta) && bottom - accuracy <= y && y <= top + accuracy
        && Math.abs(delta) <= accuracy * Math.max(1, Math.abs(y))) results.push([x, y])
  }

  function crossing(a: Sample, b: Sample) {
    if (!Number.isFinite(a.delta) || !Number.isFinite(b.delta) || Math.sign(a.delta) === Math.sign(b.delta)) return
    if (a.delta === 0 || b.delta === 0) return record(a.delta === 0 ? a : b)
    for (let i = 0; i < refinements; i++) {
      const mid = sample((a.x + b.x) / 2)
      if (!Number.isFinite(mid.delta)) return
      if (!mid.delta) return record(mid)
      if (Math.sign(mid.delta) === Math.sign(a.delta)) a = mid
      else b = mid
    }
    // Đổi dấu qua tiệm cận chỉ có ý nghĩa khi hai giá trị thực sự tiến sát nhau.
    record(Math.abs(a.delta) < Math.abs(b.delta) ? a : b)
  }

  function domainEdge(inside: Sample, outside: Sample) {
    for (let i = 0; i < refinements; i++) {
      const mid = sample((inside.x + outside.x) / 2)
      if (Number.isFinite(mid.delta)) inside = mid
      else outside = mid
    }
    if (inside.delta === 0) record(inside)
  }

  const samples = Array.from({ length: samplesPerView + 1 }, (_, i) => sample(left + (right - left) * i / samplesPerView))
  const equal = (point: Sample) => Math.abs(point.delta) <= 32 * Number.EPSILON * Math.max(1, Math.abs(point.y))
  const shared = new Set<number>()
  for (let i = 1; i < samples.length - 1; i++) {
    if (equal(samples[i - 1]) && equal(samples[i]) && equal(samples[i + 1])) {
      shared.add(i - 1).add(i).add(i + 1)
    }
  }
  for (let i = 0; i < samples.length; i++) {
    if (shared.has(i)) continue
    const current = samples[i]
    const previous = samples[i - 1]
    const next = samples[i + 1]
    if (current.delta === 0) record(current)
    if (previous && !shared.has(i - 1)) {
      if (Number.isFinite(previous.delta) !== Number.isFinite(current.delta)) {
        if (Number.isFinite(current.delta)) domainEdge(current, previous)
        else domainEdge(previous, current)
      } else crossing(previous, current)
    }
    if (!previous || !next || shared.has(i - 1) || shared.has(i + 1)) continue
    const sign = Math.sign(current.delta)
    const height = Math.abs(current.delta)
    if (!sign || sign !== Math.sign(previous.delta) || sign !== Math.sign(next.delta)
        || height > Math.abs(previous.delta) || height > Math.abs(next.delta)
        || (height === Math.abs(previous.delta) && height === Math.abs(next.delta))) continue

    // Tìm cực trị của hiệu để bắt cả tiếp xúc và hai nghiệm rất gần nhau.
    let a = previous.x
    let b = next.x
    for (let step = 0; step < refinements; step++) {
      const u = sample((2 * a + b) / 3)
      const v = sample((a + 2 * b) / 3)
      if (sign * u.delta <= sign * v.delta) b = v.x
      else a = u.x
    }
    const extreme = sample((a + b) / 2)
    if (sign * extreme.delta < 0) {
      crossing(previous, extreme)
      crossing(extreme, next)
    } else record(extreme)
  }

  const points: Coordinate[] = []
  results.sort(([x], [other]) => x - other)
  for (const point of results) {
    const previous = points.at(-1)
    if (!previous || point[0] - previous[0] > (right - left) * 1e-7) points.push(point)
  }
  return { points, overlap: [...shared].some((index) => bottom <= samples[index].y && samples[index].y <= top) }
}
