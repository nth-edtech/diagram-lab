import { angleCircleRoots, circleAngle, onLine } from './geometry.ts'
import { dependentObjects } from './dependencies.ts'
import { meshEdges } from './solids.ts'
import { isAngleEndpoint, node, unitInCm, type Construction, type DocumentV2, type Result, type Value } from './model.ts'
import { format } from './tools/common.ts'
import { resolveObjects, toolsById } from './tools/index.ts'
import { add, cross, deg, dot, distance, EPS, scale, sub, TAU, unit, type Vec } from './vector.ts'
import type { Tool } from './tools/types.ts'

export type History = { past: DocumentV2[]; present: DocumentV2; future: DocumentV2[] }

export function history(document: DocumentV2): History {
  return { past: [], present: document, future: [] }
}

export function commit(previous: History, present: DocumentV2): History {
  return present === previous.present ? previous : { past: [...previous.past.slice(-99), previous.present], present, future: [] }
}

export function undo(value: History): History {
  const previous = value.past.at(-1)
  return previous ? { past: value.past.slice(0, -1), present: previous, future: [value.present, ...value.future] } : value
}

export function redo(value: History): History {
  const next = value.future[0]
  return next ? { past: [...value.past, value.present], present: next, future: value.future.slice(1) } : value
}

export function patchObject(document: DocumentV2, id: string, values: Partial<Construction>): DocumentV2 {
  return { ...document, objects: document.objects.map((entry) => entry.id === id ? { ...entry, ...values } : entry) }
}

export function removeObjects(document: DocumentV2, ids: Iterable<string>) {
  const graph = dependentObjects(document.objects)
  const removed = new Set(ids)
  for (const id of removed) {
    for (const dependant of graph.get(id) ?? []) removed.add(dependant.id)
  }
  return { ...document, objects: document.objects.filter((object) => !removed.has(object.id)) }
}

export function nextPointName(objects: Construction[]) {
  const names = new Set(objects.map((item) => item.name))
  for (let index = 0;; index++) {
    const name = String.fromCharCode(65 + index % 26) + (index < 26 ? '' : Math.floor(index / 26))
    if (!names.has(name)) return name
  }
}

export type Session = { tool: Tool; refs: string[]; pending: Construction[]; values: number[]; text: string }

export function session(tool: Tool, refs: string[] = []): Session {
  return { tool, refs, pending: [], values: (tool.fields ?? []).map((field) => field.initial), text: '' }
}

export function valueOf(results: Map<string, Result>, id: string): Value | undefined {
  const result = results.get(id)
  return result && 'value' in result ? result.value : undefined
}

export function previewObject(state: Session, at: Vec, name = ''): Construction {
  return { id: '__preview', op: state.tool.id, name,
    refs: state.refs, values: state.tool.anchor ? [...at, ...state.values] : state.values, text: state.text }
}

