import { useCallback, useRef, useState } from 'react'
import JXG from 'jsxgraph'
import { DiagramBoard } from './DiagramBoard'
import { formatNumber, RangeControl } from './RangeControl'

const bounds: [number, number, number, number] = [-5.4, 4, 5.4, -3.4]
const baseY = -1.8
const halfBase = 3.5
const maxX = 4.4
const minHeight = 0.6
const maxHeight = 5
const initial = { x: -1.1, height: 4.4 }
const violet = '#5d42af'
const teal = '#08756a'
const ink = '#253047'

export function TriangleDemo() {
  const [position, setPosition] = useState(initial)
  const apex = useRef<JXG.Point | null>(null)

  const setup = useCallback((board: JXG.Board) => {
    const fixedPointStyle = {
      fixed: true, highlight: false, size: 3, strokeColor: ink, fillColor: ink, tabindex: null,
    }
    const vertex = board.create('point', [initial.x, baseY + initial.height], {
      name: 'A', size: 6, strokeWidth: 2, strokeColor: violet, fillColor: '#fff',
      highlightStrokeColor: violet, highlightFillColor: '#e8e0ff',
      label: { offset: [-4, 17], fontSize: 17, strokeColor: violet },
    })
    apex.current = vertex
    const left = board.create('point', [-halfBase, baseY], {
      ...fixedPointStyle, name: 'B', label: { offset: [-17, -16], fontSize: 16, strokeColor: ink },
    })
    const right = board.create('point', [halfBase, baseY], {
      ...fixedPointStyle, name: 'C', label: { offset: [9, -16], fontSize: 16, strokeColor: ink },
    })
    const base = board.create('line', [left, right], { visible: false })
    board.create('segment', [[-4.9, baseY], [4.9, baseY]], {
      strokeColor: '#77718a', strokeWidth: 1.2, dash: 2, fixed: true, highlight: false, layer: 3,
    })
    board.create('polygon', [vertex, left, right], {
      fillColor: violet, fillOpacity: 0.13, highlight: false, fixed: true,
      borders: { strokeColor: violet, strokeWidth: 2.5, highlight: false },
    })
    const foot = board.create('orthogonalprojection', [vertex, base], {
      name: 'H', size: 3, strokeColor: teal, fillColor: teal, highlight: false, tabindex: null,
      label: { offset: [-4, -21], fontSize: 16, strokeColor: teal },
    }) as JXG.Point
    board.create('segment', [vertex, foot], {
      strokeColor: teal, strokeWidth: 2, dash: 2, fixed: true, highlight: false,
    })
    const angleSize = 0.24
    const turn = () => foot.X() > halfBase ? -angleSize : angleSize
    const angleCorner = [() => foot.X() + turn(), baseY + angleSize]
    const angleStyle = { strokeColor: teal, strokeWidth: 1.6, fixed: true, highlight: false }
    board.create('segment', [[() => foot.X(), baseY + angleSize], angleCorner], angleStyle)
    board.create('segment', [angleCorner, [() => foot.X() + turn(), baseY]], angleStyle)

    const trackDrag = () => {
      const x = Math.max(-maxX, Math.min(maxX, vertex.X()))
      const height = Math.max(minHeight, Math.min(maxHeight, vertex.Y() - baseY))
      if (x !== vertex.X() || Math.abs(baseY + height - vertex.Y()) > 1e-9) {
        vertex.setPosition(JXG.COORDS_BY_USER, [x, baseY + height])
      }
      setPosition({ x, height })
    }
    vertex.on('drag', trackDrag)
  }, [])

  function moveVertex(x: number, height: number) {
    const point = apex.current
    if (!point) return
    point.setPosition(JXG.COORDS_BY_USER, [x, baseY + height])
    point.board.update()
    setPosition({ x, height })
  }

  return (
    <div className="workspace">
      <figure className="diagram-card">
        <DiagramBoard label="Tam giác ABC và đường cao AH" bounds={bounds} setup={setup} />
        <figcaption className="legend">
          <span><i className="swatch triangle-line" />Cạnh tam giác</span>
          <span><i className="swatch height-line" />Đường cao AH</span>
        </figcaption>
      </figure>
      <aside className="controls" aria-label="Điều khiển tam giác">
        <h2>Điều chỉnh đỉnh A</h2>
        <RangeControl label="Vị trí ngang" value={position.x} min={-maxX} max={maxX} step={0.1}
          onChange={(x) => moveVertex(x, position.height)} />
        <RangeControl label="Độ cao AH" value={position.height} min={minHeight} max={maxHeight} step={0.1}
          onChange={(height) => moveVertex(position.x, height)} />
        <div className="measurements">
          <p className="formula">AH ⟂ BC</p>
          <dl>
            <div><dt>Chiều dài BC</dt><dd>{formatNumber(2 * halfBase)}</dd></div>
            <div><dt>Diện tích</dt><dd>{formatNumber(halfBase * position.height)} đv²</dd></div>
          </dl>
        </div>
        <button className="reset" type="button" onClick={() => moveVertex(initial.x, initial.height)}>
          Đặt lại
        </button>
      </aside>
    </div>
  )
}
