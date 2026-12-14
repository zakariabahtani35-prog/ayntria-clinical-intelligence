"""SQLite persistence for documents, auditable approvals, and research runs."""
from __future__ import annotations

import json
import os
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone

from . import config


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


@contextmanager
def connect():
    config.DATA_DIR.mkdir(parents=True, exist_ok=True, mode=0o700)
    db = sqlite3.connect(config.DATABASE_PATH, timeout=10)
    if config.DATABASE_PATH.exists():
        os.chmod(config.DATABASE_PATH, 0o600)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys=ON")
    db.execute("PRAGMA journal_mode=WAL")
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


def initialize() -> None:
    with connect() as db:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS documents (
            id TEXT PRIMARY KEY,
            organization_id TEXT NOT NULL,
            filename TEXT NOT NULL,
            media_type TEXT NOT NULL,
            sha256 TEXT NOT NULL,
            byte_size INTEGER NOT NULL,
            status TEXT NOT NULL CHECK(status IN ('pending_review','approved','rejected')),
            uploaded_by TEXT NOT NULL,
            reviewed_by TEXT,
            reviewed_at TEXT,
            created_at TEXT NOT NULL,
            extracted_chars INTEGER NOT NULL DEFAULT 0
        );
        CREATE TABLE IF NOT EXISTS chunks (
            id TEXT PRIMARY KEY,
            document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
            organization_id TEXT NOT NULL,
            chunk_index INTEGER NOT NULL,
            page_number INTEGER,
            section TEXT,
            text TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS chunks_org_doc ON chunks(organization_id,document_id);
        CREATE TABLE IF NOT EXISTS audit_events (
            id TEXT PRIMARY KEY,
            organization_id TEXT NOT NULL,
            actor TEXT NOT NULL,
            action TEXT NOT NULL,
            resource_id TEXT NOT NULL,
            details_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS research_runs (
            id TEXT PRIMARY KEY,
            organization_id TEXT NOT NULL,
            dataset_name TEXT NOT NULL,
            status TEXT NOT NULL,
            details_json TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        """)


def audit(db: sqlite3.Connection, actor: str, action: str, resource_id: str, details: dict) -> None:
    db.execute(
        "INSERT INTO audit_events VALUES(?,?,?,?,?,?,?)",
        (str(uuid.uuid4()), config.ORGANIZATION_ID, actor[:120], action,
         resource_id, json.dumps(details, ensure_ascii=False), utc_now()),
    )


def list_documents() -> list[dict]:
    with connect() as db:
        rows = db.execute(
            "SELECT id,filename,media_type,byte_size,status,uploaded_by,reviewed_by,reviewed_at,created_at,extracted_chars "
            "FROM documents WHERE organization_id=? ORDER BY created_at DESC",
            (config.ORGANIZATION_ID,),
        ).fetchall()
    return [dict(row) for row in rows]


def list_audit_events(limit: int = 100) -> list[dict]:
    with connect() as db:
        rows = db.execute(
            "SELECT actor,action,resource_id,details_json,created_at FROM audit_events "
            "WHERE organization_id=? ORDER BY created_at DESC LIMIT ?",
            (config.ORGANIZATION_ID, limit),
        ).fetchall()
    return [dict(row) | {"details": json.loads(row["details_json"])} for row in rows]
