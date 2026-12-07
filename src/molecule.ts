import type { Coordinate } from './triangleDrawing.ts'

export const atomElements = {
  C: { valence: 4, color: '#242638' },
  H: { valence: 1, color: '#54566b' },
  O: { valence: 2, color: '#a13735' },
  N: { valence: 3, color: '#205da0' },
  Cl: { valence: 1, color: '#236742' },
} as const

export type Element = keyof typeof atomElements
export type Atom = { id: number; element: Element; at: Coordinate }
export type BondOrder = 1 | 2 | 3
export type Bond = { start: number; end: number; order: BondOrder }
export type Molecule = { kind: 'molecule'; version: 1; atoms: Atom[]; bonds: Bond[] }
export type MoleculeState = { drawing: Molecule; dirty: boolean }

export const emptyMolecule: Molecule = { kind: 'molecule', version: 1, atoms: [], bonds: [] }
export const atomLimit = 200
export const bondLimit = 600
export const moleculeWidth = 800
export const moleculeHeight = 480
export const bondLabels: Record<BondOrder, string> = { 1: 'đơn', 2: 'đôi', 3: 'ba' }
const subscript = (count: number) => String(count).replace(/\d/g, (digit) => '₀₁₂₃₄₅₆₇₈₉'[Number(digit)])

export function atomLabel(element: Element, hydrogen: number) {
  return element + (hydrogen ? 'H' + (hydrogen > 1 ? subscript(hydrogen) : '') : '')
}

export const bondId = (start: number, end: number) => `${Math.min(start, end)}:${Math.max(start, end)}`

export function connectAtoms(drawing: Molecule, a: number, b: number, order: BondOrder): Molecule {
  if (a === b || ![a, b].every((id) => drawing.atoms.some((atom) => atom.id === id))) return drawing
  const start = Math.min(a, b)
  const end = Math.max(a, b)
  const existing = drawing.bonds.find((bond) => bondId(bond.start, bond.end) === bondId(start, end))
  if (existing?.order === order || (!existing && drawing.bonds.length >= bondLimit)) return drawing
  const bond = { start, end, order }
  return { ...drawing, bonds: existing ? drawing.bonds.map((item) => item === existing ? bond : item) : [...drawing.bonds, bond] }
}

export function describeMolecule(drawing: Molecule) {
  const totals = new Map<number, number>()
  for (const { start, end, order } of drawing.bonds) {
    for (const id of [start, end]) totals.set(id, (totals.get(id) ?? 0) + order)
  }
  const counts = new Map<Element, number>()
  const atoms = new Map(drawing.atoms.map(({ id, element }) => {
    const used = totals.get(id) ?? 0
    const valence = atomElements[element].valence
    const hydrogen = element === 'H' ? 0 : Math.max(0, valence - used)
    counts.set(element, (counts.get(element) ?? 0) + 1)
    if (hydrogen) counts.set('H', (counts.get('H') ?? 0) + hydrogen)
    return [id, { used, valence, hydrogen, overflow: used > valence }] as const
  }))
  const elements = [...counts.keys()].sort()
  const ordered = counts.has('C') ? (['C', ...(counts.has('H') ? ['H'] as const : []),
    ...elements.filter((element) => element !== 'C' && element !== 'H')] as const) : elements
  const formula = ordered.map((element) => {
    const count = counts.get(element)!
    return element + (count > 1 ? subscript(count) : '')
  }).join('')
  return { atoms, formula }
}

export function readMolecule(source: string): Molecule {
  const value: unknown = JSON.parse(source)
  const invalid = () => { throw new Error('Định dạng phân tử không hợp lệ.') }
  if (!value || typeof value !== 'object') return invalid()
  const { kind, version, atoms, bonds } = value as Partial<Molecule>
  if (kind !== 'molecule' || version !== 1 || !Array.isArray(atoms) || atoms.length > atomLimit
      || !Array.isArray(bonds) || bonds.length > bondLimit) return invalid()

  const atomIds = new Set<number>()
  const validAtoms = atoms.map((atom) => {
    if (!atom || typeof atom !== 'object') return invalid()
    const { id, element, at } = atom
    if (!Number.isSafeInteger(id) || id < 1 || atomIds.has(id) || typeof element !== 'string'
        || !Object.hasOwn(atomElements, element) || !Array.isArray(at) || at.length !== 2
        || !at.every(Number.isFinite) || at[0] < 0 || at[0] > moleculeWidth || at[1] < 0 || at[1] > moleculeHeight) return invalid()
    atomIds.add(id)
    return { id, element, at }
  })
  const bondIds = new Set<string>()
  const validBonds = bonds.map((bond) => {
    if (!bond || typeof bond !== 'object') return invalid()
    const { start, end, order } = bond
    if (start === end || !atomIds.has(start) || !atomIds.has(end) || (order !== 1 && order !== 2 && order !== 3)) return invalid()
    const key = bondId(start, end)
    if (bondIds.has(key)) return invalid()
    bondIds.add(key)
    return { start: Math.min(start, end), end: Math.max(start, end), order }
  })
  return { kind, version, atoms: validAtoms, bonds: validBonds }
}
