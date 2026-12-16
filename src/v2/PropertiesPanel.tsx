import { useState } from 'react'
import type { Construction, DocumentV2, Result } from './model.ts'
import { units } from './model.ts'
import { equation, format } from './tools/common.ts'
import { toolsById } from './tools/index.ts'
import { pickForMark } from './angleEdit.ts'
import { angleConstraint, lengthConstraint } from './measureInteraction.ts'
import type { Field, Tool } from './tools/types.ts'

type NumberProps = { field: Field; value: number; onSave: (value: number) => void }

function NumberInput({ field, value, onSave }: NumberProps) {
  const [draft, setDraft] = useState<string | null>(null)
  return <label>{field.label}<input type="number" value={draft ?? value} min={field.min} max={field.max} step={field.step ?? 'any'}
    onChange={(event) => setDraft(event.currentTarget.value)} onBlur={(event) => {
      const current = event.currentTarget
      if (draft !== null && draft.trim() && current.validity.valid && Number.isFinite(Number(draft))) onSave(Number(draft))
      setDraft(null)
    }} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') setDraft(null) }} />
  </label>
}

export function NumberFields({ fields, values, onValues }: { fields: Field[]; values: number[]; onValues: (value: number[]) => void }) {
  return <div className="v2-number-fields">{fields.map((field, i) => <NumberInput key={field.label} field={field} value={values[i] ?? field.initial}
    onSave={(value) => onValues(values.map((current, j) => i === j ? value : current))} />)}</div>
}

export function ToolInputs({ tool, values, text, onValues, onText }: {
  tool: Tool; values: number[]; text: string; onValues: (value: number[]) => void; onText: (value: string) => void
}) {
  return <>
    {tool.branches ? <div className="v2-actions" role="group" aria-label="Nhánh nghiệm">
      {[0, 1].map((branch) => <button key={branch} type="button" aria-pressed={values[0] === branch}
        onClick={() => onValues([branch, ...values.slice(1)])}>Nhánh {branch + 1}</button>)}
    </div> : Boolean(tool.fields?.length) && <NumberFields key={tool.id} fields={tool.fields!} values={values} onValues={onValues} />}
    {tool.text && <label>Nội dung<textarea maxLength={1000} value={text} onChange={(e) => onText(e.target.value)} /></label>}
  </>
}

export function BoardSettings({ document, onChange, onClose }: {
  document: DocumentV2; onChange: (patch: Partial<DocumentV2>) => void; onClose: () => void
}) {
  return <div className="v2-board-settings">
    <div className="v2-library-header"><h2>Cài đặt bảng vẽ</h2><button type="button" onClick={onClose}>Đóng</button></div>
    <label>Đơn vị hiển thị<select value={document.unit} onChange={(e) => onChange({ unit: e.target.value as DocumentV2['unit'] })}>
      {units.map((unit) => <option key={unit}>{unit}</option>)}
    </select></label>
    <label>Nền bản vẽ<input type="color" value={document.view.background}
      onChange={(e) => onChange({ view: { ...document.view, background: e.target.value } })} /></label>
  </div>
}

