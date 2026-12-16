import { intersectLines, intersectionRoots, line } from '../geometry.ts'
import { dependencyOrder } from '../dependencies.ts'
import { typed, type Construction, type Result, type Value } from '../model.ts'
import { add, lerp, normal2, scale, sub, unit } from '../vector.ts'
import { commonTools } from './common.ts'
import { instruments } from './instruments.ts'
import { planeTools } from './plane.ts'
import { spaceTools } from './space.ts'
import { accepts, field, input, lineAt, lineInput, point, pointAt, pointInput, validParameters, type Tool } from './types.ts'

const legacy: Tool[] = [
  { id: 'legacyAxis', label: 'Trục tham chiếu', group: '', grades: [1, 12], mode: 'plane', hidden: true,
    fields: ['x₁', 'y₁', 'x₂', 'y₂'].map((label) => field(label, 0)),
    evaluate: (_, [x, y, xx, yy]) => line([x, y, 0], [xx, yy, 0]) },
  { id: 'legacySlide', label: 'Điểm trên phần kéo dài', group: '', grades: [1, 12], mode: 'plane', hidden: true,
    inputs: [lineInput('Đường')], fields: [field('Tỉ số', 0.5)],
    evaluate: (p, [t]) => point(lerp(lineAt(p, 0).a, lineAt(p, 0).b, t)) },
  { id: 'legacyCircle', label: 'Điểm trên đường tròn', group: '', grades: [1, 12], mode: 'plane', hidden: true,
    inputs: [input('Tròn', 'circle')], fields: [field('Góc', 0)], evaluate: (p, [t]) => {
      const c = typed(p[0], 'circle')
      return point(add(c.center, [c.radius * Math.cos(t), c.radius * Math.sin(t), 0]))
    } },
  { id: 'legacyTriangle', label: 'Đỉnh tam giác dựng', group: '', grades: [1, 12], mode: 'plane', hidden: true,
    inputs: [pointInput('Đầu A'), pointInput('Đầu B')], fields: [field('Tỉ số', 0), field('Chiều cao tương đối', 1)],
    evaluate: (p, [along, height]) => {
      const a = pointAt(p, 0), b = pointAt(p, 1)
      return point(add(lerp(a, b, along), scale(normal2(sub(b, a)), height)))
    } },
  { id: 'legacyBisector', label: 'Điểm của phân giác', group: '', grades: [1, 12], mode: 'plane', hidden: true,
    inputs: [pointInput('Đỉnh'), pointInput('Điểm trên tia thứ nhất'), pointInput('Điểm trên tia thứ hai')], repeat: lineInput('Cạnh đích'),
    evaluate: (p) => {
      const o = pointAt(p, 0), a = unit(sub(pointAt(p, 1), o)), b = unit(sub(pointAt(p, 2), o))
      const tip = add(o, unit(add(a, b)))
      if (!p[3]) return point(tip)
      const base = lineAt(p, 3)
      const hit = intersectLines(line(o, tip, 'ray'), line(base.a, base.b))[0]
      if (!hit) throw new Error('Phân giác chưa cắt cạnh đích.')
      return point(hit)
    } },
  { id: 'legacyIntersection', label: 'Giao điểm đường đỡ', group: '', grades: [1, 12], mode: 'plane', hidden: true,
    inputs: [input('Đường thứ nhất', 'line', 'circle'), input('Đường thứ hai', 'line', 'circle')], fields: [field('Nhánh', 0, 0, 1, 1)],
    evaluate: (p, [branch]) => {
      const extend = (v: Value) => v.kind === 'line' && v.extent === 'segment' ? line(v.a, v.b) : v
      const hits = intersectionRoots(extend(p[0]), extend(p[1]))
      const index = p.every((value) => value.kind === 'circle') ? 1 - branch : branch
      const hit = hits[index]
      if (!hit) throw new Error('Chưa có giao điểm.')
      return point(hit)
    } },
]

export const tools = [...planeTools, ...spaceTools, ...commonTools, ...instruments, ...legacy]
export const toolsById = new Map(tools.map((tool) => [tool.id, tool]))

export function resolveObjects(objects: Construction[]) {
  const results = new Map<string, Result>()
  const { ordered, unresolved } = dependencyOrder(objects)
  for (const node of ordered) {
    let result: Result
    try {
      const tool = toolsById.get(node.op)
      if (!tool) throw new Error('Phép dựng không tồn tại.')
      const parents = node.refs.map((ref) => {
        const parent = results.get(ref)
        if (!parent) throw new Error('Đối tượng tham chiếu không tồn tại.')
        if ('error' in parent) throw new Error(parent.error)
        return parent.value
      })
      if (!accepts(tool, parents)) throw new Error('Các đối tượng đã chọn chưa phù hợp với phép dựng.')
      if (!validParameters(tool, node)) throw new Error('Kiểm tra lại số đo và các tham số.')
      result = { value: tool.evaluate(parents, node.values, node.text ?? '') }
    } catch (error) {
      result = { error: error instanceof Error ? error.message : 'Chưa xác định được hình.' }
    }
    results.set(node.id, result)
  }
  for (const node of unresolved) results.set(node.id, { error: 'Phép dựng có vòng tham chiếu.' })
  return results
}
