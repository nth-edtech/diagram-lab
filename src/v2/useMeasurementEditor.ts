import { useMemo, useState } from 'react'
import { angleMark, applyAngle, constructBisector, constructTriangleLine, describeAngle, keepAngleMark, triangleCorner } from './angleEdit.ts'
import { raySignature, type AnglePick, type HoverAngle } from './angleHover.ts'
import type { BoardMeasureEditorProps, MeasureSide } from './BoardMeasureEditor.tsx'
import { applyLength, describeLength, showLength, type LengthPick } from './lengthEdit.ts'
import { angleConstraint, changedGeometry, lengthConstraint, parseMeasurement } from './measureInteraction.ts'
import { unitInCm, type Construction, type DocumentV2, type Result } from './model.ts'
import { camera, fitView, height, makeScene, width, type Pixel, type Primitive } from './scene.ts'
import { format, markAngle } from './tools/common.ts'
import { resolveObjects } from './tools/index.ts'
import type { Vec } from './vector.ts'
import { editablePolygon } from './polygonEdit.ts'

type AngleStep = 'choose' | 'edit'
type Choice = ({ kind: 'angle'; pick: AnglePick; pending: Construction[]; step?: AngleStep } | { kind: 'length'; pick: LengthPick }) &
  { fixed: MeasureSide; draft: string }
type Edit = { document: DocumentV2; id: string }
export type CanvasMeasurement = BoardMeasureEditorProps & {
  anchor: Vec; vertex: Vec; handles: [Vec, Vec]; fixedRay?: Vec; activeArc?: Pixel[]
}

