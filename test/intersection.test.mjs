import assert from 'node:assert/strict'
import { test } from 'node:test'
import { constructionExtensions } from '../src/constructionMarks.ts'
import { drawingPositions, geometryIssue, isShapeHidden, positionOf, slidePoint, withGeometry, withHiddenShapes,
  withoutCircle, withoutPoint, withoutSegment,
} from '../src/geometry.ts'
import { drawingBounds, readDrawing, withPointName } from '../src/triangleDrawing.ts'

test('giao điểm ngoài đoạn theo hai đường, ẩn khi song song và lưu được', () => {
  let drawing = withGeometry({ version: 1, stage: 'points', vertices: [] }, { kind: 'segment', start: [-4, 0], end: [-1, 0] })
  drawing = withGeometry(drawing, { kind: 'segment', start: [2, -2], end: [2, 2] })
  drawing = withGeometry(drawing, { kind: 'point', at: [2, 0], snap: { kind: 'intersection', base: 0, other: 1 } })
  drawing = withGeometry(drawing, { kind: 'circle', start: 7, end: [3, 1] })
  drawing = withPointName(drawing, 7, 'I')
  assert.deepEqual(constructionExtensions(drawing).get(0), [[[-1, 0], [2, 0]]])

  drawing.geometry.points[3] = [4, 2]
  assert.deepEqual(positionOf(drawing, 7), [3, 0])
  drawing.geometry.points[3] = [4, -2]
  assert.equal(drawingPositions(drawing).isUnavailable(7), true)
  assert.equal(geometryIssue(drawing), null)
  assert.doesNotThrow(() => drawingBounds(drawing))
  const reopened = readDrawing(JSON.stringify(drawing))
  assert.deepEqual(reopened, drawing)
  reopened.geometry.points[3] = [2, 2]
  assert.deepEqual(positionOf(reopened, 7), [2, 0])

  const removed = withoutSegment(reopened, 1)
  assert.equal(positionOf(removed, 7), undefined)
  assert.deepEqual(removed.geometry.shapes, [{ kind: 'segment', start: 3, end: 4 }])
})

test('giao điểm theo đường vuông góc dựng sẵn và từ chối tham chiếu vòng', () => {
  let drawing = withGeometry({ version: 1, stage: 'points', vertices: [] }, { kind: 'segment', start: [-4, 0], end: [-1, 0] })
  drawing = withGeometry(drawing, { kind: 'perpendicular', base: 0, point: [2, 2] })
  drawing = withGeometry(drawing, { kind: 'segment', start: [-2, 3], end: [2, 0], snap: { kind: 'intersection', base: 0, other: 1 } })
  assert.deepEqual(positionOf(readDrawing(JSON.stringify(drawing)), 7), [2, 0])
  drawing.geometry.points[2] = [3, 2]
  assert.deepEqual(positionOf(drawing, 7), [3, 0])
  drawing.geometry.shapes[1].point = 7
  assert.throws(() => readDrawing(JSON.stringify(drawing)))
})

test('hai nhánh giao đường thẳng và đường tròn gặp nhau khi tiếp xúc, ẩn khi rời nhau', () => {
  let drawing = withGeometry({ version: 1, stage: 'points', vertices: [] }, { kind: 'segment', start: [-6, 0], end: [6, 0] })
  drawing = withGeometry(drawing, { kind: 'circle', start: [0, 0], end: [0, 3] })
  drawing = withGeometry(drawing, { kind: 'point', at: [-3, 0], snap: { kind: 'intersection', base: 0, other: 1, branch: 0 } })
  drawing = withGeometry(drawing, { kind: 'point', at: [3, 0], snap: { kind: 'intersection', base: 0, other: 1, branch: 1 } })
  drawing = withGeometry(drawing, { kind: 'segment', start: 7, end: 8 })
  assert.deepEqual(positionOf(drawing, 7), [-3, 0])
  assert.deepEqual(positionOf(drawing, 8), [3, 0])

  drawing.geometry.points[2] = [0, 1.5]
  assert.deepEqual(positionOf(drawing, 7), [0, 0])
  assert.deepEqual(positionOf(drawing, 8), [0, 0])
  assert.equal(geometryIssue(drawing), null)
  const tangentWithoutCircle = readDrawing(JSON.stringify(withoutCircle(drawing, 1)))
  assert.deepEqual(positionOf(tangentWithoutCircle, 7), [0, 0])
  assert.deepEqual(positionOf(tangentWithoutCircle, 8), [0, 0])
  assert.deepEqual(tangentWithoutCircle.geometry.shapes, [{ kind: 'segment', start: 3, end: 4 }])
  drawing.geometry.points[2] = [0, 4]
  assert.equal(drawingPositions(drawing).isUnavailable(7), true)
  const reopened = readDrawing(JSON.stringify(drawing))
  reopened.geometry.points[2] = [0, 1]
  assert.ok(Math.abs(positionOf(reopened, 7)[0] + Math.sqrt(3)) < 1e-9)
  assert.ok(Math.abs(positionOf(reopened, 8)[0] - Math.sqrt(3)) < 1e-9)
  assert.equal(positionOf(withoutPoint(reopened, 5), 7), undefined)
})

