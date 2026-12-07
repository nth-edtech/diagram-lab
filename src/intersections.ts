import type { Coordinate } from './triangleDrawing.ts'

type Circle = { center: Coordinate; radius: number }

function chord(center: Coordinate, direction: Coordinate, radius: number, offset: number): Coordinate[] {
  const gap = radius - offset
  if (gap < -1e-10 * Math.max(1, radius, offset)) return []
  const half = Math.sqrt(Math.max(0, gap) * (radius + offset))
  return [-half, half].map((step) => [center[0] + step * direction[0], center[1] + step * direction[1]])
}

export function intersectLineCircle([a, b]: [Coordinate, Coordinate], { center, radius }: Circle) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const length = Math.hypot(dx, dy)
  if (length < 1e-9) return []
  const ux = dx / length
  const uy = dy / length
  const along = (center[0] - a[0]) * ux + (center[1] - a[1]) * uy
  const foot: Coordinate = [a[0] + along * ux, a[1] + along * uy]
  return chord(foot, [ux, uy], radius, Math.hypot(foot[0] - center[0], foot[1] - center[1]))
}

export function intersectCircles(first: Circle, second: Circle) {
  const [x, y] = first.center
  const dx = second.center[0] - x
  const dy = second.center[1] - y
  const distance = Math.hypot(dx, dy)
  if (distance < 1e-9) return []
  const ux = dx / distance
  const uy = dy / distance
  const along = (distance ** 2 + (first.radius - second.radius) * (first.radius + second.radius)) / (2 * distance)
  return chord([x + along * ux, y + along * uy], [-uy, ux], first.radius, Math.abs(along))
}