function parts(result: Result | undefined, source: Construction, objects: Construction[]) {
  const additions: Construction[] = []
  if (!result || 'error' in result) return additions
  const value = result.value
  if (!['polygon', 'solid', 'line', 'circle', 'sphere', 'group'].includes(value.kind)) return additions
  const pointCount = value.kind === 'polygon' || value.kind === 'solid' ? value.points.length
    : value.kind === 'group' ? value.items.length : value.kind === 'line' ? 2 : 1
  const referenced = source.refs.length ? resolveObjects(objects) : null
  const originalPoints = source.refs.flatMap((id) => {
    const result = referenced?.get(id)
    const value = result && 'value' in result ? result.value : undefined
    if (value?.kind === 'point') return [{ id, at: value.at }]
    const ref = objects.find((candidate) => candidate.id === id)
    if (value?.kind !== 'line' || !ref || !['segment', 'line', 'ray', 'vector'].includes(ref.op)) return []
    return [{ id: ref.refs[0], at: value.a }, { id: ref.refs[1], at: value.b }]
  })
  const names: string[] = []
  for (let i = 0; i < pointCount; i++) {
    const item = value.kind === 'group' ? value.items[i] : undefined
    const at = positionOfPart(value, i)
    const original = at && originalPoints.find((candidate) => distance(candidate.at, at) <= 1e-9)
    const originalName = original && objects.find((object) => object.id === original.id)?.name
    if (originalName) { names.push(originalName); continue }
    const previous = objects.find((object) => object.op === 'part' && object.refs[0] === source.id && object.values[0] === 0 && object.values[1] === i)
    const name = previous?.name ?? (!item || item.kind === 'point' ? nextPointName([...objects, ...additions]) : `Thành phần ${i + 1}`)
    names.push(name)
    additions.push(node('part', [source.id], [0, i], name))
  }
  if (value.kind === 'polygon' || value.kind === 'solid') {
    const solidEdges = value.kind === 'solid' ? meshEdges(value) : undefined
    const count = solidEdges?.length ?? (value.kind === 'polygon' && !value.closed ? pointCount - 1 : pointCount)
    for (let i = 0; i < count; i++) {
      const endpoints = solidEdges ? [solidEdges[i].a, solidEdges[i].b] : [i, (i + 1) % pointCount]
      const name = endpoints.map((id) => names[id]).join('–')
      additions.push({ ...node('part', [source.id], [1, i], name), hidden: value.kind === 'solid' })
    }
  }
  return additions
}

function positionOfPart(value: Value, index: number) {
  if (value.kind === 'line') return index === 0 ? value.a : value.b
  if (value.kind === 'polygon' || value.kind === 'solid') return value.points[index]
  if (value.kind === 'circle' || value.kind === 'sphere') return value.center
}

export function addParts(document: DocumentV2, id: string) {
  const source = document.objects.find((entry) => entry.id === id)
  if (!source) return document
  const extra = parts(resolveObjects(document.objects).get(id), source, document.objects)
  const existing = new Set(document.objects.filter((item) => item.op === 'part' && item.refs[0] === id).map((item) => item.values.join(',')))
  return { ...document, objects: [...document.objects, ...extra.filter((site) => !existing.has(site.values.join(',')))] }
}

export function placeTool(document: DocumentV2, state: Session, at: Vec): { document: DocumentV2; id: string } {
  const tool = state.tool
  const all = [...document.objects, ...state.pending]
  if (tool.text && !state.text.trim()) throw new Error('Nhập nội dung trước khi đặt ghi chú.')
  if (tool.id === 'setLength') {
    const [fixed, movable] = state.refs
    return { document: lockPointLength({ ...document, objects: all }, fixed, movable, state.values[0]), id: movable }
  }
  if (tool.id === 'setAngle') {
    const refs = state.refs as [string, string, string]
    return { document: lockPointAngle({ ...document, objects: all }, refs, state.values[0]), id: refs[2] }
  }
  const description = previewObject(state, at)
  const construction = node(tool.id, description.refs, description.values, tool.label, description.text)
  const next = [...all, construction]
  const result = resolveObjects(next).get(construction.id)
  if (!result || 'error' in result) throw new Error(result && 'error' in result ? result.error : 'Không tạo được hình.')
  if (result.value.kind === 'point') construction.name = nextPointName(all)
  const extra = tool.parts ? parts(result, construction, next) : []
  if (next.length + extra.length > 3000) throw new Error('Bản vẽ đã đạt giới hạn 3.000 đối tượng.')
  return { document: { ...document, objects: [...next, ...extra] }, id: construction.id }
}

export function checkLength(size: number) {
  if (!Number.isFinite(size) || size < 0.000001 || size > 10000) throw new Error('Độ dài phải nằm trong khoảng 0,000001 đến 10.000 cm.')
}

