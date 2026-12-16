import { nextPointName, patchObject, valueOf } from './editor.ts'
import { intersectLines, line } from './geometry.ts'
import { node, type Construction, type DocumentV2, type Polygon, type Result } from './model.ts'
import { EPS, distance, type Vec } from './vector.ts'

export const editablePolygon = (figure: Construction) => ['polygon', 'triangle', 'quadrilateral'].includes(figure.op)

export function vertexParts(document: DocumentV2, id: string) {
  return new Map(document.objects.filter((item) => item.op === 'part' && item.refs[0] === id && item.values[0] === 0)
    .map((item) => [item.values[1], item]))
}

export function polygonVertexIds(document: DocumentV2, results: Map<string, Result>, figure: Construction, polygon: Polygon) {
  if (figure.op === 'polygon') return figure.refs
  const parts = vertexParts(document, figure.id)
  const referenced = figure.refs.flatMap((id) => {
    const object = document.objects.find((entry) => entry.id === id)
    const value = valueOf(results, id)
    if (value?.kind === 'point') return [{ id, at: value.at }]
    if (value?.kind !== 'line' || !object) return []
    const refs = object.op === 'subsegment' ? object.refs.slice(1) : object.refs
    if (!['segment', 'subsegment', 'line', 'ray', 'vector'].includes(object.op)) return []
    return [{ id: refs[0], at: value.a }, { id: refs[1], at: value.b }]
  })
  return polygon.points.map((at, index) => parts.get(index)?.id ?? referenced.find((candidate) => distance(candidate.at, at) <= EPS)?.id)
}

export function freePolygon(document: DocumentV2, figure: Construction, polygon: Polygon) {
  if (figure.op === 'polygon') return { document, refs: figure.refs }
  const parts = vertexParts(document, figure.id)
  const objects = [...document.objects]
  const refs = polygon.points.map((at, i) => {
    const part = parts.get(i)
    if (part) {
      const index = objects.indexOf(part)
      objects[index] = { ...part, op: 'point', refs: [], values: at }
      return part.id
    }
    const vertex = node('point', [], at, nextPointName(objects))
    objects.push(vertex)
    return vertex.id
  })
  return { document: patchObject({ ...document, objects }, figure.id, { op: 'polygon', refs, values: [] }), refs }
}

export function intersectsItself(points: Vec[]) {
  return points.some((a, i) => {
    const b = points[(i + 1) % points.length]
    if (distance(a, b) < EPS) return true
    const first = line(a, b, 'segment')
    return points.some((c, j) => {
      if (j <= i + 1 || (i === 0 && j === points.length - 1)) return false
      const d = points[(j + 1) % points.length]
      return distance(c, d) < EPS || intersectLines(first, line(c, d, 'segment')).length > 0
    })
  })
}
