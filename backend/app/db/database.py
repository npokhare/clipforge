import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

from app.core.config import settings


@contextmanager
def connect() -> Iterator[sqlite3.Connection]:
    database_path: Path = settings.database_path
    database_path.parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(database_path)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def initialize_database() -> None:
    with connect() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS projects (
            id TEXT PRIMARY KEY, topic TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
            creative_instructions TEXT NOT NULL DEFAULT '', audience TEXT NOT NULL DEFAULT '', format TEXT NOT NULL,
            target_duration TEXT NOT NULL,
            content_style TEXT NOT NULL, sources TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL,
            strategy_status TEXT NOT NULL DEFAULT 'not_configured', strategy_json TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL
        )""")
        project_columns = {row["name"] for row in db.execute("PRAGMA table_info(projects)").fetchall()}
        if "creative_instructions" not in project_columns:
            db.execute("ALTER TABLE projects ADD COLUMN creative_instructions TEXT NOT NULL DEFAULT ''")
        if "strategy_status" not in project_columns:
            db.execute("ALTER TABLE projects ADD COLUMN strategy_status TEXT NOT NULL DEFAULT 'not_configured'")
        if "strategy_json" not in project_columns:
            db.execute("ALTER TABLE projects ADD COLUMN strategy_json TEXT NOT NULL DEFAULT '{}'")
        db.execute("""CREATE TABLE IF NOT EXISTS pipeline_runs (
            id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id),
            stage TEXT NOT NULL, status TEXT NOT NULL, result TEXT NOT NULL DEFAULT '{}',
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL
        )""")
        db.execute("""CREATE TABLE IF NOT EXISTS clips (
            id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            asset_id TEXT,
            source_creator TEXT NOT NULL, source_title TEXT NOT NULL, source_url TEXT NOT NULL DEFAULT '',
            preview_url TEXT NOT NULL DEFAULT '', thumbnail_url TEXT NOT NULL DEFAULT '',
            start_seconds REAL NOT NULL, end_seconds REAL NOT NULL, transcript TEXT NOT NULL DEFAULT '',
            reaction_category TEXT NOT NULL DEFAULT 'Uncategorized', ai_score REAL,
            rights_status TEXT NOT NULL DEFAULT 'pending_verification', attribution TEXT NOT NULL DEFAULT '',
            permission_info TEXT NOT NULL DEFAULT '', review_status TEXT NOT NULL DEFAULT 'pending',
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL
        )""")
        clip_columns = {row["name"] for row in db.execute("PRAGMA table_info(clips)").fetchall()}
        if "asset_id" not in clip_columns:
            db.execute("ALTER TABLE clips ADD COLUMN asset_id TEXT")
        db.execute("""CREATE TABLE IF NOT EXISTS media_assets (
            id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            filename TEXT NOT NULL, stored_name TEXT NOT NULL UNIQUE, content_type TEXT NOT NULL,
            size_bytes INTEGER NOT NULL, duration_seconds REAL, rights_status TEXT NOT NULL,
            transcript_json TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'uploaded',
            error TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL
        )""")
        db.execute("""CREATE TABLE IF NOT EXISTS story_items (
            id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            kind TEXT NOT NULL, clip_id TEXT REFERENCES clips(id) ON DELETE CASCADE,
            text TEXT NOT NULL DEFAULT '', duration_seconds REAL NOT NULL DEFAULT 8, transition TEXT NOT NULL DEFAULT 'cut',
            position INTEGER NOT NULL
        )""")
        story_columns = {row["name"] for row in db.execute("PRAGMA table_info(story_items)").fetchall()}
        if "transition" not in story_columns:
            db.execute("ALTER TABLE story_items ADD COLUMN transition TEXT NOT NULL DEFAULT 'cut'")
        db.execute("""CREATE TABLE IF NOT EXISTS ai_video_plans (
            project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
            plan_json TEXT NOT NULL, character_image_path TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL
        )""")
        db.execute("""CREATE TABLE IF NOT EXISTS ai_video_jobs (
            id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
            scene_index INTEGER NOT NULL, provider_task_id TEXT NOT NULL DEFAULT '', status TEXT NOT NULL,
            output_path TEXT NOT NULL DEFAULT '', error TEXT NOT NULL DEFAULT '', cost_estimate REAL NOT NULL,
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL
        )""")


def encode_json(value: Any) -> str:
    return json.dumps(value, separators=(",", ":"))
