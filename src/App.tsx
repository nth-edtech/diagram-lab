import { useState } from 'react'
import { ChemistryEditor } from './ChemistryEditor'
import { GraphDemo, type PlottedGraph } from './GraphDemo'
import { compileGraph } from './graphFunction'
import { InclineDemo } from './InclineDemo'
import { MASS } from './physics'
import { emptyMolecule, type MoleculeState } from './molecule'
import { TriangleDemo } from './TriangleDemo'
import { TriangleEditor, type EditorState } from './TriangleEditor'
import { emptyDrawing } from './triangleDrawing'

const views = {
  editor: {
    label: 'Tự vẽ',
    title: 'Dựng hình',
    description: 'Chọn công cụ trên vùng vẽ. Các hình đã dựng có thể lưu và mở lại để chỉnh sửa.',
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
  const [activeView, setActiveView] = useState<keyof typeof views>('editor')
  const [editor, setEditor] = useState<EditorState>({ drawing: emptyDrawing, dirty: false })
  const [graphs, setGraphs] = useState<PlottedGraph[]>(() => [{ ...compileGraph('x^2 - 2x + 1'), slot: 0 }])
  const [molecule, setMolecule] = useState<MoleculeState>({ drawing: emptyMolecule, dirty: false })
  const { title, description } = views[activeView]

  return (
    <>
      <header className="masthead">
        <div className="page-width masthead-content">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">△</span>
            Diagram Lab
          </div>
        </div>
      </header>
      <main className="page-width">
        <nav className="demo-picker" aria-label="Chọn chế độ">
          {Object.entries(views).map(([key, view]) => (
            <button
              key={key}
              type="button"
              aria-pressed={activeView === key}
              onClick={() => setActiveView(key as keyof typeof views)}
            >
              {view.label}
            </button>
          ))}
        </nav>
        <div className="intro">
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        {activeView === 'editor'
          ? <TriangleEditor state={editor} onChange={setEditor} />
          : activeView === 'triangle' ? <TriangleDemo />
            : activeView === 'graph' ? <GraphDemo graphs={graphs} setGraphs={setGraphs} />
              : activeView === 'chemistry' ? <ChemistryEditor state={molecule} onChange={setMolecule} /> : <InclineDemo />}
      </main>
    </>
  )
}
