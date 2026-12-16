import { useMemo, useState } from 'react'
import { tools, toolsById } from './tools/index.ts'
import { searchText } from './searchText.ts'
import { StudioIcon, type StudioIconName } from './StudioIcon.tsx'
import type { Tool } from './tools/types.ts'
import type { Mode } from './model.ts'

const groupIcons: Record<string, StudioIconName> = {
  'Hình mẫu': 'triangle', 'Điểm và đường': 'segment', 'Dựng hình': 'perpendicular', 'Đường tròn và cung': 'circle',
  'Đo và ký hiệu': 'angle', 'Dụng cụ đo': 'ruler', 'Tọa độ và conic': 'axes', 'Phép biến hình': 'transform',
  'Hình khối và khai triển': 'solid', 'Không gian và Oxyz': 'solid',
}
const groups = Object.keys(groupIcons)

const circleSections = [
  { label: 'Tạo đường tròn', ids: ['circleThrough', 'radius', 'circleDiameter', 'circumcircle', 'compass'] },
  { label: 'Cung và hình quạt', ids: ['arc', 'semicircle', 'sector'] },
  { label: 'Trên đường tròn', ids: ['onCircle', 'chord', 'tangent'] },
]
const order = new Map([
  'point', 'segment', 'line', 'ray', 'vector', 'midpoint', 'intersection', 'onLine',
  'parallel', 'perpendicular', 'altitude', 'median', 'perpBisector', 'bisector', 'bisectorRays',
  ...circleSections.flatMap(({ ids }) => ids),
  'measurelength', 'degree', 'polygonAngle', 'measurearea', 'measurevolume', 'rightMark', 'equalAngles', 'equalLength',
].map((id, index) => [id, index]))

const toolIcons: Record<string, StudioIconName> = {
  point: 'point', segment: 'segment', line: 'line', ray: 'ray', vector: 'vector', subsegment: 'segment', extension: 'line',
  fixedSegment: 'ruler', midpoint: 'midpoint', midpointPair: 'midpoint', intersection: 'intersection', onLine: 'slideLine',
  path: 'polyline', smooth: 'curve', triangle: 'triangle', rightTriangle: 'rightTriangle', rightIsosceles: 'rightTriangle',
  square: 'square', rectangle: 'rectangle', polygon: 'polygon', regular: 'polygon', circlePreset: 'circle',
  parallel: 'parallel', perpendicular: 'perpendicular', projection: 'perpendicular', altitude: 'altitude', median: 'median',
  perpBisector: 'perpendicular', bisector: 'bisector', outerBisector: 'bisector', bisectorRays: 'bisector',
  circleThrough: 'circleThrough', radius: 'radius', circleDiameter: 'diameter', circumcircle: 'threePoints', compass: 'compass',
  semicircle: 'semicircle', arc: 'arc', sector: 'sector', onCircle: 'slideCircle', chord: 'chord', tangent: 'tangent',
  measurelength: 'ruler', pointDistance: 'ruler', rightMark: 'perpendicular', parallelMark: 'parallel',
  setLength: 'ruler', setAngle: 'angle', note: 'note', attachedNote: 'note', setSquare: 'rightTriangle', protractor: 'semicircle',
}

export function ToolPalette({ mode, active, recent, group, onGroup, onTool }: {
  mode: Mode; active?: string; recent: string[]; group: string; onGroup: (group: string) => void; onTool: (tool: Tool) => void
}) {
  const [query, setQuery] = useState('')
  const [grade, setGrade] = useState(0)
  const [opened, setOpened] = useState<string[]>([])
  const terms = searchText(query).trim()
  const found = useMemo(() => tools.filter((tool) => !tool.hidden && (tool.mode === 'both' || tool.mode === mode)
    && (!grade || (grade >= tool.grades[0] && grade <= tool.grades[1])) && (!group || tool.group === group)
    && terms.split(/\s+/).every((word) => searchText(`${tool.label} ${tool.group}`).includes(word)))
    .sort((a, b) => (order.get(a.id) ?? order.size) - (order.get(b.id) ?? order.size)), [mode, grade, group, terms])
  const filtered = Boolean(terms || grade || group)
  const lately = filtered ? [] : recent.map((id) => toolsById.get(id)).filter((tool): tool is Tool => Boolean(tool && found.includes(tool)))

  function button(tool: Tool, recent = false) {
    return <button className="v2-tool" key={tool.id} type="button" aria-pressed={active === tool.id}
      aria-label={recent ? `Dùng lại ${tool.label}` : undefined} onClick={() => { setQuery(''); onTool(tool) }}>
      <StudioIcon name={toolIcons[tool.id] ?? groupIcons[tool.group]} /><span>{tool.label}</span>
    </button>
  }

  return <section className="v2-side v2-tools" aria-label="Công cụ">
    <h2>Công cụ</h2>
    <div className="v2-filters">
      <div className="v2-tool-search"><StudioIcon name="search" />
        <input type="search" aria-label="Tìm công cụ" placeholder="Tìm công cụ…" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <div className="v2-filters-row">
        <select aria-label="Lọc theo lớp" value={grade} onChange={(e) => setGrade(Number(e.target.value))}>
          <option value={0}>Mọi lớp</option>
          {Array.from({ length: 12 }, (_, i) => <option key={i + 1} value={i + 1}>Lớp {i + 1}</option>)}
        </select>
        <select aria-label="Lọc nhóm công cụ" value={group} onChange={(e) => onGroup(e.target.value)}>
          <option value="">Tất cả công cụ</option>
          {groups.map((category) => <option key={category}>{category}</option>)}
        </select>
      </div>
    </div>
    <div className="v2-catalog" aria-label="Danh mục công cụ">
      {lately.length > 0 && <section className="v2-recent"><h3>Dùng gần đây</h3>{lately.map((tool) => button(tool, true))}</section>}
      {groups.map((category) => {
        const entries = found.filter((tool) => tool.group === category)
        const expanded = filtered || opened.includes(category)
        return entries.length > 0 && <section key={category}>
          {filtered ? <h3>{category}</h3> : <button type="button" className="v2-tool-group" aria-expanded={expanded}
            aria-label={`Nhóm ${category}`} onClick={() => setOpened((previous) => expanded ? previous.filter((value) => value !== category) : [...previous, category])}>
            <StudioIcon name={groupIcons[category]} /><span>{category}</span><StudioIcon name="chevron" />
          </button>}
          {expanded && (category === 'Đường tròn và cung' && !terms ? <>
            {circleSections.map(({ label, ids }) => {
              const matches = entries.filter((tool) => ids.includes(tool.id))
              return matches.length > 0 && <div className="v2-tool-subgroup" key={label}>
                <h4>{label}</h4>{matches.map((tool) => button(tool))}
              </div>
            })}
            {entries.filter((tool) => !circleSections.some(({ ids }) => ids.includes(tool.id))).map((tool) => button(tool))}
          </> : entries.map((tool) => button(tool)))}
        </section>
      })}
      {!found.length && <p>Không tìm thấy công cụ trong bộ lọc đang chọn.</p>}
    </div>
  </section>
}
