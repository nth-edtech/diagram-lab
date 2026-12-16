import type { Construction, Result } from './model.ts'
import { toolsById } from './tools/index.ts'

type Props = {
  objects: Construction[]
  results: Map<string, Result>
  selected: string[]
  onSelect: (id: string, append: boolean) => void
  onPick?: (id: string) => void
  onHide: (id: string) => void
}

export function ObjectList({ objects, results, selected, onSelect, onPick, onHide }: Props) {
  return <section className="v2-side v2-objects" aria-label="Danh sách đối tượng">
    <h2>Đối tượng <span>{objects.length}</span></h2>
    {objects.length ? <ul>
      {objects.map((entry, index) => {
        const name = entry.name || toolsById.get(entry.op)?.label || `Đối tượng ${index + 1}`
        const value = results.get(entry.id)
        const error = value && 'error' in value ? value.error : ''
        return <li key={entry.id} className={entry.hidden ? 'v2-object-hidden' : ''}>
          <button className="v2-object-name" aria-pressed={selected.includes(entry.id)} type="button"
            onClick={(e) => onPick ? onPick(entry.id) : onSelect(entry.id, e.shiftKey || e.ctrlKey || e.metaKey)} title={error || name}>
            {name}{error && <span className="v2-warning" aria-label={error}>!</span>}
          </button>
          <button type="button" className="v2-visibility" aria-label={`${entry.hidden ? 'Hiện' : 'Ẩn'} ${name}`} onClick={() => onHide(entry.id)}>{entry.hidden ? 'Hiện' : 'Ẩn'}</button>
        </li>
      })}
    </ul> : <p>Chọn công cụ hoặc mở một hình mẫu.</p>}
  </section>
}
