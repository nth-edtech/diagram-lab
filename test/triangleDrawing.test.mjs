import assert from 'node:assert/strict'
import { test } from 'node:test'
import { geometryIssue, positionOf, segmentEndpoints, segmentSnaps, slidePoint, visibleSides, withGeometry, withoutPoint, withoutSegment } from '../src/geometry.ts'
import { drawingBounds, pointName, projectOntoLine, readDrawing, vertexIssue, withPointName } from '../src/triangleDrawing.ts'

const drawing = { version: 1, stage: 'altitude', vertices: [[6, 5], [-3, -3], [2, 2]] }

test('lưu lại ba đỉnh và bước dựng đường cao', () => {
  assert.deepEqual(readDrawing(JSON.stringify(drawing)), drawing)
  const partial = { ...drawing, stage: 'points', vertices: [[1, 1]] }
  assert.deepEqual(readDrawing(JSON.stringify(partial)), partial)
  assert.equal(readDrawing(JSON.stringify({ ...drawing, stage: 'points' })).stage, 'triangle')
})

test('chặn tam giác thẳng hàng, đỉnh trùng và dữ liệu ngoài phạm vi', () => {
  assert.ok(vertexIssue([[0, 0], [1, 1], [2, 2]]))
  assert.ok(vertexIssue([[0, 0], [0, 0]]))
  assert.ok(vertexIssue([[0, Infinity]]))
  assert.throws(() => readDrawing(JSON.stringify({ ...drawing, version: 2 })))
  assert.throws(() => readDrawing(JSON.stringify({ ...drawing, vertices: [[0, 0]] })))
  assert.throws(() => readDrawing(JSON.stringify({ ...drawing, vertices: [[0, 0], [1, 1], ['2', 3]] })))
})

test('chiếu vị trí thả lên đường thẳng BC dù nằm ngoài cạnh', () => {
  assert.deepEqual(projectOntoLine([4, 6], [-1, -1], [1, 1]), [5, 5])
  assert.deepEqual(projectOntoLine([4, 6], [2, 1], [2, -2]), [2, 6])
})

test('căn hình bao gồm chân đường cao ngoài cạnh BC', () => {
  const diagonal = { ...drawing, vertices: [[5, 7], [-3, -3], [2, 2]] }
  const [left, top, right, bottom] = drawingBounds(diagonal)
  assert.ok(left < -3 && bottom < -3)
  assert.ok(top > 7 && right > 6)
})

test('lưu điểm dùng chung và giữ tham chiếu của đường dựng', () => {
  let model = { version: 1, stage: 'points', vertices: [] }
  model = withGeometry(model, { kind: 'point', at: [-2, 0] })
  model = withGeometry(model, { kind: 'segment', start: 3, end: [3, 0] })
  model = withGeometry(model, { kind: 'parallel', base: 0, point: [0, 2] })
  model = withGeometry(model, { kind: 'perpendicular', base: 1, point: 3 })
  assert.equal(model.geometry.points.length, 3)
  assert.deepEqual(readDrawing(JSON.stringify(model)), model)
  assert.equal(geometryIssue(model), null)
  const broken = structuredClone(model)
  broken.geometry.shapes[1].base = 2
  assert.throws(() => readDrawing(JSON.stringify(broken)))
})

test('căn hình bao đủ đường tròn và kiểm tra bán kính', () => {
  const model = withGeometry({ version: 1, stage: 'points', vertices: [] },
    { kind: 'circle', start: [3, 2], end: [8, 2] })
  const [, top, right] = drawingBounds(model)
  assert.ok(top > 7 && right > 8)
  model.geometry.points[1] = [3, 2]
  assert.ok(geometryIssue(model))
  assert.throws(() => readDrawing(JSON.stringify(model)))
})

test('xóa điểm gỡ các hình phụ thuộc và giữ số hiệu điểm còn lại', () => {
  const model = {
    version: 1,
    stage: 'points',
    vertices: [],
    geometry: {
      points: [[-3, 0], [1, 0], [0, 2], [3, 2]],
      shapes: [
        { kind: 'segment', start: 3, end: 4 },
        { kind: 'parallel', base: 0, point: 5 },
        { kind: 'perpendicular', base: 1, point: 6 },
        { kind: 'segment', start: 5, end: 6 },
        { kind: 'perpendicular', base: 3, point: 4 },
      ],
    },
  }
  const removed = withoutPoint(model, 3)
  assert.deepEqual(removed.geometry.points, [null, [1, 0], [0, 2], [3, 2]])
  assert.deepEqual(removed.geometry.shapes, [
    { kind: 'segment', start: 5, end: 6 },
    { kind: 'perpendicular', base: 0, point: 4 },
  ])
  assert.deepEqual(readDrawing(JSON.stringify(removed)), removed)
  assert.equal(model.geometry.shapes.length, 5)
  assert.deepEqual(withGeometry(removed, { kind: 'point', at: [8, 8] }).geometry.points,
    [[8, 8], [1, 0], [0, 2], [3, 2]])
})

