import { typed, type Construction, type Mode, type Value } from '../model.ts'
import type { Vec } from '../vector.ts'

export type Input = { label: string; kinds: Value['kind'][] }
export type Field = { label: string; initial: number; min?: number; max?: number; step?: number }
export type Tool = {
  id: string
  label: string
  group: string
  grades: [number, number]
  mode: Mode | 'both'
  inputs?: Input[]
  repeat?: Input
  fields?: Field[]
  anchor?: boolean
  text?: boolean
  branches?: boolean
  parts?: boolean
  hidden?: boolean
  evaluate: (parents: Value[], values: number[], text: string) => Value
}

export const input = (label: string, ...kinds: Value['kind'][]): Input => ({ label, kinds })
export const pointInput = (label: string) => input(label, 'point')
export const field = (label: string, initial: number, min?: number, max?: number, step?: number): Field => ({ label, initial, min, max, step })
export const pointAt = (parents: Value[], i: number) => typed(parents[i], 'point').at
export const lineAt = (parents: Value[], i: number) => typed(parents[i], 'line')
export const circleAt = (parents: Value[], i: number) => typed(parents[i], 'circle')
export const polygonAt = (parents: Value[], i: number) => typed(parents[i], 'polygon')
export const planeAt = (parents: Value[], i: number) => typed(parents[i], 'plane')
export const position = (values: number[], offset = 0): Vec => [values[offset] ?? 0, values[offset + 1] ?? 0, values[offset + 2] ?? 0]
export const point = (at: Vec): Value => ({ kind: 'point', at })
export const lineInput = (label: string) => input(label, 'line')

export function accepts(tool: Tool, parents: Value[]) {
  const required = tool.inputs ?? []
  if (parents.length < required.length || (!tool.repeat && parents.length !== required.length)) return false
  return parents.every((parent, i) => (required[i] ?? tool.repeat)?.kinds.includes(parent.kind))
}

export function validParameters(tool: Tool, construction: Construction) {
  const fields = tool.fields ?? []
  if (construction.values.length !== fields.length + (tool.anchor ? 3 : 0)
    || !construction.values.every((value) => Number.isFinite(value) && Math.abs(value) <= 1e8)) return false
  return fields.every(({ min, max, step }, i) => {
    const value = construction.values[i + (tool.anchor ? 3 : 0)]
    return (min === undefined || value >= min) && (max === undefined || value <= max) && (step !== 1 || Number.isInteger(value))
  })
}
