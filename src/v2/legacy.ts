import { extraGeometry, extraPointStart, isRay, rayTip, segmentEndpoints, splitEndpoints, type LineRef } from '../geometry.ts'
import { pointName, readDrawing } from '../triangleDrawing.ts'
import { newDocument, node } from './model.ts'
import { fitView } from './scene.ts'
import { resolveObjects } from './tools/index.ts'

export function importV1(source: string) {
  const original = readDrawing(source)
  const document = newDocument('plane', 'Bản vẽ từ Tự vẽ')
  const geometry = extraGeometry(original)
  const objects = document.objects
  const pid = (i: number) => `v1-point-${i}`
  const sid = (i: LineRef) => `v1-shape-${i}`
  const axisId = (i: LineRef) => `v1-axis-${i}`
  const axisOrLine = (i: LineRef) => geometry.axes?.[i] ? axisId(i) : sid(i)
  const add = (id: string, op: string, refs: string[], values: number[], name = '', hidden = false) => {
    objects.push({ id, op, refs, values, name, hidden })
  }
  for (const [key, a] of Object.entries(geometry.axes ?? {})) {
    if (a) add(axisId(/^\d+$/.test(key) ? Number(key) : key as LineRef), 'legacyAxis', [], a.flat(), '', true)
  }
  for (const side of ['AB', 'BC', 'CA'] as const) {
    const ends = segmentEndpoints({ ...original, hiddenSides: undefined }, side)
    if (ends) add(sid(side), 'segment', ends.map(pid), [], side, original.hiddenSides?.includes(side) || geometry.hiddenShapes?.includes(side))
  }
  geometry.shapes.forEach((shape, i) => {
    const hidden = geometry.hiddenShapes?.includes(i)
    if ('base' in shape) add(sid(i), shape.kind, [sid(shape.base), pid(shape.point)], [], '', hidden)
    else add(sid(i), shape.kind === 'circle' ? 'circleThrough' : shape.kind, [pid(shape.start), pid(shape.end)], [], '', hidden)
  })
  const stored: Array<[number, [number, number]]> = original.vertices.map((p, i) => [i, p])
  geometry.points.forEach((p, i) => { if (p) stored.push([i + extraPointStart, p]) })
  for (const [i, at] of stored) {
    const constraint = geometry.constraints?.[i]
    const name = pointName(original, i)
    const id = pid(i)
    if (!constraint) { add(id, 'point', [], [...at, 0], name); continue }
    const base = sid(constraint.base)
    if (constraint.kind === 'midpoint') {
      if (constraint.ends) add(id, 'midpointPair', constraint.ends.map(pid), [], name)
      else add(id, 'midpoint', [base], [], name)
    } else if (constraint.kind === 'projection') add(id, 'projection', [pid(constraint.from), axisOrLine(constraint.base)], [], name)
    else if (constraint.kind === 'intersection') add(id, 'legacyIntersection', [base, sid(constraint.other)], [constraint.branch ?? 0], name)
    else if (constraint.kind === 'angleBisector' || constraint.kind === 'bisector') {
      const arms = constraint.kind === 'angleBisector' ? [constraint.base, constraint.other] : constraint.arms
      const refs = [pid(constraint.from), ...arms.map((arm) => pid(rayTip(original, arm, constraint.from)!))]
      if (constraint.kind === 'bisector') refs.push(axisOrLine(constraint.base))
      add(id, 'legacyBisector', refs, [], name)
    } else if (constraint.kind === 'onCircle') add(id, 'legacyCircle', [base], [constraint.angle], name)
    else if (constraint.kind === 'triangleVertex') add(id, 'legacyTriangle', constraint.ends.map(pid), [constraint.along, constraint.height], name)
    else if (constraint.kind === 'split') {
      const ends = splitEndpoints(original, i, constraint)!
      const temp = `v1-split-${i}`
      add(temp, 'line', ends.map(pid), [], '', true)
      add(id, 'legacySlide', [temp], [constraint.along], name)
    } else if (constraint.kind === 'axis') add(id, 'legacySlide', [axisOrLine(constraint.base)], [constraint.along], name)
    else if (constraint.kind === 'onLine' && isRay(original, constraint.base)) add(id, 'onLine', [base], [constraint.along], name)
    else add(id, 'legacySlide', [base], [constraint.along], name)
  }
  for (const { base, ends, text } of geometry.segmentNotes ?? []) {
    const span = node('segment', ends.map(pid), [], '', undefined)
    span.hidden = true
    objects.push(span, node('attachedNote', [span.id], [], 'Ghi chú', text))
    if (geometry.hiddenShapes?.includes(base)) objects.at(-1)!.hidden = true
  }
  for (const { vertex, ends, bases } of geometry.equalSides ?? []) {
    const sides = ends.map((end) => ({ ...node('segment', [pid(vertex), pid(end)]), hidden: true }))
    objects.push(...sides, { ...node('equalLength', sides.map((v) => v.id), [1]), hidden: bases.some((base) => geometry.hiddenShapes?.includes(base)) })
  }
  if (original.stage === 'altitude') {
    add('v1-altitude-foot', 'projection', [pid(0), sid('BC')], [], 'H')
    add('v1-altitude', 'segment', [pid(0), 'v1-altitude-foot'], [], 'AH')
  }
  return { ...document, view: fitView(document, resolveObjects(objects)) }
}
