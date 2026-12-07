import { useState, type FormEvent } from 'react'
import { coordinateLimit, type Coordinate } from './triangleDrawing'

type EditorCoordinatesProps = {
  vertices: Coordinate[]
  labels: string[]
  onMove: (index: number, coordinate: Coordinate) => boolean
}

export function EditorCoordinates({ vertices, labels, onMove }: EditorCoordinatesProps) {
  const [index, setIndex] = useState(0)
  const [draft, setDraft] = useState<{ x: string; y: string; vertexCount: number } | null>(null)
  const point = vertices[index]
  const values = draft?.vertexCount === vertices.length
    ? draft
    : { x: String(Number(point[0].toFixed(3))), y: String(Number(point[1].toFixed(3))) }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const position: Coordinate = [Number(values.x), Number(values.y)]
    if (onMove(index, position)) setDraft(null)
  }

  return (
    <details className="coordinates">
      <summary>Nhập tọa độ</summary>
      <form onSubmit={submit}>
        <label className="coordinate-select">
          Đỉnh
          <select value={index} onChange={(event) => {
            setIndex(Number(event.currentTarget.value))
            setDraft(null)
          }}>
            {vertices.map((_, vertexIndex) => (
              <option key={vertexIndex} value={vertexIndex}>{labels[vertexIndex]}</option>
            ))}
          </select>
        </label>
        <div className="coordinate-fields">
          {(['x', 'y'] as const).map((axis) => (
            <label key={axis}>
              {axis.toUpperCase()}
              <input type="number" value={values[axis]} min={-coordinateLimit} max={coordinateLimit} step="any"
                required onChange={(event) => setDraft({ ...values, [axis]: event.currentTarget.value, vertexCount: vertices.length })} />
            </label>
          ))}
        </div>
        <button className="editor-button" type="submit">
          Di chuyển đỉnh
        </button>
      </form>
    </details>
  )
}
