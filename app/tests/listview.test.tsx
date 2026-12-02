// @vitest-environment jsdom
import { DndContext } from '@dnd-kit/core'
import { SortableContext } from '@dnd-kit/sortable'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from '../src/renderer/src/App'
import { ArchiveView } from '../src/renderer/src/components/ArchiveView'
import { TaskCard } from '../src/renderer/src/components/TaskCard'
import { createApi } from '../src/renderer/src/lib/api'
import type { Task } from '../src/renderer/src/lib/contracts.gen'
import { dueInfo, isOverdue, matchesSearch, sortTasks, todayIso } from '../src/renderer/src/lib/listview'
import { filterTasks } from '../src/renderer/src/lib/people'

afterEach(cleanup)

function task(over: Partial<Task>): Task {
  return {
    id: 't', title: 'T', description: '', assignee: '', due: null, priority: 'normal', column: 'todo', position: 0,
    source: 'manual', evidence: null, is_mine: false, assignee_id: null, confidence: null, completed_at: null, archived_at: null,
    created_at: 'x', updated_at: 'x', ...over,
  }
}

describe('list view helpers', () => {
  it('due labels and tones (done tasks are never late)', () => {
    expect(dueInfo('2026-12-02', '2026-12-02')).toEqual({ label: 'Aujourd’hui', tone: 'today' })
    expect(dueInfo('2026-12-03', '2026-12-02')).toEqual({ label: 'Demain', tone: 'soon' })
    expect(dueInfo('2026-12-01', '2026-12-02')).toEqual({ label: 'Hier', tone: 'late' })
    expect(dueInfo('2026-11-20', '2026-12-02')).toEqual({ label: '20 nov.', tone: 'late' })
    expect(dueInfo('2027-01-15', '2026-12-02')).toEqual({ label: '15 janv.', tone: 'later' })
    expect(dueInfo('2026-11-20', '2026-12-02', true)!.tone).toBe('later')
    expect(dueInfo(null, '2026-12-02')).toBeNull()
    expect(todayIso(new Date(2026, 11, 2))).toBe('2026-12-02')
  })

  it('sorting by due date / priority keeps manual order otherwise', () => {
    const ts = [task({ id: 'a', position: 0 }), task({ id: 'b', due: '2026-12-10', priority: 'low', position: 1 }), task({ id: 'c', due: '2026-12-05', priority: 'high', position: 2 })]
    expect(sortTasks(ts, 'manual').map((t) => t.id)).toEqual(['a', 'b', 'c'])
    expect(sortTasks(ts, 'due').map((t) => t.id)).toEqual(['c', 'b', 'a']) // no date last
    expect(sortTasks(ts, 'priority').map((t) => t.id)).toEqual(['c', 'a', 'b'])
  })

  it('search is accent-insensitive across title, description, assignee and person', () => {
    const t = task({ title: 'Préparer le budget', description: 'pour la réunion', assignee: 'Zoé' })
    expect(matchesSearch(t, 'preparer')).toBe(true)
    expect(matchesSearch(t, 'budget reunion')).toBe(true)
    expect(matchesSearch(t, 'zoe')).toBe(true)
    expect(matchesSearch(t, 'devis')).toBe(false)
    expect(matchesSearch(task({}), 'durand', { id: 'p', first_name: 'Paul', last_name: 'Durand', email: '', created_at: 'x' })).toBe(true)
  })

  it('overdue and today filters ignore done tasks', () => {
    const ts = [task({ id: 'late', due: '2026-11-30' }), task({ id: 'today', due: '2026-12-02' }), task({ id: 'doneLate', due: '2026-11-01', column: 'done' })]
    expect(filterTasks(ts, 'overdue', '2026-12-02').map((t) => t.id)).toEqual(['late'])
    expect(filterTasks(ts, 'today', '2026-12-02').map((t) => t.id)).toEqual(['today'])
    expect(isOverdue(ts[2]!, '2026-12-02')).toBe(false)
  })
})

