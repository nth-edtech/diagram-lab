import { useRef, useState, type PointerEvent } from 'react'
import { atomElements, atomLabel, bondId, bondLabels, describeMolecule, moleculeHeight, moleculeWidth,
  type Atom, type BondOrder, type Molecule,
} from './molecule'
import type { Coordinate } from './triangleDrawing'

export type MoleculeSelection = { atom: number } | { bond: string } | null
export type MoleculeTool = 'atom' | BondOrder
type Motion = { atom: number; at: Coordinate; target?: number }
type Gesture = { pointer: number; x: number; y: number; start: Coordinate; moved: boolean; atom?: Atom; bond?: string }
type Props = {
  drawing: Molecule
  details: ReturnType<typeof describeMolecule>
  selection: MoleculeSelection
  tool: MoleculeTool
  select: (selection: MoleculeSelection) => void
  place: (at: Coordinate) => void
  move: (id: number, at: Coordinate) => void
  connect: (start: number, end: number, order: BondOrder) => void
}

const radius = 23
const arrowSteps: Record<string, Coordinate> = { ArrowUp: [0, -8], ArrowDown: [0, 8], ArrowLeft: [-8, 0], ArrowRight: [8, 0] }
const distance = (a: Coordinate, b: Coordinate) => Math.hypot(a[0] - b[0], a[1] - b[1])
const clamp = ([x, y]: Coordinate): Coordinate => [
  Math.min(moleculeWidth - radius, Math.max(radius, x)), Math.min(moleculeHeight - radius, Math.max(radius, y)),
]

function BondLines({ a, b, order, preview }: { a: Coordinate; b: Coordinate; order: BondOrder; preview?: boolean }) {
  const length = distance(a, b)
  if (length < 1) return null
  const dx = (b[0] - a[0]) / length
  const dy = (b[1] - a[1]) / length
  const inset = Math.min(radius, length / 3)
  const offsets = order === 1 ? [0] : order === 2 ? [-3.8, 3.8] : [-7, 0, 7]
  return offsets.map((offset) => <line className="molecule-bond-line" key={offset}
    x1={a[0] + dx * inset - dy * offset} y1={a[1] + dy * inset + dx * offset}
    x2={b[0] - dx * (preview ? 0 : inset) - dy * offset}
    y2={b[1] - dy * (preview ? 0 : inset) + dx * offset} />)
}

