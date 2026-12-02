import { useEffect, useMemo, useState } from 'react'
import { createApi, type BoardSettings } from '../lib/api'

const CHOICES = [
  { value: 0, label: 'Jamais' },
  { value: 1, label: 'Après 1 jour' },
  { value: 3, label: 'Après 3 jours' },
  { value: 7, label: 'Après 7 jours' },
  { value: 14, label: 'Après 14 jours' },
  { value: 30, label: 'Après 30 jours' },
]

export function BoardSection() {
  const api = useMemo(() => createApi(window.hark.api), [])
  const [cfg, setCfg] = useState<BoardSettings | null>(null)

  useEffect(() => {
    void api.boardSettings().then(setCfg).catch(() => undefined)
  }, [api])

  if (!cfg) return null
  return (
    <fieldset className="detect">
      <legend>Tableau</legend>
      <p className="modal__source">
        Pour garder le tableau lisible, les tâches terminées sont archivées automatiquement : elles quittent le tableau mais
        restent consultables et restaurables (« Fait » → « … archivées · voir »). Rien n’est supprimé.
      </p>
      <label>
        Archiver les tâches terminées
        <select
          aria-label="Archiver les tâches terminées"
          value={cfg.archive_done_after_days}
          onChange={(e) => void api.patchBoardSettings({ archive_done_after_days: Number(e.target.value) }).then(setCfg)}
        >
          {(CHOICES.some((c) => c.value === cfg.archive_done_after_days) ? CHOICES : [...CHOICES, { value: cfg.archive_done_after_days, label: `Après ${cfg.archive_done_after_days} jours` }]).map((c) => (
            <option key={c.value} value={c.value}>{c.label}</option>
          ))}
        </select>
      </label>
    </fieldset>
  )
}
