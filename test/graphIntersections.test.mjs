import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compileGraph } from '../src/graphFunction.ts'
import { graphIntersections } from '../src/graphIntersections.ts'

const bounds = [-8, 6, 8, -6]
const find = (a, b, view = bounds) => graphIntersections(compileGraph(a).evaluate, compileGraph(b).evaluate, view)

function check(actual, expected) {
  assert.equal(actual.length, expected.length)
  actual.forEach(([x, y], i) => {
    assert.ok(Math.abs(x - expected[i][0]) < 1e-6, `${x} ≠ ${expected[i][0]}`)
    assert.ok(Math.abs(y - expected[i][1]) < 1e-6, `${y} ≠ ${expected[i][1]}`)
  })
}

test('tìm các giao điểm trong khung nhìn sau khi đổi một hàm', () => {
  check(find('x^2', 'x + 2').points, [[-1, 1], [2, 4]])
  check(find('x^2', '4').points, [[-2, 4], [2, 4]])
  check(find('x^2', '4', [-1, 6, 8, -6]).points, [[2, 4]])
  check(find('x^2', '9').points, [])
})

test('bắt tiếp xúc ngoài lưới lấy mẫu, hai nghiệm gần nhau và đầu miền xác định', () => {
  check(find('(x - .137)^2', '0').points, [[.137, 0]])
  check(find('(x - .137)^2', '.000001').points, [[.136, .000001], [.138, .000001]])
  check(find('sqrt(x - .3)', '0').points, [[.3, 0]])
})

test('bỏ tiệm cận và phân biệt phần đồ thị trùng nhau', () => {
  check(find('1/(x - 1.13)', '0').points, [])
  check(find('1/(x - 1.13)', '2').points, [[1.63, 2]])
  assert.deepEqual(find('abs(x)', 'x'), { points: [], overlap: true })
  assert.deepEqual(find('x^2', 'x^2'), { points: [], overlap: true })
})
