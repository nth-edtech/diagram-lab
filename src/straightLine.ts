import { isLineMember, segmentEndpoints, type LineRef } from './geometry.ts'
import type { TriangleDrawing } from './triangleDrawing.ts'

export type LineSpan = [number, number]

export function straightLine(drawing: TriangleDrawing, base: LineRef) {
  const endpoints = segmentEndpoints(drawing, base)
  if (!endpoints) return undefined

  const members = new Set(endpoints)
  for (const [id, constraint] of Object.entries(drawing.geometry?.constraints ?? {})) {
    if (!isLineMember(constraint, base)) continue
    members.add(Number(id))
    if (constraint.kind === 'split') members.add(constraint.outer)
  }
  const points = [...members].sort((a, b) => a - b)
  const segments: LineSpan[] = []
  points.forEach((start, index) => {
    for (let i = index + 1; i < points.length; i++) segments.push([start, points[i]])
  })
  return { endpoints, points, segments }
}