export function describePointConstraint(document: DocumentV2, point: Construction) {
  const name = (id: string) => document.objects.find((item) => item.id === id)?.name || 'điểm chưa đặt tên'
  const describeLength = (origin: string, length: number) =>
    `độ dài ${name(origin)}–${name(point.id)} = ${format(length / unitInCm[document.unit])} ${document.unit}`
  const start = `Điểm ${name(point.id)} đang có ràng buộc`
  if (isAngleEndpoint(point)) {
    const [fixed, vertex, center = vertex] = point.refs
    const [size, radius] = point.values
    const length = point.radiusLocked === false ? '' : ` và ${describeLength(center, radius)}`
    return `${start} góc ∠${name(fixed)}–${name(vertex)}–${name(point.id)} = ${format(size)}°${length}.`
  }
  if (point.op === 'endpointLength') return `${start} ${describeLength(point.refs[0], point.values[0])}.`
  const tool = toolsById.get(point.op)
  return `${start} từ phép dựng “${tool?.label ?? point.name}”.`
}

export function validateLockedAngles(previous: DocumentV2, before: Map<string, Result>, after: Map<string, Result>) {
  const broken = previous.objects.find((item) => isAngleEndpoint(item) && valueOf(before, item.id) && !valueOf(after, item.id))
  if (broken) throw new Error(`Độ dài mới làm mất một góc đã khóa. ${describePointConstraint(previous, broken)}`)
}

export function lockPointLength(document: DocumentV2, fixed: string, movable: string, size: number) {
  checkLength(size)
  const anchor = document.objects.find((item) => item.id === fixed)
  const target = document.objects.find((item) => item.id === movable)
  const before = resolveObjects(document.objects)
  const a = valueOf(before, fixed), b = valueOf(before, movable)
  if (!anchor || !target || a?.kind !== 'point' || b?.kind !== 'point') throw new Error('Cần hai đầu mút xác định.')
  if (distance(a.at, b.at) <= EPS) throw new Error('Hai đầu mút cần phân biệt để xác định hướng.')
  const direction = sub(b.at, a.at)
  const destination = add(a.at, scale(unit(direction), size))
  const targetFree = target.op === 'point' || target.op === 'pointXY'
  let next = document
  if (target.op === 'angleLengthEndpoint' && target.refs[2] === fixed) {
    const values = [...target.values]
    values[1] = size
    next = patchObject(next, movable, { values })
  } else if (target.op === 'angleEndpoint' && target.refs[1] === fixed) {
    next = patchObject(next, movable, { values: [target.values[0], size, target.values[2]], radiusLocked: true })
  } else if (anchor.op === 'angleEndpoint' && anchor.refs[1] === movable && targetFree) {
    next = patchObject(next, movable, { values: target.op === 'pointXY' ? destination.slice(0, 2) : destination })
    next = patchObject(next, fixed, { values: [anchor.values[0], size, anchor.values[2]], radiusLocked: true })
  } else {
    if (!targetFree && !(target.op === 'endpointLength' && target.refs[0] === fixed)) {
      throw new Error(describePointConstraint(document, target))
    }
    if (anchor.op === 'endpointLength' && anchor.refs[0] === movable) {
      next = patchObject(next, fixed, { op: 'point', refs: [], values: a.at })
    }
    next = patchObject(next, movable, { op: 'endpointLength', refs: [fixed], values: [size, deg(Math.atan2(direction[1], direction[0]))] })
  }
  validateEdit(document, next, movable)
  const after = resolveObjects(next.objects)
  validateLockedAngles(document, before, after)
  const held = valueOf(after, fixed), moved = valueOf(after, movable)
  const tolerance = 1e-7 * Math.max(1, size)
  if (held?.kind !== 'point' || moved?.kind !== 'point' || distance(held.at, a.at) > tolerance || distance(moved.at, destination) > tolerance) {
    const constraints = [anchor, target].filter((point) => isAngleEndpoint(point) || point.op === 'endpointLength')
    throw new Error(['Độ dài mới xung đột với hướng cạnh hoặc vị trí đầu mút giữ nguyên.',
      ...constraints.map((point) => describePointConstraint(document, point))].join(' '))
  }
  return next
}

