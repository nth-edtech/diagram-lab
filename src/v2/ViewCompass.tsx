import { useLayoutEffect, useRef } from 'react'
import JXG from 'jsxgraph'
import type { CameraFrame } from './scene.ts'
import { rad, type Vec } from './vector.ts'

type CompassView = JXG.View3D & {
  setView(azimuth: number, elevation: number): void
  project3DTo2D(point: number[]): number[]
}

export function ViewCompass({ azimuth, elevation, onFrame }: {
  azimuth: number; elevation: number; onFrame: (frame: CameraFrame) => void
}) {
  const container = useRef<HTMLDivElement>(null)
  const view = useRef<CompassView | null>(null)

  useLayoutEffect(() => {
    const element = container.current
    if (!element) return
    const board = JXG.JSXGraph.initBoard(element, { boundingbox: [-1, 1, 1, -1], keepaspectratio: true,
      showCopyright: false, showNavigation: false, pan: { enabled: false }, zoom: { wheel: false }, resize: { enabled: false, throttle: 100 } })
    const camera = { projection: 'parallel', axesPosition: 'center' as const, trackball: { enabled: false },
      az: { slider: { min: 0, max: Math.PI * 2 } }, el: { slider: { min: -Math.PI / 2, max: Math.PI / 2 } } }
    view.current = board.create('view3d', [[-0.85, -0.85], [1.7, 1.7], [[-1, 1], [-1, 1], [-1, 1]]], camera) as CompassView
    for (const [end, color] of [[[0.8, 0, 0], '#b04345'], [[0, 0.8, 0], '#287957'], [[0, 0, 0.8], '#3465a1']] as const) {
      view.current.create('line3d', [[0, 0, 0], [...end]], { straightFirst: false, straightLast: false, strokeColor: color, strokeWidth: 2 })
    }
    return () => { view.current = null; JXG.JSXGraph.freeBoard(board) }
  }, [])

  useLayoutEffect(() => {
    const current = view.current
    if (!current) return
    // Hai hệ dùng chiều azimuth ngược nhau. Hiệu tại ba vectơ đơn vị bỏ dịch chuyển của viewport.
    current.setView(Math.PI - rad(azimuth), rad(elevation))
    const [, x, y] = current.project3DTo2D([0, 0, 0])
    const directions = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((point) => current.project3DTo2D(point))
    const axes = (column: number, origin: number): Vec => {
      const v = directions.map((axis) => axis[column] - origin)
      const norm = Math.hypot(...v)
      return v.map((coordinate) => coordinate / norm) as Vec
    }
    const horizontal = axes(1, x), vertical = axes(2, y)
    if ([...horizontal, ...vertical].every(Number.isFinite)) onFrame({ azimuth, elevation, horizontal, vertical })
  }, [azimuth, elevation, onFrame])
  return <div className="v2-compass" ref={container} aria-hidden="true" />
}
