import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyAngle, constructBisector, constructTriangleLine, describeAngle, triangleCorner } from '../src/v2/angleEdit.ts'
import { angleNear, hoverAngles } from '../src/v2/angleHover.ts'
import { closedBoundary } from '../src/v2/boundary.ts'
import { conic, fitConic } from '../src/v2/conic.ts'
import { decorations } from '../src/v2/decorations.ts'
import { readDocument } from '../src/v2/documents.ts'
import { commit, history, moveObject, placeTool, redo, removeObjects, session, undo, validateEdit, valueOf } from '../src/v2/editor.ts'
import { exampleDocument, examples } from '../src/v2/examples.ts'
import { circle, intersectionRoots, line, plane, polygonArea, section } from '../src/v2/geometry.ts'
import { applyLength, describeLength, pickForLength, showLength } from '../src/v2/lengthEdit.ts'
import { angleConstraint, lengthConstraint, parseMeasurement } from '../src/v2/measureInteraction.ts'
import { newDocument, node } from '../src/v2/model.ts'
import { camera, fitView, makeScene, objectsInBox, sceneSvg, selectionBox, solidEdges } from '../src/v2/scene.ts'
import { box, boxNet, cylinderNet, solidOnPolygon } from '../src/v2/solids.ts'
import { resolveObjects, tools, toolsById } from '../src/v2/tools/index.ts'
import { angle, distance, dot, sub, unit } from '../src/v2/vector.ts'

const point = (at) => ({ kind: 'point', at })
const evalTool = (id, parents, values = []) => toolsById.get(id).evaluate(parents, values, '')
const close = (actual, expected, tolerance = 1e-7) => assert.ok(Math.abs(actual - expected) < tolerance, `${actual} ≈ ${expected}`)
const closePoint = (actual, expected) => close(distance(actual, expected), 0)
const value = (document, object) => valueOf(resolveObjects(document.objects), object.id)
const getSample = (id) => exampleDocument(examples.find((example) => example.id === id))

test('Khung chọn lấy đủ thành phần và bỏ qua vị trí nhãn gắn vào hình', () => {
  const style = {}
  const shape = { id: 'shape', kind: 'path', points: [[20, 20], [40, 20], [40, 40]], style }
  const label = { id: 'shape', kind: 'text', at: [120, 10], text: 'Hình', style }
  const group = [{ id: 'group', kind: 'dot', at: [25, 25], style }, { id: 'group', kind: 'dot', at: [80, 80], style }]
  const note = { id: 'note', kind: 'text', at: [15, 25], text: 'Ghi chú', style }
  assert.deepEqual(objectsInBox([shape, label, ...group, note], selectionBox([50, 50], [10, 10])), ['shape', 'note'])
})

test('Góc trong của đa giác bám đỉnh và nhận góc lõm ở cả hai thứ tự đỉnh', () => {
  const points = [[0, 0, 0], [3, 0, 0], [1, 1, 0], [0, 3, 0]]
  const shape = { kind: 'polygon', closed: true, points }
  assert.equal(evalTool('polygonAngle', [shape], [0, 0]).text, '90°')
  const corner = evalTool('polygonAngle', [shape], [2, 0])
  assert.ok(Number.parseFloat(corner.text) > 180)
  assert.equal(evalTool('polygonAngle', [{ ...shape, points: points.slice().reverse() }], [1, 0]).text, corner.text)
  assert.equal(evalTool('polygonAngle', [shape], [2, 1]).text, '?')
})

test('Phân giác từ cung đa giác giữ đúng phía trong sau khi lưu và kéo qua góc lõm', () => {
  const vertices = [[0, 0, 0], [3, 0, 0], [1, 1, 0], [0, 3, 0]].map((at) => node('point', [], at))
  const polygon = node('polygon', vertices.map((vertex) => vertex.id))
  const pick = { polygon: polygon.id, index: 2 }
  const construction = constructBisector({ ...newDocument(), objects: [...vertices, polygon] }, pick)
  const loaded = readDocument(JSON.stringify(construction.document))
  const verify = (drawing, reflex) => {
    const results = resolveObjects(drawing.objects)
    const corner = describeAngle(drawing, results, pick)
    assert.equal(corner.reflex, reflex)
    const ray = valueOf(results, construction.id)
    closePoint(ray.a, corner.arms[1])
    const direction = sub(ray.b, ray.a)
    const half = corner.size * Math.PI / 360
    close(angle(sub(corner.arms[0], ray.a), direction), half)
    close(angle(sub(corner.arms[2], ray.a), direction), half)
    assert.equal(decorations(drawing.objects, results).get(construction.id).length, 2)
  }
  verify(loaded, true)
  verify(moveObject(loaded, vertices[2].id, [2.2, 2.4, 0]), false)
})

test('Nét phân giác dừng ở biên đầu tiên và giữ điểm phụ thuộc đã lưu trên tia', () => {
  const vertices = [[0, 0, 0], [6, 0, 0], [6, 6, 0], [4, 6, 0], [4, 2, 0], [2, 2, 0], [2, 6, 0], [0, 6, 0]]
    .map((at) => node('point', [], at))
  const [a, b, , , , notch, , h] = vertices
  const polygon = node('polygon', vertices.map((vertex) => vertex.id))
  const direct = node('polygonBisector', [polygon.id], [0])
  const byPoints = node('bisector', [b.id, a.id, h.id])
  const ab = node('segment', [a.id, b.id]), ah = node('segment', [a.id, h.id])
  const byRays = node('bisectorRays', [ab.id, ah.id], [0])
  const dependent = node('onLine', [direct.id], [7])
  const original = { ...newDocument(), objects: [...vertices, polygon, ab, ah, direct, byPoints, byRays, dependent] }
  const drawing = readDocument(JSON.stringify(original))
  const results = resolveObjects(drawing.objects)
  const scene = makeScene(drawing, results)
  const pointOnBoundary = camera(drawing.view, 'plane').project(notch.values)
  for (const bisector of [direct, byPoints, byRays]) {
    const end = scene.find((item) => item.id === bisector.id && item.kind === 'path').points.at(-1)
    close(end[0], pointOnBoundary[0])
    close(end[1], pointOnBoundary[1])
  }
  closePoint(valueOf(results, dependent.id).at, [7 / Math.SQRT2, 7 / Math.SQRT2, 0])
})

