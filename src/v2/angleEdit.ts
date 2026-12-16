import type { AnglePick } from './angleHover.ts'
import { edgeKey, endpoints } from './boundary.ts'
import { lockPointAngle, patchObject, placeTool, session, valueOf } from './editor.ts'
import { isAngleEndpoint, type Construction, type DocumentV2, type Polygon, type Result } from './model.ts'
import { editablePolygon, freePolygon, intersectsItself, polygonVertexIds } from './polygonEdit.ts'
import { markAngle, polygonCorner } from './tools/common.ts'
import { resolveObjects, toolsById } from './tools/index.ts'
import { angle, deg, sub, type Vec } from './vector.ts'

type AngleRefs = [string, string, string]
type TriangleCorner = Extract<AnglePick, { polygon: string }> | { refs: AngleRefs; opposite: string }
export type FixedSide = 0 | 2
export type TriangleLine = 'altitude' | 'median'

function polygonIndices(polygon: Polygon, index: number): [number, number, number] {
  const count = polygon.points.length
  return [(index + count - 1) % count, index, (index + 1) % count]
}

function sizeOf([a, vertex, b]: [Vec, Vec, Vec], reflex: boolean) {
  const size = deg(angle(sub(a, vertex), sub(b, vertex)))
  return reflex ? 360 - size : size
}

export function describeAngle(document: DocumentV2, results: Map<string, Result>, pick: AnglePick) {
  const named = (id: string) => document.objects.find((item) => item.id === id)?.name
  let arms: [Vec, Vec, Vec], reflex = false, names: string[], ids: (string | undefined)[], defaultFixed: FixedSide = 0
  if ('polygon' in pick) {
    const polygon = valueOf(results, pick.polygon)
    const figure = document.objects.find((item) => item.id === pick.polygon)
    if (polygon?.kind !== 'polygon' || !figure) throw new Error('Góc không còn trên bản vẽ.')
    const corner = polygonCorner(polygon, pick.index)
    arms = corner.arms
    reflex = corner.reflex
    const vertices = polygonVertexIds(document, results, figure, polygon)
    const indices = polygonIndices(polygon, pick.index)
    ids = indices.map((index) => vertices[index])
    names = ids.map((id, i) => (id && named(id)) || `Đỉnh ${indices[i] + 1}`)
    defaultFixed = 2
  } else {
    const [a, vertex, b] = pick.refs.map((id) => valueOf(results, id))
    if (a?.kind !== 'point' || vertex?.kind !== 'point' || b?.kind !== 'point') throw new Error('Góc không còn trên bản vẽ.')
    arms = [a.at, vertex.at, b.at]
    ids = pick.refs
    names = pick.refs.map((id, i) => named(id) || `Điểm ${i + 1}`)
  }
  const mark = markAngle(...arms, false, 1, true, undefined, reflex)
  const [first, vertex, last] = ids
  const keepsAngle = (id: string | undefined, other: string | undefined) =>
    document.objects.some((item) => item.id === id && isAngleEndpoint(item) && item.refs[0] === other && item.refs[1] === vertex)
  if (keepsAngle(first, last)) defaultFixed = 2
  else if (keepsAngle(last, first)) defaultFixed = 0
  else if (!('polygon' in pick)) {
    const canMove = (id: string | undefined) => document.objects.some((item) => item.id === id
      && (item.op === 'point' || item.op === 'pointXY' || (item.op === 'endpointLength' && item.refs[0] === vertex)))
    if (canMove(first) && !canMove(last)) defaultFixed = 2
  }
  return { arms, ids, names, reflex, size: sizeOf(arms, reflex), label: [`${names[1]}–${names[0]}`, `${names[1]}–${names[2]}`] as const,
    defaultFixed, anchor: mark.at ?? arms[1] }
}

export function pickForMark(mark: Construction | undefined): AnglePick | undefined {
  if (mark?.op === 'polygonAngle') return { polygon: mark.refs[0], index: mark.values[0] }
  if (mark?.op === 'degree' || mark?.op === 'rightMark') return { refs: mark.refs as AngleRefs }
}

export function angleMark(objects: Construction[], pick: AnglePick) {
  return objects.find((entry) => {
    if (entry.hidden) return false
    if ('polygon' in pick) return entry.op === 'polygonAngle' && entry.refs[0] === pick.polygon && entry.values[0] === pick.index
    return entry.op === 'degree' && entry.refs[1] === pick.refs[1]
      && entry.refs.includes(pick.refs[0]) && entry.refs.includes(pick.refs[2])
  })
}