test('xóa một đỉnh hình lưu cũ giữ cạnh đối diện và các đường dựa trên cạnh đó', () => {
  const model = withGeometry(drawing, { kind: 'parallel', base: 'BC', point: [0, 0] })
  const removed = withoutPoint(model, 0)
  assert.equal(removed.stage, 'points')
  assert.deepEqual(removed.vertices, drawing.vertices.slice(1))
  assert.deepEqual(removed.geometry.shapes, [{ kind: 'parallel', base: 'AB', point: 3 }])
  assert.deepEqual(readDrawing(JSON.stringify(removed)), removed)
})

test('xóa đoạn thẳng giữ nguyên điểm và gỡ các đường dựng dựa trên đoạn đó', () => {
  let model = { version: 1, stage: 'points', vertices: [] }
  model = withGeometry(model, { kind: 'segment', start: [-3, 0], end: [1, 0] })
  model = withGeometry(model, { kind: 'parallel', base: 0, point: [0, 2] })
  model = withGeometry(model, { kind: 'perpendicular', base: 1, point: 4 })
  model = withGeometry(model, { kind: 'circle', start: 3, end: 4 })
  model = withGeometry(model, { kind: 'segment', start: 3, end: 5 })
  model = withGeometry(model, { kind: 'parallel', base: 4, point: 4 })

  const removed = withoutSegment(model, 0)
  assert.deepEqual(removed.geometry.points, model.geometry.points)
  assert.deepEqual(removed.geometry.shapes, [
    { kind: 'circle', start: 3, end: 4 },
    { kind: 'segment', start: 3, end: 5 },
    { kind: 'parallel', base: 1, point: 4 },
  ])
  assert.deepEqual(readDrawing(JSON.stringify(removed)), removed)
  assert.equal(withoutSegment(model, 3), model)
})

test('xóa cạnh của bản vẽ cũ giữ các đỉnh và chỉ gỡ quan hệ dựa trên cạnh đã xóa', () => {
  const model = withGeometry(drawing, { kind: 'parallel', base: 'BC', point: [0, 0] })
  const removed = withoutSegment(model, 'BC')
  assert.deepEqual(removed.vertices, model.vertices)
  assert.deepEqual(visibleSides(removed), ['AB', 'CA'])
  assert.equal(segmentEndpoints(removed, 'BC'), undefined)
  assert.equal(removed.stage, 'triangle')
  assert.deepEqual(removed.geometry.shapes, [])
  assert.deepEqual(readDrawing(JSON.stringify(removed)), removed)
  assert.deepEqual(visibleSides(withoutPoint(removed, 0)), [])
})

test('đổi tên điểm giữ nguyên tọa độ và tham chiếu của đoạn, tên đi cùng bản vẽ', () => {
  const model = withGeometry({ version: 1, stage: 'points', vertices: [] },
    { kind: 'segment', start: [-1, 0], end: [3, 2] })
  const renamed = withPointName(model, 3, '  Tâm O′  ')
  assert.equal(pointName(renamed, 3), 'Tâm O′')
  assert.equal(pointName(renamed, 4), 'P2')
  assert.equal(renamed.geometry, model.geometry)
  assert.deepEqual(readDrawing(JSON.stringify(renamed)), renamed)
  assert.equal(withPointName(model, 9, 'X'), null)
  assert.equal(withPointName(model, 3, ' '), null)
  assert.throws(() => readDrawing(JSON.stringify({ ...model, pointNames: { 9: 'X' } })))
  const removed = withoutPoint(renamed, 3)
  const replaced = withGeometry(removed, { kind: 'point', at: [0, 0] })
  assert.equal(pointName(replaced, 3), 'P1')
})

test('tên đỉnh của bản vẽ cũ bám theo điểm khi đỉnh khác bị xóa', () => {
  const renamed = withPointName(drawing, 2, 'Đỉnh X')
  const removed = withoutPoint(renamed, 1)
  assert.equal(pointName(removed, 1), 'Đỉnh X')
  assert.deepEqual(readDrawing(JSON.stringify(removed)), removed)
})