test('Phân giác tam giác dừng tại cạnh đối diện và chân chạy theo hình sau khi mở lại', () => {
  const a = node('point', [], [0, 0, 0], 'A')
  const b = node('point', [], [6, 0, 0], 'B')
  const c = node('point', [], [0, 8, 0], 'C')
  const d = node('point', [], [2, 2, 0], 'D')
  const ab = node('segment', [a.id, b.id]), bc = node('segment', [b.id, c.id]), ca = node('segment', [c.id, a.id])
  const ad = node('segment', [a.id, d.id])
  const polygon = node('polygon', [a.id, b.id, c.id])
  const drawing = { ...newDocument(), objects: [a, b, c, d, ab, bc, ca, ad] }
  const refs = { refs: [b.id, a.id, c.id] }
  const small = constructBisector(drawing, { refs: [b.id, a.id, d.id] })
  assert.equal(valueOf(resolveObjects(small.document.objects), small.id).extent, 'ray')
  assert.equal(small.document.objects.length, drawing.objects.length + 1)

  for (const result of [constructBisector(drawing, refs), constructBisector({ ...drawing, objects: [...drawing.objects, polygon] }, { polygon: polygon.id, index: 0 })]) {
    const foot = result.document.objects.at(-1)
    assert.equal(foot.name, 'E')
    const verify = (doc, expected) => {
      const computed = resolveObjects(doc.objects)
      const segment = valueOf(computed, result.id)
      assert.equal(segment.extent, 'segment')
      closePoint(segment.b, expected)
      closePoint(valueOf(computed, foot.id).at, expected)
      assert.equal(decorations(doc.objects, computed).get(result.id).length, 2)
    }
    verify(result.document, [24 / 7, 24 / 7, 0])
    const loaded = readDocument(JSON.stringify(result.document))
    verify(moveObject(loaded, c.id, [0, 12, 0]), [4, 4, 0])
  }
})

test('Đường cao và trung tuyến bám cạnh đối diện khi chân đi qua hai đầu mút', () => {
  const a = node('point', [], [2, 4, 0], 'A')
  const b = node('point', [], [0, 0, 0], 'B')
  const c = node('point', [], [6, 0, 0], 'C')
  const polygon = node('polygon', [a.id, b.id, c.id])
  const segments = [[a.id, b.id], [b.id, c.id], [c.id, a.id]].map((refs) => node('segment', refs))
  const base = { ...newDocument(), objects: [a, b, c] }
  for (const [objects, pick] of [[segments, { refs: [b.id, a.id, c.id] }], [[polygon], { polygon: polygon.id, index: 0 }]]) {
    const drawing = { ...base, objects: [...base.objects, ...objects] }
    const corner = triangleCorner(drawing, resolveObjects(drawing.objects), pick)
    assert.ok(corner)
    const height = constructTriangleLine(drawing, corner, 'altitude')
    const median = constructTriangleLine(height.document, corner, 'median')
    const foot = height.document.objects.at(-1), middle = median.document.objects.at(-1)
    assert.equal(foot.name, 'D')
    assert.equal(middle.name, 'E')
    const verify = (doc, h, m, extensionEnd) => {
      const results = resolveObjects(doc.objects)
      const marks = decorations(doc.objects, results)
      closePoint(valueOf(results, foot.id).at, h)
      closePoint(valueOf(results, middle.id).at, m)
      closePoint(valueOf(results, height.id).b, h)
      closePoint(valueOf(results, median.id).b, m)
      const [square, extension] = marks.get(height.id)
      assert.equal(square.paths[0].length, 3)
      assert.equal(marks.get(median.id)[0].paths.length, 2)
      if (extensionEnd) {
        closePoint(extension.a, extensionEnd)
        closePoint(extension.b, h)
      } else assert.equal(extension, undefined)
    }
    verify(median.document, [2, 0, 0], [3, 0, 0])
    const loaded = readDocument(JSON.stringify(median.document))
    verify(moveObject(loaded, a.id, [0, 4, 0]), [0, 0, 0], [3, 0, 0])
    const movedBase = moveObject(loaded, c.id, [8, 0, 0])
    verify(moveObject(movedBase, a.id, [-2, 4, 0]), [-2, 0, 0], [4, 0, 0], [0, 0, 0])
    verify(moveObject(movedBase, a.id, [10, 4, 0]), [10, 0, 0], [4, 0, 0], [8, 0, 0])
  }
})

test('Rê gần cung chỉ chọn góc đúng phía và bỏ các cạnh bị ẩn', () => {
  const a = node('point', [], [0, 0, 0])
  const b = node('point', [], [3, 0, 0])
  const c = node('point', [], [0, 3, 0])
  const ab = node('segment', [a.id, b.id]), ac = node('segment', [a.id, c.id])
  const objects = [a, b, c, ab, ac]
  const drawing = { ...newDocument(), objects }
  const angles = hoverAngles(drawing, resolveObjects(objects))
  const [x, y] = camera(drawing.view, drawing.mode).project([0, 0, 0])
  const inside = [x + 24, y - 24]
  const hit = angleNear(angles, inside, 13)
  assert.equal(hit.text, '90°')
  assert.equal(hit.pick.refs[1], a.id)
  assert.equal(angleNear(angles, [x - 24, y + 24], 13), undefined)
  const hidden = { ...drawing, objects: [a, b, c, ab, { ...ac, hidden: true }] }
  assert.equal(hoverAngles(hidden, resolveObjects(hidden.objects)).length, 0)
  const polygon = node('polygon', [a.id, b.id, c.id])
  const polygonBoard = { ...drawing, objects: [...objects, polygon] }
  assert.deepEqual(angleNear(hoverAngles(polygonBoard, resolveObjects(polygonBoard.objects)), inside, 13).pick, { polygon: polygon.id, index: 0 })
})

