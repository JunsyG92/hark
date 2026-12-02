import { useEffect, useRef } from 'react'
import type { Column } from '../lib/api'
import { STATUS } from '../lib/listview'

interface Props {
  current: Column
  onPick: (c: Column) => void
  onArchive?: () => void
  onClose: () => void
}

/** ClickUp-like status picker opened from the status circle of a task. */
export function StatusMenu({ current, onPick, onArchive, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('mousedown', away)
    window.addEventListener('keydown', esc, true)
    ref.current?.querySelector<HTMLButtonElement>('button')?.focus()
    return () => {
      document.removeEventListener('mousedown', away)
      window.removeEventListener('keydown', esc, true)
    }
  }, [onClose])

  return (
    <div ref={ref} className="status-menu" role="menu" aria-label="Changer le statut" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
      {(Object.keys(STATUS) as Column[]).map((c) => (
        <button key={c} role="menuitemradio" aria-checked={c === current} className={c === current ? 'on' : ''} onClick={() => onPick(c)}>
          <i className="status-dot" style={{ ['--st' as string]: STATUS[c].color }} data-status={c} />
          {STATUS[c].label}
          {c === current && <span className="status-menu__check">✓</span>}
        </button>
      ))}
      {onArchive && (
        <>
          <hr />
          <button role="menuitem" onClick={onArchive}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="5" rx="1" /><path d="M5 9v10h14V9M10 13h4" /></svg>
            Archiver
          </button>
        </>
      )}
    </div>
  )
}
