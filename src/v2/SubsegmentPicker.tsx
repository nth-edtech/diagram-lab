import { includesParameter, parameter, project } from './geometry.ts'
import type { Construction, Result } from './model.ts'
import { valueOf } from './editor.ts'
import { EPS, distance } from './vector.ts'

export function SubsegmentPicker({ selected, objects, results, onChoose }: {
  selected: string; objects: Construction[]; results: Map<string, Result>; onChoose: (a: string, b: string) => void
}) {
  const base = valueOf(results, selected)
  if (base?.kind !== 'line') return null
  const members = objects.flatMap((object) => {
    const candidate = valueOf(results, object.id)
    if (object.hidden || candidate?.kind !== 'point' || distance(project(candidate.at, base), candidate.at) > EPS) return []
    const t = parameter(candidate.at, base)
    return includesParameter(base, t) ? [{ id: object.id, name: object.name, t }] : []
  }).sort((a, b) => a.t - b.t)
  const unique = members.filter((point, i) => !i || Math.abs(members[i - 1].t - point.t) > EPS)
  if (unique.length < 3) return null
  const pairs = unique.length <= 8 ? unique.flatMap((a, i) => unique.slice(i + 1).map((b) => [a, b])) : []
  return <details className="v2-subsegments">
    <summary>Đoạn trên đường thẳng</summary>
    {pairs.length ? <div className="v2-picked">{pairs.map(([a, b]) =>
      <button key={a.id + b.id} type="button" onClick={() => onChoose(a.id, b.id)}>{a.name || 'Điểm'}–{b.name || 'Điểm'}</button>)}</div>
      : <p>Dùng công cụ Đoạn con trên đường để chọn hai đầu mút.</p>}
  </details>
}