test('Nhập góc giữ nguyên cạnh chọn, chiều dài cạnh xoay và cho đổi cạnh giữ', () => {
  const a = node('pointXY', [], [0, 0], 'A')
  const b = node('point', [], [5, 0, 0], 'B')
  const c = node('point', [], [3, 4, 0], 'C')
  const doc = { ...newDocument(), objects: [a, b, c] }
  const pick = { refs: [b.id, a.id, c.id] }
  const first = applyAngle(doc, pick, 90, 0)
  closePoint(value(first.document, a).at, [0, 0, 0])
  closePoint(value(first.document, b).at, [5, 0, 0])
  closePoint(value(first.document, c).at, [0, 5, 0])
  const changed = moveObject(first.document, b.id, [3, 4, 0])
  closePoint(value(changed, c).at, [-4, 3, 0])
  const second = applyAngle(first.document, pick, 45, 2)
  assert.equal(second.id, first.id)
  closePoint(value(second.document, c).at, [0, 5, 0])
  close(distance(value(second.document, b).at, [0, 0, 0]), 5)
  close(describeAngle(second.document, resolveObjects(second.document.objects), pick).size, 45)
})

test('Chỉnh tam giác mẫu giữ ID các đỉnh và cạnh khi lưu lại', () => {
  const doc = newDocument()
  const { document, id } = placeTool(doc, session(toolsById.get('triangle')), [0, 0, 0])
  const pick = { polygon: id, index: 0 }
  const parts = document.objects.filter((item) => item.op === 'part')
  const edited = applyAngle(document, pick, 90, 2)
  assert.equal(edited.document.objects.find((item) => item.id === id).op, 'polygon')
  assert.ok(parts.every((object) => edited.document.objects.some((item) => item.id === object.id)))
  assert.equal(edited.document.objects.filter((item) => item.op === 'part' && item.values[0] === 1).length, 3)
  const reopened = readDocument(JSON.stringify(edited.document))
  const info = describeAngle(reopened, resolveObjects(reopened.objects), pick)
  close(info.size, 90)
  closePoint(info.arms[2], [6, 0, 0])
  closePoint(info.arms[1], [0, 0, 0])
  close(distance(info.arms[0], info.arms[1]), Math.hypot(6 * 0.32, 4))
  const square = placeTool(doc, session(toolsById.get('square')), [0, 0, 0])
  assert.throws(() => applyAngle(square.document, { polygon: square.id, index: 0 }, 65, 2), /ràng buộc/)
  assert.throws(() => applyAngle(document, pick, 180, 2), /180°/)
})

test('Đổi độ dài cạnh bằng cách dịch đầu mút vẫn giữ góc đã khóa và cho đổi đầu cố định', () => {
  const a = node('point', [], [0, 0, 0], 'A')
  const b = node('pointXY', [], [5, 0], 'B')
  const c = node('angleEndpoint', [b.id, a.id], [90, 4, 1], 'C')
  const ab = node('segment', [a.id, b.id])
  const ac = node('segment', [a.id, c.id])
  const bc = node('segment', [b.id, c.id])
  const doc = { ...newDocument(), objects: [a, b, c, ab, ac, bc] }
  const first = applyLength(doc, { edge: ab.id }, 6, 0).document
  closePoint(value(first, a).at, [0, 0, 0])
  closePoint(value(first, b).at, [6, 0, 0])
  closePoint(value(first, c).at, [0, 4, 0])
  const second = applyLength(first, { edge: ac.id }, 8, 0).document
  closePoint(value(second, c).at, [0, 8, 0])
  const reversed = applyLength(second, { edge: ac.id }, 5, 1).document
  closePoint(value(reversed, c).at, [0, 8, 0])
  closePoint(value(reversed, a).at, [0, 3, 0])
  closePoint(value(reversed, b).at, [6, 3, 0])
  assert.deepEqual(reversed.objects.find((item) => item.id === c.id).values, [90, 5, 1])
  assert.throws(() => applyLength(second, { edge: bc.id }, 11, 0), /ràng buộc/)
  closePoint(value(second, c).at, [0, 8, 0])
  const reopened = readDocument(JSON.stringify(reversed))
  const edited = describeLength(reopened, resolveObjects(reopened.objects), { edge: ac.id })
  close(edited.size, 5)
  const dragged = moveObject(reopened, b.id, [6, 10, 0])
  const { at: vertex } = value(dragged, a)
  close(angle(sub(value(dragged, b).at, vertex), sub(value(dragged, c).at, vertex)), Math.PI / 2)
  close(distance(value(dragged, c).at, vertex), 5)
})

