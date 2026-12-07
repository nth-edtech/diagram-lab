import assert from 'node:assert/strict'
import { test } from 'node:test'
import { constructionMarks } from '../src/constructionMarks.ts'
import { positionOf, prepareLineSlide, slidePoint, withEqualSidesMark, withoutSegment } from '../src/geometry.ts'
import { isoscelesSuggestion } from '../src/isoscelesSuggestion.ts'
import { readDrawing } from '../src/triangleDrawing.ts'

const drawing = {
  version: 1, stage: 'points', vertices: [], geometry: {
    points: [[0, 0], [9, 0], [4.65, 0], [4, 3]],
    shapes: [{ kind: 'segment', start: 3, end: 4 }, { kind: 'segment', start: 3, end: 6 }, { kind: 'segment', start: 5, end: 6 }],
    constraints: { 5: { kind: 'onSegment', base: 0, along: 4.65 / 9 } },
  },
}
const pixels = (a, b) => 100 * Math.hypot(a[0] - b[0], a[1] - b[1])

test('gợi ý tam giác cân cho điểm trượt ở giữa đáy mà giữ nguyên vị trí kéo thường', () => {
  const model = prepareLineSlide(drawing, 5)
  const pointer = [4.92, 0.4]
  const hint = isoscelesSuggestion(model, 5, pointer, pixels)
  assert.deepEqual(hint.point, [5, 0])
  assert.deepEqual(hint.mark, { vertex: 3, ends: [5, 6], bases: [0, 1] })

  const normal = slidePoint(model, 5, pointer)
  assert.ok(Math.abs(positionOf(normal, 5)[0] - 4.92) < 1e-9)
  assert.deepEqual(positionOf(slidePoint(model, 5, hint.point), 5), [5, 0])
  assert.deepEqual(positionOf(model, 6), [4, 3])
})

test('gợi ý hai vị trí cân còn lại và bỏ qua tam giác thiếu cạnh', () => {
  const model = prepareLineSlide(drawing, 5)
  assert.deepEqual(isoscelesSuggestion(model, 5, [8.06, 0], pixels)?.point, [8, 0])
  const bisector = isoscelesSuggestion(model, 5, [3.08, 0], pixels)?.point
  assert.ok(bisector && Math.abs(bisector[0] - 3.125) < 1e-9)
  assert.equal(bisector[1], 0)
  assert.equal(isoscelesSuggestion(model, 5, [4.7, 0], pixels), undefined)
  assert.equal(isoscelesSuggestion(withoutSegment(model, 1), 5, [5.01, 0], pixels), undefined)
})

test('lưu hai vạch cạnh khi chốt, ẩn vạch nếu hai cạnh đổi độ dài hoặc bị xóa', () => {
  const model = prepareLineSlide(drawing, 5)
  const hint = isoscelesSuggestion(model, 5, [4.92, 0], pixels)
  const snapped = slidePoint(model, 5, hint.point)
  const ticks = (source) => constructionMarks(source, 0.02).filter((path) => path.length === 2)
  assert.deepEqual(ticks(snapped), [])

  const marked = withEqualSidesMark(snapped, hint.mark)
  const reopened = readDrawing(JSON.stringify(marked))
  const centers = ticks(reopened).map(([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
  assert.deepEqual(centers, [[2.5, 0], [2, 1.5]])
  assert.equal(withEqualSidesMark(marked, hint.mark), marked)
  assert.deepEqual(ticks(slidePoint(reopened, 5, [4.6, 0])), [])
  assert.equal(withoutSegment(reopened, 1).geometry.equalSides, undefined)
  assert.deepEqual(ticks(withoutSegment(reopened, 1)), [])
})
