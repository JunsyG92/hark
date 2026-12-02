"""Board hygiene: completed_at, archive / unarchive, auto-archive of old done tasks."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from hark_engine.api import create_app
from hark_engine.events import EventBus
from hark_engine.models import Column, TaskCreate, TaskMove
from hark_engine.store import Database, TaskRepository


def test_completed_at_follows_the_done_column(db: Database):
    repo = TaskRepository(db)
    t = repo.create(TaskCreate(title="A"))
    assert t.completed_at is None
    done = repo.move(t.id, TaskMove(column=Column.DONE, index=0))
    assert done.completed_at is not None
    again = repo.move(t.id, TaskMove(column=Column.DONE, index=0))  # reordering inside « Fait »
    assert again.completed_at == done.completed_at  # keeps the original completion time
    back = repo.move(t.id, TaskMove(column=Column.TODO, index=0))
    assert back.completed_at is None


def test_archive_keeps_the_task_but_takes_it_off_the_board(db: Database):
    repo = TaskRepository(db)
    t = repo.create(TaskCreate(title="A"))
    repo.archive(t.id)
    assert repo.list() == [] and [x.id for x in repo.list(archived=True)] == [t.id]
    assert len(repo.list(archived=None)) == 1 and repo.archived_count() == 1
    restored = repo.unarchive(t.id)
    assert restored.archived_at is None and [x.id for x in repo.list()] == [t.id]


def test_auto_archive_only_old_done_tasks(db: Database):
    repo = TaskRepository(db)
    old = repo.move(repo.create(TaskCreate(title="old")).id, TaskMove(column=Column.DONE, index=0))
    recent = repo.move(
        repo.create(TaskCreate(title="recent")).id, TaskMove(column=Column.DONE, index=0)
    )
    todo = repo.create(TaskCreate(title="todo"))
    with db.tx() as conn:
        conn.execute(
            "UPDATE tasks SET completed_at = ? WHERE id = ?",
            ((datetime.now(UTC) - timedelta(days=10)).isoformat(), old.id),
        )
    assert repo.archive_done(older_than_days=7) == 1
    board = {x.title for x in repo.list()}
    assert board == {"recent", "todo"} and recent.id and todo.id
    assert repo.archive_done() == 1  # « archive everything done » now
    assert {x.title for x in repo.list()} == {"todo"}


def test_archive_api_scopes_validation_and_auto_archive(db: Database, tmp_path):
    app = create_app(db, "tok", EventBus(), data_dir=tmp_path)
    c = TestClient(app, headers={"Authorization": "Bearer tok"})
    anon = TestClient(app)
    t = c.post("/v1/tasks", json={"title": "Écrire le CR"}).json()
    assert anon.post(f"/v1/tasks/{t['id']}/archive").status_code == 401
    assert anon.post("/v1/tasks/archive-done").status_code == 401
    assert c.post("/v1/tasks/unknown/archive").status_code == 404
    assert c.post(f"/v1/tasks/{t['id']}/archive").json()["archived_at"] is not None
    assert c.get("/v1/tasks").json() == []
    assert [x["id"] for x in c.get("/v1/tasks", params={"archived": True}).json()] == [t["id"]]
    assert c.post(f"/v1/tasks/{t['id']}/unarchive").json()["archived_at"] is None
    # board settings
    assert c.get("/v1/settings/board").json() == {"archive_done_after_days": 7}
    assert c.patch("/v1/settings/board", json={"archive_done_after_days": -1}).status_code == 422
    assert c.patch("/v1/settings/board", json={"foo": 1}).status_code == 422
    assert anon.patch("/v1/settings/board", json={"archive_done_after_days": 3}).status_code == 401
    # auto-archive happens when the board is listed
    c.post(f"/v1/tasks/{t['id']}/move", json={"column": "done", "index": 0})
    with db.tx() as conn:
        conn.execute("UPDATE tasks SET completed_at = '2000-01-01T00:00:00+00:00'")
    assert c.get("/v1/tasks").json() == []
    c.post(f"/v1/tasks/{t['id']}/unarchive")
    c.patch("/v1/settings/board", json={"archive_done_after_days": 0})  # 0 = never
    assert len(c.get("/v1/tasks").json()) == 1
    assert c.post("/v1/tasks/archive-done").json() == {"archived": 1}