test('Bấm cạnh đa giác và đổi độ dài sau khi chọn đầu cố định', () => {
  const { document, id } = placeTool(newDocument(), session(toolsById.get('quadrilateral')), [0, 0, 0])
  const pick = pickForLength(document, resolveObjects(document.objects), id, [3, 0, 0])
  assert.deepEqual(pick, { polygon: id, index: 0 })
  const changed = applyLength(document, pick, 4, 1).document
  const figure = valueOf(resolveObjects(changed.objects), id)
  closePoint(figure.points[0], [2, 0, 0])
  closePoint(figure.points[1], [6, 0, 0])
  assert.doesNotThrow(() => readDocument(JSON.stringify(changed)))
  const square = placeTool(newDocument(), session(toolsById.get('square')), [0, 0, 0])
  const resized = applyLength(square.document, { polygon: square.id, index: 1 }, 5, 1).document
  const corners = valueOf(resolveObjects(resized.objects), square.id).points
  closePoint(corners[2], [4, 4, 0])
  closePoint(corners[1], [4, -1, 0])
  close(distance(corners[0], corners[1]), 5)
  const rectangle = placeTool(newDocument(), session(toolsById.get('rectangle')), [0, 0, 0])
  const wider = applyLength(rectangle.document, { polygon: rectangle.id, index: 0 }, 8, 0).document
  const vertices = valueOf(resolveObjects(wider.objects), rectangle.id).points
  closePoint(vertices[1], [8, 0, 0])
  closePoint(vertices[3], [0, 4, 0])
})

test('Mỗi công cụ trong danh mục có ít nhất một phép dựng hợp lệ', () => {
  const a = point([0, 0, 0]), b = point([6, 0, 0]), c = point([0, 8, 0])
  const ab = line(a.at, b.at, 'segment'), ac = line(a.at, c.at, 'segment')
  const z = point([0, 0, 6]), vertical = line(a.at, z.at)
  const ring = circle(a.at, 6)
  const xy = plane([0, 0, 1], [0, 0, 1]), yz = plane(a.at, [1, 0, 0])
  const solid = box(a.at, 6, 8, 6)
  const sphere = { kind: 'sphere', center: a.at, radius: 6 }
  const polygon = { kind: 'polygon', closed: true, points: [a.at, b.at, [6, 8, 0], c.at] }
  const aboveAB = line([0, 3, 0], [6, 3, 0], 'segment')
  const fixture = {
    subsegment: [ab, a, point([3, 0, 0])],
    altitude: [c, ab],
    midpointPair: [a, b],
    chord: [ring, b, point([0, 6, 0])],
    tangent: [ring, c],
    parabolaFocus: [c, ab],
    conic: Array.from({ length: 5 }, (_, i) => point([4 * Math.cos(i), 2 * Math.sin(i), 0])),
    splitRegion: [a, b, c, point([3, 4, 0])],
    splitPolygon: [polygon, line([2, 0, 0], [2, 8, 0])],
    pyramidBase: [polygon, z],
    prismBase: [polygon, vertical],
    planeLine: [c, ab],
    planeNormal: [a, vertical],
    parallelProjection: [c, xy, vertical],
    commonPerp: [ab, line([0, 0, 3], [0, 6, 3])],
    sphereTangent: [sphere, z],
    measurevolume: [solid],
    rightMark: [b, a, c],
    equalAngles: [b, a, c, a, b, point([6, 8, 0])],
    equalLength: [ab, aboveAB],
    parallelMark: [ab, aboveAB],
    dihedral: [c, z, ab],
  }
  for (const tool of tools.filter(({ hidden }) => !hidden)) {
    const data = { point: [a, b, c], line: [ab, ac], circle: [ring], plane: [xy, yz], polygon: [polygon], sphere: [sphere], solid: [solid] }
    const values = [...(tool.anchor ? [1, 2, 0] : []), ...(tool.fields ?? []).map((field) => field.initial)]
    const next = {}
    const parents = fixture[tool.id] ?? (tool.inputs ?? []).map(({ kinds: [kind] }) => {
      next[kind] = (next[kind] ?? -1) + 1
      return data[kind][next[kind] % data[kind].length]
    })
    assert.doesNotThrow(() => {
      const output = tool.evaluate(parents, values, 'Kiểm thử')
      assert.ok(output.kind)
      const view = newDocument(tool.mode === 'space' ? 'space' : 'plane')
      const object = node(tool.id)
      view.objects.push(object)
      const scene = makeScene(view, new Map([[object.id, { value: output }]]))
      assert.ok(scene.length > 0)
    }, tool.id)
  }
})

test('Mẫu lớp 1–12 đều mở, tính được hình và đọc lại trên JSON', () => {
  assert.deepEqual([...new Set(examples.map((example) => example.grade))].sort((a, b) => a - b), Array.from({ length: 12 }, (_, i) => i + 1))
  for (const example of examples) {
    const drawing = readDocument(JSON.stringify(exampleDocument(example)))
    const results = resolveObjects(drawing.objects)
    for (const item of drawing.objects) assert.ok('value' in results.get(item.id), `${example.id}/${item.name}: ${results.get(item.id).error}`)
    assert.ok(makeScene(drawing, results).length >= 2, example.id)
  }
})

test('SSS dựng 6–8–10 theo hai phía và từ chối ba cạnh không hợp lệ', () => {
  const parent = [point([0, 0, 0]), point([6, 0, 0])]
  const above = evalTool('sss', parent, [8, 10, 1])
  const below = evalTool('sss', parent, [8, 10, -1])
  closePoint(above.points[2], [0, 8, 0])
  closePoint(below.points[2], [0, -8, 0])
  close(polygonArea(above.points), 24)
  assert.throws(() => evalTool('sss', parent, [2, 3, 1]), /không lập được/)
  const sas = evalTool('sas', parent, [8, 90, 1])
  closePoint(sas.points[2], [0, 8, 0])
  const asa = evalTool('asa', parent, [90, Math.atan2(8, 6) * 180 / Math.PI, 1])
  closePoint(asa.points[2], [0, 8, 0])
})

