import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyzeFormula, formulaExamples } from '../src/chemicalFormula.ts'
import { atomLabel, connectAtoms, describeMolecule, emptyMolecule, readMolecule } from '../src/molecule.ts'

const atoms = [
  { id: 1, element: 'C', at: [185, 270] },
  { id: 2, element: 'C', at: [330, 220] },
  { id: 3, element: 'O', at: [476, 270] },
]
const ethanol = () => connectAtoms(connectAtoms({ ...emptyMolecule, atoms }, 1, 2, 1), 2, 3, 1)

test('ethanol giữ cấu trúc, vị trí và số H gợi ý khi lưu mở', () => {
  const drawing = ethanol()
  const reopened = readMolecule(JSON.stringify(drawing))
  assert.deepEqual(reopened, drawing)
  const { atoms: details, formula } = describeMolecule(reopened)
  assert.equal(formula, 'C₂H₆O')
  assert.deepEqual(atoms.map(({ id, element }) => atomLabel(element, details.get(id).hydrogen)), ['CH₃', 'CH₂', 'OH'])
})

test('đổi bậc liên kết theo cặp nguyên tử và tính lại hóa trị', () => {
  const drawing = ethanol()
  const double = connectAtoms(drawing, 2, 1, 2)
  const triple = connectAtoms(double, 1, 2, 3)
  assert.equal(triple.bonds.length, 2)
  assert.equal(describeMolecule(double).formula, 'C₂H₄O')
  assert.equal(describeMolecule(triple).formula, 'C₂H₂O')
  assert.equal(describeMolecule(connectAtoms(triple, 2, 3, 2)).atoms.get(2).overflow, true)
  assert.equal(connectAtoms(drawing, 2, 2, 1), drawing)
  assert.equal(connectAtoms(drawing, 2, 9, 1), drawing)
  assert.equal(describeMolecule({ ...emptyMolecule, atoms: [{ id: 1, at: [50, 50], element: 'H' }] }).formula, 'H')
})

test('từ chối tệp có liên kết trùng, thiếu đầu mút hoặc nguyên tử lạ', () => {
  const drawing = ethanol()
  for (const variant of [
    { bonds: [...drawing.bonds, { start: 2, end: 1, order: 2 }] },
    { bonds: [{ start: 1, end: 4, order: 1 }] },
    { bonds: [{ start: 1, end: 2, order: 4 }] },
    { atoms: [{ id: 1, element: 'toString', at: [230, 230] }] },
    { atoms: [{ id: 1, element: 'C', at: [-1, 230] }] },
  ]) assert.throws(() => readMolecule(JSON.stringify({ ...drawing, ...variant })), /Định dạng/)
})

test('nhận dạng axit axetic thu gọn và dựng đúng ba liên kết', () => {
  for (const formula of ['CH3COOH', 'Ch3CooH', 'CH₃ COOH']) {
    const acid = analyzeFormula(formula)
    assert.equal(acid.kind, 'structure')
    assert.equal(acid.formula, 'CH₃COOH')
    const drawing = readMolecule(JSON.stringify(acid.drawing))
    const details = describeMolecule(drawing)
    assert.equal(details.formula, 'C₂H₄O₂')
    assert.deepEqual(drawing.bonds.map(({ start, end, order }) => [start, end, order]), [[1, 2, 1], [2, 3, 2], [2, 4, 1]])
    assert.deepEqual([...details.atoms.values()].map(({ hydrogen }) => hydrogen), [3, 0, 0, 1])
  }
})

test('nhận dạng sắt(III) sunfat và cân bằng điện tích theo số ion', () => {
  const salt = analyzeFormula(' FE₂(SO₄)₃ ')
  assert.equal(salt.kind, 'ionic')
  assert.deepEqual(salt.ions.map(({ symbol, count, charge }) => [symbol, count, charge]), [['Fe', 2, 3], ['SO₄', 3, -2]])
  assert.equal(salt.ions.reduce((sum, { count, charge }) => sum + count * charge, 0), 0)
  assert.equal(analyzeFormula('C2H4O2').kind, 'composition')
  assert.equal(analyzeFormula('FeSO4').ions[0].charge, 2)
})

