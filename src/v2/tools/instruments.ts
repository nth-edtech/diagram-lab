import { type Value } from '../model.ts'
import { add, rad, rotate2, TAU, type Vec } from '../vector.ts'
import { field, position, type Field, type Tool } from './types.ts'

function instrument(id: string, label: string, fields: Field[], draw: (values: number[]) => Value[], grades: Tool['grades']): Tool {
  return {
    id, label, group: 'Dụng cụ đo', mode: 'plane', grades, anchor: true, fields: [...fields, field('Xoay (°)', 0)],
    evaluate: (_, values) => {
      const angle = rad(values.at(-1)!)
      const origin = position(values)
      const place = (point: Vec) => add(origin, rotate2(point, angle))
      return { kind: 'group', items: draw(values.slice(3, -1)).map((item) => {
        if (item.kind === 'mark') return { ...item, paths: item.paths.map((path) => path.map(place)) }
        if (item.kind === 'label') return { ...item, at: place(item.at) }
        return item
      }) }
    },
  }
}

const ruler = instrument('ruler', 'Thước thẳng có vạch chia', [field('Chiều dài thước (cm)', 10, 1, 30, 1)], ([size]) => {
  const ticks = Array.from({ length: size * 10 + 1 }, (_, i): Vec[] =>
    [[i / 10, 0, 0], [i / 10, i % 10 === 0 ? -0.36 : i % 5 === 0 ? -0.23 : -0.12, 0]])
  const labels = Array.from({ length: size + 1 }, (_, i): Value =>
    ({ kind: 'label', text: String(i), at: [i - 0.14, -0.7, 0] }))
  return [{ kind: 'mark', paths: [[[-0.18, 0, 0], [size + 0.18, 0, 0], [size + 0.18, -0.9, 0], [-0.18, -0.9, 0], [-0.18, 0, 0]], ...ticks] }, ...labels]
}, [2, 12])

const setSquare = instrument('setSquare', 'Êke', [field('Cạnh góc vuông (cm)', 4, 0.5, 30), field('Góc nhọn (°)', 45, 15, 75)],
  ([size, degrees]) => {
    const h = size * Math.tan(rad(degrees))
    const marker = Math.min(0.42, size / 5, h / 5)
    return [{ kind: 'mark', paths: [[[0, 0, 0], [size, 0, 0], [0, h, 0], [0, 0, 0]],
      [[marker, 0, 0], [marker, marker, 0], [0, marker, 0]]] }]
  }, [3, 12])

const protractor = instrument('protractor', 'Thước đo góc', [field('Bán kính thước (cm)', 4, 0.5, 30)], ([radius]) => {
  const at = (i: number, ratio: number): Vec => [radius * ratio * Math.cos(i * TAU / 360), radius * ratio * Math.sin(i * TAU / 360), 0]
  const arc = Array.from({ length: 91 }, (_, i) => at(2 * i, 1))
  const ticks = Array.from({ length: 37 }, (_, i) => [at(5 * i, 1), at(5 * i, i % 6 === 0 ? .86 : .93)])
  const labels = Array.from({ length: 7 }, (_, i): Value => ({ kind: 'label', text: `${30 * i}°`, at: at(30 * i, .74) }))
  return [{ kind: 'mark', paths: [[...arc, arc[0]], ...ticks] }, ...labels]
}, [4, 12])

export const instruments = [ruler, setSquare, protractor]
