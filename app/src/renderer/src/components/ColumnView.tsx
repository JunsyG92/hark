import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { useState, type KeyboardEvent } from 'react'
import type { Column, Person, Task } from '../lib/api'
import { STATUS } from '../lib/listview'
import { TaskCard } from './TaskCard'

interface Props {
  id: Column
  label: string
  hint: string
  tasks: Task[]
  onOpen: (t: Task) => void
  onCreate: (column: Column, title: string) => Promise<void>
  people?: Map<string, Person>
  collapsed?: boolean
  onToggle?: (column: Column) => void
  onStatus?: (t: Task, c: Column) => void
  onArchive?: (t: Task) => void
  /** « Fait » only: archive every done task now / open the archive. */
  onArchiveAll?: () => void
  archivedCount?: number
  onOpenArchive?: () => void
}

/** One stacked, collapsible section of the side panel. A collapsed section still accepts drops. */
export function ColumnView({ id, label, hint, tasks, onOpen, onCreate, people, collapsed = false, onToggle, onStatus, onArchive, onArchiveAll, archivedCount = 0, onOpenArchive }: Props) {
  const { setNodeRef, isOver } = useDroppable({ id })
  const [draft, setDraft] = useState('')

  async function submit(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      setDraft('')
      e.currentTarget.blur()
      e.stopPropagation()
      return
    }
    if (e.key !== 'Enter' || !draft.trim()) return
    const title = draft.trim()
    setDraft('')
    await onCreate(id, title)
  }

  const mine = tasks.filter((t) => t.is_mine).length
  return (
    <section
      ref={setNodeRef}
      className={`column${isOver ? ' column--over' : ''}${collapsed ? ' column--collapsed' : ''}`}
      aria-label={label}
      data-column={id}
    >
      <div className="column__bar">
        <button
          type="button"
          className="column__header"
          aria-expanded={!collapsed}
          aria-controls={`col-${id}`}
          onClick={() => onToggle?.(id)}
        >
          <svg className="chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 4l4 4-4 4" /></svg>
          <h2 className="status-pill" style={{ ['--st' as string]: STATUS[id].color }}>{label}</h2>
          <span className="column__count">{tasks.length}</span>
          {id === 'to_validate' && mine > 0 && <span className="column__mine">{mine} pour toi</span>}
        </button>
        {id === 'done' && onArchiveAll && tasks.length > 0 && (
          <button type="button" className="chip column__action" title="Retirer toutes les tâches terminées du tableau (elles restent dans l’archive)" onClick={onArchiveAll}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="5" rx="1" /><path d="M5 9v10h14V9M10 13h4" /></svg>
            Tout archiver
          </button>
        )}
      </div>
      {!collapsed && (
        <div id={`col-${id}`} className="column__body">
          {hint && <p className="column__hint">{hint}</p>}
          <SortableContext items={tasks.map((t) => t.id)} strategy={verticalListSortingStrategy}>
            <div className="column__list">
              {tasks.map((t) => (
                <TaskCard key={t.id} task={t} onOpen={onOpen} person={t.assignee_id ? people?.get(t.assignee_id) : undefined} onStatus={onStatus} onArchive={onArchive} />
              ))}
              {tasks.length === 0 && <p className="column__empty">Rien ici.</p>}
              {id === 'done' && archivedCount > 0 && onOpenArchive && (
                <button type="button" className="column__archived" onClick={onOpenArchive}>
                  {archivedCount} tâche{archivedCount > 1 ? 's' : ''} archivée{archivedCount > 1 ? 's' : ''} · voir
                </button>
              )}
            </div>
          </SortableContext>
          {id !== 'to_validate' && (
            <input
              className="quick-add"
              data-quick-add={id}
              placeholder="+ Ajouter une tâche"
              value={draft}
              maxLength={200}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={submit}
            />
          )}
        </div>
      )}
    </section>
  )
}
