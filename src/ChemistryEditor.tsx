import { useEffect, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { analyzeFormula, formulaExamples, type IonicFormula, type StructureFormula } from './chemicalFormula'
import type { FormulaComposition } from './formulaComposition'
import { MoleculeBoard, type MoleculeSelection, type MoleculeTool } from './MoleculeBoard'
import {
  atomElements, atomLimit, bondId, bondLabels, bondLimit, connectAtoms, describeMolecule, readMolecule,
  type BondOrder, type Element, type Molecule, type MoleculeState,
} from './molecule'
import type { Coordinate } from './triangleDrawing'

const orders = [1, 2, 3] as const
const signedCharge = (charge: number) => charge < 0 ? `−${-charge}` : `+${charge}`

function IonResult({ formula, name, ions }: IonicFormula) {
  const total = ions.reduce((sum, ion) => sum + ion.count * ion.charge, 0)
  return (
    <section className="diagram-card chemistry-card ion-result" aria-label="Các ion theo công thức">
      <header>
        <h2>{name}</h2>
        <p className="molecule-formula">{formula}</p>
      </header>
      <ul className="ion-list">
        {ions.map((ion) => <li key={ion.symbol}>
          <strong className="ion-symbol">{ion.symbol}<sup>{Math.abs(ion.charge) === 1 ? '' : Math.abs(ion.charge)}{ion.charge < 0 ? '−' : '+'}</sup></strong>
          <span>{ion.name}</span>
          <span>{ion.count} ion · Điện tích mỗi ion {signedCharge(ion.charge)}</span>
        </li>)}
      </ul>
      <div className="measurements">
        <p className="formula">Tổng điện tích</p>
        <p className="ion-balance">{ions.map((ion) => `${ion.count} × (${signedCharge(ion.charge)})`).join(' + ')} = {total}</p>
      </div>
    </section>
  )
}

function CompositionResult({ formula, elements, atomCount }: FormulaComposition) {
  return (
    <section className="diagram-card chemistry-card ion-result" aria-label="Thành phần nguyên tử">
      <h2>Thành phần nguyên tử</h2>
      <p className="molecule-formula">{formula}</p>
      <div className="measurements">
        <dl>
          {elements.map(({ symbol, count }) => <div key={symbol}><dt>{symbol}</dt><dd>{count}</dd></div>)}
          <div><dt>Tổng số nguyên tử</dt><dd>{atomCount}</dd></div>
        </dl>
      </div>
      <p className="molecule-help composition-help">Để vẽ cấu tạo 2D, cần biết các nguyên tử liên kết với nhau như thế nào.</p>
    </section>
  )
}

export function ChemistryEditor({ state, onChange }: { state: MoleculeState; onChange: (state: MoleculeState) => void }) {
  const { drawing } = state
  const details = useMemo(() => describeMolecule(drawing), [drawing])
  const [element, setElement] = useState<Element>('C')
  const [tool, setTool] = useState<MoleculeTool>('atom')
  const [selection, setSelection] = useState<MoleculeSelection>(null)
  const [documentVersion, setDocumentVersion] = useState(0)
  const [issue, setIssue] = useState('')
  const [status, setStatus] = useState('')
  const [formulaInput, setFormulaInput] = useState('')
  const [formulaError, setFormulaError] = useState('')
  const [structure, setStructure] = useState<StructureFormula | null>(null)
  const [analysis, setAnalysis] = useState<IonicFormula | FormulaComposition | null>(null)
  const shownFormula = analysis?.formula ?? structure?.formula
  const file = useRef<HTMLInputElement>(null)
  const openAttempt = useRef(0)
  const current = useRef(state)
  useEffect(() => () => { openAttempt.current++ }, [])

  const selectedAtom = selection && 'atom' in selection ? drawing.atoms.find((atom) => atom.id === selection.atom) : undefined
  const atomDetails = selectedAtom && details.atoms.get(selectedAtom.id)
  const firstWarning = drawing.atoms.find((atom) => details.atoms.get(atom.id)?.overflow)
  const warning = selectedAtom && atomDetails?.overflow ? selectedAtom : firstWarning

  function commit(next: Molecule, dirty = true) {
    current.current = { drawing: next, dirty }
    onChange(current.current)
    setIssue('')
    setStatus('')
  }

  function replace(next: Molecule, dirty: boolean) {
    setDocumentVersion((value) => value + 1)
    setSelection(null)
    setTool('atom')
    commit(next, dirty)
  }

  function canReplace() {
    return !current.current.dirty || window.confirm('Phân tử hiện tại chưa được lưu. Thay thế bản vẽ này?')
  }

  function showFormula(input: string) {
    let result: ReturnType<typeof analyzeFormula>
    try {
      result = analyzeFormula(input)
    } catch (error) {
      setFormulaError(error instanceof Error ? error.message : 'Công thức không hợp lệ.')
      return
    }
    if (result.kind === 'structure' && result !== structure) {
      if (!canReplace()) return
      // Bản vẽ mẫu có thể dựng lại từ công thức cho tới khi người dùng chỉnh hình.
      replace(result.drawing, false)
      setStructure(result)
    }
    openAttempt.current++
    setFormulaInput(input)
    setFormulaError('')
    setSelection(null)
    setAnalysis(result.kind === 'structure' ? null : result)
  }

  function place(at: Coordinate) {
    if (drawing.atoms.length >= atomLimit) {
      setIssue('Bản vẽ đã đạt giới hạn nguyên tử.')
      return
    }
    const taken = new Set(drawing.atoms.map(({ id }) => id))
    let id = 1
    while (taken.has(id)) id++
    setStructure(null)
    commit({ ...drawing, atoms: [...drawing.atoms, { id, element, at }] })
    setSelection({ atom: id })
  }

  function move(id: number, at: Coordinate) {
    commit({ ...drawing, atoms: drawing.atoms.map((atom) => atom.id === id ? { ...atom, at } : atom) })
  }

  function connect(start: number, end: number, order: BondOrder) {
    const id = bondId(start, end)
    if (drawing.bonds.length >= bondLimit && !drawing.bonds.some((bond) => bondId(bond.start, bond.end) === id)) {
      setIssue('Bản vẽ đã đạt giới hạn liên kết.')
      return
    }
    const next = connectAtoms(drawing, start, end, order)
    if (next !== drawing) {
      setStructure(null)
      commit(next)
    }
    setSelection({ bond: id })
  }

  function remove() {
    if (!selection) return
    setStructure(null)
    if ('atom' in selection) {
      const { atom } = selection
      commit({ ...drawing, atoms: drawing.atoms.filter(({ id }) => id !== atom),
        bonds: drawing.bonds.filter(({ start, end }) => start !== atom && end !== atom) })
    } else {
      commit({ ...drawing, bonds: drawing.bonds.filter(({ start, end }) => bondId(start, end) !== selection.bond) })
    }
    setSelection(null)
  }

  function shortcuts(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Delete' || !selection || event.target instanceof HTMLInputElement) return
    event.preventDefault()
    remove()
  }

  function save() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(drawing, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'phan-tu.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
    commit(drawing, false)
    setStatus('Đã tải tệp phan-tu.json.')
  }

  async function open(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const chosen = input.files?.[0]
    input.value = ''
    if (!chosen) return
    const attempt = ++openAttempt.current
    let next: Molecule
    try {
      if (chosen.size > 131072) throw new Error('Tệp quá lớn.')
      next = readMolecule(await chosen.text())
    } catch {
      if (attempt === openAttempt.current) {
        setStatus('')
        setIssue('Không đọc được tệp. Hãy chọn JSON phân tử đã lưu từ Diagram Lab.')
      }
      return
    }
    if (attempt !== openAttempt.current || !canReplace()) return
    setStructure(null)
    replace(next, false)
    setStatus(`Đã mở ${chosen.name}.`)
  }

  return (
    <div className="workspace" onKeyDown={shortcuts}>
      {analysis ? (analysis.kind === 'ionic' ? <IonResult {...analysis} /> : <CompositionResult {...analysis} />) : <figure className="diagram-card chemistry-card">
        <div className="molecule-toolbar">
          <div className="molecule-tool-group" role="group" aria-label="Chọn nguyên tử">
            {(Object.keys(atomElements) as Element[]).map((item) => (
              <button key={item} type="button" aria-pressed={tool === 'atom' && element === item}
                onClick={() => { setElement(item); setTool('atom') }}>{item}</button>
            ))}
          </div>
          <div className="molecule-tool-group" role="group" aria-label="Chọn bậc liên kết">
            {orders.map((order) => (
              <button key={order} type="button" aria-pressed={tool === order}
                onClick={() => setTool(order)}>Liên kết {bondLabels[order]}</button>
            ))}
          </div>
        </div>
        <p className="canvas-instruction">{tool === 'atom'
          ? `Bấm vùng trống để đặt ${element}. Kéo nguyên tử để di chuyển.`
          : `Kéo từ nguyên tử này sang nguyên tử khác để tạo hoặc đổi sang liên kết ${bondLabels[tool]}.`}</p>
        <MoleculeBoard key={`${tool}-${documentVersion}`} drawing={drawing} details={details}
          selection={selection} tool={tool} select={setSelection} place={place} move={move} connect={connect} />
        {selection && <figcaption className="legend">
          <button className="delete-selection" type="button" onClick={remove}>
            {'atom' in selection ? 'Xóa nguyên tử' : 'Xóa liên kết'}
          </button>
        </figcaption>}
      </figure>}
      <aside className="controls editor-controls" aria-label="Phân tử và tệp">
        <form className="chemical-form" onSubmit={(event) => {
          event.preventDefault()
          showFormula(formulaInput)
        }}>
          <label htmlFor="chemical-formula">Nhập công thức</label>
          <input id="chemical-formula" value={formulaInput} placeholder="Ví dụ C6H12O6 hoặc Mg(OH)2" maxLength={80}
            autoComplete="off" autoCapitalize="off" spellCheck={false} aria-invalid={Boolean(formulaError)}
            aria-describedby={formulaError ? 'chemical-formula-error' : undefined}
            onChange={(event) => { setFormulaInput(event.target.value); setFormulaError('') }} />
          {formulaError && <p className="editor-error" id="chemical-formula-error" role="alert">{formulaError}</p>}
          <button className="editor-button" type="submit">Phân tích công thức</button>
          <div className="chemical-examples" role="group" aria-labelledby="chemical-examples-label">
            <strong id="chemical-examples-label">Công thức mẫu</strong>
            <div className="chemical-example-buttons">
              {formulaExamples.map(({ input, formula }) => (
                <button className="editor-button" type="button" key={input} aria-pressed={shownFormula === formula}
                  onClick={() => showFormula(input)}>{formula}</button>
              ))}
            </div>
          </div>
        </form>
        {analysis ? <button className="editor-button chemical-back" type="button" onClick={() => setAnalysis(null)}>Về bản vẽ</button> : <>
        <h2>Phân tử</h2>
        {details.formula ? <output className="molecule-formula" aria-label="Công thức phân tử">{details.formula}</output>
          : <p className="graph-empty">Chưa có nguyên tử.</p>}
        {structure && <section className="measurements" aria-label={`Giải thích ${structure.formula}`}>
          <h3 className="formula">{structure.name} · {structure.formula}</h3>
          <dl className="chemical-groups">
            {structure.groups.map(({ label, detail }) => <div key={label}>
              <dt>{label}</dt><dd>{detail}</dd>
            </div>)}
          </dl>
        </section>}
        <p className="molecule-help">H trong nhãn là số H gợi ý theo hóa trị thường gặp của nguyên tử trung hòa.</p>
        {selectedAtom && atomDetails && <div className="measurements">
          <p className="formula">Nguyên tử {selectedAtom.element}{selectedAtom.id}</p>
          <dl>
            <div><dt>Hóa trị thường gặp</dt><dd>{atomDetails.valence}</dd></div>
            <div><dt>Tổng bậc liên kết</dt><dd>{atomDetails.used}</dd></div>
            <div><dt>H gợi ý</dt><dd>{atomDetails.hydrogen}</dd></div>
          </dl>
        </div>}
        {warning && <p className="editor-error" role="status">
          {warning.element}{warning.id} vượt hóa trị thường gặp ({details.atoms.get(warning.id)!.valence}).
        </p>}
        <div className="editor-files">
          <h2>Bản vẽ</h2>
          <div className="file-actions">
            <button className="editor-button" type="button" disabled={!drawing.atoms.length} onClick={save}>Lưu hình</button>
            <button className="editor-button" type="button" onClick={() => file.current?.click()}>Mở tệp</button>
            <input ref={file} type="file" accept=".json,application/json" hidden onChange={open} />
          </div>
          {issue && <p className="editor-error" role="alert">{issue}</p>}
          {status && <p className="editor-status" role="status">{status}</p>}
        </div>
        </>}
      </aside>
    </div>
  )
}
