import { useEffect, useRef } from 'react'
import JXG from 'jsxgraph'
import type { Bounds } from './triangleDrawing'

const zoom = { enabled: false, wheel: false }

type DiagramBoardProps = {
  label: string
  bounds: Bounds
  setup: (board: JXG.Board) => void
}

export function DiagramBoard({ label, bounds, setup }: DiagramBoardProps) {
  const container = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = container.current!
    const board = JXG.JSXGraph.initBoard(element, {
      boundingbox: bounds,
      keepaspectratio: true,
      showCopyright: false,
      showNavigation: false,
      pan: { enabled: false },
      zoom,
      resize: { enabled: false, throttle: 0 },
    })

    // Dùng lại cùng vùng tọa độ để bố cục không bị trôi sau khi đổi kích thước.
    const resize = new ResizeObserver(() => {
      board.resizeContainer(element.clientWidth, element.clientHeight, true, true)
      board.setBoundingBox(bounds, true)
    })
    resize.observe(element)
    setup(board)

    return () => {
      resize.disconnect()
      JXG.JSXGraph.freeBoard(board)
    }
  }, [bounds, setup])

  return <div ref={container} className="jxgbox diagram-board" role="group" aria-label={label} />
}
