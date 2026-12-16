import type { AnglePick } from './angleHover.ts'
import { describeAngle } from './angleEdit.ts'
import { patchObject, valueOf } from './editor.ts'
import { describeLength, type LengthPick } from './lengthEdit.ts'
import { isAngleEndpoint, unitInCm, type DocumentV2, type Result } from './model.ts'
import type { Primitive } from './scene.ts'
import { deg, distance, sub } from './vector.ts'

export function parseMeasurement(raw: string, unit?: DocumentV2['unit']) {
  const text = raw.trim().replace(',', '.')
  const match = unit ? /^(\d+(?:\.\d+)?)\s*(mm|cm|dm|m|km)?$/i.exec(text) : /^(\d+(?:\.\d+)?)\s*°?$/.exec(text)
  if (!match) return undefined
  const size = Number(match[1]) * (unit ? unitInCm[(match[2]?.toLowerCase() as DocumentV2['unit'] | undefined) ?? unit] : 1)
  return Number.isFinite(size) ? size : undefined
}

export function changedGeometry(before: Primitive[], after: Primitive[]) {
  const signature = (item: Exclude<Primitive, { kind: 'text' }>) =>
    JSON.stringify([item.id, item.kind, item.kind === 'dot' ? item.at : item.points])
  const keys = new Set(before.flatMap((item) => item.kind === 'text' ? [] : [signature(item)]))
  return after.flatMap((item) => item.kind === 'text' || keys.has(signature(item)) ? []
    : [{ ...item, style: { color: '#08756a', dash: true, width: 2.5 } }])
}

export function angleConstraint(document: DocumentV2, results: Map<string, Result>, pick: AnglePick) {
  const { ids, names } = describeAngle(document, results, pick)
  const [first, vertex, last] = ids
  const target = document.objects.find((item) => isAngleEndpoint(item) && item.refs[1] === vertex
    && ((item.id === first && item.refs[0] === last) || (item.id === last && item.refs[0] === first)))
  if (!target) return
  const fixed = target.id === first ? 2 : 0
  const origin = target.op === 'angleLengthEndpoint' ? target.refs[2] : target.refs[1]
  const a = valueOf(results, target.id), b = valueOf(results, origin)
  if (a?.kind !== 'point' || b?.kind !== 'point') return
  const [x, y] = sub(a.at, b.at)
  return {
    label: `Đã khóa góc · Giữ ${names[1]}–${names[fixed]}`,
    unlock: () => patchObject(document, target.id, target.radiusLocked === false
      ? { op: 'point', refs: [], values: a.at, radiusLocked: undefined }
      : { op: 'endpointLength', refs: [origin], values: [target.values[1], deg(Math.atan2(y, x))], radiusLocked: undefined }),
  }
}

export function lengthConstraint(document: DocumentV2, results: Map<string, Result>, pick: LengthPick) {
  const { ids, label } = describeLength(document, results, pick)
  const target = document.objects.find((item) => {
    const i = ids.indexOf(item.id)
    return i >= 0 && ((item.op === 'angleEndpoint' && item.radiusLocked !== false && item.refs[1] === ids[1 - i])
      || (item.op === 'angleLengthEndpoint' && item.refs[2] === ids[1 - i])
      || (item.op === 'endpointLength' && item.refs[0] === ids[1 - i]))
  })
  if (!target) return
  const i = ids.indexOf(target.id), point = valueOf(results, target.id)
  if (point?.kind !== 'point') return
  return {
    label: `Đã khóa độ dài · Điểm gốc ${label[1 - i]}`,
    unlock: () => {
      if (target.op === 'angleLengthEndpoint') {
        const vertex = valueOf(results, target.refs[1])
        if (vertex?.kind !== 'point') throw new Error('Chưa xác định được đỉnh của góc đã khóa.')
        return patchObject(document, target.id, { op: 'angleEndpoint', refs: target.refs.slice(0, 2),
          values: [target.values[0], distance(point.at, vertex.at), target.values[2]], radiusLocked: false })
      }
      return patchObject(document, target.id, target.op === 'angleEndpoint' ? { radiusLocked: false }
        : { op: 'point', refs: [], values: point.at })
    },
  }
}