export function lockPointAngle(document: DocumentV2, [fixed, vertex, movable]: [string, string, string], size: number,
  flip = false, changeSide = false, validateShape?: (next: DocumentV2) => void) {
  const target = document.objects.find((item) => item.id === movable)
  if (!target) throw new Error('Đầu mút cần xoay không còn trên bản vẽ.')
  const movesAnotherAngle = isAngleEndpoint(target) && (changeSide || target.op === 'angleLengthEndpoint')
    && (target.refs[0] !== fixed || target.refs[1] !== vertex)
  if ((!['point', 'pointXY', 'endpointLength'].includes(target.op) && !isAngleEndpoint(target)) || movesAnotherAngle) {
    throw new Error(describePointConstraint(document, target))
  }
  const results = resolveObjects(document.objects)
  const a = valueOf(results, fixed), o = valueOf(results, vertex), b = valueOf(results, movable)
  if (a?.kind !== 'point' || o?.kind !== 'point' || b?.kind !== 'point') throw new Error('Cần ba điểm xác định.')
  const u = sub(a.at, o.at), v = sub(b.at, o.at)
  const side = (Math.sign(cross(u, v)[2]) || 1) * (flip ? -1 : 1)
  const centerId = target.op === 'angleLengthEndpoint' ? target.refs[2]
    : target.op === 'endpointLength' && target.refs[0] !== vertex ? target.refs[0] : undefined
  if (centerId) {
    const center = valueOf(results, centerId)
    if (center?.kind !== 'point') throw new Error(describePointConstraint(document, target))
    const radius = target.values[target.op === 'angleLengthEndpoint' ? 1 : 0]
    const roots = angleCircleRoots(a.at, o.at, center.at, size, radius, side)
    const candidates = roots.flatMap((hit, branch) => hit ? [{ branch, distance: distance(b.at, hit) }] : [])
    if (!candidates.length) {
      throw new Error(`Tia của góc không cắt đường tròn giữ độ dài. ${describePointConstraint(document, target)}`)
    }
    const previousBranch = target.op === 'angleLengthEndpoint' ? target.values[3] : 0
    candidates.sort((first, second) => Math.abs(first.distance - second.distance) <= EPS
      ? Number(second.branch === previousBranch) - Number(first.branch === previousBranch) : first.distance - second.distance)
    let failure: unknown
    for (const { branch } of candidates) {
      const candidate = patchObject(document, movable, {
        op: 'angleLengthEndpoint', refs: [fixed, vertex, centerId], values: [size, radius, side, branch], radiusLocked: undefined,
      })
      try {
        validateEdit(document, candidate, movable)
        validateShape?.(candidate)
        return candidate
      } catch (error) { failure ??= error }
    }
    throw failure
  }
  const next = patchObject(document, movable, {
    op: 'angleEndpoint', refs: [fixed, vertex], values: [size, distance(b.at, o.at), side],
    radiusLocked: target.op === 'endpointLength' || (target.op === 'angleEndpoint' && target.radiusLocked !== false),
  })
  const anchor = document.objects.find((item) => item.id === fixed)
  const swapped = changeSide && anchor?.op === 'angleEndpoint' && anchor.refs[0] === movable && anchor.refs[1] === vertex
    ? patchObject(next, fixed, anchor.radiusLocked === false
      ? { op: 'point', refs: [], values: a.at, radiusLocked: undefined }
      : { op: 'endpointLength', refs: [vertex], values: [distance(a.at, o.at), deg(Math.atan2(u[1], u[0]))], radiusLocked: undefined }) : next
  validateEdit(document, swapped, movable)
  validateShape?.(swapped)
  return swapped
}

