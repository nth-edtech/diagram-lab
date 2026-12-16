import { defaultView, newId, units, type Construction, type DocumentV2, type Style } from './model.ts'
import { importV1 } from './legacy.ts'
import { toolsById } from './tools/index.ts'
import { validParameters } from './tools/types.ts'
import { dependencyOrder } from './dependencies.ts'

const invalid = () => { throw new Error('Tệp bản vẽ không hợp lệ hoặc dùng phiên bản chưa hỗ trợ.') }
const object = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1e8
const short = (value: unknown, max: number): value is string => typeof value === 'string' && value.length <= max
const color = (value: unknown): value is string => typeof value === 'string' && /^#[\da-f]{6}$/i.test(value)

function parseStyle(value: unknown): Style | undefined {
  if (value === undefined) return undefined
  if (!object(value)) return invalid()
  const style: Style = {}
  for (const key of ['color', 'fill'] as const) {
    const current = value[key]
    if (current === undefined) continue
    if (!color(current) && !(key === 'fill' && current === 'none')) return invalid()
    style[key] = current
  }
  if (value.width !== undefined) {
    if (!finite(value.width) || value.width < 0.5 || value.width > 12) return invalid()
    style.width = value.width
  }
  for (const key of ['dash', 'showLabel'] as const) if (value[key] !== undefined) {
    if (typeof value[key] !== 'boolean') return invalid()
    style[key] = value[key]
  }
  return style
}

export function readDocument(source: string): DocumentV2 {
  if (source.length > 2_000_000) throw new Error('Tệp bản vẽ quá lớn (tối đa 2 triệu ký tự).')
  const raw: unknown = JSON.parse(source)
  if (!object(raw)) return invalid()
  if (raw.version === 1 && 'vertices' in raw) return importV1(source)
  const { id, title, mode, unit, view, objects } = raw
  if (raw.kind !== 'diagram-lab' || raw.version !== 2 || !short(id, 96) || !id || !short(title, 120)
    || (mode !== 'plane' && mode !== 'space') || !units.includes(unit as DocumentV2['unit']) || !object(view)
    || !Array.isArray(view.center) || view.center.length !== 3 || !view.center.every(finite)
    || !finite(view.zoom) || view.zoom < 1 || view.zoom > 4000 || !finite(view.azimuth) || !finite(view.elevation)
    || typeof view.grid !== 'boolean' || typeof view.axes !== 'boolean' || !color(view.background)
    || !Array.isArray(objects) || objects.length > 3000) return invalid()
  const nodes = new Map<string, Construction>()
  for (const item of objects) {
    if (!object(item) || !short(item.id, 96) || !item.id || nodes.has(item.id) || !short(item.op, 60) || !short(item.name, 120)
      || !Array.isArray(item.refs) || item.refs.length > 128 || !item.refs.every((ref) => short(ref, 96))
      || !Array.isArray(item.values) || !item.values.every(finite) || (item.hidden !== undefined && typeof item.hidden !== 'boolean')
      || (item.hideRelated !== undefined && typeof item.hideRelated !== 'boolean')
      || (item.radiusLocked !== undefined && (item.op !== 'angleEndpoint' || typeof item.radiusLocked !== 'boolean'))
      || (item.layer !== undefined && (!finite(item.layer) || !Number.isInteger(item.layer) || Math.abs(item.layer) > 100))
      || (item.text !== undefined && (!short(item.text, 1000) || /[\u0000-\u0008\u000B-\u001F]/u.test(item.text)))) return invalid()
    const tool = toolsById.get(item.op)
    const style = parseStyle(item.style)
    const construction: Construction = { id: item.id, op: item.op, name: item.name, refs: item.refs, values: item.values,
      ...(item.text !== undefined ? { text: item.text } : {}), ...(item.hidden !== undefined ? { hidden: item.hidden } : {}),
      ...(item.layer !== undefined ? { layer: item.layer } : {}), ...(style ? { style } : {}),
      ...(item.radiusLocked !== undefined ? { radiusLocked: item.radiusLocked } : {}),
      ...(item.hideRelated !== undefined ? { hideRelated: item.hideRelated } : {}) }
    if (!tool || (!tool.hidden && tool.mode !== 'both' && tool.mode !== mode) || !validParameters(tool, construction)) return invalid()
    const count = tool.inputs?.length ?? 0
    if (construction.refs.length < count || (!tool.repeat && construction.refs.length !== count)) return invalid()
    nodes.set(construction.id, construction)
  }
  const constructions = [...nodes.values()]
  if (constructions.some((entry) => entry.refs.some((ref) => !nodes.has(ref))) || dependencyOrder(constructions).unresolved.length) {
    throw new Error('Tệp có tham chiếu thiếu hoặc vòng phụ thuộc.')
  }
  return { kind: 'diagram-lab', version: 2, id, title, mode, unit: unit as DocumentV2['unit'], objects: constructions,
    view: { ...defaultView, center: [view.center[0], view.center[1], view.center[2]], zoom: view.zoom,
      azimuth: view.azimuth, elevation: view.elevation, grid: view.grid, axes: view.axes, background: view.background } }
}

export type LibraryEntry = { document: DocumentV2; touched: number }
type LibraryMeta = { active: string }
let db: Promise<IDBDatabase> | undefined

function database() {
  db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('diagram-lab-v2', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore('documents', { keyPath: 'document.id' })
      request.result.createObjectStore('settings')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Kho bản vẽ đang được dùng ở tab khác.'))
  })
  return db
}

function readRequest<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function completed(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = transaction.onerror = () => reject(transaction.error)
  })
}

export async function loadLibrary() {
  const connection = await database()
  const transaction = connection.transaction(['documents', 'settings'])
  const [documents, meta] = await Promise.all([
    readRequest<LibraryEntry[]>(transaction.objectStore('documents').getAll()),
    readRequest<LibraryMeta | undefined>(transaction.objectStore('settings').get('last')),
  ])
  return { documents: documents.sort((a, b) => b.touched - a.touched), active: meta?.active }
}

export async function writeDocument(document: DocumentV2) {
  const connection = await database()
  const transaction = connection.transaction(['documents', 'settings'], 'readwrite')
  const done = completed(transaction)
  const entry = { document, touched: Date.now() }
  transaction.objectStore('documents').put(entry)
  transaction.objectStore('settings').put({ active: document.id } satisfies LibraryMeta, 'last')
  await done
  return entry
}

export async function deleteDocument(id: string) {
  const connection = await database()
  const transaction = connection.transaction('documents', 'readwrite')
  const done = completed(transaction)
  transaction.objectStore('documents').delete(id)
  await done
}

export function copyDocument(document: DocumentV2) {
  return { ...document, id: newId() }
}
