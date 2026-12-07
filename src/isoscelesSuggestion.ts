import { drawingLine, drawingPositions, geometryIssue, incidentSegments, pointOnSegment, positionOf,
  segmentProjection, slidePoint, snapRadius, splitEndpoints, type EqualSidesMark } from './geometry.ts'
import { straightLine } from './straightLine.ts'
import type { Coordinate, TriangleDrawing } from './triangleDrawing.ts'

export function isoscelesSuggestion(drawing: TriangleDrawing, index: number, pointer: Coordinate,
  pixels: (a: Coordinate, b: Coordinate) => number): { point: Coordinate; mark: EqualSidesMark } | undefined {
  const constraint = drawing.geometry?.constraints?.[index]
  if (!constraint || constraint.kind === 'intersection') return undefined
  const incident = incidentSegments(drawing, index)
  if (!incident.size) return undefined

  const resolve = drawingPositions(drawing)
  const ends = constraint.kind === 'split' ? splitEndpoints(drawing, index, constraint)?.map(resolve)
    : drawingLine(drawing, constraint.base, resolve)
  const [a, b] = ends ?? []
  if (!a || !b) return undefined
  const lineEnds: [Coordinate, Coordinate] = [a, b]
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  if (length < 1e-8) return undefined

  const line = straightLine(drawing, constraint.base)
  if (!line) return undefined
  const members = new Set(line.points)
  const target = segmentProjection(pointer, a, b).position
  let nearest = snapRadius
  let best: ReturnType<typeof isoscelesSuggestion>

  function offer(along: number, fixedAlong: number, mark: EqualSidesMark) {
    if (!Number.isFinite(along) || Math.abs(along - fixedAlong) * length < 0.08) return
    const point = pointOnSegment(...lineEnds, along)
    const offset = pixels(point, target)
    if (!(offset < nearest)) return

    const snapped = slidePoint(drawing, index, point)
    const actual = positionOf(snapped, index)
    if (!actual || Math.hypot(actual[0] - point[0], actual[1] - point[1]) > 1e-8 || geometryIssue(snapped)) return
    nearest = offset
    best = { point, mark }
  }

  for (const [apex, movingSide] of incident) {
    const top = resolve(apex)
    if (!top) continue
    const projection = segmentProjection(top, a, b)
    if (Math.hypot(top[0] - projection.position[0], top[1] - projection.position[1]) < 1e-8) continue

    for (const [fixed, fixedSide] of incidentSegments(drawing, apex)) {
      if (fixed === index || !members.has(fixed)) continue
      const foot = resolve(fixed)
      if (!foot) continue
      const base = segmentProjection(foot, a, b)
      if (Math.hypot(foot[0] - base.position[0], foot[1] - base.position[1]) > 1e-8) continue

      const radius = Math.hypot(top[0] - foot[0], top[1] - foot[1]) / length
      const offset = projection.along - base.along
      const atFixed: EqualSidesMark = { vertex: fixed, ends: [index, apex], bases: [constraint.base, fixedSide] }
      offer(base.along - radius, base.along, atFixed)
      offer(base.along + radius, base.along, atFixed)
      // Hai cạnh từ đỉnh đến đáy bằng nhau khi hai chân đối xứng qua hình chiếu.
      offer(base.along + 2 * offset, base.along, { vertex: apex, ends: [index, fixed], bases: [movingSide, fixedSide] })
      if (Math.abs(offset) > 1e-9) {
        offer(base.along + radius * radius / (2 * offset), base.along, { vertex: index, ends: [fixed, apex], bases: [constraint.base, movingSide] })
      }
    }
  }
  return best
}
