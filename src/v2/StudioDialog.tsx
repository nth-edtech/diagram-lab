import { useEffect, useRef, type ReactNode } from 'react'

export function StudioDialog({ label, onClose, children, variant }: {
  label: string; onClose: () => void; children: ReactNode; variant: 'library' | 'export' | 'settings'
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { if (element?.open) element.close() }
  }, [])
  return <dialog ref={dialog} aria-label={label} className={`v2-dialog v2-dialog-${variant}`}
    onCancel={(event) => { event.preventDefault(); onClose() }}
    onClick={(event) => { if (event.target === event.currentTarget) onClose() }}>
    {children}
  </dialog>
}
