import { useCallback, useEffect, useState } from 'react'
import type { HarkApi, Task } from '../lib/api'
import { formatDateTime } from '../lib/meetings'
import { matchesSearch } from '../lib/listview'

/** Archived tasks: off the board, never lost. Restore or delete for good. */
export function ArchiveView({ api, onClose, onChanged }: { api: HarkApi; onClose: () => void; onChanged: () => void }) {
  const [tasks, setTasks] = useState<Task[] | null>(null)
  const [q, setQ] = useState('')
  const reload = useCallback(async () => setTasks(await api.archivedTasks()), [api])

  useEffect(() => {
    void reload()
  }, [reload])

  async function restore(t: Task) {
    await api.unarchiveTask(t.id)
    await reload()
    onChanged()
  }

  async function remove(t: Task) {
    const ok = await window.hark.confirm({ message: `Supprimer « ${t.title.slice(0, 80)} » ?`, detail: 'La tâche sera définitivement supprimée.', confirmLabel: 'Supprimer' })
    if (!ok) return
    await api.deleteTask(t.id)
    await reload()
  }

  const shown = (tasks ?? []).filter((t) => matchesSearch(t, q)).sort((a, b) => (b.archived_at ?? '').localeCompare(a.archived_at ?? ''))
  return (
    <div className="modal" role="dialog" aria-modal="true" aria-label="Tâches archivées" onMouseDown={onClose}>
      <div className="modal__panel archive" onMouseDown={(e) => e.stopPropagation()}>
        <div className="archive__head">
          <h2>Archivées</h2>
          <span className="faint">{tasks ? `${tasks.length} tâche${tasks.length > 1 ? 's' : ''}` : ''}</span>
          <span className="spacer" />
          <button className="icon-btn" aria-label="Fermer" onClick={onClose}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button>
        </div>
        <input type="search" placeholder="Rechercher dans l’archive…" aria-label="Rechercher dans l’archive" value={q} onChange={(e) => setQ(e.target.value)} />
        {tasks && shown.length === 0 && <p className="faint">Aucune tâche archivée{q ? ' ne correspond' : ''}.</p>}
        <ul className="archive__list">
          {shown.map((t) => (
            <li key={t.id}>
              <div className="archive__main">
                <span className="archive__title">{t.title}</span>
                <span className="faint">{t.completed_at ? `terminée le ${formatDateTime(t.completed_at)}` : `archivée le ${formatDateTime(t.archived_at ?? t.updated_at)}`}</span>
              </div>
              <button className="chip" onClick={() => void restore(t)}>Restaurer</button>
              <button className="chip chip--danger" onClick={() => void remove(t)}>Supprimer</button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