test('Chiều cao chạy qua đầu cạnh, ô vuông xuất hiện đúng góc', () => {
  const a = node('point', [], [0, 3, 0], 'A')
  const b = node('point', [], [-2, 0, 0], 'B')
  const c = node('point', [], [4, 0, 0], 'C')
  const base = node('segment', [b.id, c.id])
  const altitude = node('altitude', [a.id, base.id])
  const square = node('rightMark', [b.id, c.id, a.id])
  const drawing = { ...newDocument(), objects: [a, b, c, base, altitude, square] }
  assert.ok('error' in resolveObjects(drawing.objects).get(square.id))
  const acute = value(drawing, altitude)
  closePoint(acute.b, [0, 0, 0])
  const crossing = moveObject(drawing, a.id, [-4, 3, 0])
  closePoint(value(crossing, altitude).b, [-4, 0, 0])
  const resolved = resolveObjects(crossing.objects)
  assert.equal(decorations(crossing.objects, resolved).get(altitude.id)[0].paths[0].length, 3)
  const aligned = moveObject(drawing, a.id, [4, 3, 0])
  assert.ok('value' in resolveObjects(aligned.objects).get(square.id))
})

test('Thalès cập nhật sau khi kéo và ẩn đường phụ', () => {
  const original = getSample('thales')
  const a = original.objects.find((item) => item.name === 'A')
  const [p, q, m, n, aux] = ['B', 'C', 'M', 'N', 'Đường song song'].map((name) => original.objects.find((item) => item.name === name))
  const drawing = moveObject(original, q.id, [5, -4, 0])
  drawing.objects = drawing.objects.map((object) => object.id === aux.id ? { ...object, hidden: true } : object)
  const at = (object) => value(drawing, object).at
  close(distance(at(a), at(m)) / distance(at(a), at(p)), distance(at(a), at(n)) / distance(at(a), at(q)))
  assert.ok(!makeScene(drawing, resolveObjects(drawing.objects)).some((item) => item.id === aux.id))
})

test('Giao giữ từng nhánh qua tiếp xúc, mất nghiệm và miền đoạn hữu hạn', () => {
  const c = circle([0, 0, 0], 2)
  assert.deepEqual(intersectionRoots(line([-3, 0, 0], [3, 0, 0]), c).map((p) => Math.round(p[0])), [-2, 2])
  for (const root of intersectionRoots(line([-3, 2, 0], [3, 2, 0]), c)) closePoint(root, [0, 2, 0])
  assert.deepEqual(intersectionRoots(line([-3, 3, 0], [3, 3, 0]), c), [])
  const segment = line([0, 0, 0], [3, 0, 0], 'segment')
  const [left, right] = intersectionRoots(segment, c)
  assert.equal(left, undefined)
  closePoint(right, [2, 0, 0])
  assert.throws(() => evalTool('intersection', [segment, c], [0]), /nhánh/i)
  closePoint(evalTool('intersection', [segment, c], [1]).at, [2, 0, 0])
  const upper = intersectionRoots(c, circle([3, 0, 0], 2))
  assert.ok(upper[0][1] > 0 && upper[1][1] < 0)
})

test('Tứ giác nội tiếp, điểm trượt và ảnh vị tự có số đo đúng', () => {
  const a = point([3, 0, 0]), b = point([0, 3, 0]), c = point([-3, 0, 0])
  const circle = evalTool('circumcircle', [a, b, c])
  const d = evalTool('onCircle', [circle], [-70])
  close(distance(circle.center, d.at), 3)
  close(angle(sub(a.at, b.at), sub(c.at, b.at)) + angle(sub(a.at, d.at), sub(c.at, d.at)), Math.PI)
  const image = evalTool('dilate', [d, point([1, 0, 0])], [-2, 0])
  closePoint(image.at, [3 - 2 * d.at[0], -2 * d.at[1], 0])
})

test('Hai phân giác chung đỉnh có cung xếp lớp và cập nhật theo tia', () => {
  const o = node('point', [], [0, 0, 0])
  const a = node('point', [], [3, 0, 0])
  const b = node('point', [], [2, 2, 0])
  const c = node('point', [], [0, 3, 0])
  const oa = node('ray', [o.id, a.id]), ob = node('ray', [o.id, b.id]), oc = node('ray', [o.id, c.id])
  const small = node('bisectorRays', [oa.id, ob.id], [0]), big = node('bisectorRays', [oa.id, oc.id], [0])
  const original = { ...newDocument(), objects: [o, a, b, c, oa, ob, oc, small, big] }
  const drawing = moveObject(original, a.id, [4, -1, 0])
  const computed = resolveObjects(drawing.objects)
  const marks = decorations(drawing.objects, computed)
  assert.equal(marks.get(small.id).length, 2)
  assert.equal(marks.get(big.id).length, 2)
  assert.ok(distance([0, 0, 0], marks.get(small.id)[0].paths[0][0]) < distance([0, 0, 0], marks.get(big.id)[0].paths[0][0]))
  const direction = valueOf(computed, small.id).b
  close(angle(direction, [4, -1, 0]), angle(direction, [2, 2, 0]))
})

test('Conic qua năm điểm khớp phương trình, kiểm tra suy biến', () => {
  const points = Array.from({ length: 5 }, (_, i) => [2 + 5 * Math.cos(i * 1.13), -3 + 2 * Math.sin(i * 1.13), 0])
  const coefficients = fitConic(points)
  const [a, b, c, d, e, f] = coefficients
  for (const [x, y] of points) close(a * x ** 2 + b * x * y + c * y ** 2 + d * x + e * y + f, 0)
  assert.equal(conic(coefficients).foci.length, 2)
  assert.throws(() => fitConic(points.map(([x]) => [x, 2, 0])), /conic/)
})