test('điểm bắt hình cập nhật theo đoạn chuẩn và giữ quan hệ khi mở lại', () => {
  let model = { version: 1, stage: 'points', vertices: [] }
  model = withGeometry(model, { kind: 'segment', start: [-4, 0], end: [4, 0] })
  model = withGeometry(model, { kind: 'point', at: [2, 3] })
  model = withGeometry(model, { kind: 'segment', start: 5, end: [0, 0], snap: { kind: 'midpoint', base: 0 } })
  model = withGeometry(model, { kind: 'segment', start: 5, end: [2, 0], snap: { kind: 'projection', base: 0, from: 5 } })
  model = withGeometry(model, { kind: 'segment', start: 5, end: [-2, 0], snap: { kind: 'onSegment', base: 0, along: 0.25 } })

  model.geometry.points[1] = [4, 4]
  model.geometry.points[2] = [1, 5]
  const reopened = readDrawing(JSON.stringify(model))
  assert.deepEqual(reopened, model)
  assert.deepEqual(positionOf(reopened, 6), [0, 2])
  assert.deepEqual(positionOf(reopened, 7), [2, 3])
  assert.deepEqual(positionOf(reopened, 8), [-2, 1])

  const removed = withoutSegment(reopened, 0)
  assert.deepEqual(removed.geometry, { points: [[-4, 0], [4, 4], [1, 5]], shapes: [] })
  reopened.geometry.constraints[8].along = 1.1
  assert.throws(() => readDrawing(JSON.stringify(reopened)))
  model.geometry.constraints[6] = { kind: 'midpoint', base: 1 }
  assert.equal(positionOf(model, 6), undefined)
  assert.throws(() => readDrawing(JSON.stringify(model)))
})

test('kéo điểm giao trên đoạn, giữ đầu nối và lưu vị trí vừa chỉnh', () => {
  let model = { version: 1, stage: 'points', vertices: [] }
  model = withGeometry(model, { kind: 'segment', start: [0, 0], end: [8, 4] })
  model = withGeometry(model, { kind: 'segment', start: [2, 6], end: [4, 2], snap: { kind: 'midpoint', base: 0 } })

  assert.equal(slidePoint(model, 6, [3, 4]), model)
  const moved = slidePoint(model, 6, [5, 5])
  assert.deepEqual(moved.geometry.constraints[6], { kind: 'onSegment', base: 0, along: 0.75 })
  assert.equal(moved.geometry.shapes, model.geometry.shapes)
  assert.deepEqual(positionOf(readDrawing(JSON.stringify(moved)), 6), [6, 3])
  assert.deepEqual(positionOf(slidePoint(moved, 6, [20, 0]), 6), [16, 8])
  assert.deepEqual(positionOf(slidePoint(moved, 6, [-10, 0]), 6), [-8, -4])
})

test('kéo điểm giao bắt vào trung điểm hoặc chân vuông góc khi ở gần', () => {
  let model = { version: 1, stage: 'points', vertices: [] }
  model = withGeometry(model, { kind: 'segment', start: [0, 0], end: [8, 0] })
  model = withGeometry(model, { kind: 'segment', start: [6, 4], end: [2, 0], snap: { kind: 'onSegment', base: 0, along: 0.25 } })
  const pixels = (a, b) => 100 * Math.hypot(a[0] - b[0], a[1] - b[1])

  const center = slidePoint(model, 6, [4.08, 1], pixels)
  assert.deepEqual(center.geometry.constraints[6], { kind: 'midpoint', base: 0 })
  assert.deepEqual(positionOf(center, 6), [4, 0])
  const foot = slidePoint(center, 6, [6.09, -0.5], pixels)
  assert.deepEqual(foot.geometry.constraints[6], { kind: 'projection', base: 0, from: 5 })
  assert.deepEqual(positionOf(foot, 6), [6, 0])
  const reopened = readDrawing(JSON.stringify(foot))
  reopened.geometry.points[2] = [5, 4]
  assert.deepEqual(positionOf(reopened, 6), [5, 0])
  assert.deepEqual(positionOf(slidePoint(reopened, 6, [2.5, 0], pixels), 6), [2.5, 0])

  model = withGeometry(model, { kind: 'segment', start: 6, end: [4, 4] })
  model = withGeometry(model, { kind: 'segment', start: 6, end: [3, 2], snap: { kind: 'midpoint', base: 2 } })
  const moved = slidePoint(model, 6, [3.05, 0], pixels)
  assert.equal(moved.geometry.constraints[6].kind, 'onSegment')
  assert.equal(geometryIssue(moved), null)
})

