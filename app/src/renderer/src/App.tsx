import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ColumnView } from './components/ColumnView'
import { CelebrationToast } from './components/CelebrationToast'
import { MeetingsView, type FocusRequest } from './components/MeetingsView'
import { ProgressView } from './components/ProgressView'
import { celebrate, type Celebration } from './lib/progress'
import type { ProgressSummary } from './lib/api'
import { RecordingBar } from './components/RecordingBar'
import { SettingsPanel } from './components/SettingsPanel'
import { TaskCard } from './components/TaskCard'
import { TaskEditor } from './components/TaskEditor'
import { createApi, type Column, type Person, type PersonDraft, type Task } from './lib/api'
import { filterTasks, openCounts, parseFilter, personName, type TaskFilter } from './lib/people'
import { loadCollapsed, saveCollapsed, toggle } from './lib/collapse'
import { isOverdue, matchesSearch, sortTasks, todayIso, type SortMode } from './lib/listview'
import { ArchiveView } from './components/ArchiveView'
import { COLUMNS, findTask, groupTasks, moveInBoard, resolveDropTarget, type Board } from './lib/board'

export function App() {
  const api = useMemo(() => createApi(window.hark.api), [])
  const [board, setBoard] = useState<Board>(() => groupTasks([]))
  const [allTasks, setAllTasks] = useState<Task[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [filter, setFilterState] = useState<TaskFilter>('all')
  const [collapsed, setCollapsed] = useState<Set<Column>>(() => loadCollapsed())
  const [search, setSearch] = useState('')
  const [sortMode, setSortModeState] = useState<SortMode>(() => {
    try {
      const v = localStorage.getItem('hark.sort')
      return v === 'due' || v === 'priority' ? v : 'manual'
    } catch {
      return 'manual'
    }
  })
  const [archivedCount, setArchivedCount] = useState(0)
  const [showArchive, setShowArchive] = useState(false)
  const [entering, setEntering] = useState(true)
  const [pinned, setPinned] = useState(false)
  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people])
  const counts = useMemo(() => openCounts(allTasks), [allTasks])
  const [editing, setEditing] = useState<Task | null>(null)
  const [showSettings, setShowSettings] = useState(false)
  const [view, setView] = useState<'kanban' | 'meetings' | 'progress'>('kanban')
  const [party, setParty] = useState<Celebration | null>(null)
  const lastProgress = useRef<ProgressSummary | null>(null)
  const [progressOn, setProgressOn] = useState(true)
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null)
  const [dragged, setDragged] = useState<Task | null>(null)
  const [error, setError] = useState<string | null>(null)
  const dragOrigin = useRef<Column | null>(null)

  const reload = useCallback(async () => {
    try {
      const [tasks, team, archived] = await Promise.all([
        api.listTasks(),
        api.people().catch(() => [] as Person[]),
        api.archivedTasks().catch(() => [] as Task[]),
      ])
      setArchivedCount(Array.isArray(archived) ? archived.length : 0)
      setAllTasks(tasks)
      setPeople(team)
      setFilterState((f) => parseFilter(f, team))
      setBoard(groupTasks(tasks))
      setError(null)
    } catch (err) {
      setError(`Moteur injoignable : ${(err as Error).message}`)
    }
  }, [api])

  useEffect(() => {
    void reload()
    const offShown = window.hark.onShown(() => {
      setEntering(false) // replay the slide-in animation on every opening
      requestAnimationFrame(() => setEntering(true))
      void reload()
    })
    const offTasks = window.hark.onTasksChanged(() => void reload())
    return () => {
      offShown()
      offTasks()
    }
  }, [reload])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement
      if (e.key === 'Escape' && !editing && !showSettings) window.hark.hide()
      if (e.key === 'Escape') {
        setEditing(null)
        setShowSettings(false)
      }
      if (!typing && e.key === 'n') {
        e.preventDefault()
        setCollapsed((c) => {
          if (!c.has('todo')) return c
          const next = toggle(c, 'todo')
          saveCollapsed(next)
          return next
        })
        requestAnimationFrame(() => document.querySelector<HTMLInputElement>('[data-quick-add="todo"]')?.focus())
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing, showSettings])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  function onDragStart(e: DragStartEvent) {
    window.hark.dragging?.(true) // the panel must not hide while dragging
    const pos = findTask(board, String(e.active.id))
    dragOrigin.current = pos?.column ?? null
    setDragged(pos ? board[pos.column][pos.index]! : null)
  }

  function onDragOver(e: DragOverEvent) {
    if (!e.over) return
    const activeId = String(e.active.id)
    const target = resolveDropTarget(board, activeId, String(e.over.id))
    const current = findTask(board, activeId)
    if (target && current && target.column !== current.column) setBoard((b) => moveInBoard(b, activeId, target))
  }

  async function onDragEnd(e: DragEndEvent) {
    window.hark.dragging?.(false)
    setDragged(null)
    if (!e.over) return void reload()
    const activeId = String(e.active.id)
    const target = resolveDropTarget(board, activeId, String(e.over.id))
    if (!target) return
    const next = moveInBoard(board, activeId, target)
    setBoard(next)
    const final = findTask(next, activeId)!
    try {
      await api.moveTask(activeId, final.column, final.index)
      void refreshProgress(true)
    } catch (err) {
      setError((err as Error).message)
      await reload()
    }
  }

  const refreshProgress = useCallback(async (celebrateChanges: boolean) => {
    try {
      const next = await api.progress()
      setProgressOn(next.enabled)
      if (celebrateChanges) setParty(celebrate(lastProgress.current, next))
      lastProgress.current = next
    } catch {
      /* progress is optional: never block the board */
    }
  }, [api])

  useEffect(() => {
    void refreshProgress(false)
  }, [refreshProgress])

  async function create(column: Column, title: string) {
    // creating while filtered on a person assigns the new task to that person
    const assignee_id = filter.startsWith('person:') ? filter.slice('person:'.length) : undefined
    await api.createTask({ title, column, ...(assignee_id ? { assignee_id } : {}) })
    await reload()
  }

  function setFilter(next: TaskFilter) {
    setFilterState(next)
    try {
      localStorage.setItem('hark.filter', next)
    } catch {
      /* storage unavailable: the filter just isn't remembered */
    }
  }

  useEffect(() => {
    void Promise.resolve(window.hark.getSettings?.())
      .then((s) => s && setPinned(!s.hideOnBlur))
      .catch(() => undefined)
  }, [])

  async function togglePin() {
    const next = !pinned
    setPinned(next)
    try {
      await window.hark.setSettings({ hideOnBlur: !next })
    } catch {
      setPinned(!next)
    }
  }

  useEffect(() => {
    try {
      const saved = localStorage.getItem('hark.filter')
      if (saved) setFilterState(saved as TaskFilter)
    } catch {
      /* ignore */
    }
  }, [])

  function toggleColumn(col: Column) {
    setCollapsed((c) => {
      const next = toggle(c, col)
      saveCollapsed(next)
      return next
    })
  }

  async function createPerson(draft: PersonDraft): Promise<Person> {
    const person = await api.createPerson(draft)
    setPeople((p) => [...p, person])
    return person
  }

  const today = todayIso()
  const visible = useMemo(() => {
    const keep = new Set(filterTasks(allTasks, filter, today).map((t) => t.id))
    return Object.fromEntries(
      Object.entries(board).map(([c, ts]) => [
        c,
        sortTasks(
          ts.filter((t) => (filter === 'all' || keep.has(t.id)) && matchesSearch(t, search, t.assignee_id ? peopleById.get(t.assignee_id) : undefined)),
          sortMode,
        ),
      ]),
    ) as Board
  }, [board, allTasks, filter, search, sortMode, peopleById, today])
  const overdue = useMemo(() => allTasks.filter((t) => isOverdue(t, today)).length, [allTasks, today])

  function setSortMode(mode: SortMode) {
    setSortModeState(mode)
    try {
      localStorage.setItem('hark.sort', mode)
    } catch {
      /* not remembered */
    }
  }

  async function changeStatus(task: Task, column: Column) {
    try {
      await api.moveTask(task.id, column, board[column].length)
      await reload()
      void refreshProgress(true)
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function archive(task: Task) {
    try {
      await api.archiveTask(task.id)
      await reload()
    } catch (err) {
      setError((err as Error).message)
    }
  }

  async function archiveAllDone() {
    const ok = await window.hark.confirm({
      message: 'Archiver toutes les tâches terminées ?',
      detail: 'Elles quittent le tableau mais restent consultables et restaurables dans « Archivées ».',
      confirmLabel: 'Archiver',
    })
    if (!ok) return
    await api.archiveDone()
    await reload()
  }

  return (
    <div className={`panel${entering ? ' in' : ''}`}>
      <div className="surface app">
      <header className="head">
        <span className="brand" aria-hidden="true" />
        <nav className="tabs" aria-label="Vues">
          <button className={`tab${view === 'kanban' ? ' tab--on' : ''}`} onClick={() => setView('kanban')}>Kanban</button>
          <button className={`tab${view === 'meetings' ? ' tab--on' : ''}`} onClick={() => setView('meetings')}>Réunions</button>
          {progressOn && (
            <button className={`tab${view === 'progress' ? ' tab--on' : ''}`} onClick={() => setView('progress')}>Progrès</button>
          )}
        </nav>
        <span className="spacer" />
        <RecordingBar api={api} onError={setError} />
        <button
          className={`icon-btn${pinned ? ' icon-btn--on' : ''}`}
          title={pinned ? 'Épinglé : reste affiché quand tu cliques ailleurs' : 'Épingler (sinon le panneau se masque quand tu cliques ailleurs)'}
          aria-label="Épingler le panneau"
          aria-pressed={pinned}
          onClick={() => void togglePin()}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l-1 6 3 3H7l3-3z" /><path d="M12 16v4" /></svg>
        </button>
        <button className="icon-btn" title="Réglages" aria-label="Réglages" onClick={() => setShowSettings(true)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>
        </button>
        <button className="icon-btn" title="Masquer (Échap)" aria-label="Masquer" onClick={() => window.hark.hide()}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </header>
      {error && <div className="banner">{error}</div>}
      {view === 'progress' && progressOn ? (
        <ProgressView api={api} />
      ) : view === 'meetings' ? (
        <MeetingsView api={api} onError={setError} focusRequest={focusRequest} />
      ) : (
      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={(e) => void onDragEnd(e)} onDragCancel={() => {
        window.hark.dragging?.(false)
        void reload()
      }}>
        <div className="filterbar">
          <div className="filterbar__search">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M20 20l-4.2-4.2" /></svg>
            <input type="search" placeholder="Rechercher une tâche…" aria-label="Rechercher une tâche" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="filterbar__row">
            <svg className="filterbar__icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-6 8v6l-4-2v-4z" /></svg>
            <select className="filterbar__select" aria-label="Filtrer les tâches" value={filter} onChange={(e) => setFilter(e.target.value as TaskFilter)}>
              <option value="all">Toutes</option>
              <option value="mine">Mes tâches</option>
              <option value="overdue">En retard</option>
              <option value="today">Pour aujourd’hui</option>
              <option value="unassigned">Non assignées</option>
              {people.length > 0 && (
                <optgroup label="Équipe">
                  {people.map((p) => (
                    <option key={p.id} value={`person:${p.id}`}>
                      {personName(p)} ({counts.get(p.id) ?? 0})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
            <select className="filterbar__select" aria-label="Trier" value={sortMode} onChange={(e) => setSortMode(e.target.value as SortMode)}>
              <option value="manual">Ordre manuel</option>
              <option value="due">Par échéance</option>
              <option value="priority">Par priorité</option>
            </select>
            <span className="spacer" />
            {overdue > 0 && filter !== 'overdue' && (
              <button className="chip chip--late" onClick={() => setFilter('overdue')} title="Afficher les tâches en retard">
                {overdue} en retard
              </button>
            )}
            {filter !== 'all' && <button className="chip" onClick={() => setFilter('all')}>Tout afficher</button>}
          </div>
        </div>
        <main className="board">
          {COLUMNS.map((c) => (
            <ColumnView
              key={c.id}
              {...c}
              tasks={visible[c.id]}
              onOpen={setEditing}
              onCreate={create}
              people={peopleById}
              collapsed={collapsed.has(c.id) && !search}
              onToggle={toggleColumn}
              onStatus={(t, col) => void changeStatus(t, col)}
              onArchive={(t) => void archive(t)}
              onArchiveAll={() => void archiveAllDone()}
              archivedCount={archivedCount}
              onOpenArchive={() => setShowArchive(true)}
            />
          ))}
        </main>
        <DragOverlay>{dragged && <TaskCard task={dragged} overlay person={dragged.assignee_id ? peopleById.get(dragged.assignee_id) : undefined} />}</DragOverlay>
      </DndContext>
      )}
      {party && <CelebrationToast value={party} onDone={() => setParty(null)} />}
      <footer className="foot">
        <span className="keys">
          <span><kbd>Échap</kbd> masquer</span>
          {view === 'kanban' && <span><kbd>N</kbd> nouvelle tâche</span>}
          <span><kbd>Ctrl</kbd><kbd>Alt</kbd><kbd>K</kbd> ouvrir</span>
        </span>
      </footer>
      </div>
      {editing && (
        <TaskEditor
          key={editing.id}
          task={editing}
          onClose={() => setEditing(null)}
          people={people}
          onCreatePerson={createPerson}
          onOpenEvidence={(id, ms) => {
            setFocusRequest({ id, ms, nonce: Date.now() })
            setEditing(null)
            setView('meetings')
          }}
          onSave={async (patch) => {
            await api.updateTask(editing.id, patch)
            await reload()
          }}
          onDelete={async () => {
            await api.deleteTask(editing.id)
            await reload()
          }}
          onMove={async (column) => {
            await api.moveTask(editing.id, column, board[column].length)
            await reload()
            void refreshProgress(true)
          }}
          onArchive={async () => {
            await api.archiveTask(editing.id)
            await reload()
          }}
          onAccept={async () => {
            await api.moveTask(editing.id, 'todo', board.todo.length)
            await reload()
            void refreshProgress(true)
          }}
        />
      )}
      {showArchive && <ArchiveView api={api} onClose={() => setShowArchive(false)} onChanged={() => void reload()} />}
      {showSettings && (
        <SettingsPanel
          onClose={() => {
            setShowSettings(false)
            void refreshProgress(false) // the Progress tab may have been turned on/off
          }}
        />
      )}
    </div>
  )
}
