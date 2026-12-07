import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compileGraph, expressionLimit } from '../src/graphFunction.ts'

test('đọc công thức phổ thông và giữ thứ tự phép tính', () => {
  const plot = compileGraph(' y = x² − 2x + 1 ')
  assert.equal(plot.expression, 'x² − 2x + 1')
  assert.equal(plot.evaluate(3), 4)
  assert.equal(compileGraph('f(x) = 2(x+3) - x^2').evaluate(4), -2)
  assert.equal(compileGraph('-2^2 + 2^3^2 + x^-2').evaluate(2), 508.25)
  assert.equal(compileGraph('2.5e-2 * x + .5').evaluate(4), 0.6)
  assert.equal(compileGraph('abs(-3) + sqrt(4) + log(100) + ln(e) + sin(π/2)').evaluate(0), 9)
})

test('bỏ giá trị ngoài miền xác định của đồ thị', () => {
  const { evaluate } = compileGraph('1/(x - 1)')
  assert.equal(evaluate(0), -1)
  assert.equal(evaluate(1), NaN)
  assert.equal(evaluate(2), 1)
  assert.equal(compileGraph('sqrt(x)').evaluate(-1), NaN)
})

test('báo lỗi cho công thức trống, cú pháp lạ và biểu thức chưa hoàn chỉnh', () => {
  for (const input of ['y = ', 'x +', 'x)', '(x + 1', 'sin x', '2 3', 'x; 1', 'Math.sin(x)', 'x = 2', '1e999']) {
    assert.throws(() => compileGraph(input), Error, input)
  }
  assert.throws(() => compileGraph('x'.repeat(expressionLimit + 1)), /200/)
})
