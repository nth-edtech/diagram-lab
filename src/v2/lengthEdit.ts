import { checkLength, describePointConstraint, lockPointLength, patchObject, placeTool, session, validateEdit, validateLockedAngles, valueOf } from './editor.ts'
import { node, unitInCm, type Construction, type DocumentV2, type Polygon, type Result } from './model.ts'
import { editablePolygon, freePolygon, intersectsItself, vertexParts } from './polygonEdit.ts'
import { resolveObjects, toolsById } from './tools/index.ts'
import { add, clamp, distance, dot, EPS, lerp, scale, sub, unit, type Vec } from './vector.ts'

export type LengthPick = { edge: string } | { polygon: string; index: number }
export type FixedEnd = 0 | 1

export function pickForLength(document: DocumentV2, results: Map<string, Result>, id: string, at: Vec): LengthPick | undefined {
  const source = document.objects.find((item) => item.id === id)
  const edge = source?.op === 'measurelength' ? source.refs[0] : id
  const value = valueOf(results, edge)
  if (value?.kind === 'line' && value.extent === 'segment') return { edge }
  if (value?.kind !== 'polygon' || !value.closed) return
  let nearest = 10 / document.view.zoom
  let result: LengthPick | undefined
  value.points.forEach((a, index, vertices) => {
    const b = vertices[(index + 1) % vertices.length]
    const d = sub(b, a)
    const square = dot(d, d)
    if (square <= EPS * EPS) return
    const gap = distance(at, lerp(a, b, clamp(dot(sub(at, a), d) / square, 0, 1)))
    if (gap < nearest) { nearest = gap; result = { polygon: id, index } }
  })
  return result
}

function sourceOf(document: DocumentV2, pick: LengthPick): LengthPick {
  if ('polygon' in pick) return pick
  const child = document.objects.find((item) => item.id === pick.edge)
  return child?.op === 'part' && child.values[0] === 1 ? { polygon: child.refs[0], index: child.values[1] } : pick
}

export function describeLength(document: DocumentV2, results: Map<string, Result>, pick: LengthPick) {
  const source = sourceOf(document, pick)
  const named = (id: string) => document.objects.find((item) => item.id === id)?.name
  let ends: [Vec, Vec]
  let label: [string, string]
  let ids: [string | undefined, string | undefined]
  if ('polygon' in source) {
    const value = valueOf(results, source.polygon)
    const figure = document.objects.find((item) => item.id === source.polygon)
    if (value?.kind !== 'polygon' || !figure || !value.points[source.index]) throw new Error('Cạnh không còn trên bản vẽ.')
    const next = (source.index + 1) % value.points.length
    ends = [value.points[source.index], value.points[next]]
    const parts = vertexParts(document, figure.id)
    const name = (index: number) => (figure.op === 'polygon' ? named(figure.refs[index]) : parts.get(index)?.name) || `Đỉnh ${index + 1}`
    label = [name(source.index), name(next)]
    ids = figure.op === 'polygon' ? [figure.refs[source.index], figure.refs[next]] : [parts.get(source.index)?.id, parts.get(next)?.id]
  } else {
    const object = document.objects.find((item) => item.id === source.edge)
    const value = valueOf(results, source.edge)
    if (!object || value?.kind !== 'line' || value.extent !== 'segment') throw new Error('Cạnh không còn trên bản vẽ.')
    ends = [value.a, value.b]
    const refs = object.op === 'subsegment' ? object.refs.slice(1) : object.refs
    label = [named(refs[0]) || 'Đầu thứ nhất', named(refs[1]) || 'Đầu thứ hai']
    ids = [refs[0], refs[1]]
  }
  const [first, second] = ids.map((id) => document.objects.find((item) => item.id === id))
  const freelyMovable = (item?: Construction) => item && ['point', 'pointXY'].includes(item.op)
  const tiedTo = (item: Construction | undefined, anchor: Construction | undefined) =>
    Boolean(item && anchor && ((item.op === 'angleEndpoint' && item.refs[1] === anchor.id)
      || (item.op === 'angleLengthEndpoint' && item.refs[2] === anchor.id)
      || (item.op === 'endpointLength' && item.refs[0] === anchor.id)))
  const defaultFixed: FixedEnd = tiedTo(first, second) || (!tiedTo(second, first) && freelyMovable(first) && !freelyMovable(second)) ? 1 : 0
  return { source, ends, ids, label, defaultFixed, anchor: lerp(...ends, 0.5), size: distance(...ends) / unitInCm[document.unit] }
}

function changeFixedSegment(document: DocumentV2, segment: Construction, ends: [Vec, Vec], size: number, fixed: FixedEnd) {
  if (Math.abs(size - segment.values[0]) < EPS) return document
  const before = resolveObjects(document.objects)
  let next = patchObject(document, segment.id, { values: [size, segment.values[1]] })
  if (fixed === 1) {
    const start = document.objects.find((item) => item.id === segment.refs[0])
    if (!start) throw new Error('Đầu mút cần dịch không còn trên bản vẽ.')
    if (!['point', 'pointXY'].includes(start.op)) throw new Error(describePointConstraint(document, start))
    const at = add(ends[1], scale(unit(sub(ends[0], ends[1])), size))
    next = patchObject(next, start.id, { values: start.op === 'pointXY' ? at.slice(0, 2) : at })
  }
  validateLockedAngles(document, before, resolveObjects(next.objects))
  return next
}

