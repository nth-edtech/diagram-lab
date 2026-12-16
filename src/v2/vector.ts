export type Vec = [number, number, number]

export const ZERO: Vec = [0, 0, 0]
export const X: Vec = [1, 0, 0]
export const Z: Vec = [0, 0, 1]
export const EPS = 1e-9
export const TAU = 2 * Math.PI
export const rad = (degrees: number) => degrees * Math.PI / 180
export const deg = (radians: number) => radians * 180 / Math.PI
export const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
export const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k]
export const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
export const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export const length = (a: Vec) => Math.hypot(...a)
export const distance = (a: Vec, b: Vec) => length(sub(a, b))
export const lerp = (a: Vec, b: Vec, t: number) => add(a, scale(sub(b, a), t))
export const nearZero = (x: number, relativeTo = 1) => Math.abs(x) <= EPS * Math.max(1, relativeTo)
export const normal2 = ([x, y]: Vec): Vec => [-y, x, 0]
export const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))

export function unit(a: Vec): Vec {
  const n = length(a)
  if (n <= EPS) throw new Error('Các điểm hoặc hướng phải phân biệt.')
  return scale(a, 1 / n)
}

export function angle(a: Vec, b: Vec) {
  const u = unit(a)
  const v = unit(b)
  return Math.atan2(length(cross(u, v)), dot(u, v))
}

export function rotate2(a: Vec, radians: number): Vec {
  const c = Math.cos(radians)
  const s = Math.sin(radians)
  return [a[0] * c - a[1] * s, a[0] * s + a[1] * c, a[2]]
}

export function center(points: Vec[]) {
  return scale(points.reduce(add, ZERO), 1 / points.length)
}

export function basis(normal: Vec): [Vec, Vec] {
  const n = unit(normal)
  const u = Math.abs(n[0]) < 0.9 ? unit(sub(X, scale(n, n[0]))) : unit(cross(Z, n))
  return [u, cross(n, u)]
}
