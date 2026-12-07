import { emptyMolecule, type Molecule } from './molecule.ts'
import { formatFormula, readFormulaComposition } from './formulaComposition.ts'

export type StructureFormula = {
  kind: 'structure'
  formula: string
  name: string
  drawing: Molecule
  groups: { label: string; detail: string }[]
}

export type IonicFormula = {
  kind: 'ionic'
  formula: string
  name: string
  ions: { symbol: string; name: string; count: number; charge: number }[]
}

const aceticAcid: StructureFormula = {
  kind: 'structure',
  formula: 'CH₃COOH',
  name: 'Axit axetic',
  drawing: {
    ...emptyMolecule,
    atoms: [
      { id: 1, element: 'C', at: [234, 270] },
      { id: 2, element: 'C', at: [400, 208] },
      { id: 3, element: 'O', at: [400, 88] },
      { id: 4, element: 'O', at: [566, 270] },
    ],
    bonds: [
      { start: 1, end: 2, order: 1 },
      { start: 2, end: 3, order: 2 },
      { start: 2, end: 4, order: 1 },
    ],
  },
  groups: [
    { label: 'CH₃', detail: 'Nhóm metyl có một carbon mang 3 H.' },
    { label: 'C=O', detail: 'Carbon của nhóm carbonyl nối đôi với một O.' },
    { label: '–OH', detail: 'O nối đơn với carbon và mang 1 H. C=O và –OH cùng tạo nhóm cacboxyl (–COOH).' },
  ],
}

const ethanol: StructureFormula = {
  kind: 'structure',
  formula: 'CH₃CH₂OH',
  name: 'Ethanol',
  drawing: {
    ...emptyMolecule,
    atoms: [
      { id: 1, element: 'C', at: [246, 258] },
      { id: 2, element: 'C', at: [400, 182] },
      { id: 3, element: 'O', at: [554, 258] },
    ],
    bonds: [{ start: 1, end: 2, order: 1 }, { start: 2, end: 3, order: 1 }],
  },
  groups: [
    { label: 'CH₃', detail: 'Nhóm metyl ở đầu mạch, carbon mang 3 H.' },
    { label: 'CH₂', detail: 'Carbon mang 2 H và nối nhóm CH₃ với O.' },
    { label: '–OH', detail: 'Nhóm hydroxyl. O nối đơn với carbon và mang 1 H.' },
  ],
}

const sulfate = { symbol: 'SO₄', name: 'Ion sunfat', count: 3, charge: -2 }

const formulas = new Map<string, StructureFormula | IonicFormula>([
  ['CH3COOH', aceticAcid],
  ['CH3CH2OH', ethanol],
  ['Fe2(SO4)3', {
    kind: 'ionic', formula: 'Fe₂(SO₄)₃', name: 'Sắt(III) sunfat',
    ions: [{ symbol: 'Fe', name: 'Ion sắt(III)', count: 2, charge: 3 }, sulfate],
  }],
  ['Ca(OH)2', {
    kind: 'ionic', formula: 'Ca(OH)₂', name: 'Canxi hiđroxit',
    ions: [
      { symbol: 'Ca', name: 'Ion canxi', count: 1, charge: 2 },
      { symbol: 'OH', name: 'Ion hiđroxit', count: 2, charge: -1 },
    ],
  }],
  ['Al2(SO4)3', {
    kind: 'ionic', formula: 'Al₂(SO₄)₃', name: 'Nhôm sunfat',
    ions: [{ symbol: 'Al', name: 'Ion nhôm', count: 2, charge: 3 }, sulfate],
  }],
])

export const formulaExamples = [
  ...[...formulas].map(([input, example]) => ({ input, formula: example.formula })),
  ...['Mg(OH)2', 'C6H12O6'].map((input) => ({ input, formula: formatFormula(input) })),
]

const cations = new Map<string, [string, number[]]>([
  ['Li', ['Ion liti', [1]]], ['Na', ['Ion natri', [1]]], ['K', ['Ion kali', [1]]],
  ['NH4', ['Ion amoni', [1]]], ['Ag', ['Ion bạc', [1]]],
  ['Mg', ['Ion magiê', [2]]], ['Ca', ['Ion canxi', [2]]], ['Ba', ['Ion bari', [2]]],
  ['Zn', ['Ion kẽm', [2]]], ['Al', ['Ion nhôm', [3]]],
  ['Fe', ['Ion sắt', [2, 3]]], ['Cu', ['Ion đồng', [1, 2]]],
])
const anions = new Map<string, [string, number]>([
  ['F', ['Ion florua', -1]], ['Cl', ['Ion clorua', -1]], ['Br', ['Ion bromua', -1]], ['I', ['Ion iodua', -1]],
  ['OH', ['Ion hiđroxit', -1]], ['NO3', ['Ion nitrat', -1]],
  ['CO3', ['Ion cacbonat', -2]], ['SO4', ['Ion sunfat', -2]], ['PO4', ['Ion photphat', -3]],
])

function findCommonIons(source: string, formula: string): IonicFormula | undefined {
  const positive = /^(\(NH4\)|NH4(?=[A-Z(])|[A-Z][a-z]?)(\d*)(.+)$/.exec(source)
  if (!positive) return
  const [, rawCation, positiveCount, rest] = positive
  const cation = rawCation === '(NH4)' ? 'NH4' : rawCation
  const negative = /^\(([A-Za-z][A-Za-z0-9]*)\)(\d+)$/.exec(rest)
    ?? (anions.has(rest) ? [rest, rest, ''] : /^([A-Z][a-z]?)(\d*)$/.exec(rest))
  const positiveInfo = cations.get(cation)
  if (!negative || !positiveInfo) return
  const [, anion, negativeCount] = negative
  const negativeInfo = anions.get(anion)
  if (!negativeInfo) return
  const [cationName, charges] = positiveInfo
  const [anionName, negativeCharge] = negativeInfo
  const count = Number(positiveCount || 1)
  const anionCount = Number(negativeCount || 1)
  const charge = -negativeCharge * anionCount / count
  if (!charges.includes(charge)) return
  return {
    kind: 'ionic', formula, name: 'Thành phần ion',
    ions: [
      { symbol: formatFormula(cation), name: cationName, count, charge },
      { symbol: formatFormula(anion), name: anionName, count: anionCount, charge: negativeCharge },
    ],
  }
}

export function analyzeFormula(input: string) {
  if (input.length > 80) throw new Error('Công thức chỉ được tối đa 80 ký tự.')
  const source = input.normalize('NFKC').replace(/\s+/g, '').replace(/[.⋅]/g, '·')
  if (!source) throw new Error('Nhập công thức muốn xem.')
  const known = formulas.get(source)
  if (known) return known

  try {
    const composition = readFormulaComposition(source)
    return findCommonIons(source, composition.formula) ?? composition
  } catch (error) {
    const alias = [...formulas].find(([formula]) => formula.toLowerCase() === source.toLowerCase())
    if (alias) return alias[1]
    throw error
  }
}
