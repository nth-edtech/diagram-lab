import type { Vec } from './vector.ts'

export type Mode = 'plane' | 'space'
export type View = { center: Vec; zoom: number; azimuth: number; elevation: number; grid: boolean; axes: boolean; background: string }
export type Style = { color?: string; fill?: string; width?: number; dash?: boolean; showLabel?: boolean }

export type Construction = {
  id: string
  op: string
  refs: string[]
  values: number[]
  text?: string
  name: string
  hidden?: boolean
  layer?: number
  style?: Style
  radiusLocked?: boolean
  hideRelated?: boolean
}

export const isAngleEndpoint = (item: Construction) => item.op === 'angleEndpoint' || item.op === 'angleLengthEndpoint'

export type DocumentV2 = {
  kind: 'diagram-lab'
  version: 2
  id: string
  title: string
  mode: Mode
  unit: 'mm' | 'cm' | 'dm' | 'm' | 'km'
  objects: Construction[]
  view: View
}

export type Point = { kind: 'point'; at: Vec }
export type Line = { kind: 'line'; a: Vec; b: Vec; extent: 'segment' | 'ray' | 'line' | 'vector' }
export type Circle = { kind: 'circle'; center: Vec; radius: number; normal: Vec; sweep?: [number, number]; sector?: boolean; u?: Vec }
export type Polygon = { kind: 'polygon'; points: Vec[]; closed: boolean }
export type Plane = { kind: 'plane'; origin: Vec; normal: Vec }
export type Solid = { kind: 'solid'; points: Vec[]; faces: number[][]; volume: number; surface: number; smooth?: boolean; net?: Vec[][] }
export type Sphere = { kind: 'sphere'; center: Vec; radius: number }
export type Curve = { kind: 'curve'; paths: Vec[][]; guides?: Line[]; foci?: Vec[]; quadratic?: number[] }
export type Label = { kind: 'label'; at: Vec; text: string; quantity?: { value: number; power: 1 | 2 | 3 } }
export type Mark = { kind: 'mark'; paths: Vec[][]; text?: string; at?: Vec }
export type Group = { kind: 'group'; items: Value[] }
export type Value = Point | Line | Circle | Polygon | Plane | Solid | Sphere | Curve | Label | Mark | Group
export type Result = { value: Value } | { error: string }

export const units: DocumentV2['unit'][] = ['mm', 'cm', 'dm', 'm', 'km']
export const unitInCm: Record<DocumentV2['unit'], number> = { mm: 0.1, cm: 1, dm: 10, m: 100, km: 100000 }
export const defaultView: View = { center: [0, 0, 0], zoom: 48, azimuth: -35, elevation: 26, grid: true, axes: false, background: '#ffffff' }
export const newId = () => globalThis.crypto.randomUUID()

export function newDocument(mode: Mode = 'plane', title = 'Bản vẽ mới'): DocumentV2 {
  return { kind: 'diagram-lab', version: 2, id: newId(), title, mode, unit: 'cm', objects: [], view: { ...defaultView, axes: mode === 'space' } }
}

export function node(op: string, refs: string[] = [], values: number[] = [], name = '', text?: string): Construction {
  return { id: newId(), op, refs, values, name, ...(text === undefined ? {} : { text }) }
}

export function typed<K extends Value['kind']>(value: Value | undefined, kind: K): Extract<Value, { kind: K }> {
  if (value?.kind !== kind) throw new Error('Đối tượng đã chọn chưa đúng loại.')
  return value as Extract<Value, { kind: K }>
}