export function useMeasurementEditor(document: DocumentV2, results: Map<string, Result>, primitives: Primitive[],
  angles: HoverAngle[], onCommit: (edit: Edit) => void, onFit: (view: DocumentV2['view']) => void) {
  const [choice, setChoice] = useState<Choice | null>(null)
  const base = useMemo(() => choice?.kind === 'angle' && choice.pending.length
    ? { ...document, objects: [...document.objects, ...choice.pending] } : document, [choice, document])
  const resolved = useMemo(() => base === document ? results : resolveObjects(base.objects), [base, document, results])
  const details = useMemo(() => {
    const angle = choice?.kind === 'angle' ? describeAngle(base, resolved, choice.pick) : undefined
    const length = choice?.kind === 'length' ? describeLength(base, resolved, choice.pick) : undefined
    const shownSize = angle?.size ?? length?.size
    const size = !choice ? undefined : shownSize !== undefined && choice.draft === format(shownSize)
      ? shownSize * (length ? unitInCm[base.unit] : 1)
      : parseMeasurement(choice.draft, choice.kind === 'length' ? base.unit : undefined)
    const fixed = choice?.fixed ?? 0
    const edit = (side: MeasureSide): Edit => {
      if (!choice || size === undefined) throw new Error(length ? 'Nhập độ dài, ví dụ 5,5 cm hoặc 65 mm.' : 'Nhập số đo, ví dụ 90° hoặc 37,5°.')
      return choice.kind === 'angle' ? applyAngle(base, choice.pick, size, side === 0 ? 0 : 2) : applyLength(base, choice.pick, size, side)
    }
    const message = (failure: unknown) => failure instanceof Error ? failure.message : 'Chưa áp dụng được số đo.'
    let edited: Edit | undefined, error: string | undefined, alternate = false
    if (choice && size !== undefined) {
      try { edited = edit(fixed) }
      catch (failure) {
        const currentError = message(failure)
        error = currentError
        try { edit(fixed === 0 ? 1 : 0); alternate = true }
        catch (otherFailure) {
          const otherError = message(otherFailure)
          if (currentError !== otherError) {
            const reasons = fixed === 0 ? [currentError, otherError] : [otherError, currentError]
            error = ['Cả hai lựa chọn đều vướng ràng buộc.', ...reasons].join(' ')
          }
        }
      }
    }
    const constraint = choice?.kind === 'angle' ? angleConstraint(base, resolved, choice.pick)
      : choice ? lengthConstraint(base, resolved, choice.pick) : undefined
    let reading: Primitive[] = []
    if (choice?.kind === 'angle' && !angleMark(base.objects, choice.pick)) {
      try {
        const shown = keepAngleMark(base, choice.pick)
        reading = makeScene({ ...shown.document, objects: shown.document.objects.filter((item) => item.id === shown.id || choice.pending.includes(item)) },
          resolveObjects(shown.document.objects))
      } catch { /* Số đo chưa xác định tại vị trí hiện tại. */ }
    }
    let ghost: Primitive[] = []
    let previewFit: DocumentV2['view'] | undefined
    if (edited && size !== (shownSize ?? 0) * (length ? unitInCm[base.unit] : 1)) {
      const priorIds = new Set(primitives.map((item) => item.id))
      const next = resolveObjects(edited.document.objects)
      ghost = changedGeometry(primitives, makeScene(edited.document, next).filter((item) => priorIds.has(item.id)))
      const outside = ([x, y]: Pixel) => x < 0 || x > width || y < 0 || y > height
      if (angle && ghost.some((item) => item.kind === 'dot' ? outside(item.at) : item.kind === 'path' && item.interior && item.points.some(outside))) {
        previewFit = fitView(edited.document, next)
      }
    }
    const triangle = choice?.kind === 'angle' ? triangleCorner(base, resolved, choice.pick) : undefined
    return { angle, length, edit, edited, error, alternate, constraint, reading, ghost, previewFit, triangle }
  }, [choice, base, resolved, primitives])

  function openAngle(pick: AnglePick, pending: Construction[] = [], step?: AngleStep) {
    const staged = pending.length ? { ...document, objects: [...document.objects, ...pending] } : document
    const info = describeAngle(staged, pending.length ? resolveObjects(staged.objects) : results, pick)
    setChoice({ kind: 'angle', pick, pending, step, fixed: info.defaultFixed === 0 ? 0 : 1, draft: format(info.size) })
  }

  function openLength(pick: LengthPick) {
    const info = describeLength(document, results, pick)
    setChoice({ kind: 'length', pick, fixed: info.defaultFixed, draft: format(info.size) })
  }

  let editor: CanvasMeasurement | undefined
  if (choice && (details.angle || details.length)) {
    const { fixed, draft } = choice
    const shared = {
      fixed, draft,
      error: details.error, alternate: details.alternate,
      onFixed: (side: MeasureSide) => setChoice({ ...choice, fixed: side }),
      onDraft: (value: string) => setChoice({ ...choice, draft: value }),
      onClose: () => setChoice(null),
      onApply: () => onCommit(details.edited ?? details.edit(fixed)),
      lock: details.constraint && { label: details.constraint.label, onUnlock: () => {
        const next = details.constraint!.unlock()
        onCommit({ document: next, id: choice.kind === 'angle' ? angleMark(next.objects, choice.pick)?.id ?? '' : 'edge' in choice.pick ? choice.pick.edge : choice.pick.polygon })
      } },
    }
    if (choice.kind === 'angle' && details.angle) {
      const { angle, triangle } = details
      const polygonId = 'polygon' in choice.pick ? choice.pick.polygon : undefined
      const { project } = camera(document.view, 'plane')
      const [x, y] = project(angle.arms[1])
      const current = JSON.stringify(choice.pick)
      const choices = [{ id: current, label: `∠${angle.names.join('–')} · ${format(angle.size)}°`, pick: choice.pick, size: angle.size }]
      const actualRays = new Set([raySignature(angle.arms, angle.reflex)])
      for (const item of angles) {
        if (Math.hypot(item.vertex[0] - x, item.vertex[1] - y) > 1 || JSON.stringify(item.pick) === current) continue
        const other = describeAngle(document, results, item.pick)
        if (angle.ids[1] && other.ids[1] && angle.ids[1] !== other.ids[1]) continue
        const signature = raySignature(other.arms, other.reflex)
        if (actualRays.has(signature)) continue
        actualRays.add(signature)
        choices.push({ id: JSON.stringify(item.pick), label: `∠${other.names.join('–')} · ${format(other.size)}°`, pick: item.pick, size: other.size })
      }
      choices.sort((a, b) => a.size - b.size || a.label.localeCompare(b.label, 'vi'))
      const choosing = choice.step === 'choose' && choices.length > 1
      editor = {
        ...shared, kind: 'angle', caption: `∠${angle.names.join('–')}`, label: angle.label, anchor: angle.anchor,
        onFitPreview: details.previewFit && (() => onFit(details.previewFit!)),
        preset: polygonId && document.objects.some((object) => object.id === polygonId && !editablePolygon(object))
          ? 'Góc theo tính chất của hình mẫu.' : undefined,
        vertex: angle.arms[1], handles: [angle.arms[0], angle.arms[2]], fixedRay: choosing ? undefined : angle.arms[fixed === 0 ? 0 : 2],
        activeArc: choice.step && !choosing
          ? angles.find((item) => JSON.stringify(item.pick) === current)?.arc
            ?? markAngle(...angle.arms, false, 1, false, 34 / document.view.zoom, angle.reflex).paths[0].map((p) => {
              const [x, y] = project(p)
              return [x, y]
            })
          : undefined,
        onMeasure: () => onCommit(keepAngleMark(base, choice.pick)),
        onBisect: () => onCommit(constructBisector(base, choice.pick)),
        onTriangleLine: triangle && ((kind) => onCommit(constructTriangleLine(base, triangle, kind))),
        angles: choices.length > 1 ? {
          current, choices, choosing, vertex: angle.names[1],
          onShow: choice.step ? () => setChoice({ ...choice, step: 'choose' }) : undefined,
          onChoose: (id) => {
            const selected = choices.find((option) => option.id === id)
            if (id === current && choosing) setChoice({ ...choice, step: 'edit' })
            else if (selected) openAngle(selected.pick, [], choice.step ? 'edit' : undefined)
          },
        } : undefined,
      }
    } else if (choice.kind === 'length' && details.length) {
      const { length } = details
      editor = { ...shared, kind: 'length', unit: base.unit, label: length.label,
        anchor: length.anchor, vertex: length.ends[fixed], handles: length.ends,
        onMeasure: () => onCommit(showLength(base, choice.pick)) }
    }
  }
  return { editor, preview: editor?.angles?.choosing ? [] : details.ghost, reading: editor?.angles?.choosing ? [] : details.reading,
    openAngle, openLength, close: () => setChoice(null) }
}