test('nhận dạng công thức thu gọn của ethanol để vẽ C–C–O', () => {
  const result = analyzeFormula('ch₃ch₂oh')
  assert.equal(result.kind, 'structure')
  assert.equal(result.formula, 'CH₃CH₂OH')
  const drawing = readMolecule(JSON.stringify(result.drawing))
  assert.deepEqual(drawing.bonds, [{ start: 1, end: 2, order: 1 }, { start: 2, end: 3, order: 1 }])
  assert.equal(describeMolecule(drawing).formula, 'C₂H₆O')
  assert.deepEqual(result.groups.map(({ label }) => label), ['CH₃', 'CH₂', '–OH'])
})

test('canxi hiđroxit và nhôm sunfat có đúng số ion và trung hòa điện', () => {
  for (const [formula, expected] of [
    ['Ca(OH)2', [['Ca', 1, 2], ['OH', 2, -1]]],
    ['Al2(SO4)3', [['Al', 2, 3], ['SO₄', 3, -2]]],
  ]) {
    const result = analyzeFormula(formula)
    assert.equal(result.kind, 'ionic')
    assert.deepEqual(result.ions.map(({ symbol, count, charge }) => [symbol, count, charge]), expected)
    assert.equal(result.ions.reduce((sum, { count, charge }) => sum + count * charge, 0), 0)
  }
})

test('đếm nguyên tử ngoài các mẫu, kể cả ngoặc lồng nhau và nước kết tinh', () => {
  for (const [input, expected, atomCount] of [
    ['C6H12O6', [['C', 6], ['H', 12], ['O', 6]], 24],
    ['K4[Fe(CN)6]', [['K', 4], ['Fe', 1], ['C', 6], ['N', 6]], 17],
    ['CuSO4·5H2O', [['Cu', 1], ['S', 1], ['O', 9], ['H', 10]], 21],
    ['CH3CoOH', [['C', 1], ['H', 4], ['Co', 1], ['O', 1]], 7],
  ]) {
    const result = analyzeFormula(input)
    assert.equal(result.kind, 'composition')
    assert.deepEqual(result.elements.map(({ symbol, count }) => [symbol, count]), expected)
    assert.equal(result.atomCount, atomCount)
  }
  assert.equal(analyzeFormula('CuSO4.5H2O').formula, 'CuSO₄·5H₂O')
})

test('nhận dạng các cặp ion quen thuộc theo hóa trị và số lượng', () => {
  for (const [input, expected] of [
    ['Mg(OH)2', [['Mg', 1, 2], ['OH', 2, -1]]],
    ['NaCl', [['Na', 1, 1], ['Cl', 1, -1]]],
    ['(NH4)2CO3', [['NH₄', 2, 1], ['CO₃', 1, -2]]],
  ]) {
    const result = analyzeFormula(input)
    assert.equal(result.kind, 'ionic')
    assert.deepEqual(result.ions.map(({ symbol, count, charge }) => [symbol, count, charge]), expected)
  }
  assert.equal(analyzeFormula('NaCl2').kind, 'composition')
})

test('báo lỗi ký hiệu lạ, ngoặc lệch và chỉ số không hợp lệ', () => {
  for (const input of ['', 'Xx2', 'Mg(OH]2', 'Mg(OH', 'H0', 'H2O·', 'Ca()2', 'H99999999999999999999']) {
    assert.throws(() => analyzeFormula(input), Error, input)
  }
})

test('mọi nút công thức mẫu đều mở được kết quả theo đúng nhãn', () => {
  const kinds = new Set()
  for (const { input, formula } of formulaExamples) {
    const result = analyzeFormula(input)
    kinds.add(result.kind)
    assert.equal(result.formula, formula)
  }
  assert.deepEqual(kinds, new Set(['structure', 'ionic', 'composition']))
})
