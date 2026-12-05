import { useCallback, useEffect, useRef, useState } from 'react'
import type JXG from 'jsxgraph'
import { DiagramBoard } from './DiagramBoard'
import { GRAVITY, inclineForces, MASS } from './physics'
import { formatNumber, RangeControl } from './RangeControl'

const initialAngle = 30
const bounds: [number, number, number, number] = [-5.6, 4.8, 5.6, -3.4]
const footX = -3.8
const floorY = -1.85
const rampLength = 5.8
const violet = '#5d42af'
const teal = '#08756a'
const orange = '#a74421'
const ink = '#253047'

export function InclineDemo() {
  const [angle, setAngle] = useState(initialAngle)
  const forces = inclineForces(angle)
  const currentForces = useRef(forces)
  const boardRef = useRef<JXG.Board | null>(null)

  useEffect(() => {
    currentForces.current = inclineForces(angle)
    boardRef.current?.update()
  }, [angle])

  const setup = useCallback((board: JXG.Board) => {
    boardRef.current = board
    const sin = () => currentForces.current.sin
    const cos = () => currentForces.current.cos
    const quiet = { fixed: true, highlight: false, withLabel: false }
    const invisible = { ...quiet, visible: false, name: '' }
    const foot = board.create('point', [footX, floorY], invisible)
    const top = board.create<JXG.Point>('point', [
      () => footX + rampLength * cos(), () => floorY + rampLength * sin(),
    ], invisible)
    const baseRight = board.create('point', [() => top.X(), floorY], invisible)
    board.create('polygon', [foot, baseRight, top], {
      ...quiet, fillColor: '#708198', fillOpacity: 0.2,
      borders: { strokeColor: '#58677d', strokeWidth: 2, highlight: false },
    })
    board.create('segment', [[footX - 0.55, floorY], [4.6, floorY]], {
      ...quiet, strokeColor: '#58677d', strokeWidth: 1.3,
    })

    const onRamp = (along: number, above: number) => [
      () => footX + along * cos() - above * sin(),
      () => floorY + along * sin() + above * cos(),
    ]
    const blockPosition = 3.7
    const bottomLeft = onRamp(blockPosition - 0.67, 0)
    const bottomRight = onRamp(blockPosition + 0.67, 0)
    const topRight = onRamp(blockPosition + 0.67, 0.9)
    const topLeft = onRamp(blockPosition - 0.67, 0.9)
    const blockCorners = [bottomLeft, bottomRight, topRight, topLeft]
      .map((coordinates) => board.create('point', coordinates, invisible))
    board.create('polygon', blockCorners, {
      ...quiet, fillColor: '#faf8ff', fillOpacity: 1, layer: 5,
      borders: { strokeColor: violet, strokeWidth: 2, highlight: false, layer: 6 },
    })

    const center = board.create<JXG.Point>('point', onRamp(blockPosition, 0.45), {
      ...quiet, name: '', size: 2, fillColor: ink, strokeColor: ink, tabindex: -1,
    })
    const scale = 0.093
    const drawForce = (symbol: string, color: string, dx: () => number, dy: () => number, dash = 0) => {
      const tip = board.create<JXG.Point>('point', [
        () => center.X() + scale * dx(), () => center.Y() + scale * dy(),
      ], invisible)
      board.create('arrow', [center, tip], {
        ...quiet, strokeColor: color, strokeWidth: 2.6, dash, layer: 8,
      })
      board.create('text', [
        () => tip.X() + (symbol === 'P' ? 0.16 : -0.3),
        () => tip.Y() + (symbol === 'N' ? 0.2 : -0.18),
        symbol,
      ], { ...quiet, fontSize: 16, strokeColor: color, anchorX: symbol === 'P' ? 'left' : 'right' })
    }

    drawForce('P', orange, () => 0, () => -currentForces.current.weight)
    drawForce('N', teal, () => -currentForces.current.normal * sin(), () => currentForces.current.normal * cos())
    drawForce('P∥', violet, () => -currentForces.current.downhill * cos(), () => -currentForces.current.downhill * sin(), 2)

    board.create('angle', [baseRight, foot, top], {
      ...quiet, radius: 1.05, strokeColor: violet, fillColor: violet,
      fillOpacity: 0.15, strokeWidth: 1.6, type: 'sector',
    })
    board.create('text', [
      () => footX + 1.22 * Math.sqrt((1 + cos()) / 2),
      () => floorY + 1.22 * Math.sqrt((1 - cos()) / 2),
      'α',
    ], { ...quiet, fontSize: 17, strokeColor: violet })
  }, [])

  return (
    <div className="workspace">
      <figure className="diagram-card">
        <DiagramBoard label="Vật trên mặt phẳng nghiêng và các vectơ lực" bounds={bounds} setup={setup} />
        <figcaption className="legend">
          <span><i className="swatch weight-line" />Trọng lực P</span>
          <span><i className="swatch normal-line" />Phản lực N</span>
          <span><i className="swatch parallel-line" />Thành phần P∥</span>
        </figcaption>
      </figure>
      <aside className="controls" aria-label="Điều khiển mặt phẳng nghiêng">
        <h2>Điều chỉnh độ dốc</h2>
        <RangeControl label="Góc nghiêng α" value={angle} min={10} max={60} step={1} unit="°" onChange={setAngle} />
        <div className="measurements">
          <p className="formula">m = {MASS} kg · g = {formatNumber(GRAVITY)} m/s²</p>
          <dl>
            <div><dt>Trọng lực P</dt><dd>{formatNumber(forces.weight)} N</dd></div>
            <div><dt>Phản lực N</dt><dd>{formatNumber(forces.normal)} N</dd></div>
            <div><dt>Dọc mặt dốc P∥</dt><dd>{formatNumber(forces.downhill)} N</dd></div>
          </dl>
        </div>
        <button className="reset" type="button" onClick={() => setAngle(initialAngle)}>
          Đặt lại
        </button>
      </aside>
    </div>
  )
}