test('xóa hai đường tròn phụ giữ tam giác đã dựng và lưu vị trí giao điểm đang hiển thị', () => {
  let drawing = withGeometry({ version: 1, stage: 'points', vertices: [] }, { kind: 'segment', start: [0, 0], end: [6, 0] })
  drawing = withGeometry(drawing, { kind: 'circle', start: 3, end: 4 })
  drawing = withGeometry(drawing, { kind: 'circle', start: 4, end: 3 })
  drawing = withGeometry(drawing, { kind: 'point', at: [3, 5], snap: { kind: 'intersection', base: 1, other: 2, branch: 1 } })
  drawing = withGeometry(drawing, { kind: 'segment', start: 3, end: 5 })
  drawing = withGeometry(drawing, { kind: 'segment', start: 4, end: 5 })
  drawing = withGeometry(drawing, { kind: 'point', at: [12, 0], snap: { kind: 'intersection', base: 0, other: 2, branch: 1 } })
  drawing = withPointName(drawing, 5, 'C')
  drawing.geometry.points[1] = [7, 0]
  const atDeletion = positionOf(drawing, 5)

  const first = readDrawing(JSON.stringify(withoutCircle(drawing, 1)))
  assert.deepEqual(positionOf(first, 5), atDeletion)
  assert.deepEqual(first.geometry.constraints[6], { kind: 'intersection', base: 0, other: 1, branch: 1 })
  const both = readDrawing(JSON.stringify(withoutCircle(first, 1)))
  assert.equal(both.pointNames[5], 'C')
  assert.deepEqual(both.geometry.shapes.map(({ start, end }) => [start, end]), [[3, 4], [3, 5], [4, 5]])
  assert.deepEqual(both.geometry.points.slice(0, 2), [[0, 0], [7, 0]])
  assert.deepEqual(positionOf(both, 6), [14, 0])
  both.geometry.points[1] = [8, 0]
  assert.deepEqual(positionOf(both, 5), atDeletion)
})

test('hai giao điểm của hai đường tròn giữ nhánh khi đổi bán kính và khi mở lại', () => {
  let drawing = withGeometry({ version: 1, stage: 'points', vertices: [] }, { kind: 'circle', start: [0, 0], end: [0, 5] })
  drawing = withGeometry(drawing, { kind: 'circle', start: [6, 0], end: [6, 5] })
  drawing = withGeometry(drawing, { kind: 'point', at: [3, -4], snap: { kind: 'intersection', base: 0, other: 1, branch: 0 } })
  drawing = withGeometry(drawing, { kind: 'point', at: [3, 4], snap: { kind: 'intersection', base: 0, other: 1, branch: 1 } })
  assert.deepEqual(positionOf(drawing, 7), [3, -4])
  assert.deepEqual(positionOf(drawing, 8), [3, 4])

  const reopened = readDrawing(JSON.stringify(drawing))
  reopened.geometry.points[3] = [6, 2]
  const [x, y] = positionOf(reopened, 8)
  assert.ok(Math.abs(Math.hypot(x, y) - 5) < 1e-9)
  assert.ok(Math.abs(Math.hypot(x - 6, y) - 2) < 1e-9)
  assert.deepEqual(positionOf(reopened, 7), [x, -y])
  reopened.geometry.points[3] = [6, 0.5]
  assert.equal(drawingPositions(reopened).isUnavailable(8), true)
  reopened.geometry.constraints[7].branch = 2
  assert.throws(() => readDrawing(JSON.stringify(reopened)))
})

