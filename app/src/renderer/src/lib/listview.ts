/** ClickUp-like list view helpers (pure). */
import type { Column, Person, Task } from './contracts.gen'

export const STATUS: Record<Column, { label: string; color: string }> = {
  to_validate: { label: 'À valider', color: 'var(--st-validate)' },
  todo: { label: 'À faire', color: 'var(--st-todo)' },
  in_progress: { label: 'En cours', color: 'var(--st-progress)' },
  done: { label: 'Fait', color: 'var(--st-done)' },
}

const DAY = 86_400_000
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']

function parseDay(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number]
  return Date.UTC(y, m - 1, d)
}

export type DueTone = 'late' | 'today' | 'soon' | 'later'

/** « Aujourd’hui », « Demain », « 5 déc. », with a tone (late = red, today = orange). Done tasks are never late. */
export function dueInfo(due: string | null, today: string, done = false): { label: string; tone: DueTone } | null {
  if (!due) return null
  const diff = Math.round((parseDay(due) - parseDay(today)) / DAY)
  const [, m, d] = due.split('-').map(Number) as [number, number, number]
  const label = diff === 0 ? 'Aujourd’hui' : diff === 1 ? 'Demain' : diff === -1 ? 'Hier' : `${d} ${MONTHS[m - 1]}`
  if (done) return { label, tone: 'later' }
  return { label, tone: diff < 0 ? 'late' : diff === 0 ? 'today' : diff <= 2 ? 'soon' : 'later' }
}

export function isOverdue(t: Task, today: string): boolean {
  return t.column !== 'done' && !!t.due && t.due < today
}

export function isDueToday(t: Task, today: string): boolean {
  return t.column !== 'done' && t.due === today
}

export type SortMode = 'manual' | 'due' | 'priority'

const PRIORITY_RANK = { high: 0, normal: 1, low: 2 } as const

/** Display order inside a status group. Manual = the board position (drag and drop). */
export function sortTasks(tasks: Task[], mode: SortMode): Task[] {
  if (mode === 'manual') return tasks
  const copy = [...tasks]
  if (mode === 'due') {
    copy.sort((a, b) => (a.due ?? '9999') .localeCompare(b.due ?? '9999') || a.position - b.position)
  } else {
    copy.sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.position - b.position)
  }
  return copy
}

function norm(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/** Search in title, description and assignee, accent-insensitive. */
export function matchesSearch(t: Task, query: string, person?: Person): boolean {
  const q = norm(query.trim())
  if (!q) return true
  const hay = norm([t.title, t.description, t.assignee, person ? `${person.first_name} ${person.last_name} ${person.email}` : ''].join(' '))
  return q.split(/\s+/).every((w) => hay.includes(w))
}

export function todayIso(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`
}
