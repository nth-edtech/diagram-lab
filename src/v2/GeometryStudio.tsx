import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { hoverAngles, type AnglePick, type HoverAngle } from './angleHover.ts'
import { pickForMark } from './angleEdit.ts'
import { closedBoundary } from './boundary.ts'
import { measurementTouchQuery } from './BoardMeasureEditor.tsx'
import { useMeasurementEditor } from './useMeasurementEditor.ts'
import { DrawingCanvas } from './DrawingCanvas'
import { BoardButton } from './BoardButton.tsx'
import { DocumentLibrary } from './DocumentLibrary'
import { ExportDialog, downloadFile } from './ExportDialog'
import { ObjectList } from './ObjectList'
import { BoardSettings, PropertiesPanel, ToolInputs } from './PropertiesPanel'
import { SubsegmentPicker } from './SubsegmentPicker'
import { ToolPalette } from './ToolPalette'
import { StudioDialog } from './StudioDialog'
import { StudioIcon } from './StudioIcon.tsx'
import { addParts, commit, describePointConstraint, history, moveObject, nextPointName, patchObject, placeTool, previewObject, redo, removeObjects, session, undo, validateEdit, valueOf, type Session } from './editor.ts'
import { copyDocument, deleteDocument, loadLibrary, readDocument, writeDocument, type LibraryEntry } from './documents.ts'
import { examples, exampleDocument } from './examples.ts'
import { pickForLength } from './lengthEdit.ts'
import { isAngleEndpoint, newDocument, node, type Construction, type DocumentV2 } from './model.ts'
import { fitView, makeScene, type CameraFrame } from './scene.ts'
import { resolveObjects, toolsById } from './tools/index.ts'
import type { Tool } from './tools/types.ts'
import { EPS, distance, type Vec } from './vector.ts'
import './studio.css'

type BoardInput = { at: Vec; id?: string; shift: boolean; append: boolean }
type Drag = { source: DocumentV2; result: DocumentV2; id: string; anchor: Vec; point?: Vec; blocked?: string }
const unset = [0, 0, 0] as Vec
const noAngles: HoverAngle[] = []