test('Thiết diện, cạnh khuất, góc nhị diện và mặt phẳng cắt cầu', () => {
  const cube = box([0, 0, 0], 4, 4, 4)
  const slice = section(cube.points, cube.faces, plane([0, 0, 1], [0, 0, 1]))
  assert.equal(slice.length, 4)
  close(polygonArea(slice), 16)
  const view = camera(newDocument('space').view, 'space')
  const edges = solidEdges(cube, view.project, view.normal)
  assert.ok(edges.some((edge) => edge.hidden) && edges.some((edge) => !edge.hidden))
  const hinge = line([0, 0, 0], [0, 0, 2])
  const mark = evalTool('dihedral', [point([1, 0, 0]), point([0, 1, 2]), hinge])
  assert.equal(mark.text, '90°')
  const sphere = { kind: 'sphere', center: [0, 0, 0], radius: 5 }
  const cut = evalTool('sphereSection', [sphere, plane([0, 0, 3], [0, 0, 1])])
  close(cut.radius, 4)
  closePoint(cut.center, [0, 0, 3])
  closePoint(evalTool('sphereSection', [sphere, plane([0, 0, 5], [0, 0, 1])]).at, [0, 0, 5])
})

test('Khai triển hình hộp giữ diện tích các mặt và khép kín khi gấp', () => {
  const opened = boxNet(2, 3, 4, 0)
  const closed = boxNet(2, 3, 4, 1)
  assert.equal(opened.items.length, 6)
  close(opened.items.reduce((sum, face) => sum + polygonArea(face.points), 0), 52)
  close(closed.items.reduce((sum, face) => sum + polygonArea(face.points), 0), 52)
  const unique = []
  for (const p of closed.items.flatMap((item) => item.points)) if (!unique.some((q) => distance(p, q) < 1e-7)) unique.push(p)
  assert.equal(unique.length, 8)
  assert.equal(cylinderNet(2, 3, 0).items.length, 3)
})

test('Thước, êke, chia miền và đổi đơn vị giữ đúng số đo', () => {
  const ruler = evalTool('ruler', [], [0, 0, 0, 6, 90])
  assert.equal(ruler.items[0].paths.length, 62)
  closePoint(ruler.items[0].paths.at(-1)[0], [0, 6, 0])
  const square = evalTool('setSquare', [], [0, 0, 0, 4, 45, 0])
  close(angle(square.items[0].paths[0][1], square.items[0].paths[0][2]), Math.PI / 2)
  const protractor = evalTool('protractor', [], [0, 0, 0, 4, 0])
  assert.ok(protractor.items.some((item) => item.text === '90°'))
  const divided = evalTool('splitRegion', [point([0, 4, 0]), point([-3, 0, 0]), point([3, 0, 0]), point([1, 0, 0])])
  close(divided.items.reduce((total, item) => total + polygonArea(item.points), 0), 12)
  const rectangle = { kind: 'polygon', closed: true, points: [[0, 0, 0], [5, 0, 0], [5, 4, 0], [0, 4, 0]] }
  const pieces = evalTool('splitPolygon', [rectangle, line([1, 0, 0], [1, 4, 0])])
  assert.deepEqual(pieces.items.map((item) => polygonArea(item.points)).sort((a, b) => a - b), [4, 16])
  const original = getSample('ruler')
  const converted = { ...original, unit: 'mm' }
  assert.ok(makeScene(converted, resolveObjects(original.objects)).some((item) => item.kind === 'text' && item.text === '60 mm'))
})

test('Lăng trụ xiên, hình chóp lồi và hình chiếu Oxyz', () => {
  const base = [[0, 0, 0], [4, 0, 0], [4, 3, 0], [0, 3, 0]]
  const oblique = solidOnPolygon(base, [4, 2, 5], false)
  close(oblique.volume, 60)
  close(solidOnPolygon(base, [4, 2, 5], true).volume, 20)
  assert.throws(() => solidOnPolygon([[0, 0, 0], [4, 0, 0], [2, 1, 0], [4, 3, 0], [0, 3, 0]], [0, 0, 5], false), /đa giác lồi/)
  const vertical = line([1, 0, -1], [1, 0, 4])
  const sheet = plane([0, 0, 2], [0, 0, 1])
  closePoint(evalTool('intersection', [vertical, sheet], [0]).at, [1, 0, 2])
  closePoint(evalTool('lineProjection', [vertical, sheet]).at, [1, 0, 2])
  const obliqueDirection = line([0, 0, 0], [1, 0, 1], 'vector')
  closePoint(evalTool('parallelProjection', [point([1, 5, 0]), sheet, obliqueDirection]).at, [3, 5, 2])
  const joint = evalTool('planeIntersection', [sheet, plane([1, 0, 0], [1, 0, 0])])
  close(joint.a[0], 1)
  close(joint.a[2], 2)
  const parallel = line([2, 0, 0], [3, 0, 0])
  assert.match(evalTool('relation', [parallel, vertical]).text, /cắt|vuông góc/)
  assert.match(evalTool('relation', [line([2, 2, 0], [3, 2, 0]), vertical]).text, /chéo nhau/)
})

test('Đoạn con dẫn xuất và tam giác đều giữ đúng hai đầu được chọn', () => {
  const original = line([0, 0, 0], [10, 0, 0], 'segment')
  const subsegment = evalTool('subsegment', [original, point([3, 0, 0]), point([10, 0, 0])])
  const right = evalTool('equilateralOn', [subsegment], [1])
  close(distance(...right.points.slice(0, 2)), 7)
  close(distance(...right.points.slice(1)), 7)
  assert.throws(() => evalTool('subsegment', [original, point([3, 1, 0]), point([10, 0, 0])]), /cùng nằm trên/)
})

test('Chuỗi dài có thứ tự phụ thuộc ổn định và xóa hết đối tượng con', () => {
  const root = node('point', [], [0, 0, 0])
  const end = node('point', [], [2, 0, 0])
  let last = root.id
  const dependencies = Array.from({ length: 2500 }, () => {
    const object = node('midpointPair', [last, end.id])
    last = object.id
    return object
  })
  const original = { ...newDocument(), objects: [...dependencies.reverse(), end, root] }
  const drawing = readDocument(JSON.stringify(original))
  const results = resolveObjects(drawing.objects)
  closePoint(valueOf(results, last).at, [2, 0, 0])
  assert.deepEqual(removeObjects(drawing, [root.id]).objects.map((object) => object.id), [end.id])
})