export function MoleculeBoard({ drawing, details, selection, tool, select, place, move, connect }: Props) {
  const gesture = useRef<Gesture | null>(null)
  const [motion, setMotion] = useState<Motion | null>(null)
  const [anchor, setAnchor] = useState<number | null>(null)
  const atoms = new Map(drawing.atoms.map((atom) => [atom.id, atom]))
  const anchorAtom = tool === 'atom' || anchor === null ? undefined : atoms.get(anchor)
  const position = (id: number) => tool === 'atom' && motion?.atom === id ? motion.at : atoms.get(id)!.at

  function hit(event: PointerEvent<SVGSVGElement>) {
    const transform = event.currentTarget.getScreenCTM()!
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse())
    const at: Coordinate = [point.x, point.y]
    let nearest = Math.max(radius, 16 / Math.abs(transform.a))
    let atom: Atom | undefined
    for (const candidate of drawing.atoms) {
      const offset = distance(candidate.at, at)
      if (offset <= nearest) {
        nearest = offset
        atom = candidate
      }
    }
    return { at, atom }
  }

  function chooseAtom(id: number) {
    if (tool === 'atom') {
      setAnchor(null)
      select({ atom: id })
    } else if (anchorAtom && anchorAtom.id !== id) {
      connect(anchorAtom.id, id, tool)
      setAnchor(null)
    } else {
      select({ atom: id })
      setAnchor(id)
    }
  }

  function start(event: PointerEvent<SVGSVGElement>) {
    if (!event.isPrimary || event.button !== 0) return
    const { at, atom } = hit(event)
    const bond = event.target instanceof Element ? event.target.closest('[data-bond]')?.getAttribute('data-bond') ?? undefined : undefined
    gesture.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, start: at, moved: false, atom, bond }
    event.currentTarget.setPointerCapture(event.pointerId)
    if (tool === 'atom' && atom) select({ atom: atom.id })
  }

  const dragged = (event: PointerEvent<SVGSVGElement>, current: Gesture) =>
    Math.hypot(event.clientX - current.x, event.clientY - current.y) >= 5

  function movedAtom(at: Coordinate, from: Coordinate, origin: Coordinate): Coordinate {
    return clamp([origin[0] + at[0] - from[0], origin[1] + at[1] - from[1]])
  }

  function drag(event: PointerEvent<SVGSVGElement>) {
    const current = gesture.current
    if (!current?.atom || current.pointer !== event.pointerId || (!current.moved && !dragged(event, current))) return
    current.moved = true
    const { at, atom } = hit(event)
    setMotion({ atom: current.atom.id, at: tool === 'atom' ? movedAtom(at, current.start, current.atom.at) : atom?.at ?? at,
      target: tool === 'atom' ? undefined : atom?.id })
  }

  function finish(event: PointerEvent<SVGSVGElement>) {
    const current = gesture.current
    if (!current || current.pointer !== event.pointerId) return
    gesture.current = null
    setMotion(null)
    const { at, atom } = hit(event)
    if (current.moved || dragged(event, current)) {
      if (!current.atom) return
      if (tool === 'atom') move(current.atom.id, movedAtom(at, current.start, current.atom.at))
      else if (atom && atom.id !== current.atom.id) connect(current.atom.id, atom.id, tool)
      setAnchor(null)
    } else if (current.atom) chooseAtom(current.atom.id)
    else if (current.bond) {
      setAnchor(null)
      select({ bond: current.bond })
    } else {
      setAnchor(null)
      if (tool === 'atom') place(clamp(at))
      else select(null)
    }
  }

  function cancel(event: PointerEvent<SVGSVGElement>) {
    if (gesture.current?.pointer !== event.pointerId) return
    gesture.current = null
    setMotion(null)
  }

  return (
    <svg className="molecule-board" viewBox={`0 0 ${moleculeWidth} ${moleculeHeight}`}
      role="group" aria-label="Vùng vẽ phân tử" tabIndex={-1}
      onPointerDown={start} onPointerMove={drag} onPointerUp={finish} onPointerCancel={cancel} onLostPointerCapture={cancel}>
      {drawing.bonds.map(({ start, end, order }) => {
        const id = bondId(start, end)
        const a = position(start)
        const b = position(end)
        const active = !!selection && 'bond' in selection && selection.bond === id
        return <g key={id} className="molecule-bond" data-bond={id} data-order={order} data-active={active}
          tabIndex={0} role="button" aria-pressed={active}
          aria-label={`Liên kết ${bondLabels[order]} ${atoms.get(start)!.element}${start}–${atoms.get(end)!.element}${end}`}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              setAnchor(null)
              select({ bond: id })
            }
          }}>
          <line className="molecule-bond-hit" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
          <BondLines a={a} b={b} order={order} />
        </g>
      })}
      {tool !== 'atom' && motion && atoms.has(motion.atom) && <g className="molecule-bond-preview" pointerEvents="none">
        <BondLines a={position(motion.atom)} b={motion.at} order={tool} preview={motion.target === undefined} />
      </g>}
      {drawing.atoms.map(({ id, element }) => {
        const at = position(id)
        const { hydrogen, overflow } = details.atoms.get(id)!
        const active = (!!selection && 'atom' in selection && selection.atom === id) || anchorAtom?.id === id || motion?.target === id
        return <g key={id} className="molecule-atom" data-atom={id} data-active={active} data-overflow={overflow}
          transform={`translate(${at[0]},${at[1]})`} tabIndex={0} role="button" aria-pressed={active}
          aria-label={`${element}${id}, ${hydrogen} H gợi ý`}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              chooseAtom(id)
              return
            }
            const delta = arrowSteps[event.key]
            if (tool === 'atom' && delta) {
              event.preventDefault()
              select({ atom: id })
              move(id, clamp([at[0] + delta[0], at[1] + delta[1]]))
            }
          }}>
          <circle r={radius} />
          <text textAnchor="middle" dominantBaseline="central" fill={atomElements[element].color}>{atomLabel(element, hydrogen)}</text>
        </g>
      })}
    </svg>
  )
}
