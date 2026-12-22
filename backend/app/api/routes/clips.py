from datetime import datetime, timezone
from typing import Optional
from uuid import uuid4

from fastapi import APIRouter, HTTPException, Query

from app.db.database import connect
from app.models.clip import AUTHORIZED_RIGHTS, BulkReviewRequest, ClipCreate, ClipRead, ClipUpdate

router = APIRouter()


def _read(row) -> ClipRead:
    return ClipRead(
        id=row["id"], project_id=row["project_id"], source_creator=row["source_creator"],
        asset_id=row["asset_id"],
        source_title=row["source_title"], source_url=row["source_url"], preview_url=row["preview_url"],
        thumbnail_url=row["thumbnail_url"], start_seconds=row["start_seconds"], end_seconds=row["end_seconds"],
        transcript=row["transcript"], reaction_category=row["reaction_category"], ai_score=row["ai_score"],
        rights_status=row["rights_status"], attribution=row["attribution"], permission_info=row["permission_info"],
        review_status=row["review_status"], created_at=row["created_at"], updated_at=row["updated_at"],
    )


@router.get("", response_model=list[ClipRead])
def list_clips(project_id: Optional[str] = None, search: str = "", reaction: Optional[str] = None, rights: Optional[str] = None):
    clauses, params = [], []
    if project_id:
        clauses.append("project_id = ?"); params.append(project_id)
    if search:
        clauses.append("(source_creator LIKE ? OR source_title LIKE ? OR transcript LIKE ?)")
        params.extend([f"%{search}%"] * 3)
    if reaction:
        clauses.append("reaction_category = ?"); params.append(reaction)
    if rights:
        clauses.append("rights_status = ?"); params.append(rights)
    where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
    with connect() as db:
        rows = db.execute(f"SELECT * FROM clips {where} ORDER BY updated_at DESC", params).fetchall()
    return [_read(row) for row in rows]


@router.post("", response_model=ClipRead, status_code=201)
def create_clip(payload: ClipCreate):
    now, clip_id = datetime.now(timezone.utc), str(uuid4())
    values = payload.model_dump()
    if values["rights_status"] in AUTHORIZED_RIGHTS and not (values["attribution"].strip() or values["permission_info"].strip()):
        raise HTTPException(status_code=422, detail="Add attribution or permission evidence before marking footage authorized")
    with connect() as db:
        if db.execute("SELECT 1 FROM projects WHERE id = ?", (payload.project_id,)).fetchone() is None:
            raise HTTPException(status_code=404, detail="Project not found")
        if values["asset_id"] and db.execute("SELECT 1 FROM media_assets WHERE id=? AND project_id=?", (values["asset_id"], payload.project_id)).fetchone() is None:
            raise HTTPException(status_code=404, detail="Local video asset was not found in this project")
        db.execute("""INSERT INTO clips(id,project_id,asset_id,source_creator,source_title,source_url,preview_url,thumbnail_url,
            start_seconds,end_seconds,transcript,reaction_category,ai_score,rights_status,attribution,permission_info,
            review_status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (clip_id, values["project_id"], values["asset_id"], values["source_creator"], values["source_title"], values["source_url"],
             values["preview_url"], values["thumbnail_url"], values["start_seconds"], values["end_seconds"],
             values["transcript"], values["reaction_category"], values["ai_score"], values["rights_status"],
             values["attribution"], values["permission_info"], "pending", now.isoformat(), now.isoformat()))
        row = db.execute("SELECT * FROM clips WHERE id = ?", (clip_id,)).fetchone()
    return _read(row)


@router.patch("/{clip_id}", response_model=ClipRead)
def update_clip(clip_id: str, payload: ClipUpdate):
    changes = payload.model_dump(exclude_unset=True)
    with connect() as db:
        current = db.execute("SELECT * FROM clips WHERE id = ?", (clip_id,)).fetchone()
        if current is None:
            raise HTTPException(status_code=404, detail="Clip not found")
        start = changes.get("start_seconds", current["start_seconds"])
        end = changes.get("end_seconds", current["end_seconds"])
        if end <= start:
            raise HTTPException(status_code=422, detail="end_seconds must be greater than start_seconds")
        next_rights = changes.get("rights_status", current["rights_status"])
        attribution = changes.get("attribution", current["attribution"])
        permission_info = changes.get("permission_info", current["permission_info"])
        if next_rights in AUTHORIZED_RIGHTS and not ((attribution or "").strip() or (permission_info or "").strip()):
            raise HTTPException(status_code=422, detail="Add attribution or permission evidence before marking footage authorized")
        if changes:
            changes["updated_at"] = datetime.now(timezone.utc).isoformat()
            assignments = ", ".join(f"{key} = ?" for key in changes)
            db.execute(f"UPDATE clips SET {assignments} WHERE id = ?", [*changes.values(), clip_id])
        row = db.execute("SELECT * FROM clips WHERE id = ?", (clip_id,)).fetchone()
    return _read(row)


@router.post("/bulk-review")
def bulk_review_clips(payload: BulkReviewRequest):
    clip_ids = list(dict.fromkeys(payload.clip_ids))
    placeholders = ",".join("?" for _ in clip_ids)
    with connect() as db:
        rows = db.execute(f"SELECT id,project_id,rights_status,attribution,permission_info FROM clips WHERE id IN ({placeholders})", clip_ids).fetchall()
        if len(rows) != len(clip_ids) or any(row["project_id"] != payload.project_id for row in rows):
            raise HTTPException(status_code=404, detail="One or more selected clips are not in this project.")
        if payload.review_status == "accepted" and any(row["rights_status"] not in AUTHORIZED_RIGHTS or not (row["attribution"].strip() or row["permission_info"].strip()) for row in rows):
            raise HTTPException(status_code=403, detail="Bulk accept requires every selected clip to have authorized, documented rights.")
        now = datetime.now(timezone.utc).isoformat()
        db.executemany("UPDATE clips SET review_status=?,updated_at=? WHERE id=?", [(payload.review_status, now, clip_id) for clip_id in clip_ids])
    return {"updated": len(clip_ids), "review_status": payload.review_status}