test('Ràng buộc góc và độ dài giữ nguyên khi kéo, phát hiện vòng dựng', () => {
  const a = node('point', [], [2, 0, 0], 'A')
  const o = node('point', [], [0, 0, 0], 'O')
  const b = node('point', [], [1, 3, 0], 'B')
  const original = { ...newDocument(), objects: [a, o, b] }
  const withLength = placeTool(original, { ...session(toolsById.get('setLength'), [o.id, b.id]), values: [4] }, [0, 0, 0]).document
  const constrained = placeTool(withLength, session(toolsById.get('setAngle'), [a.id, o.id, b.id]), [0, 0, 0]).document
  const moved = moveObject(constrained, a.id, [3, 3, 0])
  const ray = value(moved, b).at
  close(dot(unit(ray), unit([3, 3, 0])), 0)
  close(distance(ray, [0, 0, 0]), 4)
  const state = commit(history(constrained), moved)
  assert.equal(undo(state).present, constrained)
  assert.equal(redo(undo(state)).present, moved)
  assert.throws(() => placeTool(constrained, session(toolsById.get('setAngle'), [b.id, o.id, a.id]), [0, 0, 0]), /vòng/)
  assert.throws(() => readDocument(JSON.stringify({ ...original, objects: [
    { ...a, op: 'endpointLength', refs: [b.id], values: [2, 30] },
    { ...b, op: 'endpointLength', refs: [a.id], values: [2, 30] },
  ] })), /vòng/)
  assert.throws(() => readDocument(JSON.stringify({ ...original, objects: [a, a] })), /hợp lệ/)
})

test('V1 giữ nhánh trên giao hai đường tròn, ghi chú và đường ẩn', () => {
  const original = {
    version: 1, vertices: [], stage: 'points',
    geometry: {
      points: [[0, 0], [2, 0], [3, 0], [5, 0], [1.5, -Math.sqrt(1.75)], [1.5, Math.sqrt(1.75)]],
      shapes: [{ kind: 'circle', start: 3, end: 4 }, { kind: 'circle', start: 5, end: 6 }, { kind: 'segment', start: 3, end: 5 }],
      constraints: { 7: { kind: 'intersection', base: 0, other: 1, branch: 0 }, 8: { kind: 'intersection', base: 0, other: 1, branch: 1 } },
      hiddenShapes: [0], segmentNotes: [{ base: 2, ends: [3, 5], text: 'Đề bài tiếng Việt' }],
    },
  }
  const imported = readDocument(JSON.stringify(original))
  assert.ok(imported.objects.find((object) => object.id === 'v1-shape-0').hidden)
  const results = resolveObjects(imported.objects)
  assert.ok(valueOf(results, 'v1-point-7').at[1] < 0)
  assert.ok(valueOf(results, 'v1-point-8').at[1] > 0)
  assert.ok(imported.objects.some((object) => object.text === 'Đề bài tiếng Việt'))
  assert.equal(readDocument(JSON.stringify(imported)).objects.length, imported.objects.length)
})

test('SVG giữ tiếng Việt, dấu cạnh ẩn, nhãn sát biên và nền trong suốt', () => {
  const drawing = getSample('section')
  const note = { ...node('note', [], [7, 1, 2], 'Ghi chú', 'Biên trái & cạnh khuất'), style: { color: '#1f2937' } }
  const hidden = { ...node('note', [], [1, 1, 2], 'Ẩn', 'Ghi chú phụ ẩn'), hidden: true }
  drawing.objects.push(note, hidden)
  const results = resolveObjects(drawing.objects)
  drawing.view = fitView(drawing, results)
  const items = makeScene(drawing, results)
  const label = items.find((item) => item.id === note.id && item.kind === 'text')
  assert.ok(label.at[0] > 0 && label.at[0] < 800)
  const svg = sceneSvg(drawing, items, true)
  assert.match(svg, /Biên trái &amp; cạnh khuất/)
  assert.match(svg, /stroke-dasharray/)
  assert.doesNotMatch(svg, /Ghi chú phụ ẩn|<rect/)
})

test('mặc định giữ đỉnh góc vuông khi chỉnh cạnh có hai đầu ngược thứ tự', () => {
  const a = node('point', [], [0, 0, 0], 'A'), b = node('point', [], [4, 0, 0], 'B')
  const c = node('point', [], [1, 4, 0], 'C')
  const shape = node('polygon', [a.id, b.id, c.id], [], 'Tam giác')
  const doc = { ...newDocument(), objects: [a, b, c, shape] }
  const corner = { polygon: shape.id, index: 0 }, side = { polygon: shape.id, index: 2 }
  const right = applyAngle(doc, corner, 90, 2).document
  assert.equal(describeLength(right, resolveObjects(right.objects), side).defaultFixed, 1)
  const justMeasure = showLength(right, side)
  closePoint(value(justMeasure.document, c).at, value(right, c).at)
  assert.equal(lengthConstraint(justMeasure.document, resolveObjects(justMeasure.document.objects), side), undefined)
  const locked = applyLength(right, side, parseMeasurement('65 mm', 'cm'), 1).document
  const restored = readDocument(JSON.stringify(locked))
  closePoint(value(restored, a).at, [0, 0, 0])
  closePoint(value(restored, c).at, [0, 6.5, 0])
  const freeRadius = lengthConstraint(restored, resolveObjects(restored.objects), side).unlock()
  const dragged = moveObject(freeRadius, c.id, [3, 8, 0])
  closePoint(value(dragged, c).at, [0, 8, 0])
  const freeAngle = angleConstraint(dragged, resolveObjects(dragged.objects), corner).unlock()
  closePoint(value(moveObject(freeAngle, c.id, [3, 8, 0]), c).at, [3, 8, 0])
})

