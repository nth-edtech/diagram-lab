import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inclineForces } from '../src/physics.ts'

test('phân tích trọng lực đúng theo hai phương của mặt phẳng nghiêng', () => {
  const flat = inclineForces(0)
  assert.equal(flat.normal, 19.62)
  assert.equal(flat.downhill, 0)

  const slope = inclineForces(30)
  assert.ok(Math.abs(slope.downhill - 9.81) < 1e-9)
  assert.ok(Math.abs(Math.hypot(slope.downhill, slope.normal) - slope.weight) < 1e-9)

  const vertical = inclineForces(90)
  assert.ok(Math.abs(vertical.normal) < 1e-9)
  assert.equal(vertical.downhill, 19.62)
})
