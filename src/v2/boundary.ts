import { valueOf } from './editor.ts'
import { polygonArea } from './geometry.ts'
import type { Construction, DocumentV2, Result } from './model.ts'
import { intersectsItself } from './polygonEdit.ts'
import { EPS, type Vec } from './vector.ts'

export function endpoints(entry: Construction): [string, string] | undefined {
  if (entry.op === 'segment' || entry.op === 'ray') return [entry.refs[0], entry.refs[1]]
  if (entry.op === 'subsegment') return [entry.refs[1], entry.refs[2]]
}

export function edgeKey(a: string, b: string) {
  return JSON.stringify(a < b ? [a, b] : [b, a])
}

export function closedBoundary(document: DocumentV2, results: Map<string, Result>, closingId: string) {
  if (document.mode !== 'plane') return
  const graph = new Map<string, string[]>()
  const names = new Map(document.objects.map(({ id, name }) => [id, name]))
  let closing: [string, string] | undefined
  for (const item of document.objects) {
    if (item.hidden) continue
    const ends = endpoints(item)
    const segment = ends && valueOf(results, item.id)
    if (!ends || segment?.kind !== 'line' || segment.extent !== 'segment') continue
    if (item.id === closingId) { closing = ends; continue }
    const [a, b] = ends
    for (const [from, to] of [[a, b], [b, a]]) {
      const neighbors = graph.get(from)
      if (neighbors) neighbors.push(to)
      else graph.set(from, [to])
    }
  }
  if (!closing) return
  const [end, start] = closing
  const queue = [start]
  const previous = new Map<string, string | undefined>([[start, undefined]])
  for (let i = 0; i < queue.length && !previous.has(end); i++) {
    const from = queue[i]
    for (const to of graph.get(from) ?? []) {
      if (previous.has(to) || (from === start && to === end)) continue
      previous.set(to, from)
      queue.push(to)
    }
  }
  if (!previous.has(end)) return
  const refs: string[] = []
  for (let at: string | undefined = end; at !== undefined; at = previous.get(at)) refs.push(at)
  refs.reverse()
  if (refs.length < 3 || refs.length > 128) return
  const points = refs.flatMap((id): Vec[] => {
    const value = valueOf(results, id)
    return value?.kind === 'point' ? [value.at] : []
  })
  if (points.length !== refs.length || polygonArea(points) <= EPS || intersectsItself(points)) return
  const edges = new Set(refs.map((id, i) => edgeKey(id, refs[(i + 1) % refs.length])))
  const alreadyExists = document.objects.some((item) => item.op === 'polygon' && item.refs.length === refs.length
    && item.refs.every((id, i) => edges.has(edgeKey(id, item.refs[(i + 1) % item.refs.length]))))
  if (alreadyExists) return
  const type = refs.length === 3 ? 'tam giác' : refs.length === 4 ? 'tứ giác' : 'đa giác'
  const labels = refs.map((id) => names.get(id) || '•')
  const label = `${type} ${labels.join(labels.every((name) => name.length === 1) ? '' : '–')}`
  return { refs, label: label.length <= 120 ? label : `${type} ${refs.length} đỉnh` }
}
