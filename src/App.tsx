import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { ChemistryEditor } from './ChemistryEditor'
import { GraphDemo, type PlottedGraph } from './GraphDemo'
import { compileGraph } from './graphFunction'
import { InclineDemo } from './InclineDemo'
import { MASS } from './physics'
import { emptyMolecule, type MoleculeState } from './molecule'
import { TriangleDemo } from './TriangleDemo'
import { TriangleEditor, type EditorState } from './TriangleEditor'
import { emptyDrawing, readDrawing } from './triangleDrawing'

const drawingDraftKey = 'diagram-lab:drawing-draft'
const studioViewKey = 'diagram-lab:studio-active'
const GeometryStudio = lazy(() => import('./v2/GeometryStudio'))

function loadDrawingDraft(): EditorState {
  try {
    const draft = localStorage.getItem(drawingDraftKey)
    if (draft) {
      const { drawing, dirty } = JSON.parse(draft)
      return { drawing: readDrawing(JSON.stringify(drawing)), dirty: dirty === true }
    }
  } catch {
    // Vẫn mở được bảng vẽ nếu trình duyệt chặn lưu trữ hoặc bản nháp bị lỗi.
  }
  return { drawing: emptyDrawing, dirty: false }
}

const views = {
  editor: {
    label: 'Tự vẽ',
    title: 'Dựng hình',
    description: 'Chọn công cụ trên vùng vẽ. Các hình đã dựng có thể lưu và mở lại để chỉnh sửa.',
  },
  studio: {
    label: 'Dựng hình V2',
    title: 'Dựng hình V2',
    description: 'Dựng, đo và khảo sát hình phẳng, Oxy và không gian Oxyz.',
  },
  triangle: {
    label: 'Hình học',
    title: 'Đường cao tam giác',
    description: 'Di chuyển đỉnh A và quan sát chân đường cao H trên đường thẳng BC.',
  },
  graph: {
    label: 'Đồ thị',
    title: 'Đồ thị hàm số',
    description: 'Nhập công thức theo biến x để vẽ các hàm trên cùng hệ trục Oxy.',
  },
  incline: {
    label: 'Vật lý',
    title: 'Mặt phẳng nghiêng',
    description: `Thay đổi độ dốc để quan sát lực tác dụng lên vật ${MASS} kg trên mặt phẳng không ma sát.`,
  },
  chemistry: {
    label: 'Hóa học',
    title: 'Cấu trúc phân tử',
    description: 'Nhập công thức hoặc tự đặt nguyên tử và nối liên kết để vẽ cấu trúc phân tử 2D.',
  },
}

export function App() {
  const [activeView, setActiveView] = useState<keyof typeof views>(() => {
    try { return localStorage.getItem(studioViewKey) === 'true' ? 'studio' : 'editor' }
    catch { return 'editor' }
  })
  const [editor, setEditor] = useState(loadDrawingDraft)
  const [savedDraft, setSavedDraft] = useState<EditorState | null>(editor)
  const persistedDraft = useRef(editor)
  const [graphs, setGraphs] = useState<PlottedGraph[]>(() => [{ ...compileGraph('x^2 - 2x + 1'), slot: 0 }])
  const [molecule, setMolecule] = useState<MoleculeState>({ drawing: emptyMolecule, dirty: false })
  const { title, description } = views[activeView]

  useEffect(() => {
    if (persistedDraft.current === editor) return

    function saveDraft() {
      if (persistedDraft.current === editor) return
      const { drawing, dirty } = editor
      try {
        if (drawing.vertices.length || drawing.geometry?.points.some(Boolean)) {
          localStorage.setItem(drawingDraftKey, JSON.stringify({ drawing, dirty }))
        } else localStorage.removeItem(drawingDraftKey)
        persistedDraft.current = editor
        setSavedDraft(editor)
      } catch {
        setSavedDraft(null)
      }
    }

    const timer = window.setTimeout(saveDraft, 300)
    window.addEventListener('pagehide', saveDraft)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('pagehide', saveDraft)
    }
  }, [editor])

  const studio = activeView === 'studio'
  const navigation = <nav className="demo-picker" aria-label="Chọn chế độ">{Object.entries(views).map(([key, view]) => (
    <button key={key} type="button" aria-pressed={activeView === key} onClick={() => {
      setActiveView(key as keyof typeof views)
      try { localStorage.setItem(studioViewKey, String(key === 'studio')) } catch { /* Có thể mở tab kể cả khi bị chặn lưu trữ. */ }
    }}>{view.label}</button>
  ))}</nav>

  return (
    <>
      <header className={`masthead${studio ? ' masthead-studio' : ''}`}>
        <div className="page-width masthead-content">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">△</span>
            Diagram Lab
          </div>
          {studio && navigation}
        </div>
      </header>
      <main className={studio ? 'studio-page' : 'page-width'}>
        {!studio && navigation}
        {studio ? <h1 className="studio-visually-hidden">{title}</h1> : <div className="intro">
          <h1>{title}</h1>
          <p>{description}</p>
        </div>}
        {activeView === 'editor'
          ? <TriangleEditor state={editor} onChange={setEditor} draftSaved={savedDraft === editor} />
          : activeView === 'studio' ? <Suspense fallback={<p role="status">Đang mở bảng dựng hình…</p>}>
            <GeometryStudio legacyDraft={JSON.stringify(editor.drawing)} />
          </Suspense>
            : activeView === 'triangle' ? <TriangleDemo />
            : activeView === 'graph' ? <GraphDemo graphs={graphs} setGraphs={setGraphs} />
              : activeView === 'chemistry' ? <ChemistryEditor state={molecule} onChange={setMolecule} /> : <InclineDemo />}
      </main>
    </>
  )
}
