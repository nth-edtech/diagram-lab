import { fitView } from './scene.ts'
import { newDocument, node, type Construction, type DocumentV2, type Mode } from './model.ts'
import { resolveObjects } from './tools/index.ts'

export type Example = { id: string; grade: number; title: string; mode?: Mode; make: (add: Add) => void }
type Add = (op: string, refs?: string[], values?: number[], name?: string, text?: string) => string
const p = (add: Add, name: string, x: number, y: number, z = 0) => add('point', [], [x, y, z], name)

export const examples: Example[] = [
  { id: 'sort-shapes', grade: 1, title: 'Nhận dạng và xếp ghép hình', make(add) {
    add('square', [], [-5, -1, 0, 2.5], 'Hình vuông')
    add('triangle', [], [-1, -1, 0, 3, 2.5], 'Tam giác')
    add('circlePreset', [], [4, 0, 0, 1.4], 'Hình tròn')
    add('rectangle', [], [-2, -3.6, 0, 4, 1.6], 'Hình chữ nhật')
  } },
  { id: 'ruler', grade: 2, title: 'Đoạn thẳng 6 cm', make(add) {
    const a = p(add, 'A', -3, 0)
    const ab = add('fixedSegment', [a], [6, 0], 'AB')
    add('part', [ab], [0, 1], 'B')
    add('measurelength', [ab], [0], 'Độ dài AB')
  } },
  { id: 'instruments', grade: 4, title: 'Thước thẳng, êke và thước đo góc', make(add) {
    add('ruler', [], [-6, -2, 0, 8, 0], 'Thước 8 cm')
    add('setSquare', [], [-6, 0, 0, 3, 45, 0], 'Êke 45°')
    add('protractor', [], [3, 0, 0, 3, 0], 'Thước đo góc')
  } },
  { id: 'compass', grade: 3, title: 'Compa và bán kính', make(add) {
    const o = p(add, 'O', 0, 0), a = p(add, 'A', 3, 0)
    const r = add('segment', [o, a], [], 'OA')
    add('compass', [o, r], [], 'Đường tròn tâm O')
    add('measurelength', [r], [0], 'Bán kính')
  } },
  { id: 'parallel', grade: 4, title: 'Hai đường song song và êke', make(add) {
    const a = p(add, 'A', -4, -2), b = p(add, 'B', 4, -2), m = p(add, 'M', 0, 2)
    const base = add('line', [a, b], [], 'AB')
    add('parallel', [base, m], [], 'Song song qua M')
    add('perpendicular', [base, m], [], 'Vuông góc qua M')
  } },
  { id: 'unfold', grade: 5, title: 'Khai triển hộp chữ nhật', mode: 'space', make(add) {
    add('netBox', [], [3, 2, 2, 0.25], 'Các mặt của hộp')
    const cube = add('box', [], [6, 0, 0, 3, 2, 2], 'Hộp chữ nhật')
    add('measurevolume', [cube], [0], 'Thể tích')
  } },
  { id: 'cylinder-net', grade: 5, title: 'Khai triển hình trụ', mode: 'space', make(add) {
    add('netCylinder', [], [2, 4, 0.45], 'Mặt xung quanh và hai đáy')
    const body = add('cylinder', [], [7, 3, 0, 2, 4], 'Hình trụ')
    add('measurevolume', [body], [0], 'Thể tích')
  } },
  { id: 'symmetry', grade: 6, title: 'Đối xứng qua trục', make(add) {
    const a = p(add, 'A', -4, -3), b = p(add, 'B', -2, -3), c = p(add, 'C', -3, 2)
    const o = p(add, 'O', 0, -4), q = p(add, 'Q', 0, 4)
    const triangle = add('polygon', [a, b, c], [], 'ABC')
    add('reflectLine', [triangle, add('line', [o, q], [], 'Trục đối xứng')], [], 'Ảnh đối xứng')
  } },
  { id: 'centers', grade: 7, title: 'Đường cao và các tâm tam giác', make(add) {
    const a = p(add, 'A', -3, 3), b = p(add, 'B', -1, -1), c = p(add, 'C', 5, -1)
    add('polygon', [a, b, c], [], 'ABC')
    const bc = add('segment', [b, c], [], 'BC')
    add('altitude', [a, bc], [], 'Đường cao AH')
    add('projection', [a, bc], [], 'H')
    add('median', [a, bc], [], 'Trung tuyến')
    add('centroid', [a, b, c], [], 'G')
    add('orthocenter', [a, b, c], [], 'Trực tâm')
  } },
  { id: 'pythagoras', grade: 8, title: 'Pythagore 6–8–10', make(add) {
    const a = p(add, 'A', -3, -3), b = add('endpointLength', [a], [6, 0], 'B'), c = add('angleEndpoint', [b, a], [90, 8, 1], 'C')
    add('segment', [a, b], [], 'AB')
    add('segment', [a, c], [], 'AC')
    const bc = add('segment', [b, c], [], 'BC')
    add('rightMark', [b, a, c], [], 'Góc vuông tại A')
    add('measurelength', [bc], [0], 'Cạnh huyền')
  } },
  { id: 'thales', grade: 8, title: 'Đường song song và định lí Thalès', make(add) {
    const a = p(add, 'A', -2, 4), b = p(add, 'B', -5, -2), c = p(add, 'C', 4, -2)
    const ab = add('segment', [a, b], [], 'AB'), ac = add('segment', [a, c], [], 'AC'), bc = add('segment', [b, c], [], 'BC')
    const m = add('onLine', [ab], [0.55], 'M')
    const parallel = add('parallel', [bc, m], [], 'Đường song song')
    const n = add('intersection', [parallel, ac], [0], 'N')
    const mn = add('segment', [m, n], [], 'MN')
    add('parallelMark', [bc, mn], [1], 'Ký hiệu song song')
  } },
  { id: 'tangents', grade: 9, title: 'Hai tiếp tuyến từ một điểm ngoài', make(add) {
    const o = p(add, 'O', -2, 0), q = p(add, 'P', 4, 0)
    const circle = add('radius', [o], [2.5], 'Đường tròn O')
    for (const [i, label] of ['a', 'b'].entries()) {
      const tangent = add('tangent', [circle, q], [i], `Tiếp tuyến ${label}`)
      add('part', [tangent], [0, 0], i ? 'B' : 'A')
    }
  } },
  { id: 'conics', grade: 10, title: 'Elip và hai tiêu điểm', make(add) {
    const o = p(add, 'O', 0, 0)
    add('ellipseAxes', [o], [5, 3, 0], 'Elip')
    add('lineEquation', [], [1, -2, -1], 'Đường thẳng d')
  } },
  { id: 'vectors', grade: 10, title: 'Vectơ và các phép toán Oxy', make(add) {
    const o = p(add, 'O', -3, -1), a = p(add, 'A', 1, 0), b = p(add, 'B', -2, 2)
    const u = add('vector', [o, a], [], 'Vectơ u')
    const v = add('vector', [o, b], [], 'Vectơ v')
    add('addVectors', [u, v], [1], 'Tổng u + v')
    add('dotProduct', [u, v], [], 'Tích vô hướng')
  } },
  { id: 'section', grade: 11, title: 'Thiết diện hình hộp', mode: 'space', make(add) {
    const solid = add('box', [], [-2, -2, -1, 4, 4, 4], 'Hình hộp')
    const a = p(add, 'A', -2, -2, 0), b = p(add, 'B', 2, -2, 1), c = p(add, 'C', -2, 2, 2)
    const plane = add('plane3', [a, b, c], [], 'Mặt cắt')
    add('section', [solid, plane], [], 'Thiết diện')
  } },
  { id: 'similarity', grade: 11, title: 'Chuyên đề phép đồng dạng', make(add) {
    const a = p(add, 'A', -3, -1), b = p(add, 'B', 0, -1), c = p(add, 'C', -2, 2), o = p(add, 'O', 1, 1)
    const triangle = add('polygon', [a, b, c], [], 'ABC')
    add('dilate', [triangle, o], [1.5, 38], 'Ảnh qua vị tự và quay')
  } },
  { id: 'dihedral', grade: 11, title: 'Góc nhị diện và hai hình chiếu', mode: 'space', make(add) {
    const a = p(add, 'A', 0, 0, -2), b = p(add, 'B', 0, 0, 2)
    const c = p(add, 'C', 3, 0, 0), d = p(add, 'D', 2, 3, 0)
    const ab = add('line', [a, b], [], 'Cạnh nhị diện')
    const abc = add('plane3', [a, b, c], [], 'Mặt ABC')
    add('plane3', [a, b, d], [], 'Mặt ABD')
    add('projection', [d, abc], [], 'H')
    add('dihedral', [c, d, ab], [], 'Góc nhị diện')
  } },
  { id: 'sphere-plane', grade: 12, title: 'Giao mặt phẳng và mặt cầu Oxyz', mode: 'space', make(add) {
    const o = add('pointXYZ', [], [0, 0, 0], 'O'), a = add('pointXYZ', [], [5, 0, 0], 'A')
    const sphere = add('spherePoints', [o, a], [], 'Mặt cầu S')
    const plane = add('planeEquation', [], [0, 0, 1, -3], 'Mặt phẳng P')
    const section = add('sphereSection', [sphere, plane], [], 'Đường tròn thiết diện')
    add('measureradius', [section], [0], 'Bán kính thiết diện')
  } },
]

export function exampleDocument(example: Example): DocumentV2 {
  const drawing = newDocument(example.mode, example.title)
  const add: Add = (op, refs, values, name, text) => {
    const entry: Construction = node(op, refs, values, name, text)
    drawing.objects.push(entry)
    return entry.id
  }
  example.make(add)
  drawing.view = fitView(drawing, resolveObjects(drawing.objects))
  return drawing
}
