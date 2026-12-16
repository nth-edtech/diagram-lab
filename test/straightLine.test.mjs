import assert from 'node:assert/strict'
import { test } from 'node:test'
import { axisSuggestion, makeStraightLine, positionOf, segmentNote, slidePoint, withGeometry, withPointConstraint, withSegmentNote, withoutPoint, withoutSegment } from '../src/geometry.ts'
import { straightLine } from '../src/straightLine.ts'
import { readDrawing } from '../src/triangleDrawing.ts'

test('đường thẳng xác định một đoạn cho mỗi cặp điểm và giữ vị trí các điểm khác khi trượt', () => {
  let model = { version: 1, stage: 'points', vertices: [] }
  model = withGeometry(model, { kind: 'segment', start: [-3, 0], end: [3, 0] })
  model = makeStraightLine(model, 0)
  assert.deepEqual(straightLine(model, 0).segments, [[3, 4]])

  model = withGeometry(model, { kind: 'point', at: [0, 0], snap: { kind: 'onSegment', base: 0, along: 0.5 } })
  assert.deepEqual(straightLine(model, 0).segments, [[3, 4], [3, 5], [4, 5]])
  const shifted = slidePoint(model, 4, [-4.5, 2])
  assert.deepEqual(positionOf(shifted, 4), [-4.5, 0])
  assert.deepEqual(positionOf(shifted, 3), [-3, 0])
  assert.deepEqual(positionOf(shifted, 5), [0, 0])
  assert.deepEqual(straightLine(readDrawing(JSON.stringify(shifted)), 0), straightLine(model, 0))

  const removed = withoutSegment(shifted, 0)
  assert.deepEqual(removed.geometry.points, [[-3, 0], [-4.5, 0], [0, 0]])
  assert.deepEqual(readDrawing(JSON.stringify(removed)), removed)
})

test('gợi ý trung điểm trả về mục tiêu mà không đổi vị trí đang kéo', () => {
  let model = withGeometry({ version: 1, stage: 'points', vertices: [] }, { kind: 'segment', start: [-3, 0], end: [3, 0] })
  model = withGeometry(model, { kind: 'point', at: [-1, 0], snap: { kind: 'onSegment', base: 0, along: 1 / 3 } })
  const pointer = [0.08, 0.5]
  const pixels = (a, b) => 100 * Math.hypot(a[0] - b[0], a[1] - b[1])
  const target = axisSuggestion(model, 5, pointer, pixels)
  assert.deepEqual(target, { end: [0, 0], snap: { kind: 'midpoint', base: 0, ends: [3, 4] } })
  assert.ok(Math.abs(positionOf(slidePoint(model, 5, pointer), 5)[0] - 0.08) < 1e-9)
  const accepted = readDrawing(JSON.stringify(withPointConstraint(model, 5, target.snap)))
  const shifted = slidePoint(accepted, 4, [5, 1])
  assert.deepEqual(positionOf(shifted, 5), [1, 0])
  const detached = slidePoint(shifted, 5, [2.5, 1])
  assert.equal(detached.geometry.constraints[5].kind, 'axis')
  assert.deepEqual(positionOf(slidePoint(detached, 4, [4, 1]), 5), [2.5, 0])
})

test('ghi chú theo đúng đoạn con khi trượt điểm, mở tệp và xóa đoạn khác', () => {
  let model = withGeometry({ version: 1, stage: 'points', vertices: [] }, { kind: 'segment', start: [-3, 2], end: [3, 2] })
  model = withGeometry(model, { kind: 'segment', start: [-3, 0], end: [3, 0] })
  model = withGeometry(model, { kind: 'point', at: [0, 0], snap: { kind: 'onSegment', base: 1, along: 0.5 } })
  model = withSegmentNote(model, 1, [5, 6], 'Cạnh đáy')
  model = withSegmentNote(model, 1, [5, 7], '  5 cm  ')
  const reopened = readDrawing(JSON.stringify(model))
  const moved = slidePoint(reopened, 7, [1.5, 0])
  assert.deepEqual(positionOf(moved, 7), [1.5, 0])
  assert.equal(segmentNote(moved, 1, [7, 5]), '5 cm')
  assert.equal(segmentNote(moved, 1, [5, 6]), 'Cạnh đáy')
  assert.equal(withSegmentNote(moved, 1, [3, 5], 'Sai đoạn'), undefined)

  const remapped = readDrawing(JSON.stringify(withoutSegment(moved, 0)))
  assert.equal(segmentNote(remapped, 0, [5, 7]), '5 cm')
  const edited = withSegmentNote(remapped, 0, [7, 5], '6 cm')
  assert.equal(segmentNote(edited, 0, [5, 7]), '6 cm')
  assert.equal(segmentNote(withSegmentNote(edited, 0, [5, 7], ''), 0, [5, 7]), '')
  assert.equal(segmentNote(withoutPoint(edited, 7), 0, [5, 7]), '')
  assert.equal(withoutSegment(edited, 0).geometry.segmentNotes, undefined)
})

test('giữ chân vuông góc và phân giác trên đường đã có điểm trượt khi kéo đỉnh', () => {
  let drawing = { version: 1, stage: 'points', vertices: [] }
  drawing = withGeometry(drawing, { kind: 'segment', start: [0, 0], end: [10, 0] })
  drawing = withGeometry(drawing, { kind: 'point', at: [8, 0], snap: { kind: 'onSegment', base: 0, along: 0.8 } })
  drawing = withGeometry(drawing, { kind: 'segment', start: 3, end: [3, 4] })
  drawing = withGeometry(drawing, { kind: 'segment', start: 4, end: 6 })
  drawing = withGeometry(drawing, { kind: 'segment', start: 6, end: [3, 0], snap: { kind: 'projection', base: 0, from: 6 } })
  drawing = withGeometry(drawing, { kind: 'segment', start: 6, end: 5 })
  const pixels = (a, b) => 100 * Math.hypot(a[0] - b[0], a[1] - b[1])
  const bisector = axisSuggestion(drawing, 5, [3.85, 0], pixels)
  assert.equal(bisector.snap.kind, 'bisector')
  const reopened = readDrawing(JSON.stringify(withPointConstraint(drawing, 5, bisector.snap)))
  reopened.geometry.points[3] = [6, 4]
  assert.deepEqual(positionOf(reopened, 7), [6, 0])
  const expected = 10 * Math.hypot(6, 4) / (Math.hypot(6, 4) + Math.hypot(4, 4))
  assert.ok(Math.abs(positionOf(reopened, 5)[0] - expected) < 1e-9)
})
