import assert from 'node:assert/strict'
import { test } from 'node:test'
import { constraintMarks, constructionExtensions, constructionMarks, equalSidesTicks } from '../src/constructionMarks.ts'
import { drawingPositions, positionOf, slidePoint, withEqualSidesMark, withGeometry, withHiddenShapes, withPointConstraint } from '../src/geometry.ts'
import { specialAngles } from '../src/specialAngles.ts'
import { readDrawing } from '../src/triangleDrawing.ts'

const unit = 0.02
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8)

test('hai vạch trung điểm bằng nhau và dấu vuông có bốn cạnh bằng nhau', () => {
  let drawing = { version: 1, stage: 'points', vertices: [] }
  drawing = withGeometry(drawing, { kind: 'segment', start: [0, 0], end: [8, 0] })
  drawing = withGeometry(drawing, { kind: 'segment', start: [0, 4], end: [4, 0], snap: { kind: 'midpoint', base: 0 } })
  drawing = withGeometry(drawing, { kind: 'segment', start: [3, 4], end: [3, 0], snap: { kind: 'projection', base: 0, from: 7 } })
  drawing = withGeometry(drawing, { kind: 'segment', start: 5, end: [5, 0], snap: { kind: 'onSegment', base: 0, along: 0.625 } })
  const [left, right, square] = constructionMarks(drawing, unit)

  assert.deepEqual(left, [[2, -0.1], [2, 0.1]])
  assert.deepEqual(right, [[6, -0.1], [6, 0.1]])
  assert.deepEqual(square[0], [3, 0])
  assert.deepEqual(square[4], square[0])
  square.slice(1).forEach(([x, y], i) => near(Math.hypot(x - square[i][0], y - square[i][1]), 0.24))
  assert.equal(constructionMarks(drawing, unit).length, 3)
})

test('chân vuông góc ở giữa cạnh huyền có hai vạch trên mỗi nửa và giữ dấu vuông', () => {
  const triangle = { version: 1, stage: 'triangle', vertices: [[0, 0], [0, 4], [4, 0]] }
  const withFoot = withGeometry(triangle, {
    kind: 'segment', start: 0, end: [2, 2], snap: { kind: 'projection', base: 'BC', from: 0 },
  })
  const model = withEqualSidesMark(withFoot, { vertex: 0, ends: [1, 2], bases: ['AB', 'CA'] })
  const ticksOnBase = (drawing) => constructionMarks(drawing, unit).filter((path) => (
    path.length === 2 && Math.abs(path[0][0] + path[0][1] + path[1][0] + path[1][1] - 8) < 1e-8
  ))
  const reopened = readDrawing(JSON.stringify(model))
  const bisector = withPointConstraint(reopened, 3, { kind: 'bisector', base: 'BC', from: 0, arms: ['AB', 'CA'] })
  for (const drawing of [model, reopened, bisector]) {
    const ticks = ticksOnBase(drawing)
    assert.equal(ticks.length, 4)
    assert.equal(ticks.filter(([a, b]) => (a[0] + b[0]) / 2 < 2).length, 2)
    assert.ok(constructionMarks(drawing, unit).some((path) => path.length === 5 && Math.hypot(path[0][0] - 2, path[0][1] - 2) < 1e-8))
  }
  assert.equal(ticksOnBase(withHiddenShapes(reopened, ['BC'])).length, 0)

  const moved = { ...reopened, vertices: [[0, 0], [0, 4], [5, 0]] }
  const marks = constructionMarks(moved, unit)
  assert.equal(marks.filter((path) => path.length === 2).length, 0)
  assert.ok(marks.some((path) => path.length === 5 && path[0][0] > 0 && path[0][1] > 0))
})

test('hai cung phân giác có cùng bán kính và số đo sau khi đổi góc', () => {
  const triangle = { version: 1, stage: 'triangle', vertices: [[0, 0], [6, 0], [0, 3]] }
  const drawing = withGeometry(triangle, {
    kind: 'segment', start: 0, end: [2, 2], snap: { kind: 'bisector', base: 'BC', from: 0, arms: ['AB', 'CA'] },
  })
  const angle = ([x, y]) => Math.atan2(y, x)
  const [first, second] = constructionMarks(drawing, unit)
  near(angle(first.at(-1)) - angle(first[0]), angle(second.at(-1)) - angle(second[0]))
  assert.ok(angle(first.at(-1)) < Math.PI / 4 && angle(second[0]) > Math.PI / 4)
  for (const point of [...first, ...second]) near(Math.hypot(...point), 0.5)

  drawing.vertices = [[0, 0], [6, 0], [2, 4]]
  const [movedFirst, movedSecond] = constructionMarks(drawing, unit)
  near(angle(movedFirst.at(-1)) - angle(movedFirst[0]), angle(movedSecond.at(-1)) - angle(movedSecond[0]))
  near(angle(movedSecond.at(-1)), Math.atan2(4, 2))
})