export function validateEdit(previous: DocumentV2, candidate: DocumentV2, id: string) {
  const results = resolveObjects(candidate.objects)
  const active = results.get(id)
  if (!active || 'error' in active) throw new Error(active && 'error' in active ? active.error : 'Đối tượng không còn tồn tại.')
  const earlier = resolveObjects(previous.objects)
  const broken = candidate.objects.find((item) => isAngleEndpoint(item)
    && valueOf(earlier, item.id) && !valueOf(results, item.id))
  if (broken) throw new Error(describePointConstraint(previous, broken))
  if ([...results].some(([key, result]) => {
    const before = earlier.get(key)
    return 'error' in result && result.error === 'Phép dựng có vòng tham chiếu.' && before && 'value' in before
  })) throw new Error('Thay đổi sẽ tạo vòng ràng buộc.')
}

export function moveObject(document: DocumentV2, id: string, at: Vec, startAt?: Vec): DocumentV2 {
  const item = document.objects.find((entry) => entry.id === id)
  if (!item) return document
  if (item.op === 'point' || item.op === 'note' || item.op === 'onPlane') return patchObject(document, id, { values: at })
  if (item.op === 'pointXY') return patchObject(document, id, { values: at.slice(0, 2) })
  if (item.op === 'pointXYZ') return patchObject(document, id, { values: at })
  if (item.op === 'angleEndpoint' && item.radiusLocked === false) {
    const results = resolveObjects(document.objects)
    const vertex = valueOf(results, item.refs[1]), current = valueOf(results, id)
    if (vertex?.kind === 'point' && current?.kind === 'point') {
      const radius = dot(sub(at, vertex.at), unit(sub(current.at, vertex.at)))
      if (radius > EPS) return patchObject(document, id, { values: [item.values[0], radius, item.values[2]] })
    }
  }
  if (item.op === 'endpointLength') {
    const base = valueOf(resolveObjects(document.objects), item.refs[0])
    if (base?.kind === 'point' && distance(base.at, at) > 1e-9) {
      const [x, y] = sub(at, base.at)
      return patchObject(document, id, { values: [item.values[0], deg(Math.atan2(y, x))] })
    }
  }
  if (item.op === 'part') {
    const parent = document.objects.find((entry) => entry.id === item.refs[0])
    if (parent?.op === 'fixedSegment' && item.values[0] === 0) {
      if (item.values[1] === 0) return moveObject(document, parent.refs[0], at)
      const initial = valueOf(resolveObjects(document.objects), parent.refs[0])
      if (initial?.kind === 'point' && distance(initial.at, at) > 1e-9) {
        const [x, y] = sub(at, initial.at)
        return patchObject(document, parent.id, { values: [parent.values[0], deg(Math.atan2(y, x))] })
      }
    }
    const value = valueOf(resolveObjects(document.objects), id)
    if (parent && value?.kind === 'point' && toolsById.get(parent.op)?.anchor) return moveObject(document, parent.id, at, value.at)
  }
  if (item.op === 'onLine' || item.op === 'onCircle' || item.op === 'legacySlide' || item.op === 'legacyCircle') {
    const base = valueOf(resolveObjects(document.objects), item.refs[0])
    if (base?.kind === 'line') {
      const source = item.op === 'legacySlide' ? { ...base, extent: 'line' as const } : base
      return patchObject(document, id, { values: [onLine(at, source)] })
    }
    if (base?.kind === 'circle') {
      try {
        const angle = circleAngle(base, at)
        if (item.op === 'legacyCircle') return patchObject(document, id, { values: [angle] })
        if (!base.sweep) return patchObject(document, id, { values: [deg(angle)] })
        const [from, to] = base.sweep
        const t = ((angle - from) % TAU + TAU) % TAU
        const portion = t <= to - from ? t / (to - from) : t > (TAU + to - from) / 2 ? 0 : 1
        return patchObject(document, id, { values: [portion * 360] })
      } catch { return document }
    }
  }
  if (startAt && toolsById.get(item.op)?.anchor) {
    const delta = sub(at, startAt)
    return patchObject(document, id, { values: item.values.map((value, i) => value + (i < 3 ? delta[i] : 0)) })
  }
  return document
}