export function PropertiesPanel({ document, selected, selectionCount, results, onPatch, onParts, onVisible, onGroupStyle }: {
  document: DocumentV2; selected?: Construction; selectionCount: number; results: Map<string, Result>; onPatch: (patch: Partial<Construction>) => void
  onParts: () => void
  onVisible: (withMarks: boolean) => void; onGroupStyle: (style: Construction['style']) => void
}) {
  const tool = selected && toolsById.get(selected.op)
  const result = selected ? results.get(selected.id) : undefined
  const anchors: Field[] = tool?.anchor ? ['Tọa độ x', 'Tọa độ y', ...(document.mode === 'space' ? ['Tọa độ z'] : [])].map((label) => ({ label, initial: 0 })) : []
  const fields = tool?.hidden || selected?.op === 'polygonAngle' ? [] : tool?.fields ?? []
  const mark = pickForMark(selected)
  const unknownIndex = selected?.op === 'polygonAngle' ? 1
    : selected && ['degree', 'measurelength', 'measurearea', 'measurevolume', 'measureradius'].includes(selected.op) ? 0 : undefined
  let badge: string | undefined
  if (selected && result && 'value' in result) {
    try {
      if (mark) badge = angleConstraint(document, results, mark)?.label
      else if (selected.op === 'measurelength' || (result.value.kind === 'line' && result.value.extent === 'segment')) {
        badge = lengthConstraint(document, results, { edge: selected.op === 'measurelength' ? selected.refs[0] : selected.id })?.label
      } else if (selected.op === 'angleEndpoint') badge = 'Đã khóa góc'
      else if (selected.op === 'angleLengthEndpoint') badge = 'Đã khóa góc và độ dài'
      else if (selected.op === 'endpointLength') badge = 'Đã khóa độ dài'
    } catch { /* Số đo có thể thuộc một hình chưa xác định. */ }
  }
  const value = result && 'value' in result ? result.value : undefined
  const description = value?.kind === 'point' ? `(${value.at.slice(0, document.mode === 'space' ? 3 : 2).map(format).join('; ')})`
    : value?.kind === 'mark' ? value.text ?? (selected?.op === 'rightMark' ? '90°' : '') : value ? equation(value, document.mode) : ''

  const canFill = value?.kind === 'polygon' || value?.kind === 'plane' || (value?.kind === 'circle' && (!value.sweep || value.sector))
  const lineStyle = Boolean(value && !['point', 'label'].includes(value.kind))
  return <section className="v2-side v2-properties" aria-label="Thuộc tính">
    <h2>Thuộc tính</h2>
    <div className="v2-properties-body" key={selected?.id ?? document.id}>
      {selectionCount > 1 ? <>
        <p>{selectionCount} đối tượng đang được chọn.</p>
        <label>Màu nét<input type="color" defaultValue="#304757" onChange={(e) => onGroupStyle({ color: e.target.value })} /></label>
        <div className="v2-visibility-actions"><button type="button" onClick={() => onGroupStyle({ dash: true })}>Nét đứt</button>
          <button type="button" onClick={() => onGroupStyle({ dash: false })}>Nét liền</button></div>
      </> : selected ? <>
        <label>Tên đối tượng<input key={selected.name} defaultValue={selected.name} maxLength={120}
          onBlur={(e) => { const name = e.target.value.trim(); if (name !== selected.name) onPatch({ name }) }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /></label>
        {description && <output className="v2-answer">{description}</output>}
        {result && 'error' in result && <p className="v2-error">{result.error}</p>}
        {badge && <span className="v2-lock-status">{badge}</span>}
        {anchors.length > 0 && <NumberFields fields={anchors} values={selected.values.slice(0, anchors.length)}
          onValues={(values) => onPatch({ values: [...values, ...selected.values.slice(anchors.length)] })} />}
        {fields.length > 0 && unknownIndex === undefined && <NumberFields fields={fields} values={selected.values.slice(tool && tool.anchor ? 3 : 0)}
          onValues={(values) => onPatch({ values: tool && tool.anchor ? [...selected.values.slice(0, 3), ...values] : values })} />}
        {unknownIndex !== undefined && <label className="v2-check"><input type="checkbox" checked={Boolean(selected.values[unknownIndex])}
          onChange={(e) => onPatch({ values: selected.values.map((value, i) => i === unknownIndex ? Number(e.target.checked) : value) })} />
          Hiện dấu ? trong đề bài
        </label>}
        {(selected.op === 'netBox' || selected.op === 'netCube' || selected.op === 'netCylinder') && <label>Mở ↔ Gấp
          <input type="range" min={0} max={1} step={0.01} value={selected.values.at(-1)}
            onChange={(e) => onPatch({ values: [...selected.values.slice(0, -1), Number(e.target.value)] })} />
        </label>}
        {tool?.text && <label>Ghi chú<textarea key={selected.text} defaultValue={selected.text} maxLength={1000} onBlur={(e) => onPatch({ text: e.target.value })} /></label>}
        <div className="v2-style-row">
          <label>Màu nét<input type="color" value={selected.style?.color ?? '#304757'} onChange={(e) => onPatch({ style: { ...selected.style, color: e.target.value } })} /></label>
          {canFill && <label>Màu tô<input type="color" value={!selected.style?.fill || selected.style.fill === 'none' ? '#d9eeeb' : selected.style.fill}
            onChange={(e) => onPatch({ style: { ...selected.style, fill: e.target.value } })} /></label>}
        </div>
        <details className="v2-property-section"><summary>Trình bày</summary>
        {lineStyle && <NumberInput field={{ label: 'Độ dày nét', initial: 2, min: 0.5, max: 12 }} value={selected.style?.width ?? 2}
          onSave={(width) => onPatch({ style: { ...selected.style, width } })} />}
        <NumberInput field={{ label: 'Lớp hiển thị', initial: 0, min: -100, max: 100, step: 1 }} value={selected.layer ?? 0}
          onSave={(layer) => onPatch({ layer })} />
        {lineStyle && <label className="v2-check"><input type="checkbox" checked={selected.style?.dash ?? false} onChange={(e) => onPatch({ style: { ...selected.style, dash: e.target.checked } })} /> Nét đứt</label>}
        <label className="v2-check"><input type="checkbox" checked={selected.style?.showLabel ?? ['point', 'curve', 'plane'].includes(value?.kind ?? '')} onChange={(e) => onPatch({ style: { ...selected.style, showLabel: e.target.checked } })} /> Hiện tên, tiêu điểm hoặc đường chỉ dẫn</label>
        {canFill && <button type="button" onClick={() => onPatch({ style: { ...selected.style, fill: 'none' } })}>Bỏ màu tô</button>}
        </details>
        {value && ['polygon', 'solid', 'circle', 'sphere', 'line', 'group'].includes(value.kind) && <button type="button" onClick={onParts}>Tạo điểm và cạnh từ hình</button>}
      </> : <p>Chọn một đối tượng để chỉnh số đo, nét và nhãn.</p>}
      {selectionCount > 0 && <div className="v2-visibility-actions">
        <button type="button" onClick={() => onVisible(false)}>{selected?.hidden && selectionCount === 1 ? 'Hiện đối tượng' : 'Ẩn đối tượng'}</button>
        {!selected?.hidden && <button type="button" onClick={() => onVisible(true)}>Ẩn kèm ký hiệu</button>}
      </div>}
    </div>
  </section>
}