test('ký hiệu xem trước bám đúng hai tia hoặc hai cạnh được gợi ý', () => {
  let drawing = { version: 1, stage: 'triangle', vertices: [[0, 0], [8, 0], [3, 4]] }
  drawing = withGeometry(drawing, { kind: 'segment', start: 2, end: [3, 0], snap: { kind: 'projection', base: 'AB', from: 2 } })
  const resolve = drawingPositions(drawing)
  const bisector = (arms) => {
    const snap = { kind: 'bisector', base: 'AB', from: 2, arms }
    const draft = withGeometry(drawing, { kind: 'point', at: [4, 0], snap })
    return constraintMarks(drawing, snap, positionOf(draft, 4), unit, resolve)
  }
  const [largeStart, largeEnd] = bisector(['CA', 'BC'])
  const [smallStart, smallEnd] = bisector([0, 'BC'])
  const angleFromVertex = ([x, y]) => Math.atan2(y - 4, x - 3)
  near(angleFromVertex(largeStart[0]), Math.atan2(-4, -3))
  near(angleFromVertex(smallStart[0]), -Math.PI / 2)
  near(angleFromVertex(largeEnd.at(-1)), angleFromVertex(smallEnd.at(-1)))
  assert.deepEqual(constraintMarks(drawing, { kind: 'midpoint', base: 'AB' }, [4, 0], unit, resolve), [
    [[2, -0.1], [2, 0.1]], [[6, -0.1], [6, 0.1]],
  ])
  assert.equal(constraintMarks(drawing, { kind: 'projection', base: 'AB', from: 2 }, [3, 0], unit, resolve)[0].length, 5)
  const ticks = equalSidesTicks({ vertex: 0, ends: [2, 4], bases: ['CA', 'AB'] }, unit, (id) => id === 4 ? [5, 0] : resolve(id))
  assert.deepEqual(ticks.map(([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), [[1.5, 2], [2.5, 0]])
})

test('bắt điểm đối xứng qua đầu đoạn và đánh dấu hai nửa bằng nhau', () => {
  let drawing = { version: 1, stage: 'points', vertices: [] }
  drawing = withGeometry(drawing, { kind: 'segment', start: [-2, 0], end: [2, 0] })
  drawing = withGeometry(drawing, { kind: 'segment', start: [0, 4], end: [3, 0], snap: { kind: 'onLine', base: 0, along: 1.25 } })
  const pixels = (a, b) => 100 * Math.hypot(a[0] - b[0], a[1] - b[1])

  const right = slidePoint(drawing, 6, [5.92, 0.4], pixels)
  assert.deepEqual(right.geometry.constraints[6], { kind: 'extensionMidpoint', base: 0, along: 2 })
  assert.deepEqual(constructionExtensions(right).get(0), [[[2, 0], [6, 0]]])
  assert.deepEqual(constructionMarks(right, unit), [[[0, -0.1], [0, 0.1]], [[4, -0.1], [4, 0.1]]])
  const reopened = readDrawing(JSON.stringify(right))
  reopened.geometry.points[1] = [2, 1]
  assert.deepEqual(positionOf(reopened, 6), [6, 2])

  const left = slidePoint(right, 6, [-5.92, 0.25], pixels)
  assert.deepEqual(left.geometry.constraints[6], { kind: 'extensionMidpoint', base: 0, along: -1 })
  assert.deepEqual(positionOf(left, 6), [-6, 0])
  assert.equal(slidePoint(left, 6, [-5, 0], pixels).geometry.constraints[6].kind, 'onLine')
})

test('chỉ đánh dấu góc đúng 90° ở điểm nằm giữa cạnh', () => {
  const model = { version: 1, stage: 'points', vertices: [], geometry: {
    points: [[0, 0], [9, -0.09], [6, -0.06], [5.97, 3]],
    shapes: [{ kind: 'segment', start: 3, end: 4 }, { kind: 'segment', start: 5, end: 6 }],
  } }
  assert.deepEqual(constructionMarks(model, unit), [])

  model.geometry.points[3] = [6.0306, 3]
  const [square] = constructionMarks(model, unit)
  assert.deepEqual(square[0], [6, -0.06])
  assert.equal(square.length, 5)
  assert.equal(constructionMarks(model, unit).length, 1)

  model.geometry.points[3] = [6.0506, 3]
  assert.deepEqual(constructionMarks(model, unit), [])
})

test('tự đánh dấu hai góc đáy bằng nhau của tam giác cân', () => {
  const model = { version: 1, stage: 'triangle', vertices: [[-3, 0], [3, 0], [0, 2]] }
  const arcs = constructionMarks(model, unit)
  assert.deepEqual(arcs.map((path) => path.length), [13, 13])
  near(arcs[0][0][0] + arcs[1].at(-1)[0], 0)

  model.vertices[2] = [1.3, 2]
  assert.deepEqual(constructionMarks(model, unit), [])
})

test('hai góc đối đỉnh có cùng số cung ở giao điểm đã chốt', () => {
  const model = { version: 1, stage: 'points', vertices: [], geometry: {
    points: [[-3, 0], [3, 0], [-2, -2], [2, 2], [0, 0]],
    shapes: [{ kind: 'segment', start: 3, end: 4 }, { kind: 'segment', start: 5, end: 6 }],
    constraints: { 7: { kind: 'intersection', base: 0, other: 1 } },
  } }
  const [first, second] = constructionMarks(model, unit)
  assert.equal(constructionMarks(model, unit).length, 2)
  near(first[0][0] + second[0][0], 0)
  near(first[0][1] + second[0][1], 0)
})

test('nhận diện hai góc bằng nhau của tam giác con có một đỉnh ở giữa cạnh đáy', () => {
  const model = { version: 1, stage: 'points', vertices: [], geometry: {
    points: [[0, 0], [10, 0], [5, 0], [4, 3]],
    shapes: [{ kind: 'segment', start: 3, end: 4 }, { kind: 'segment', start: 3, end: 6 },
      { kind: 'segment', start: 4, end: 6 }, { kind: 'segment', start: 5, end: 6 }],
  } }
  const marked = () => specialAngles(model, drawingPositions(model), new Set(), new Set()).equal.map((angle) => angle.vertex).sort()
  assert.deepEqual(marked(), [5, 6])
  assert.deepEqual(constructionMarks(model, unit).map((path) => path.length), [13, 13])

  model.geometry.points[2] = [4.7, 0]
  assert.deepEqual(marked(), [])
})
