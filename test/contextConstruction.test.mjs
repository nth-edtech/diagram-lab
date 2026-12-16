import assert from 'node:assert/strict'
import { test } from 'node:test'
import { constructionMarks } from '../src/constructionMarks.ts'
import { constructBisector, constructMidpoint, constructTriangle, previewBisector, previewTriangle, previewTrianglePreset } from '../src/contextConstruction.ts'
import { canSlidePoint, drawingLine, geometryIssue, intersectionPoints, positionOf, slidePoint, withGeometry, withoutSegment } from '../src/geometry.ts'
import { emptyDrawing, readDrawing } from '../src/triangleDrawing.ts'

const edge = { base: 0, ends: [3, 4] }
const base = () => withGeometry(emptyDrawing, { kind: 'segment', start: [0, 0], end: [6, 0] })
const move = (drawing, index, point) => ({
  ...drawing, geometry: { ...drawing.geometry, points: drawing.geometry.points.map((old, i) => i + 3 === index ? point : old) },
})
const reopen = (drawing) => readDrawing(JSON.stringify(drawing))
const near = (actual, expected = 0) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≠ ${expected}`)
const vector = (a, b) => [b[0] - a[0], b[1] - a[1]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1]
const cosine = (a, b) => dot(a, b) / (Math.hypot(...a) * Math.hypot(...b))

test('dựng trung điểm và trung trực dùng chung điểm, giữ quan hệ khi xoay cạnh', () => {
  const midpoint = constructMidpoint(base(), edge)
  const perpendicular = constructMidpoint(midpoint, edge, true)
  const drawing = move(reopen(perpendicular), 4, [4, 4])
  const [center, tip] = drawingLine(drawing, 1)
  assert.deepEqual(center, [2, 2])
  assert.equal(drawing.geometry.points.length, 3)
  assert.equal(canSlidePoint(drawing, 5), false)
  near(dot(vector(center, tip), [4, 4]))
  assert.equal(constructionMarks(drawing, 0.02).filter((path) => path.length === 2).length, 2)
  assert.equal(constructionMarks(drawing, 0.02).filter((path) => path.length === 5).length, 1)
})

test('trung điểm của đoạn con lưu đúng hai đầu đã chọn', () => {
  const source = withGeometry(base(), { kind: 'point', at: [2, 0], snap: { kind: 'onSegment', base: 0, along: 1 / 3 } })
  const drawing = constructMidpoint(source, { base: 0, ends: [4, 5] })
  assert.deepEqual(positionOf(reopen(drawing), 6), [4, 0])
  assert.deepEqual(positionOf(slidePoint(drawing, 5, [3, 0]), 6), [4.5, 0])
})

test('chỉ vẽ ba cung trong tam giác đều trên đoạn con dù có trung trực đi qua đỉnh', () => {
  const source = withGeometry(base(), { kind: 'point', at: [2, 0], snap: { kind: 'onSegment', base: 0, along: 1 / 3 } })
  const side = { base: 0, ends: [4, 5] }
  const perpendicular = constructMidpoint(source, side, true)
  const preview = previewTriangle(perpendicular, side, 'equilateral')
  const triangle = constructTriangle(perpendicular, 'equilateral', preview)

  for (const drawing of [triangle, slidePoint(triangle, 5, [3, 0])]) {
    const marks = constructionMarks(drawing, 0.02)
    const arcs = marks.filter((path) => path.length === 13)
    assert.equal(arcs.length, 3)
    for (const id of [4, 5, 7]) {
      const vertex = positionOf(drawing, id)
      assert.equal(arcs.filter((arc) => arc.every((point) => Math.hypot(...vector(vertex, point)) <= 0.5 + 1e-8)).length, 1)
    }
    assert.equal(marks.filter((path) => path.length === 5).length, 1)
  }
})

for (const kind of ['right', 'rightIsosceles', 'equilateral']) {
  test(`đặt mẫu ${kind} vào bản vẽ và giữ quan hệ khi mở lại rồi kéo`, () => {
    const original = base()
    const { source, preview } = previewTrianglePreset(original, kind, [0, 3])
    const placed = reopen(constructTriangle(source, kind, preview))
    assert.equal(original.geometry.shapes.length, 1)
    assert.equal(placed.geometry.shapes.length, 4)
    const [a, b] = preview.relation.ends
    const apex = b + 1
    near((positionOf(placed, a)[0] + positionOf(placed, b)[0]) / 2)
    near((positionOf(placed, a)[1] + positionOf(placed, apex)[1]) / 2, 3)
    const moved = move(placed, b, [3, 1])
    const ab = vector(positionOf(moved, a), positionOf(moved, b))
    const ac = vector(positionOf(moved, a), positionOf(moved, apex))
    near(cosine(ab, ac), kind === 'equilateral' ? 0.5 : 0)
    if (kind !== 'right') near(Math.hypot(...ab), Math.hypot(...ac))
    assert.equal(geometryIssue(moved), null)
  })

  test(`dựng tam giác ${kind} và giữ góc, cạnh sau khi xoay và mở lại`, () => {
    const original = base()
    const preview = previewTriangle(original, edge, kind, [5, -3])
    assert.ok(preview.apex[1] < 0)
    const drawing = move(reopen(constructTriangle(original, kind, preview)), 4, [8, 3])
    const [a, b, c] = [3, 4, 5].map((id) => positionOf(drawing, id))
    const marks = constructionMarks(drawing, 0.02)
    if (kind === 'equilateral') {
      const length = Math.hypot(...vector(a, b))
      near(Math.hypot(...vector(a, c)), length)
      near(Math.hypot(...vector(b, c)), length)
      assert.equal(marks.filter((path) => path.length === 2).length, 3)
    } else {
      near(dot(vector(b, a), vector(b, c)))
      assert.equal(marks.filter((path) => path.length === 5).length, 1)
      if (kind === 'rightIsosceles') {
        near(Math.hypot(...vector(b, a)), Math.hypot(...vector(b, c)))
        assert.equal(marks.filter((path) => path.length === 2).length, 2)
      }
    }
    assert.equal(geometryIssue(drawing), null)
  })
}

test('tia phân giác giữ hai cung khi kéo, bỏ giao ở phía sau và mất khi xóa cạnh gốc', () => {
  const original = withGeometry(base(), { kind: 'segment', start: 3, end: [0, 4] })
  const built = constructBisector(original, previewBisector(original, 0, 1))
  let drawing = move(reopen(built), 5, [1, 6])
  const [vertex, tip] = drawingLine(drawing, 2)
  near(cosine(vector(vertex, tip), [6, 0]), cosine(vector(vertex, tip), [1, 6]))
  assert.equal(constructionMarks(drawing, 0.02).filter((path) => path.length === 13).length, 2)
  drawing = withGeometry(drawing, { kind: 'segment', start: [-2, -4], end: [-2, 4] })
  assert.deepEqual(intersectionPoints(drawing, 2, 3), [undefined])
  assert.equal(drawingLine(move(drawing, 5, [2, 0]), 2), undefined)
  const removed = withoutSegment(drawing, 0)
  assert.equal(removed.geometry.shapes.some((shape) => shape.kind === 'ray'), false)
  assert.equal(positionOf(removed, 6), undefined)
})

test('hai phân giác chung đỉnh giữ cung góc con nằm trong khi kéo tia chung', () => {
  const original = withGeometry(withGeometry(base(), { kind: 'segment', start: 3, end: [5, 4] }),
    { kind: 'segment', start: 3, end: [-8, 1] })
  const inner = constructBisector(original, previewBisector(original, 0, 1))
  const both = constructBisector(inner, previewBisector(inner, 0, 2))
  const unit = 0.02
  for (const drawing of [both, move(both, 4, [7, 1])]) {
    const vertex = positionOf(drawing, 3)
    const marks = constructionMarks(drawing, unit).filter((path) => path.length === 13)
    assert.equal(marks.length, 4)
    const radii = marks.map(([p]) => Math.hypot(...vector(vertex, p)))
    const sweeps = marks.map((arc) => Math.acos(cosine(vector(vertex, arc[0]), vector(vertex, arc.at(-1)))))
    near(radii[0], radii[1])
    near(radii[2], radii[3])
    near(sweeps[0], sweeps[1])
    near(sweeps[2], sweeps[3])
    assert.ok(sweeps[0] > sweeps[2] && radii[0] - radii[2] >= 7 * unit)
  }
})
