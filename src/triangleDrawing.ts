import { coordinateLimit, drawingPositions, extraGeometry, extraPointStart, geometryIssue, isShapeHidden, positionOf, projectOntoLine, readGeometry, visibleSides, type Geometry, type LegacySide } from './geometry.ts'

export { coordinateLimit, projectOntoLine }

export type Coordinate = [number, number]
export type Bounds = [number, number, number, number]

export type TriangleDrawing = {
  version: 1
  vertices: Coordinate[]
  stage: 'points' | 'triangle' | 'altitude'
  geometry?: Geometry
  hiddenSides?: LegacySide[]
  pointNames?: Record<number, string>
}

export const emptyDrawing: TriangleDrawing = { version: 1, vertices: [], stage: 'points' }
export const vertexNames = ['A', 'B', 'C'] as const
export const pointNameLimit = 24

const defaultBounds: Bounds = [-5.4, 4, 5.4, -3.4]
const minimumSeparation = 0.2

export function isCoordinate(value: unknown): value is Coordinate {
  return Array.isArray(value) && value.length === 2
    && value.every((axis) => typeof axis === 'number' && Number.isFinite(axis) && Math.abs(axis) <= coordinateLimit)
}

export function vertexIssue(vertices: Coordinate[]) {
  if (!vertices.every(isCoordinate)) return 'Tọa độ X và Y phải nằm trong khoảng −100 đến 100.'

  const [a, b, c] = vertices
  const distance = (start: Coordinate, end: Coordinate) => Math.hypot(end[0] - start[0], end[1] - start[1])
  if (!b) return null
  const ab = distance(a, b)
  if (ab < minimumSeparation) return 'Chọn các đỉnh cách xa nhau hơn.'
  if (!c) return null
  const ac = distance(a, c)
  const bc = distance(b, c)
  if (Math.min(ac, bc) < minimumSeparation) return 'Chọn các đỉnh cách xa nhau hơn.'

  const twiceArea = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
  if (twiceArea / Math.max(ab, ac, bc) < 0.08) return 'Ba đỉnh phải tạo thành một tam giác không thẳng hàng.'
  return null
}

export function pointName(drawing: TriangleDrawing, index: number) {
  return drawing.pointNames?.[index] ?? (index < extraPointStart ? vertexNames[index] : `P${index - extraPointStart + 1}`)
}

export function pointNameIssue(value: string) {
  if (!value.trim()) return 'Nhập tên điểm.'
  if (value.length > pointNameLimit || /[\p{Cc}\p{Cf}]/u.test(value)) {
    return `Tên điểm cần nằm trên một dòng và tối đa ${pointNameLimit} ký tự.`
  }
  return null
}

export function withPointName(drawing: TriangleDrawing, index: number, input: string) {
  const name = input.trim()
  if (!positionOf(drawing, index) || pointNameIssue(name)) return null
  if (pointName(drawing, index) === name) return drawing
  return { ...drawing, pointNames: { ...drawing.pointNames, [index]: name } }
}

export function readDrawing(source: string): TriangleDrawing {
  const data: unknown = JSON.parse(source)
  if (typeof data !== 'object' || data === null) throw new Error('Định dạng hình không hợp lệ.')

  const { version, vertices, stage, geometry, hiddenSides, pointNames } = data as Partial<TriangleDrawing>
  if (version !== 1 || !Array.isArray(vertices) || vertices.length > 3
      || !vertices.every(isCoordinate) || (stage !== 'points' && (vertices.length !== 3
        || (stage !== 'triangle' && stage !== 'altitude'))) || vertexIssue(vertices)) {
    throw new Error('Định dạng hình không hợp lệ.')
  }
  const drawing: TriangleDrawing = { version, vertices, stage: stage === 'points' && vertices.length === 3 ? 'triangle' : stage }
  if (hiddenSides !== undefined) {
    if (!Array.isArray(hiddenSides) || new Set(hiddenSides).size !== hiddenSides.length
        || !hiddenSides.every((side) => visibleSides(drawing).includes(side))
        || (drawing.stage === 'altitude' && hiddenSides.includes('BC'))) {
      throw new Error('Định dạng cạnh không hợp lệ.')
    }
    drawing.hiddenSides = hiddenSides
  }
  if (geometry !== undefined) drawing.geometry = readGeometry(geometry, drawing, isCoordinate)
  if (pointNames !== undefined) {
    if (typeof pointNames !== 'object' || pointNames === null || Array.isArray(pointNames)) {
      throw new Error('Định dạng tên điểm không hợp lệ.')
    }
    const entries = Object.entries(pointNames)
    const resolve = drawingPositions(drawing)
    for (const [index, name] of entries) {
      if (!/^\d+$/.test(index) || String(Number(index)) !== index || (!resolve(Number(index)) && !resolve.isUnavailable(Number(index)))
          || typeof name !== 'string' || pointNameIssue(name.trim())) {
        throw new Error('Định dạng tên điểm không hợp lệ.')
      }
    }
    drawing.pointNames = Object.fromEntries(entries.map(([index, name]) => [index, name.trim()]))
  }
  if ((!vertices.length && !drawing.geometry?.points.some(Boolean)) || geometryIssue(drawing)) {
    throw new Error('Định dạng hình không hợp lệ.')
  }
  return drawing
}

export function drawingBounds(drawing: TriangleDrawing): Bounds {
  const { vertices, stage } = drawing
  const geometry = extraGeometry(drawing)
  const resolve = drawingPositions(drawing)
  const locations = [...vertices]
  geometry.points.forEach((_, i) => {
    const position = resolve(i + extraPointStart)
    if (position) locations.push(position)
  })
  for (const [id, shape] of geometry.shapes.entries()) {
    if (shape.kind !== 'circle' || isShapeHidden(drawing, id)) continue
    const center = resolve(shape.start)
    const edge = resolve(shape.end)
    if (!center || !edge) continue
    const [x, y] = center
    const [edgeX, edgeY] = edge
    const radius = Math.hypot(x - edgeX, y - edgeY)
    locations.push([x - radius, y - radius], [x + radius, y + radius])
  }
  if (stage === 'altitude') {
    const [a, b, c] = vertices
    locations.push(projectOntoLine(a, b, c))
  }

  return locations.reduce<Bounds>(([left, top, right, bottom], [x, y]) => [
    Math.min(left, x - 0.65),
    Math.max(top, y + 0.65),
    Math.max(right, x + 0.65),
    Math.min(bottom, y - 0.65),
  ], defaultBounds)
}
