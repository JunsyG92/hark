-- Board hygiene (ClickUp-like « closed » handling): when a task was completed, and whether it is archived.
ALTER TABLE tasks ADD COLUMN completed_at TEXT;
ALTER TABLE tasks ADD COLUMN archived_at TEXT;

UPDATE tasks SET completed_at = updated_at WHERE "column" = 'done';

CREATE INDEX idx_tasks_archived ON tasks (archived_at);
