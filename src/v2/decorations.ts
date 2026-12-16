import { isAngleEndpoint, type Construction, type Line, type Result, type Value } from './model.ts'
import { line, parameter } from './geometry.ts'
import { markAngle, polygonCorner } from './tools/common.ts'
import { bisectorArms } from './tools/plane.ts'
import { EPS, TAU, add, angle, distance, dot, lerp, normal2, scale, sub, unit, type Vec } from './vector.ts'

function right(a: Vec, vertex: Vec, b: Vec) {
  const u = sub(a, vertex), v = sub(b, vertex)
  if (distance(a, vertex) <= EPS || distance(b, vertex) <= EPS || Math.abs(dot(unit(u), unit(v))) > EPS) return []
  return [markAngle(a, vertex, b, true, 1, false)]
}

function ticks(sides: [Vec, Vec][]): Value {
  return { kind: 'mark', paths: sides.map(([a, b]) => {
    const middle = lerp(a, b, 0.5)
    const normal = scale(normal2(unit(sub(b, a))), Math.min(0.16, distance(a, b) / 6))
    return [sub(middle, normal), add(middle, normal)]
  }) }
}

function altitudeMarks(altitude: Line, base: Line): Value[] {
  const t = parameter(altitude.b, base)
  const pastStart = base.extent !== 'line' && t < -EPS
  const pastEnd = base.extent === 'segment' && t > 1 + EPS
  const side = scale(sub(base.b, base.a), base.extent === 'segment' && t >= 1 - EPS ? -1 : 1)
  const marks: Value[] = right(altitude.a, altitude.b, add(altitude.b, side))
  if (pastStart || pastEnd) marks.push(line(pastStart ? base.a : base.b, altitude.b, 'segment'))
  return marks
}

export function decorations(objects: Construction[], results: Map<string, Result>) {
  const result = new Map<string, Value[]>()
  const bisectors: Array<{ id: string; a: Vec; vertex: Vec; b: Vec; direction: Vec; size: number; reach: number }> = []
  const valueAt = (id: string) => {
    const value = results.get(id)
    return value && 'value' in value ? value.value : undefined
  }
  for (const object of objects) {
    if (object.hidden) continue
    const value = valueAt(object.id)
    if (!value) continue
    const [first, second, third] = object.refs.map(valueAt)
    if (value.kind === 'point' && isAngleEndpoint(object) && first?.kind === 'point' && second?.kind === 'point') {
      const alreadyMarked = objects.some((other) => !other.hidden && other.op === 'rightMark'
        && other.refs[1] === object.refs[1] && other.refs.includes(object.id) && other.refs.includes(object.refs[0]))
      if (!alreadyMarked) result.set(object.id, right(first.at, second.at, value.at))
    } else if (value.kind === 'line' && ['altitude', 'median', 'triangleAltitude', 'triangleMedian'].includes(object.op)) {
      let base = second?.kind === 'line' ? second : undefined
      if (first?.kind === 'polygon') {
        const { arms: [a, , b] } = polygonCorner(first, object.values[0])
        base = line(a, b, 'segment')
      }
      if (!base) continue
      const isAltitude = object.op === 'altitude' || object.op === 'triangleAltitude'
      result.set(object.id, isAltitude ? altitudeMarks(value, base) : [ticks([[base.a, value.b], [value.b, base.b]])])
    } else if (value.kind === 'point' && object.op === 'projection' && object.id.startsWith('v1-') && first?.kind === 'point' && second?.kind === 'line') {
      result.set(object.id, right(first.at, value.at, add(value.at, sub(second.b, second.a))))
    } else if (value.kind === 'line' && object.op === 'perpBisector' && first?.kind === 'line') {
      result.set(object.id, [...right(first.b, value.a, value.b), ticks([[first.a, value.a], [value.a, first.b]])])
    } else if (value.kind === 'point' && object.op === 'midpoint' && first?.kind === 'line') {
      result.set(object.id, [ticks([[first.a, value.at], [value.at, first.b]])])
    } else if (value.kind === 'point' && object.op === 'midpointPair' && first?.kind === 'point' && second?.kind === 'point' && distance(first.at, second.at) > EPS) {
      result.set(object.id, [ticks([[first.at, value.at], [value.at, second.at]])])
    } else if (value.kind === 'polygon') {
      const [a, b, c] = value.points
      if (['rightTriangle', 'rightIsosceles', 'rightOn', 'rightIsoscelesOn', 'square', 'rectangle', 'sss', 'sas', 'asa'].includes(object.op)) {
        result.set(object.id, value.points.flatMap((vertex, i, vertices) =>
          right(vertices[(i + vertices.length - 1) % vertices.length], vertex, vertices[(i + 1) % vertices.length])))
      }
      const sides: [Vec, Vec][] = ['rightIsosceles', 'rightIsoscelesOn'].includes(object.op) ? [[a, b], [a, c]]
        : object.op === 'isosceles' ? [[a, c], [b, c]]
          : ['equilateral', 'equilateralOn', 'rhombus', 'square'].includes(object.op) ? value.points.map((p, i) => [p, value.points[(i + 1) % value.points.length]]) : []
      if (sides.length) result.set(object.id, [...(result.get(object.id) ?? []), ticks(sides)])
    } else if ((value.kind === 'line' && ['bisector', 'outerBisector', 'bisectorRays', 'polygonBisector', 'triangleBisector', 'triangleBisectorPoints'].includes(object.op))
      || (value.kind === 'point' && object.op === 'legacyBisector')) {
      let arms: [Vec, Vec, Vec] | undefined
      let reflex = false
      if ((object.op === 'polygonBisector' || object.op === 'triangleBisector') && first?.kind === 'polygon') {
        const corner = polygonCorner(first, object.values[0])
        const [a, vertex, b] = corner.arms
        arms = [vertex, a, b]
        reflex = corner.reflex
      } else if (first?.kind === 'line' && second?.kind === 'line') arms = bisectorArms(first, second)
      else if (first?.kind === 'point' && second?.kind === 'point' && third?.kind === 'point') {
        arms = value.kind === 'point' ? [first.at, second.at, third.at] : [second.at, first.at, third.at]
      }
      if (!arms) continue
      const [vertex, a, original] = arms
      const outer = object.op === 'outerBisector' || (object.op === 'bisectorRays' && Boolean(object.values[0]))
      const b = outer ? add(vertex, sub(vertex, original)) : original
      const direction = value.kind === 'point' ? add(vertex, add(unit(sub(a, vertex)), unit(sub(b, vertex)))) : value.b
      if (distance(vertex, direction) <= EPS) continue
      const size = angle(sub(a, vertex), sub(b, vertex))
      bisectors.push({ id: object.id, a, vertex, b, direction,
        size: reflex ? TAU - size : size, reach: Math.min(distance(a, vertex), distance(b, vertex)) })
    }
  }
  const ordered = bisectors.sort((a, b) => a.size - b.size)
  ordered.forEach((entry, index) => {
    const sameVertex = bisectors.filter((other) => distance(other.vertex, entry.vertex) <= EPS)
    const level = ordered.slice(0, index).filter((other) => distance(other.vertex, entry.vertex) <= EPS).length
    const reach = Math.min(...sameVertex.map((other) => other.reach), 3)
    const radius = reach * (0.2 + 0.28 * level / Math.max(1, sameVertex.length - 1))
    const { a, vertex, b, direction } = entry
    result.set(entry.id, [markAngle(a, vertex, direction, false, 1, false, radius), markAngle(direction, vertex, b, false, 1, false, radius)])
  })
  return result
}
