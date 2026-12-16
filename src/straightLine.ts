import { segmentEndpoints, segmentMembers, type LineRef } from './geometry.ts'
import type { TriangleDrawing } from './triangleDrawing.ts'

export type LineSpan = [number, number]

export function straightLine(drawing: TriangleDrawing, base: LineRef) {
  const endpoints = segmentEndpoints(drawing, base)
  if (!endpoints) return undefined

  const members = segmentMembers(drawing, base, endpoints)
  const points = [...members].sort((a, b) => a - b)
  const segments: LineSpan[] = []
  points.forEach((start, index) => {
    for (let i = index + 1; i < points.length; i++) segments.push([start, points[i]])
  })
  return { endpoints, points, segments }
}
