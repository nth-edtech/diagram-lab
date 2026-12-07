import { useCallback, useMemo, useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from 'react'
import type JXG from 'jsxgraph'
import { DiagramBoard } from './DiagramBoard'
import { compileGraph, expressionLimit } from './graphFunction'
import { graphIntersections } from './graphIntersections'
import type { Bounds } from './triangleDrawing'

export type PlottedGraph = ReturnType<typeof compileGraph> & { slot: number }
const bounds: Bounds = [-8, 6, 8, -6]
const ink = '#514b67'
const lineColors = ['#5d42af', '#08756a', '#aa451c', '#1d60a8', '#ad3368', '#516a19', '#8a5920', '#006f99']
const coordinateFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 5 })
const formatCoordinate = (value: number) => coordinateFormat.format(Math.abs(value) < 0.000005 ? 0 : value)

function lineColor(slot: number) {
  return lineColors[slot] ?? `hsl(${(slot * 137.508) % 360} 68% 37%)`
}

export function GraphDemo({ graphs, setGraphs }: { graphs: PlottedGraph[]; setGraphs: Dispatch<SetStateAction<PlottedGraph[]>> }) {
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState<{ slot: number; expression: string } | null>(null)
  const [error, setError] = useState('')
  const [view, setView] = useState(bounds)
  const [pair, setPair] = useState<[number?, number?]>([])
  const selectedSecond = graphs.find((graph) => graph.slot === pair[1])
  const first = graphs.find((graph) => graph.slot === pair[0]) ?? graphs.find((graph) => graph !== selectedSecond)
  const second = selectedSecond ?? graphs.find((graph) => graph !== first)
  const intersections = useMemo(() => first && second ? graphIntersections(first.evaluate, second.evaluate, view) : null,
    [first, second, view])
  const field = useRef<HTMLInputElement>(null)
  const setup = useCallback((board: JXG.Board) => {
    const style = {
      fixed: true, highlight: false, strokeColor: ink, strokeWidth: 1.6,
      ticks: { ticksDistance: 1, minorTicks: 0, insertTicks: false, majorHeight: 6, drawLabels: true },
    }
    const xAxis = board.create('axis', [[0, 0], [1, 0]], style)
    const yAxis = board.create('axis', [[0, 0], [0, 1]], style)
    const grid = { majorStep: 1, major: { strokeColor: '#e5dfef', strokeWidth: 1 }, minor: { visible: false } }
    board.create('grid', [xAxis, yAxis], grid)
    const text = { display: 'internal' as const, fixed: true, highlight: false, strokeColor: ink, fontSize: 15 }
    board.create('text', [() => board.getBoundingBox()[2] - 20 / board.unitX, 14 / board.unitY, 'x'], text)
    board.create('text', [14 / board.unitX, () => board.getBoundingBox()[1] - 20 / board.unitY, 'y'], text)
    board.create('text', [-14 / board.unitX, -14 / board.unitY, 'O'], text)
    for (const graph of graphs) {
      board.create('functiongraph', [graph.evaluate], {
        name: `y = ${graph.expression}`, fixed: true, highlight: false, strokeColor: lineColor(graph.slot), strokeWidth: 2.8,
      })
    }
    intersections?.points.forEach((point, index) => board.create('point', point, {
      name: `G${index + 1}`, fixed: true, highlight: false, showInfobox: false, tabindex: -1,
      size: 4, fillColor: '#242638', strokeColor: '#fff', strokeWidth: 1.5,
      label: { offset: [8, 12], strokeColor: ink, fontSize: 13 },
    }))
    const readView = () => {
      const next = board.getBoundingBox() as Bounds
      if (next.every(Number.isFinite) && next[0] < next[2] && next[3] < next[1]) {
        setView((current) => current.every((value, i) => Math.abs(value - next[i]) < 1e-8) ? current : next)
      }
    }
    readView()
    board.on('boundingbox', readView)
  }, [graphs, intersections])

  function draw(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    try {
      const graph = compileGraph(editing?.expression ?? draft)
      setGraphs((current) => {
        if (editing) return current.map((plotted) => plotted.slot === editing.slot ? { ...graph, slot: plotted.slot } : plotted)
        const used = new Set(current.map(({ slot }) => slot))
        let slot = 0
        while (used.has(slot)) slot++
        return [...current, { ...graph, slot }]
      })
      if (editing) setEditing(null)
      else setDraft('')
      setError('')
      field.current?.focus({ preventScroll: true })
    } catch (issue) {
      setError(issue instanceof Error ? issue.message : 'Công thức không hợp lệ.')
    }
  }

  function cancelEdit() {
    setEditing(null)
    setError('')
    field.current?.focus({ preventScroll: true })
  }

  return (
    <div className="workspace graph-workspace">
      <aside className="controls graph-controls" aria-label="Các hàm số">
        <form className="graph-form" onSubmit={draw} aria-label="Nhập hàm số" onKeyDown={(event) => {
          if (event.key === 'Escape' && editing) {
            event.preventDefault()
            cancelEdit()
          }
        }}>
          <label htmlFor="graph-expression">Hàm số y = f(x)</label>
          <input ref={field} id="graph-expression" spellCheck={false} autoComplete="off" autoCapitalize="off"
            maxLength={expressionLimit} value={editing?.expression ?? draft} aria-invalid={Boolean(error)}
            aria-describedby={error ? 'graph-help graph-error' : 'graph-help'}
            onChange={(event) => {
              if (editing) setEditing({ ...editing, expression: event.target.value })
              else setDraft(event.target.value)
              setError('')
            }} />
          <p id="graph-help">Dùng <code>^</code> cho lũy thừa. Ví dụ <code>2x + 1</code>, <code>1/x</code>, <code>sqrt(x)</code> hoặc <code>sin(x)</code> theo radian.</p>
          {error && <p id="graph-error" className="editor-error" role="alert">{error}</p>}
          <div className="graph-actions">
            <button className="editor-button" type="submit">{editing ? 'Lưu hàm' : 'Thêm hàm'}</button>
            {editing && <button className="editor-button" type="button" onClick={cancelEdit}>Hủy</button>}
          </div>
        </form>
        {graphs.length ? <ul className="graph-list" aria-label="Hàm đang vẽ" aria-live="polite">
          {graphs.map((graph) => (
            <li key={graph.slot} aria-current={editing?.slot === graph.slot || undefined}>
              <i className="swatch" style={{ borderColor: lineColor(graph.slot) }} aria-hidden="true" />
              <code>y = {graph.expression}</code>
              <button className="editor-button" type="button" aria-label={`Sửa y = ${graph.expression}`}
                disabled={editing?.slot === graph.slot} onClick={() => {
                  setEditing({ slot: graph.slot, expression: graph.expression })
                  setError('')
                  field.current?.focus()
                }}>Sửa</button>
              <button className="delete-selection" type="button" aria-label={`Xóa y = ${graph.expression}`} onClick={() => {
                setGraphs((current) => current.filter(({ slot }) => slot !== graph.slot))
                setPair(([a, b]) => [a === graph.slot ? undefined : a, b === graph.slot ? undefined : b])
                if (editing?.slot === graph.slot) cancelEdit()
                else field.current?.focus({ preventScroll: true })
              }}>Xóa</button>
            </li>
          ))}
        </ul> : <p className="graph-empty" role="status">Chưa có hàm nào.</p>}
        {first && second && intersections && <fieldset className="graph-intersections">
          <legend>Giao điểm</legend>
          <label>Hàm thứ nhất
            <select value={first.slot} style={{ borderLeftColor: lineColor(first.slot) }}
              onChange={(event) => setPair([Number(event.target.value), second.slot])}>
              {graphs.filter((graph) => graph !== second).map((graph) => (
                <option key={graph.slot} value={graph.slot}>y = {graph.expression}</option>
              ))}
            </select>
          </label>
          <label>Hàm thứ hai
            <select value={second.slot} style={{ borderLeftColor: lineColor(second.slot) }}
              onChange={(event) => setPair([first.slot, Number(event.target.value)])}>
              {graphs.filter((graph) => graph !== first).map((graph) => (
                <option key={graph.slot} value={graph.slot}>y = {graph.expression}</option>
              ))}
            </select>
          </label>
          <div aria-live="polite">
            {intersections.points.length > 0 && <ol className="graph-crossings">
              {intersections.points.map(([x, y], index) => (
                <li key={x}><strong>G{index + 1}</strong> ({formatCoordinate(x)}; {formatCoordinate(y)})</li>
              ))}
            </ol>}
            {intersections.overlap
              ? <p>Hai đồ thị có phần trùng nhau trong khung nhìn.</p>
              : !intersections.points.length && <p>Không tìm thấy giao điểm trong khung nhìn.</p>}
          </div>
        </fieldset>}
      </aside>
      <figure className="diagram-card graph-card">
        <DiagramBoard label="Hệ trục Oxy" setup={setup} bounds={bounds} />
      </figure>
    </div>
  )
}
