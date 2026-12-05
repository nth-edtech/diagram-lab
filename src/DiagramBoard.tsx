import { useEffect, useRef } from 'react'
import JXG from 'jsxgraph'

const zoom = { enabled: false, wheel: false }

type DiagramBoardProps = {
  label: string
  bounds: [number, number, number, number]
  setup: (board: JXG.Board) => void
}

export function DiagramBoard({ label, bounds, setup }: DiagramBoardProps) {
  const container = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const board = JXG.JSXGraph.initBoard(container.current!, {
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
      const { clientWidth, clientHeight } = container.current!
      board.resizeContainer(clientWidth, clientHeight, true, true)
      board.setBoundingBox(bounds, true)
    })
    resize.observe(container.current!)
    setup(board)

    return () => {
      resize.disconnect()
      JXG.JSXGraph.freeBoard(board)
    }
  }, [bounds, setup])

  return <div ref={container} className="jxgbox diagram-board" role="group" aria-label={label} />
}