test('giao hai đường dựng sẵn và điểm trượt vẫn cập nhật sau khi ẩn đường', () => {
  let drawing = withGeometry({ version: 1, stage: 'points', vertices: [] }, { kind: 'segment', start: [0, 0], end: [8, 0] })
  drawing = withGeometry(drawing, { kind: 'parallel', base: 0, point: [1, 4] })
  drawing = withGeometry(drawing, { kind: 'perpendicular', base: 0, point: [3, 1] })
  drawing = withGeometry(drawing, { kind: 'point', at: [3, 4], snap: { kind: 'intersection', base: 1, other: 2 } })
  drawing = withGeometry(drawing, { kind: 'point', at: [3, 6], snap: { kind: 'onLine', base: 2, along: 0.625 } })
  const reopened = readDrawing(JSON.stringify(withHiddenShapes(drawing, [1, 2])))
  assert.ok(isShapeHidden(reopened, 1) && isShapeHidden(reopened, 2))
  assert.deepEqual(positionOf(reopened, 7), [3, 4])
  assert.deepEqual(positionOf(reopened, 8), [3, 6])

  reopened.geometry.points[3] = [5, 2]
  assert.deepEqual(positionOf(reopened, 7), [5, 4])
  assert.deepEqual(positionOf(reopened, 8), [5, 7])
  const moved = slidePoint(reopened, 8, [7, 5])
  assert.deepEqual(positionOf(moved, 8), [5, 5])
  assert.deepEqual(positionOf(moved, 7), [5, 4])
  const shown = readDrawing(JSON.stringify(withHiddenShapes(moved, [])))
  assert.equal(isShapeHidden(shown, 2), false)
  assert.deepEqual(readDrawing(JSON.stringify(shown)).geometry.constraints, moved.geometry.constraints)
})

test('điểm trượt và đỉnh tam giác đều bám hai đường tròn đã ẩn, kể cả sau khi lưu và mở', () => {
  let drawing = withGeometry({ version: 1, stage: 'points', vertices: [] }, { kind: 'circle', start: [0, 0], end: [6, 0] })
  drawing = withGeometry(drawing, { kind: 'circle', start: 4, end: 3 })
  drawing = withGeometry(drawing, { kind: 'point', at: [3, 5], snap: { kind: 'intersection', base: 0, other: 1, branch: 1 } })
  drawing = withGeometry(drawing, { kind: 'point', at: [0, 6], snap: { kind: 'onCircle', base: 0, angle: Math.PI / 2 } })
  const reopened = readDrawing(JSON.stringify(withHiddenShapes(drawing, [0, 1])))
  reopened.geometry.points[1] = [8, 0]
  const [x, y] = positionOf(reopened, 5)
  assert.ok(Math.abs(Math.hypot(x, y) - 8) < 1e-8 && Math.abs(Math.hypot(x - 8, y) - 8) < 1e-8)
  assert.ok(Math.abs(positionOf(reopened, 6)[0]) < 1e-8)
  assert.equal(positionOf(reopened, 6)[1], 8)
  const moved = slidePoint(reopened, 6, [-3, 0])
  assert.ok(Math.abs(positionOf(moved, 6)[1]) < 1e-8)
  assert.equal(positionOf(moved, 6)[0], -8)

  const removed = readDrawing(JSON.stringify(withoutCircle(moved, 0)))
  assert.deepEqual(removed.geometry.hiddenShapes, [0])
  assert.equal(removed.geometry.constraints, undefined)
  assert.deepEqual(positionOf(removed, 6), positionOf(moved, 6))
  assert.throws(() => readDrawing(JSON.stringify(withHiddenShapes(drawing, [2]))))
})