export default function GeometryStudio({ legacyDraft }: { legacyDraft: string }) {
  const [state, setState] = useState(() => history(newDocument()))
  const [temp, setTemp] = useState<DocumentV2 | null>(null)
  const [frame, setFrame] = useState<CameraFrame>()
  const [pointer, setPointer] = useState<Vec | null>(null)
  const [currentTool, setCurrentTool] = useState<Session | null>(null)
  const [recent, setRecent] = useState<string[]>([])
  const [chain, setChain] = useState(false)
  const [closingEdge, setClosingEdge] = useState<string>()
  const [panel, setPanel] = useState<'tools' | 'objects' | 'properties' | ''>('')
  const [sidebar, setSidebar] = useState<'tools' | 'objects'>('tools')
  const [propertiesExpanded, setPropertiesExpanded] = useState(true)
  const [toolFilter, setToolFilter] = useState('')
  const [paletteRevision, setPaletteRevision] = useState(0)
  const [selection, setSelection] = useState<string[]>([])
  const [areaMode, setAreaMode] = useState(false)
  const [entries, setEntries] = useState<LibraryEntry[]>([])
  const [library, setLibrary] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [viewSettings, setViewSettings] = useState(false)
  const [connected, setConnected] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const [savedDocument, setSavedDocument] = useState<DocumentV2>()
  const [titleDraft, setTitleDraft] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [dragFeedback, setDragFeedback] = useState('')
  const [saveStatus, setSaveStatus] = useState('Đang mở thư viện…')
  const [shift, setShift] = useState(false)
  const drag = useRef<Drag | null>(null)
  const editor = useRef<HTMLDivElement>(null)
  const document = temp ?? state.present
  const results = useMemo(() => resolveObjects(document.objects), [document.objects])
  const selected = document.objects.find((item) => item.id === selection.at(-1))
  const boundary = useMemo(() => closingEdge && !temp ? closedBoundary(document, results, closingEdge) : undefined,
    [closingEdge, temp, document, results])
  const primitives = useMemo(() => makeScene(document, results, frame), [document, results, frame])
  const angleMode = document.mode === 'plane' && (currentTool?.tool.id === 'degree' || currentTool?.tool.id === 'polygonAngle')
  const hoverTargets = useMemo(() => temp || areaMode ? noAngles : hoverAngles(document, results), [temp, areaMode, document, results])
  const measurement = useMeasurementEditor(document, results, primitives, hoverTargets, ({ document: next, id }) => {
    apply(next)
    setSelection(id ? [id] : [])
    closeMeasureEditors()
  }, (view) => patch({ view }))
  const canHover = (!currentTool || (angleMode && !currentTool.refs.length)) && measurement.editor?.kind !== 'length'
  const polygonForAngle = angleMode && (currentTool.tool.id === 'polygonAngle' ? currentTool.refs[0] : selected?.id)
  const cornerTargets = polygonForAngle && document.mode === 'plane'
    ? primitives.find((item) => item.id === polygonForAngle && item.kind === 'path' && item.interior) : undefined

  useEffect(() => {
    let active = true
    void loadLibrary().then((library) => {
      if (!active) return
      const restored = library.documents.find((entry) => entry.document.id === library.active)
      if (restored) setState(history(restored.document))
      setEntries(library.documents)
      setConnected(true)
    }, () => {
      if (active) { setSaveError(true); setSaveStatus('Kho lưu cục bộ chưa mở được. Hãy tải JSON để giữ bản vẽ.') }
    })
    function keyUp(event: globalThis.KeyboardEvent) { if (event.key === 'Shift') setShift(false) }
    function blur() { setShift(false) }
    window.addEventListener('keyup', keyUp)
    window.addEventListener('blur', blur)
    return () => { active = false; window.removeEventListener('keyup', keyUp); window.removeEventListener('blur', blur) }
  }, [])

  useEffect(() => {
    if (!connected) return
    let active = true
    const drawing = state.present
    void writeDocument(drawing).then((entry) => {
      if (!active) return
      setEntries((previous) => [entry, ...previous.filter((item) => item.document.id !== drawing.id)])
      setSaveError(false)
      setSavedDocument(drawing)
    }, () => { if (active) { setSaveError(true); setSaveStatus('Chưa lưu được. Hãy tải JSON để giữ bản vẽ.') } })
    return () => { active = false }
  }, [connected, state.present])

  function apply(next: DocumentV2) {
    setState((previous) => commit(previous, next))
    setError('')
    setDragFeedback('')
  }

  function replace(next: DocumentV2) {
    setState(history(next))
    setTemp(null)
    setAreaMode(false)
    setClosingEdge(undefined)
    setTitleDraft(null)
    setSelection([])
    setCurrentTool(null)
    measurement.close()
    setPointer(null)
    setPanel('')
    setLibrary(false)
    setExporting(false)
    setViewSettings(false)
    setError('')
    setDragFeedback('')
  }

  function importText(source: string) {
    try {
      const drawing = readDocument(source)
      const names = new Set([state.present.title, ...entries.map((entry) => entry.document.title)])
      let title = drawing.title
      for (let i = 1; names.has(title); i++) {
        const suffix = i === 1 ? ' (Bản nhập)' : ` (Bản nhập ${i})`
        title = drawing.title.slice(0, 120 - suffix.length) + suffix
      }
      replace(copyDocument({ ...drawing, title }))
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Không mở được bản vẽ.') }
  }

  function select(id: string, append = false) {
    setSelection((previous) => append ? previous.includes(id) ? previous.filter((value) => value !== id) : [...previous, id] : [id])
  }

  function patch(patch: Partial<DocumentV2>) { apply({ ...state.present, ...patch }) }

  function rename(input: HTMLInputElement) {
    const title = input.value.trim() || 'Bản vẽ mới'
    setTitleDraft(null)
    setState((previous) => previous.present.title === title ? previous : commit(previous, { ...previous.present, title }))
  }

  function patchSelected(change: Parameters<typeof patchObject>[2]) {
    if (!selected) return
    const next = patchObject(state.present, selected.id, change)
    try {
      if (change.values || change.refs) validateEdit(state.present, next, selected.id)
      apply(next)
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Chưa áp dụng được thay đổi.') }
  }

  function visibility(ids: string[], bundled: boolean) {
    const chosen = new Set(ids)
    const show = !bundled && state.present.objects.filter((item) => chosen.has(item.id)).every((item) => item.hidden)
    closeMeasureEditors()
    apply({ ...state.present, objects: state.present.objects.map((item) => chosen.has(item.id)
      ? { ...item, hidden: !show, hideRelated: !show && bundled } : item) })
  }

  function openPalette(group: string) {
    setToolFilter(group)
    setPaletteRevision((previous) => previous + 1)
    setPanel('tools')
    setSidebar('tools')
    requestAnimationFrame(() => editor.current?.querySelector<HTMLInputElement>('.v2-filters input')?.focus({ preventScroll: true }))
  }

  function begin(tool: Tool) {
    setDragFeedback('')
    setAreaMode(false)
    measurement.close()
    setPanel('')
    editor.current?.querySelector<SVGSVGElement>('#v2-canvas')?.focus({ preventScroll: true })
    setRecent((previous) => [tool.id, ...previous.filter((id) => id !== tool.id)].slice(0, 5))
    setError('')
    setPointer(null)
    const inputs = tool.inputs ?? []
    const matching = selection.slice(0, inputs.length).filter((id, i) => {
      const value = valueOf(results, id)
      return value && inputs[i].kinds.includes(value.kind)
    })
    if (document.mode === 'plane' && tool.id === 'degree' && matching.length === 3) {
      openAngleEditor({ refs: matching as [string, string, string] })
      return
    }
    setCurrentTool(session(tool, matching.length === Math.min(selection.length, inputs.length) ? matching : []))
  }

  function chooseCorner(index: number) {
    if (!polygonForAngle) return
    openAngleEditor({ polygon: polygonForAngle, index })
  }

  function openAngleEditor(pick: AnglePick, pending: Construction[] = [], preferList = matchMedia(measurementTouchQuery).matches) {
    setDragFeedback('')
    try {
      measurement.openAngle(pick, pending, preferList ? 'choose' : undefined)
      setCurrentTool(null)
      setError('')
      setPointer(null)
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Chưa mở được góc này.') }
  }

  function closeMeasureEditors() {
    setDragFeedback('')
    measurement.close()
    setCurrentTool(null)
    setPointer(null)
  }

  function finish(tool: Session, at: Vec = pointer ?? unset) {
    try {
      const created = placeTool(state.present, tool, at)
      apply(created.document)
      if (tool.tool.id === 'segment' || tool.tool.id === 'subsegment') setClosingEdge(created.id)
      const nextStart = chain && tool.tool.id === 'segment' ? tool.refs[1] : undefined
      setSelection([nextStart ?? created.id])
      setCurrentTool(nextStart ? session(tool.tool, [nextStart]) : tool.tool.id === 'point' ? session(tool.tool) : null)
      measurement.close()
      setPointer(null)
      return true
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Không dựng được hình.')
      return false
    }
  }

  function createBoundary() {
    if (!boundary) return
    try {
      const created = placeTool(state.present, session(toolsById.get('polygon')!, boundary.refs), unset)
      const name = boundary.label[0].toLocaleUpperCase('vi') + boundary.label.slice(1)
      apply(patchObject(created.document, created.id, { name }))
      setClosingEdge(undefined)
      closeMeasureEditors()
      select(created.id)
      editor.current?.querySelector<SVGSVGElement>('#v2-canvas')?.focus({ preventScroll: true })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Chưa tạo được hình từ đường bao.')
    }
  }

  function setNextRef(value: Session, input: BoardInput, fromList = false) {
    const { tool } = value
    const instruction = tool.inputs?.[value.refs.length] ?? tool.repeat
    if (!instruction) return
    const hit = input.id && valueOf(results, input.id)
    const pending = [...value.pending]
    let id: string
    if (input.id && hit && instruction.kinds.includes(hit.kind)) id = input.id
    else if (!fromList && instruction.kinds.includes('point') && !hit) {
      const coords = snapped(input.at)
      const existing = pending.find((candidate) => candidate.op === 'point' && distance(candidate.values as Vec, coords) < EPS)
      const point = existing ?? node('point', [], coords, nextPointName([...state.present.objects, ...pending]))
      if (!existing) pending.push(point)
      id = point.id
    } else {
      setError(`Cần chọn ${instruction.label.toLocaleLowerCase('vi')}.`)
      return
    }
    if ((tool.repeat || tool.id === 'degree' || tool.id === 'segment') && value.refs.includes(id)) { setError('Chọn một điểm khác.'); return }
    let values = value.values
    if (!fromList && ((tool.id === 'onLine' && hit && hit.kind === 'line') || (tool.id === 'onCircle' && hit && hit.kind === 'circle'))) {
      const seed = { ...node(tool.id, [id], values), id: '__temporary' }
      const staged = moveObject({ ...state.present, objects: [...state.present.objects, seed] }, seed.id, input.at)
      values = staged.objects.at(-1)!.values
    }
    const next = { ...value, refs: [...value.refs, id], pending, values }
    setError('')
    if (document.mode === 'plane' && tool.id === 'degree' && next.refs.length === 3) {
      setCurrentTool(next)
      openAngleEditor({ refs: next.refs as [string, string, string] }, pending)
    } else if (next.refs.length === (tool.inputs?.length ?? 0) && !tool.repeat && !tool.anchor && !tool.branches && !tool.fields?.length && !tool.text) {
      if (!finish(next, input.at)) setCurrentTool(next)
    } else setCurrentTool(next)
  }

  function snapped(at: Vec): Vec {
    if (document.mode !== 'plane' || !document.view.grid) return at
    const x = Math.round(at[0]), y = Math.round(at[1])
    return Math.hypot(x - at[0], y - at[1]) * document.view.zoom < 11 ? [x, y, 0] : at
  }

  function activate(input: BoardInput) {
    setDragFeedback('')
    if (document.mode === 'plane' && !input.append && !input.shift && (!currentTool || angleMode)) {
      const pick = pickForMark(document.objects.find((item) => item.id === input.id))
      if (pick) { openAngleEditor(pick); return }
      if (input.id && (!currentTool || currentTool.refs.length >= (currentTool.tool.inputs?.length ?? 0))) {
        const edge = pickForLength(document, results, input.id, input.at)
        if (edge) {
          try { measurement.openLength(edge); setCurrentTool(null); select('edge' in edge ? edge.edge : edge.polygon); setError('') }
          catch (failure) { setError(failure instanceof Error ? failure.message : 'Chưa mở được cạnh này.') }
          return
        }
      }
    }
    if (currentTool) {
      const { tool, refs } = currentTool
      if (refs.length < (tool.inputs?.length ?? 0) || tool.repeat) setNextRef(currentTool, input)
      else if (tool.id === 'point' && input.id && valueOf(results, input.id)?.kind === 'point') select(input.id)
      else if (tool.anchor) finish(currentTool, snapped(input.at))
      return
    }
    if (input.shift && selected && valueOf(results, selected.id)?.kind === 'point') {
      const segment = session(toolsById.get('segment')!, [selected.id])
      const existing = input.id && valueOf(results, input.id)?.kind === 'point' ? input.id : null
      const endpoint = existing ? undefined : node('point', [], snapped(input.at), nextPointName(document.objects))
      if (existing === selected.id) return
      const end = existing ?? endpoint!.id
      if (finish({ ...segment, refs: [selected.id, end], pending: endpoint ? [endpoint] : [] }, input.at)) setSelection([end])
      return
    }
    if (!input.append) measurement.close()
    if (input.id) select(input.id, input.append)
    else if (!input.append) setSelection([])
  }

  function startDrag(input: BoardInput) {
    if (currentTool || input.shift || input.append || !input.id) return false
    if (document.mode === 'plane' && pickForMark(document.objects.find((item) => item.id === input.id))) return false
    setDragFeedback('')
    measurement.close()
    select(input.id)
    if (!state.present.objects.some((object) => object.id === input.id)) return false
    const candidate = valueOf(results, input.id)
    drag.current = { source: state.present, result: state.present, id: input.id, anchor: input.at, point: candidate?.kind === 'point' ? candidate.at : undefined }
    return true
  }

  function duringDrag(input: BoardInput) {
    const current = drag.current
    if (!current) return
    const point = current.point
    const desired = document.mode === 'space' && point
      ? [input.at[0] + point[0] - current.anchor[0], input.at[1] + point[1] - current.anchor[1], input.at[2] + point[2] - current.anchor[2]] as Vec
      : input.at
    const moved = moveObject(current.source, current.id, snapped(desired), current.anchor)
    let blocked = ''
    if (moved === current.source && current.point) {
      const item = current.source.objects.find((entry) => entry.id === current.id)
      if (item?.refs.length) blocked = describePointConstraint(current.source, item)
    } else if (moved !== current.source && current.source.objects.some(isAngleEndpoint)) {
      try { validateEdit(current.source, moved, current.id) }
      catch (failure) { blocked = failure instanceof Error ? failure.message : 'Vị trí kéo không thỏa ràng buộc.' }
    }
    current.blocked = blocked
    setDragFeedback(blocked)
    if (blocked) return
    current.result = moved
    setTemp(moved)
  }

  function endDrag(cancel: boolean) {
    const current = drag.current
    drag.current = null
    setTemp(null)
    if (current && !cancel && current.result !== current.source) apply(current.result)
    setDragFeedback(cancel ? '' : current?.blocked ?? '')
  }

  function keyboard(event: KeyboardEvent<HTMLDivElement>) {
    const field = event.target instanceof Element && event.target.closest('input, textarea, select, button, [role="button"]')
    if (event.key === 'Shift') setShift(true)
    if (event.key === 'Escape') {
      closeMeasureEditors(); setAreaMode(false); setError(''); setPanel(''); setLibrary(false); setExporting(false); setViewSettings(false)
      return
    }
    if (field) return
    if ((event.ctrlKey || event.metaKey) && ['z', 'y'].includes(event.key.toLowerCase())) {
      event.preventDefault()
      const repeatSegment = currentTool?.tool.id === 'segment' && chain
      if (measurement.editor) closeMeasureEditors()
      const chaining = (shift || repeatSegment) && selected && valueOf(results, selected.id)?.kind === 'point'
      const next = (event.shiftKey && !chaining) || event.key.toLowerCase() === 'y' ? redo(state) : undo(state)
      setState(next)
      const saved = new Set(next.present.objects.map((item) => item.id))
      const kept = selection.filter((id) => saved.has(id))
      const lastSegment = state.present.objects.slice().reverse().find((item) => !saved.has(item.id) && item.op === 'segment' && item.refs[1] === selected?.id)
      const resume = chaining && lastSegment && saved.has(lastSegment.refs[0])
      setSelection(resume ? [lastSegment.refs[0]] : kept)
      if (repeatSegment) setCurrentTool(session(toolsById.get('segment')!, resume ? [lastSegment.refs[0]] : kept.slice(-1).filter((id) => valueOf(results, id)?.kind === 'point')))
    } else if (event.key === 'Delete' && selection.length) {
      event.preventDefault(); closeMeasureEditors(); apply(removeObjects(state.present, selection)); setSelection([])
    } else if (event.key === 'Enter' && currentTool && !angleMode && !currentTool.tool.anchor && currentTool.refs.length >= (currentTool.tool.inputs?.length ?? 0)) {
      event.preventDefault(); finish(currentTool)
    }
  }

  const preview = useMemo(() => {
    let ghost = currentTool
    if (!ghost && shift && selected && valueOf(results, selected.id)?.kind === 'point' && pointer) ghost = session(toolsById.get('segment')!, [selected.id])
    if (!ghost) return []
    const { tool } = ghost
    const required = tool.inputs?.length ?? 0
    const pending = [...ghost.pending]
    const refs = [...ghost.refs]
    if (pointer && refs.length < required && tool.inputs?.[refs.length].kinds.includes('point')) {
      const temporary = { id: '__cursor', op: 'point', refs: [], values: pointer, name: '' }
      pending.push(temporary); refs.push(temporary.id)
    }
    const object = previewObject({ ...ghost, refs }, pointer ?? unset)
    const canPreview = refs.length >= required && (!tool.anchor || pointer)
    const ghosts = canPreview ? [...pending, object] : pending
    const styled = ghosts.map((item) => ({ ...item, style: { color: '#08756a', dash: true, showLabel: false } }))
    const derived = resolveObjects([...document.objects, ...styled])
    return makeScene({ ...document, objects: styled }, derived, frame)
  }, [currentTool, shift, selected, pointer, document, results, frame])

  const required = currentTool?.tool.inputs?.length ?? 0
  const remaining = currentTool ? currentTool.tool.inputs?.[currentTool.refs.length] : undefined
  const ready = currentTool && currentTool.refs.length >= required
  const instruction = areaMode ? 'Kéo khung quanh các hình cần chọn. Giữ Ctrl hoặc ⌘ để chọn thêm.'
    : cornerTargets ? (currentTool?.tool.id === 'polygonAngle' ? 'Bấm đỉnh của hình để mở ô nhập góc.' : 'Bấm đỉnh hoặc chọn ba điểm theo thứ tự đầu tia – đỉnh – đầu tia.')
    : measurement.editor ? 'Nét đứt xem trước. Chạm đầu mút được đánh dấu để đổi điểm giữ nguyên.'
    : currentTool?.tool.id === 'point' ? 'Bấm hoặc chạm để đặt liên tiếp. Nhấn Esc hoặc bấm Chọn để dừng.'
    : angleMode && ready ? 'Chọn một góc để ghi số đo hoặc đặt ràng buộc.'
    : currentTool ? remaining ? `Chọn ${remaining.label.toLocaleLowerCase('vi')}.${chain && currentTool.tool.id === 'segment' ? ' Đầu mút vừa chốt sẽ bắt đầu đoạn kế tiếp.' : ''}`
    : currentTool.tool.repeat ? 'Chọn thêm điểm hoặc bấm Dựng hình để hoàn tất.'
      : currentTool.tool.anchor ? 'Rê chuột để xem trước, bấm bảng để đặt hình.' : 'Kiểm tra dữ kiện rồi bấm Dựng hình.'
    : document.mode === 'space' ? 'Kéo nền để xoay góc nhìn, kéo điểm để chỉnh hình.'
      : 'Bấm cạnh để chỉnh độ dài. Bấm gần đỉnh để chọn góc. Giữ Shift và bấm để nối đoạn.'

  return <div className="v2-studio" ref={editor} onKeyDownCapture={keyboard}>
    <a className="v2-skip-board" href="#v2-canvas" onClick={(event) => {
      event.preventDefault(); editor.current?.querySelector<SVGSVGElement>('#v2-canvas')?.focus()
    }}>Đến vùng vẽ</a>
    <div className="v2-topbar">
      <button type="button" aria-expanded={library} onClick={() => { setError(''); setLibrary(true) }}>Thư viện</button>
      <input aria-label="Tên bản vẽ" value={titleDraft ?? state.present.title} maxLength={120} onChange={(e) => setTitleDraft(e.target.value)}
        onBlur={(e) => rename(e.currentTarget)}
        onKeyDown={(e) => { if (e.key === 'Enter') { rename(e.currentTarget); e.currentTarget.blur() } }} />
      <span className="v2-mode">{document.mode === 'plane' ? 'Hình phẳng / Oxy' : 'Không gian / Oxyz'}</span>
      <span className="v2-status" role="status">{saveError || !connected ? saveStatus : savedDocument === state.present ? 'Đã lưu trên thiết bị' : 'Đang lưu…'}</span>
      <div className="v2-actions">
        <button type="button" disabled={!state.past.length} onClick={() => { closeMeasureEditors(); setState(undo(state)); setSelection([]) }}>Hoàn tác</button>
        <button type="button" disabled={!state.future.length} onClick={() => { closeMeasureEditors(); setState(redo(state)); setSelection([]) }}>Làm lại</button>
        <button type="button" className="v2-primary" aria-expanded={exporting} onClick={() => setExporting(!exporting)}>Xuất hình</button>
      </div>
    </div>
    {error && !library && <p role="alert" className="v2-error v2-message">{error}</p>}
    {library && <StudioDialog label="Mở và lưu bản vẽ" variant="library" onClose={() => { setLibrary(false); setError('') }}>
      <DocumentLibrary current={state.present} entries={entries} error={error} onCopyLegacy={() => importText(legacyDraft)} onOpen={replace} onCreate={(mode) => replace(newDocument(mode))}
      onClose={() => { setLibrary(false); setError('') }} onImport={(file) => { if (file.size > 6_000_000) setError('Tệp bản vẽ quá lớn.'); else void file.text().then(importText, () => setError('Không đọc được tệp.')) }}
      onExample={(example) => replace(exampleDocument(example))} onRemove={(id) => {
        if (!window.confirm('Xóa bản vẽ khỏi thiết bị này?')) return
        void deleteDocument(id).then(() => setEntries((old) => old.filter((entry) => entry.document.id !== id)), () => setError('Chưa xóa được bản vẽ.'))
      }} />
    </StudioDialog>}
    {exporting && <StudioDialog label="Tùy chọn xuất hình" variant="export" onClose={() => setExporting(false)}>
      <ExportDialog drawing={state.present} results={results} onClose={() => setExporting(false)} />
    </StudioDialog>}
    {viewSettings && <StudioDialog label="Cài đặt bảng vẽ" variant="settings" onClose={() => setViewSettings(false)}>
      <BoardSettings document={state.present} onChange={patch} onClose={() => setViewSettings(false)} />
    </StudioDialog>}
    <div className={`v2-workspace${propertiesExpanded ? '' : ' v2-workspace-wide'}`}>
      <div className="v2-sidebar">
        <div role="group" aria-label="Bảng bên trái" className="v2-sidebar-switch">
          <button type="button" aria-controls="v2-tools-pane" aria-pressed={sidebar === 'tools'} onClick={() => setSidebar('tools')}>
            <StudioIcon name="tools" />Công cụ
          </button>
          <button type="button" aria-controls="v2-objects-pane" aria-pressed={sidebar === 'objects'} onClick={() => setSidebar('objects')}>
            <StudioIcon name="objects" />Đối tượng
          </button>
        </div>
        <div className={`v2-panel v2-tools-pane${sidebar === 'tools' ? '' : ' v2-desktop-hidden'}${panel === 'tools' ? ' v2-panel-active' : ''}`} id="v2-tools-pane">
          <ToolPalette key={`${document.mode}-${paletteRevision}`} mode={document.mode} active={currentTool?.tool.id} recent={recent} group={toolFilter} onGroup={setToolFilter} onTool={begin} />
        </div>
        <div className={`v2-panel v2-objects-pane${sidebar === 'objects' ? '' : ' v2-desktop-hidden'}${panel === 'objects' ? ' v2-panel-active' : ''}`} id="v2-objects-pane">
          <ObjectList objects={document.objects} results={results} selected={selection} onSelect={(id, append) => { closeMeasureEditors(); select(id, append) }}
            onPick={currentTool ? (id) => setNextRef(currentTool, { id, at: unset, shift: false, append: false }, true) : undefined}
            onHide={(id) => visibility([id], false)} />
        </div>
      </div>
      <div className="v2-board-column">
        <DrawingCanvas document={document} primitives={primitives} preview={preview} selected={selection} instruction={instruction} frame={frame} onFrame={setFrame}
          selecting={!currentTool} areaMode={areaMode} pickInterior={!currentTool || Boolean((remaining ?? currentTool.tool.repeat)?.kinds.includes('polygon'))}
          onBoxSelect={(ids, append) => setSelection((previous) => append ? [...new Set([...previous, ...ids])] : ids)}
          angleCorners={cornerTargets?.kind === 'path' ? cornerTargets.points : []}
          hoverAngles={canHover ? hoverTargets : noAngles} onHoverAngle={(pick, preferList) => openAngleEditor(pick, [], preferList)}
          measureEditor={measurement.editor} measurePreview={measurement.preview} measureReading={measurement.reading} dragFeedback={dragFeedback}
          suggestion={boundary && !measurement.editor && (!currentTool || currentTool.tool.id === 'segment') ? <div className="v2-boundary-suggestion" aria-label="Gợi ý từ đường bao">
            <button type="button" className="v2-primary" onClick={createBoundary}>Tạo {boundary.label}</button>
            <button type="button" aria-label="Bỏ qua gợi ý tạo hình" onClick={() => setClosingEdge(undefined)}>Bỏ qua</button>
          </div> : null}
          toolbar={<>
            <BoardButton label="Chọn" icon="select" aria-pressed={!currentTool && !areaMode && !measurement.editor}
              onClick={() => { closeMeasureEditors(); setAreaMode(false); setError('') }} />
            <BoardButton label="Quét chọn" compact="Quét" icon="marquee" aria-pressed={areaMode}
              onClick={() => { setAreaMode(!areaMode); closeMeasureEditors(); setError('') }} />
            <BoardButton label="Điểm" icon="point" aria-pressed={currentTool?.tool.id === 'point'} onClick={() => begin(toolsById.get('point')!)} />
            <BoardButton label="Đoạn" icon="segment" aria-pressed={currentTool?.tool.id === 'segment'} onClick={() => begin(toolsById.get('segment')!)} />
            {document.mode === 'plane' && <BoardButton label="Tròn" icon="circleThrough" aria-pressed={currentTool?.tool.id === 'circleThrough'}
              onClick={() => begin(toolsById.get('circleThrough')!)} />}
            <BoardButton label="Đo" icon="ruler" onClick={() => openPalette('Đo và ký hiệu')} />
            <BoardButton label={document.mode === 'plane' ? 'Chọn góc' : 'Đo góc'} compact="Góc" icon="angle" aria-pressed={angleMode || currentTool?.tool.id === 'degree'}
              onClick={() => {
                if (angleMode || currentTool?.tool.id === 'degree') { closeMeasureEditors(); setError('') }
                else begin(toolsById.get('degree')!)
              }} />
          </>}
          toolOptions={currentTool?.tool.id === 'segment' && <label className="v2-check">
            <input type="checkbox" checked={chain} onChange={(e) => setChain(e.target.checked)} /> Nối liên tiếp
          </label>}
          empty={!currentTool && !document.objects.length && <div className="v2-start v2-start-empty">
            <button type="button" className="v2-primary" onClick={() => begin(toolsById.get('point')!)}>Đặt điểm đầu tiên</button>
            <button type="button" onClick={() => replace(exampleDocument(examples.find((example) => example.id === (document.mode === 'plane' ? 'pythagoras' : 'section'))!))}>Mở hình mẫu</button>
            <button type="button" onClick={() => replace(newDocument(document.mode === 'plane' ? 'space' : 'plane'))}>Vẽ {document.mode === 'plane' ? 'không gian' : 'hình phẳng'}</button>
          </div>}
          onAngleCorner={chooseCorner}
          orbitEnabled={!currentTool} onOrbitPreview={(view) => setTemp(view ? { ...state.present, view: { ...state.present.view, ...view } } : null)}
          onPointer={(event) => { setPointer(event.at); setShift(event.shift) }} onActivate={activate} onDragStart={startDrag} onDrag={duringDrag} onDragEnd={endDrag}
          onFit={() => patch({ view: fitView(state.present, results) })} onView={(change) => patch({ view: { ...state.present.view, ...change } })}
          onViewSettings={() => { setPanel(''); setViewSettings(true) }} propertiesExpanded={propertiesExpanded}
          onPropertiesToggle={() => setPropertiesExpanded((expanded) => !expanded)} />
        {currentTool && <div className="v2-current-tool">
          <div className="v2-library-header"><strong>{currentTool.tool.label}</strong><button type="button" onClick={() => { closeMeasureEditors(); setError('') }}>Hủy công cụ</button></div>
          {!angleMode && <ToolInputs tool={currentTool.tool} values={currentTool.values} text={currentTool.text}
            onValues={(values) => setCurrentTool((s) => s && { ...s, values })} onText={(text) => setCurrentTool((s) => s && { ...s, text })} />}
          <div className="v2-picked">
            {currentTool.refs.map((id, i) => <button type="button" key={`${id}-${i}`} title="Bỏ lựa chọn này và các lựa chọn sau"
              onClick={() => setCurrentTool({ ...currentTool, refs: currentTool.refs.slice(0, i), pending: currentTool.pending.filter((p) => currentTool.refs.slice(0, i).includes(p.id)) })}>
              {document.objects.find((item) => item.id === id)?.name || currentTool.pending.find((item) => item.id === id)?.name || `Đối tượng ${i + 1}`}
            </button>)}
          </div>
          {ready && !angleMode && !currentTool.tool.anchor && <button type="button" className="v2-primary" onClick={() => finish(currentTool)}>Dựng hình</button>}
        </div>}
        {!currentTool && selection.length > 0 && <div className="v2-start">
          <button type="button" onClick={() => { closeMeasureEditors(); apply(removeObjects(state.present, selection)); setSelection([]) }}>Xóa đã chọn</button>
          {selection.length === 1 && <>
            <button type="button" onClick={() => begin(toolsById.get('attachedNote')!)}>Gắn ghi chú</button>
            <button type="button" onClick={() => begin(toolsById.get('measurelength')!)}>Đo độ dài</button>
          </>}
        </div>}
        {!currentTool && selection.length === 1 && selected && <SubsegmentPicker selected={selected.id} objects={document.objects} results={results} onChoose={(a, b) => {
          const existing = document.objects.find((object) => !object.hidden &&
            ((object.op === 'segment' && object.refs.includes(a) && object.refs.includes(b))
             || (object.op === 'subsegment' && object.refs[0] === selected.id && object.refs.slice(1).includes(a) && object.refs.slice(1).includes(b))))
          if (existing) select(existing.id)
          else finish(session(toolsById.get('subsegment')!, [selected.id, a, b]))
        }} />}
      </div>
      <div className={`v2-panel v2-properties-pane${propertiesExpanded ? '' : ' v2-desktop-hidden'}${panel === 'properties' ? ' v2-panel-active' : ''}`} id="v2-properties-pane">
        <PropertiesPanel document={document} selected={selected} selectionCount={selection.length} results={results}
          onPatch={patchSelected} onParts={() => { if (selected) apply(addParts(state.present, selected.id)) }}
          onVisible={(bundled) => visibility(selection, bundled)}
          onGroupStyle={(style) => apply({ ...state.present, objects: state.present.objects.map((item) => selection.includes(item.id)
            ? { ...item, style: { ...item.style, ...style } } : item) })} />
      </div>
    </div>
    <nav className="v2-panel-dock" aria-label="Bảng thao tác">
      {([['tools', 'Công cụ', 'tools'], ['objects', 'Đối tượng', 'objects'], ['properties', 'Thuộc tính', 'sidebar']] as const).map(([id, label, icon]) =>
        <button type="button" key={id} aria-expanded={panel === id} aria-controls={`v2-${id}-pane`}
          onClick={() => setPanel(panel === id ? '' : id)}><StudioIcon name={icon} />{label}{id === 'objects' && document.objects.length > 0 ? ` · ${document.objects.length}` : ''}</button>)}
    </nav>
    {saveError && <button type="button" onClick={() => downloadFile(new Blob([JSON.stringify(state.present, null, 2)], { type: 'application/json' }), 'ban-ve-v2.json')}>Tải JSON dự phòng</button>}
  </div>
}
