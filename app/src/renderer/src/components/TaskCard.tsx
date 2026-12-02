import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useState } from 'react'
import type { Column, Person, Task } from '../lib/api'
import { sourceLabel } from '../lib/board'
import { STATUS, dueInfo, todayIso } from '../lib/listview'
import { initials, personName } from '../lib/people'
import { StatusMenu } from './StatusMenu'

interface Props {
  task: Task
  onOpen?: (t: Task) => void
  overlay?: boolean
  person?: Person
  onStatus?: (t: Task, c: Column) => void
  onArchive?: (t: Task) => void
}

/** One row of the ClickUp-like list: status circle · title · flag · due · avatar. */
export function TaskCard({ task, onOpen, overlay = false, person, onStatus, onArchive }: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: task.id, disabled: overlay })
  const [menu, setMenu] = useState(false)
  const style = { transform: CSS.Transform.toString(transform), transition }
  const due = dueInfo(task.due, todayIso(), task.column === 'done')
  const done = task.column === 'done'
  return (
    <article
      ref={setNodeRef}
      style={style}
      className={`card${isDragging ? ' card--ghost' : ''}${overlay ? ' card--overlay' : ''}${task.is_mine ? ' card--mine' : ''}${done ? ' card--done' : ''}`}
      data-testid="task-card"
      {...attributes}
      {...listeners}
      onClick={() => onOpen?.(task)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onOpen?.(task)
        listeners?.onKeyDown?.(e)
      }}
    >
      <button
        type="button"
        className="status-btn"
        data-testid="status-btn"
        title={`Statut : ${STATUS[task.column].label} (cliquer pour changer)`}
        aria-label={`Statut : ${STATUS[task.column].label}`}
        aria-haspopup="menu"
        aria-expanded={menu}
        style={{ ['--st' as string]: STATUS[task.column].color }}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation()
          if (onStatus) setMenu((m) => !m)
        }}
      >
        {done ? (
          <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7" /><path d="M5 8.2l2 2 4-4.2" /></svg>
        ) : (
          <i className="status-dot status-dot--ring" data-status={task.column} />
        )}
      </button>
      <div className="card__main">
        <div className="card__title">{task.title}</div>
        {(task.is_mine || task.source !== 'manual') && (
          <div className="card__tags">
            {task.is_mine && <span className="pill pill--mine">moi</span>}
            {task.source !== 'manual' && <span className="pill pill--source">{sourceLabel(task.source)}</span>}
          </div>
        )}
      </div>
      <div className="card__side">
        {task.priority !== 'normal' && (
          <svg className={`flag flag--${task.priority}`} viewBox="0 0 16 16" role="img" aria-label={task.priority === 'high' ? 'Priorité haute' : 'Priorité basse'}>
            <path d="M3.5 14V2.5M3.5 3h8l-1.8 3 1.8 3h-8" />
          </svg>
        )}
        {due && <span className={`due due--${due.tone}`}>{due.label}</span>}
        {person ? (
          <span className="avatar" title={`${personName(person)}${person.email ? ` <${person.email}>` : ''}`}>{initials(person)}</span>
        ) : (
          task.assignee && <span className="avatar avatar--text" title={task.assignee}>{task.assignee.slice(0, 1).toUpperCase()}</span>
        )}
      </div>
      {menu && onStatus && (
        <StatusMenu
          current={task.column}
          onClose={() => setMenu(false)}
          onPick={(c) => {
            setMenu(false)
            if (c !== task.column) onStatus(task, c)
          }}
          onArchive={onArchive ? () => { setMenu(false); onArchive(task) } : undefined}
        />
      )}
    </article>
  )
}