test('phân giác trong bắt vào đoạn đích, cập nhật theo hai cạnh và lưu được', () => {
  const model = { version: 1, stage: 'triangle', vertices: [[0, 0], [6, 0], [0, 3]] }
  const pixels = (a, b) => 100 * Math.hypot(a[0] - b[0], a[1] - b[1])
  const [target] = segmentSnaps(model, 'BC', [0], (position) => pixels(position, [2.05, 2]))
  assert.deepEqual(target.end, [2, 2])
  assert.deepEqual(target.snap, { kind: 'bisector', base: 'BC', from: 0, arms: ['AB', 'CA'] })

  const drawn = withGeometry(model, { kind: 'segment', start: 0, end: target.end, snap: target.snap })
  assert.deepEqual(readDrawing(JSON.stringify(drawn)), drawn)
  const sliding = withGeometry(model, { kind: 'segment', start: 0, end: [3, 1.5], snap: { kind: 'onSegment', base: 'BC', along: 0.5 } })
  assert.deepEqual(slidePoint(sliding, 3, [2.03, 2], pixels).geometry.constraints[3], target.snap)

  drawn.vertices[2] = [0, 6]
  assert.deepEqual(positionOf(drawn, 3), [3, 3])
  assert.equal(segmentSnaps(drawn, 'BC', [0], (position) => pixels(position, [3, 3]))[0].snap.kind, 'bisector')
  assert.equal(positionOf(withoutSegment(drawn, 'AB'), 3), undefined)
  drawn.geometry.constraints[3].arms = ['AB', 'BC']
  assert.throws(() => readDrawing(JSON.stringify(drawn)))
})

test('điểm trượt qua hai đầu, bám đường kéo dài và giữ đoạn nối khi mở lại', () => {
  let model = { version: 1, stage: 'points', vertices: [] }
  model = withGeometry(model, { kind: 'segment', start: [-4, 0], end: [4, 0] })
  model = withGeometry(model, { kind: 'segment', start: [2, 3], end: [2, 0], snap: { kind: 'projection', base: 0, from: 5 } })
  model = withGeometry(model, { kind: 'segment', start: 5, end: [0, 0], snap: { kind: 'midpoint', base: 0 } })
  model = withPointName(model, 6, 'H')

  const extended = slidePoint(model, 6, [6, 1])
  assert.equal(extended.geometry.shapes, model.geometry.shapes)
  assert.equal(pointName(extended, 6), 'H')
  assert.deepEqual(extended.geometry.constraints[6], { kind: 'onLine', base: 0, along: 1.25 })
  const reopened = readDrawing(JSON.stringify(extended))
  assert.deepEqual(positionOf(reopened, 6), [6, 0])
  reopened.geometry.points[1] = [4, 4]
  assert.deepEqual(positionOf(reopened, 6), [6, 5])
  assert.equal(slidePoint(extended, 6, [-6, 1]).geometry.constraints[6].along, -0.25)
  assert.equal(slidePoint(extended, 6, [2, 1]).geometry.constraints[6].kind, 'onSegment')
  reopened.geometry.constraints[6].along = 1e308
  assert.throws(() => readDrawing(JSON.stringify(reopened)))
})

test('kéo đầu mút giữa đoạn đã nối dài giữ hai đầu ngoài và các điểm trên phần đoạn gốc', () => {
  const model = {
    version: 1, stage: 'points', vertices: [], geometry: {
      points: [[0, 0], [1, 4], [4, 0], [8, 0], [2, 0]],
      shapes: [{ kind: 'segment', start: 3, end: 5 }, { kind: 'segment', start: 4, end: 6 }, { kind: 'segment', start: 4, end: 7 }],
      constraints: { 6: { kind: 'extensionMidpoint', base: 0, along: 2 }, 7: { kind: 'midpoint', base: 0 } },
    },
  }
  const pixels = (a, b) => 100 * Math.hypot(a[0] - b[0], a[1] - b[1])
  const shifted = slidePoint(model, 5, [5, 2], pixels)
  assert.equal(shifted.geometry.shapes, model.geometry.shapes)
  assert.deepEqual(shifted.geometry.constraints[5], { kind: 'split', base: 0, outer: 6, along: 0.625 })
  assert.deepEqual(positionOf(shifted, 3), [0, 0])
  assert.deepEqual(positionOf(shifted, 5), [5, 0])
  assert.deepEqual(positionOf(shifted, 6), [8, 0])
  assert.deepEqual(positionOf(shifted, 7), [2.5, 0])
  assert.deepEqual(readDrawing(JSON.stringify(shifted)), shifted)
  const center = slidePoint(shifted, 5, [4.08, -0.5], pixels)
  assert.equal(center.geometry.constraints[5].along, 0.5)
  assert.deepEqual(positionOf(center, 5), [4, 0])
  const removed = withoutPoint(shifted, 6)
  assert.deepEqual(positionOf(removed, 5), [5, 0])
  assert.deepEqual(readDrawing(JSON.stringify(removed)), removed)
})