describe('task row', () => {
  function row(t: Task, props: Partial<Parameters<typeof TaskCard>[0]> = {}) {
    return render(
      <DndContext>
        <SortableContext items={[t.id]}>
          <TaskCard task={t} {...props} />
        </SortableContext>
      </DndContext>,
    )
  }

  it('status circle opens a status menu; picking moves without opening the task', async () => {
    const onStatus = vi.fn()
    const onOpen = vi.fn()
    row(task({ title: 'Relancer', due: '2020-01-01', priority: 'high' }), { onStatus, onOpen })
    expect(screen.getByLabelText('Priorité haute')).toBeTruthy()
    expect(document.querySelector('.due--late')).toBeTruthy()
    fireEvent.click(screen.getByTestId('status-btn'))
    expect(screen.getByRole('menu', { name: 'Changer le statut' })).toBeTruthy()
    fireEvent.click(screen.getByRole('menuitemradio', { name: /En cours/ }))
    expect(onStatus).toHaveBeenCalledWith(expect.objectContaining({ title: 'Relancer' }), 'in_progress')
    expect(onOpen).not.toHaveBeenCalled()
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('archive from the status menu; Escape closes it', () => {
    const onArchive = vi.fn()
    row(task({}), { onStatus: vi.fn(), onArchive })
    fireEvent.click(screen.getByTestId('status-btn'))
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(screen.getByTestId('status-btn'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archiver' }))
    expect(onArchive).toHaveBeenCalled()
  })
})

function bridge(tasks: Task[], archived: Task[] = []) {
  const calls: { method: string; path: string }[] = []
  const api = vi.fn(async (req: { method: string; path: string }) => {
    calls.push(req)
    if (req.path === '/v1/tasks?archived=true') return { status: 200, body: archived }
    if (req.path === '/v1/tasks' && req.method === 'GET') return { status: 200, body: tasks }
    if (req.path === '/v1/tasks/archive-done') return { status: 200, body: { archived: 1 } }
    if (req.path === '/v1/recording/status') return { status: 200, body: { recording: false, elapsed_s: 0, warnings: [] } }
    return { status: 200, body: [] }
  })
  window.hark = {
    api, confirm: vi.fn(async () => true), hide: vi.fn(), onShown: () => () => {}, onTasksChanged: () => () => {},
    onRecordingChanged: () => () => {}, platform: 'linux',
  } as unknown as Window['hark']
  return calls
}

describe('board (ClickUp-like)', () => {
  it('search filters rows, the overdue chip filters late tasks, « Tout archiver » asks first', async () => {
    const today = todayIso()
    const calls = bridge([
      task({ id: 'a', title: 'Préparer la démo' }),
      task({ id: 'b', title: 'Envoyer le devis', due: '2020-01-01' }),
      task({ id: 'c', title: 'Vieux truc fini', column: 'done', completed_at: today }),
    ], [task({ id: 'z', title: 'Archivée', archived_at: today })])
    await act(async () => void render(<App />))
    expect(await screen.findByText('Préparer la démo')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Rechercher une tâche'), { target: { value: 'devis' } })
    expect(screen.queryByText('Préparer la démo')).toBeNull()
    expect(screen.getByText('Envoyer le devis')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Rechercher une tâche'), { target: { value: '' } })
    await act(async () => fireEvent.click(screen.getByText('1 en retard')))
    expect(screen.queryByText('Préparer la démo')).toBeNull()
    expect(screen.getByText('1 tâche archivée · voir')).toBeTruthy()
    await act(async () => fireEvent.click(screen.getByText('Tout afficher')))
    await act(async () => fireEvent.click(screen.getByText('Tout archiver')))
    expect(window.hark.confirm).toHaveBeenCalled()
    await waitFor(() => expect(calls.some((c) => c.path === '/v1/tasks/archive-done')).toBe(true))
  })
})

describe('archive view', () => {
  it('lists archived tasks, restores, and deletes only after confirmation', async () => {
    const restored: string[] = []
    const calls: string[] = []
    const api = vi.fn(async (req: { method: string; path: string }) => {
      calls.push(`${req.method} ${req.path}`)
      if (req.path === '/v1/tasks?archived=true') return { status: 200, body: [task({ id: 'z', title: 'Archivée', archived_at: '2026-11-20T10:00:00Z', completed_at: '2026-11-10T10:00:00Z' })] }
      return { status: 200, body: null }
    })
    window.hark = { api, confirm: vi.fn(async () => false) } as unknown as Window['hark']
    await act(async () => void render(<ArchiveView api={createApi(api)} onClose={() => {}} onChanged={() => restored.push('x')} />))
    expect(await screen.findByText('Archivée')).toBeTruthy()
    expect(screen.getByText(/terminée le 10\/11\/2026/)).toBeTruthy()
    await act(async () => fireEvent.click(screen.getByText('Supprimer')))
    expect(calls).not.toContain('DELETE /v1/tasks/z') // refused in the confirmation
    await act(async () => fireEvent.click(screen.getByText('Restaurer')))
    expect(calls).toContain('POST /v1/tasks/z/unarchive')
    expect(restored).toEqual(['x'])
  })
})
