import { useId } from 'react'
import { straightLine, type LineSpan } from './straightLine'
import type { LineRef } from './geometry'
import { pointName, type TriangleDrawing } from './triangleDrawing'

export function StraightLineSegments({ drawing, base, selected, onSelect, onEnable }: {
  drawing: TriangleDrawing; base: LineRef; selected: LineSpan | null; onSelect: (span: LineSpan) => void; onEnable?: () => void
}) {
  const inputId = useId()
  const line = straightLine(drawing, base)
  if (!line) return null

  const [first, second] = selected ?? line.endpoints
  const selectedIndex = line.segments.findIndex(([a, b]) => (a === first && b === second) || (a === second && b === first))
  return (
    <>
      {line.segments.length > 1 && <span className="line-span-picker">
        <label htmlFor={inputId}>Đoạn trên đường thẳng</label>
        <select id={inputId} value={selectedIndex} onChange={(event) => onSelect(line.segments[Number(event.target.value)])}>
          {line.segments.map(([a, b], index) => (
            <option key={`${a}-${b}`} value={index}>{pointName(drawing, a)}–{pointName(drawing, b)}</option>
          ))}
        </select>
      </span>}
      {onEnable && <button className="line-span-enable" type="button" onClick={onEnable}>Cho điểm trượt</button>}
    </>
  )
}