const presetLengths: Record<string, number[]> = {
  square: [3], rightIsosceles: [3], equilateral: [3], regular: [4],
  isosceles: [3, 4], parallelogram: [3, 4, 5], trapezoid: [3, 4, 5], rhombus: [3, 4],
}

function resizePreset(document: DocumentV2, figure: Construction, polygon: Polygon, index: number, fixed: FixedEnd, size: number, ratio: number) {
  const fields = figure.op === 'rectangle' ? [3 + index % 2]
    : figure.op === 'rightTriangle' ? [[3], [3, 4], [4]][index]
      : presetLengths[figure.op]
  if (!fields) throw new Error(`Độ dài cạnh phụ thuộc vào ràng buộc của hình “${figure.name}”.`)
  const vertex = (index + fixed) % polygon.points.length
  const values = figure.values.map((value, i) => fields.includes(i) ? value * ratio : value)
  const staged = patchObject(document, figure.id, { values })
  const resized = valueOf(resolveObjects(staged.objects), figure.id)
  if (resized?.kind !== 'polygon') throw new Error(`Độ dài ${size} cm vượt phạm vi của hình mẫu.`)
  const offset = sub(polygon.points[vertex], resized.points[vertex])
  const placed = patchObject(staged, figure.id, { values: values.map((value, i) => i < 3 ? value + offset[i] : value) })
  validateEdit(document, placed, figure.id)
  return placed
}

export function showLength(document: DocumentV2, pick: LengthPick) {
  return editLength(document, pick)
}

export function applyLength(document: DocumentV2, pick: LengthPick, size: number, fixed: FixedEnd) {
  checkLength(size)
  return editLength(document, pick, { size, fixed })
}

function editLength(document: DocumentV2, pick: LengthPick, change?: { size: number; fixed: FixedEnd }) {
  const before = resolveObjects(document.objects)
  const { source, ends, label } = describeLength(document, before, pick)
  let next = document
  let id: string
  if ('polygon' in source) {
    const figure = document.objects.find((item) => item.id === source.polygon)
    const polygon = valueOf(before, source.polygon)
    if (!figure || polygon?.kind !== 'polygon') throw new Error('Cạnh không còn trên bản vẽ.')
    const currentSize = distance(...ends)
    if (change && editablePolygon(figure)) {
      const { fixed, size } = change
      const materialized = freePolygon(document, figure, polygon)
      const endpoints = [materialized.refs[source.index], materialized.refs[(source.index + 1) % polygon.points.length]]
      next = lockPointLength(materialized.document, endpoints[fixed], endpoints[1 - fixed], size)
      const updated = valueOf(resolveObjects(next.objects), figure.id)
      if (updated?.kind !== 'polygon' || intersectsItself(updated.points)) throw new Error('Độ dài mới làm các cạnh của hình giao nhau.')
    } else if (change && Math.abs(change.size - currentSize) > EPS) {
      next = resizePreset(document, figure, polygon, source.index, change.fixed, change.size, change.size / currentSize)
    }
    const side = next.objects.find((item) => item.op === 'part' && item.refs[0] === figure.id && item.values[0] === 1 && item.values[1] === source.index)
    if (side) id = side.id
    else {
      const part = node('part', [figure.id], [1, source.index], label.join('–'))
      next = { ...next, objects: [...next.objects, part] }
      id = part.id
    }
  } else {
    id = source.edge
    const edge = document.objects.find((item) => item.id === id)
    if (!edge) throw new Error('Cạnh không còn trên bản vẽ.')
    if (change && edge.op === 'fixedSegment') next = changeFixedSegment(document, edge, ends, change.size, change.fixed)
    else if (change && (edge.op === 'segment' || edge.op === 'subsegment')) {
      const { fixed, size } = change
      const refs = edge.op === 'subsegment' ? edge.refs.slice(1) : edge.refs
      next = lockPointLength(document, refs[fixed], refs[1 - fixed], size)
    } else if (change && Math.abs(change.size - distance(...ends)) > EPS) {
      throw new Error('Độ dài cạnh này phụ thuộc vào một phép dựng đã có.')
    }
  }
  if (change) {
    const { fixed, size } = change
    const after = resolveObjects(next.objects)
    validateLockedAngles(document, before, after)
    const edge = valueOf(after, id)
    const tolerance = 1e-7 * Math.max(1, size)
    const destination = add(ends[fixed], scale(unit(sub(ends[1 - fixed], ends[fixed])), size))
    const actual = edge?.kind === 'line' ? [edge.a, edge.b] : undefined
    if (!actual || distance(actual[fixed], ends[fixed]) > tolerance || distance(actual[1 - fixed], destination) > tolerance) {
      throw new Error('Độ dài mới xung đột với ràng buộc của cạnh.')
    }
  }
  const measure = next.objects.find((item) => item.op === 'measurelength' && item.refs[0] === id && !item.hidden)
  if (measure) return { document: measure.values[0] === 0 ? next : patchObject(next, measure.id, { values: [0] }), id: measure.id }
  return placeTool(next, session(toolsById.get('measurelength')!, [id]), [0, 0, 0])
}
