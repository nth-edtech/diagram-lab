import type { ComponentPropsWithoutRef } from 'react'
import { StudioIcon, type StudioIconName } from './StudioIcon.tsx'

export function BoardButton({ label, compact, icon, ...props }: ComponentPropsWithoutRef<'button'> & {
  label: string; compact?: string; icon: StudioIconName
}) {
  return <button type="button" className="v2-board-button" aria-label={label} title={label} {...props}>
    <StudioIcon name={icon} />
    <span className={compact ? 'v2-board-full-label' : undefined}>{label}</span>
    {compact && <span className="v2-board-short-label" aria-hidden="true">{compact}</span>}
  </button>
}