export function applyAngle(document: DocumentV2, pick: AnglePick, size: number, fixed: FixedSide) {
  const minor = size > 180 ? 360 - size : size
  if (!Number.isFinite(size) || minor < 0.001 || minor > 179.999 || (!('polygon' in pick) && size >= 180)) {
    throw new Error('Nhập góc lớn hơn 0° và khác 180°. Góc từ hai tia phải nhỏ hơn 180°.')
  }
  let next = document
  let refs: AngleRefs
  let flip = false
  if ('polygon' in pick) {
    const results = resolveObjects(document.objects)
    const figure = document.objects.find((item) => item.id === pick.polygon)
    const polygon = valueOf(results, pick.polygon)
    if (!figure || polygon?.kind !== 'polygon') throw new Error('Góc không còn trên bản vẽ.')
    const corner = polygonCorner(polygon, pick.index)
    if (editablePolygon(figure)) {
      const editable = freePolygon(document, figure, polygon)
      next = editable.document
      const offsets = polygonIndices(polygon, pick.index)
      refs = offsets.map((index) => editable.refs[index]) as AngleRefs
      flip = corner.reflex !== (size > 180)
    } else {
      if (Math.abs(size - sizeOf(corner.arms, corner.reflex)) > 1e-7) {
        throw new Error(`Góc này phụ thuộc vào ràng buộc của hình “${figure.name}”.`)
      }
      return keepAngleMark(document, pick)
    }
  } else refs = pick.refs
  if (next.objects.length > 3000) throw new Error('Bản vẽ đã đạt giới hạn 3.000 đối tượng.')
  const validateShape = 'polygon' in pick ? (candidate: DocumentV2) => {
    const updated = valueOf(resolveObjects(candidate.objects), pick.polygon)
    if (updated?.kind !== 'polygon' || intersectsItself(updated.points)) throw new Error('Góc đã nhập làm các cạnh của hình giao nhau.')
    const corner = polygonCorner(updated, pick.index)
    if (Math.abs(sizeOf(corner.arms, corner.reflex) - size) > 1e-7) throw new Error('Góc đã nhập không phù hợp với thứ tự các cạnh của hình.')
  } : undefined
  next = lockPointAngle(next, [refs[fixed], refs[1], refs[2 - fixed]], minor, flip, true, validateShape)
  return keepAngleMark(next, pick)
}

export function keepAngleMark(document: DocumentV2, pick: AnglePick) {
  const existing = angleMark(document.objects, pick)
  if (existing) {
    const index = 'polygon' in pick ? 1 : 0
    const values = existing.values.map((value, i) => i === index ? 0 : value)
    return { document: values[index] === existing.values[index] ? document : patchObject(document, existing.id, { values }), id: existing.id }
  }
  const choice = 'polygon' in pick ? session(toolsById.get('polygonAngle')!, [pick.polygon]) : session(toolsById.get('degree')!, pick.refs)
  if ('polygon' in pick) choice.values[0] = pick.index
  return placeTool(document, choice, [0, 0, 0])
}

export function triangleCorner(document: DocumentV2, results: Map<string, Result>, pick: AnglePick): TriangleCorner | undefined {
  if ('polygon' in pick) {
    const shape = valueOf(results, pick.polygon)
    return shape?.kind === 'polygon' && shape.closed && shape.points.length === 3 ? pick : undefined
  }
  const [a, vertex, b] = pick.refs
  const edges = new Map<string, string>()
  for (const item of document.objects) {
    if (item.hidden) continue
    const shape = valueOf(results, item.id)
    if (shape?.kind === 'polygon' && shape.closed && shape.points.length === 3) {
      const ids = polygonVertexIds(document, results, item, shape)
      const index = ids.indexOf(vertex)
      if (index >= 0 && ids.includes(a) && ids.includes(b)) return { polygon: item.id, index }
    }
    if (shape?.kind === 'line' && shape.extent === 'segment') {
      const ends = endpoints(item)
      if (ends) edges.set(edgeKey(...ends), item.id)
    }
  }
  const opposite = edges.get(edgeKey(a, b))
  if (opposite && edges.has(edgeKey(a, vertex)) && edges.has(edgeKey(vertex, b))) return { ...pick, opposite }
}

export function constructBisector(document: DocumentV2, pick: AnglePick) {
  const triangle = triangleCorner(document, resolveObjects(document.objects), pick)
  const corner = triangle ?? pick
  const tool = 'polygon' in corner ? (triangle ? 'triangleBisector' : 'polygonBisector') : (triangle ? 'triangleBisectorPoints' : 'bisector')
  const construction = session(toolsById.get(tool)!, 'polygon' in corner ? [corner.polygon] : corner.refs)
  if ('polygon' in corner) construction.values[0] = corner.index
  const bisector = placeTool(document, construction, [0, 0, 0])
  return triangle ? withFoot(bisector) : bisector
}

export function constructTriangleLine(document: DocumentV2, triangle: TriangleCorner, kind: TriangleLine) {
  const polygon = 'polygon' in triangle
  const id = polygon ? (kind === 'altitude' ? 'triangleAltitude' : 'triangleMedian') : kind
  const tool = toolsById.get(id)!
  // Chân có thể đang trùng với một đỉnh ở tam giác vuông nhưng vẫn cần ID riêng để chạy theo khi kéo.
  const construction = session({ ...tool, parts: false }, polygon ? [triangle.polygon] : [triangle.refs[1], triangle.opposite])
  if (polygon) construction.values[0] = triangle.index
  return withFoot(placeTool(document, construction, [0, 0, 0]))
}

function withFoot(segment: ReturnType<typeof placeTool>) {
  const foot = session(toolsById.get('part')!, [segment.id])
  foot.values[1] = 1
  return { document: placeTool(segment.document, foot, [0, 0, 0]).document, id: segment.id }
}