test('ẩn cạnh của đa giác kèm số đo, giữ phép dựng và bỏ nét cạnh khỏi SVG', () => {
  const a = node('point', [], [0, 0, 0], 'A'), b = node('point', [], [4, 0, 0], 'B'), c = node('point', [], [0, 4, 0], 'C')
  const figure = node('polygon', [a.id, b.id, c.id], [], 'ABC')
  const side = node('part', [figure.id], [1, 0], 'AB')
  const size = node('measurelength', [side.id], [0], 'Độ dài AB')
  const mid = node('midpoint', [side.id], [], 'M')
  const doc = { ...newDocument(), objects: [a, b, c, figure, { ...side, hidden: true, hideRelated: true }, size, mid] }
  const restored = readDocument(JSON.stringify(doc))
  const results = resolveObjects(restored.objects)
  assert.deepEqual(valueOf(results, mid.id).at, [2, 0, 0])
  const scene = makeScene(restored, results)
  assert.equal(scene.find((item) => item.id === figure.id && item.interior).outline, false)
  assert.equal(scene.filter((item) => item.id === figure.id && item.outline).length, 2)
  assert.equal(scene.some((item) => item.id === size.id || item.id === side.id), false)
  assert.ok(sceneSvg(restored, scene, true).includes('stroke="none"'))
})

test('đường bao tứ giác bỏ qua nhánh rời và không tạo thêm hình trùng', () => {
  const vertices = [[0, 0, 0], [4, 0, 0], [4, 3, 0], [0, 3, 0], [7, 0, 0]]
    .map((at, i) => node('point', [], at, 'ABCDE'[i]))
  const [a, b, c, d, e] = vertices.map((vertex) => vertex.id)
  const edges = [[a, b], [b, c], [c, d], [b, e], [d, a]].map((refs) => node('segment', refs))
  const document = { ...newDocument(), objects: [...vertices, ...edges] }
  const outline = closedBoundary(document, resolveObjects(document.objects), edges.at(-1).id)
  assert.deepEqual(outline, { refs: [a, b, c, d], label: 'tứ giác ABCD' })
  const formed = placeTool(document, session(toolsById.get('polygon'), outline.refs), [0, 0, 0])
  const results = resolveObjects(formed.document.objects)
  assert.equal(closedBoundary(formed.document, results, edges.at(-1).id), undefined)
  const scene = makeScene(formed.document, results)
  assert.equal(scene.find((item) => item.id === formed.id && item.interior).outline, false)
  assert.ok(edges.every((edge) => scene.some((item) => item.id === edge.id)))
  const crossed = { ...document, objects: [...vertices, ...[[a, c], [c, b], [b, d], [d, a]].map((refs) => node('segment', refs))] }
  assert.equal(closedBoundary(crossed, resolveObjects(crossed.objects), crossed.objects.at(-1).id), undefined)
})

test('khóa lại ABC giữ độ dài CD bằng giao tia và đường tròn, lưu đúng nhánh khi kéo', () => {
  const a = node('point', [], [0, 0, 0], 'A')
  const b = node('point', [], [8, 0, 0], 'B')
  const d = node('angleEndpoint', [b.id, a.id], [90, 6.5, 1], 'D')
  const c = node('endpointLength', [d.id], [10, -25], 'C')
  const polygon = node('polygon', [a.id, b.id, c.id, d.id], [], 'Tứ giác ABCD')
  const cd = node('segment', [c.id, d.id], [], 'CD')
  const document = { ...newDocument(), objects: [a, b, c, d, polygon, cd] }
  const corner = { polygon: polygon.id, index: 1 }

  const locked = applyAngle(document, corner, 90, 0).document
  closePoint(value(locked, c).at, [8, 0.5, 0])
  closePoint(value(locked, b).at, [8, 0, 0])
  closePoint(value(locked, d).at, [0, 6.5, 0])

  const upper = { ...document, objects: document.objects.map((item) => item.id === c.id ? { ...item, values: [10, 20] } : item) }
  closePoint(value(applyAngle(upper, corner, 90, 0).document, c).at, [8, 12.5, 0])

  const restored = readDocument(JSON.stringify(locked))
  closePoint(value(restored, c).at, [8, 0.5, 0])
  const moved = moveObject(restored, b.id, [7.6, -0.8, 0])
  const results = resolveObjects(moved.objects)
  close(describeAngle(moved, results, corner).size, 90)
  close(describeAngle(moved, results, { polygon: polygon.id, index: 0 }).size, 90)
  close(distance(value(moved, a).at, value(moved, d).at), 6.5)
  close(distance(value(moved, c).at, value(moved, d).at), 10)
  closePoint(value(moved, b).at, [7.6, -0.8, 0])
  assert.throws(() => validateEdit(restored, moveObject(restored, b.id, [11, 0, 0]), b.id), /ràng buộc/)
  assert.throws(() => applyAngle(moveObject(document, b.id, [11, 0, 0]), corner, 90, 0), /không cắt đường tròn/)

  const releasedAngle = angleConstraint(moved, results, corner).unlock()
  assert.equal(releasedAngle.objects.find((item) => item.id === c.id).op, 'endpointLength')
  close(distance(value(releasedAngle, c).at, value(releasedAngle, d).at), 10)
  const releasedLength = lengthConstraint(moved, results, { edge: cd.id }).unlock()
  assert.equal(releasedLength.objects.find((item) => item.id === c.id).op, 'angleEndpoint')
  close(describeAngle(releasedLength, resolveObjects(releasedLength.objects), corner).size, 90)
})
