import { memo, useRef, useState } from 'react'
import type { DocumentV2, Mode } from './model.ts'
import type { LibraryEntry } from './documents.ts'
import { examples, type Example } from './examples.ts'
import { fitView, height, makeScene, pathData, width } from './scene.ts'
import { resolveObjects } from './tools/index.ts'
import { searchText } from './searchText.ts'

const grades = examples.slice().sort((a, b) => a.grade - b.grade)
const date = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short' })

const DrawingThumbnail = memo(function DrawingThumbnail({ drawing }: { drawing: DocumentV2 }) {
  const results = resolveObjects(drawing.objects)
  const fitted = { ...drawing, view: fitView(drawing, results) }
  const scene = makeScene(fitted, results).filter((item) => item.kind !== 'text').slice(0, 250)
  return <svg className="v2-thumbnail" viewBox={`0 0 ${width} ${height}`} aria-hidden="true" style={{ background: drawing.view.background }}>
    {scene.map((item, index) => item.kind === 'path' ? <path key={index} d={pathData(item.points, item.closed)}
      stroke={item.outline === false ? 'none' : item.style.color ?? '#304757'} strokeWidth={6} fill={item.style.fill ?? 'none'} strokeDasharray={item.style.dash ? '16 12' : undefined} />
      : <circle key={index} cx={item.at[0]} cy={item.at[1]} r={12} fill={item.style.color ?? '#304757'} />)}
  </svg>
})

export function DocumentLibrary({ current, entries, error, onOpen, onCreate, onImport, onExample, onRemove, onClose, onCopyLegacy }: {
  current: DocumentV2; entries: LibraryEntry[]; error: string; onOpen: (document: DocumentV2) => void; onCreate: (mode: Mode) => void
  onImport: (file: File) => void; onExample: (example: Example) => void; onRemove: (id: string) => void; onClose: () => void
  onCopyLegacy: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [grade, setGrade] = useState(0)
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(12)
  const found = entries.filter(({ document }) => searchText(document.title).includes(searchText(query).trim()))
  return <section className="v2-library" aria-label="Thư viện bản vẽ">
    <div className="v2-library-header"><h2>Thư viện bản vẽ</h2><button type="button" onClick={onClose}>Đóng thư viện</button></div>
    <div className="v2-library-buttons">
      <button type="button" onClick={() => onCreate('plane')}>Bản vẽ hình phẳng</button>
      <button type="button" onClick={() => onCreate('space')}>Bản vẽ không gian</button>
      <button type="button" onClick={() => input.current?.click()}>Nhập JSON</button>
      <button type="button" onClick={onCopyLegacy}>Sao chép bản nháp Tự vẽ</button>
      <input ref={input} type="file" accept=".json,application/json" hidden onChange={(e) => {
        const file = e.target.files?.[0]; e.target.value = ''; if (file) onImport(file)
      }} />
    </div>
    {error && <p role="alert" className="v2-error">{error}</p>}
    <h3>Bản vẽ đã lưu</h3>
    <input type="search" aria-label="Tìm bản vẽ đã lưu" placeholder="Tìm theo tên bản vẽ…" value={query}
      onChange={(e) => { setQuery(e.target.value); setLimit(12) }} />
    {found.length ? <ul className="v2-saved-drawings">
      {found.slice(0, limit).map(({ document, touched }) => <li key={document.id}>
        <button className="v2-saved-drawing" type="button" aria-label={document.title} aria-current={current.id === document.id ? 'true' : undefined}
          onClick={() => onOpen(document)}>
          <DrawingThumbnail drawing={document} />
          <span><strong>{document.title}</strong><small>{document.mode === 'space' ? 'Không gian' : 'Hình phẳng'} · {date.format(touched)}</small></span>
        </button>
        {current.id !== document.id && <button type="button" aria-label={`Xóa bản vẽ ${document.title}`} onClick={() => onRemove(document.id)}>Xóa</button>}
      </li>)}
    </ul> : <p>{query ? 'Không tìm thấy bản vẽ theo tên này.' : 'Bản vẽ sẽ xuất hiện ở đây sau khi lưu.'}</p>}
    {found.length > limit && <button type="button" onClick={() => setLimit(limit + 12)}>Xem thêm bản vẽ</button>}
    <div className="v2-library-header"><h3>Hình mẫu theo lớp</h3>
      <select aria-label="Lớp của hình mẫu" value={grade} onChange={(e) => setGrade(Number(e.target.value))}>
        <option value={0}>Tất cả các lớp</option>{Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>Lớp {i + 1}</option>)}
      </select>
    </div>
    <div className="v2-examples">{grades.filter((example) => !grade || example.grade === grade).map((example) => <button key={example.id}
      type="button" onClick={() => onExample(example)}><small>Lớp {example.grade}</small>{example.title}</button>)}</div>
  </section>
}
