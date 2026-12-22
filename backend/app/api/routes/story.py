from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from datetime import datetime
from pathlib import Path
from uuid import uuid4
import json
import tempfile

from app.db.database import connect
from app.models.clip import AUTHORIZED_RIGHTS
from app.models.story import StoryItem, StoryRead
from app.models.render import RenderPlan, RenderSegment
from app.core.config import settings
from app.services.rendering import ffmpeg_renderer

router = APIRouter()


@router.get("/projects/{project_id}/story", response_model=StoryRead)
def get_story(project_id: str):
    with connect() as db:
        if db.execute("SELECT 1 FROM projects WHERE id = ?", (project_id,)).fetchone() is None:
            raise HTTPException(status_code=404, detail="Project not found")
        rows = db.execute("SELECT * FROM story_items WHERE project_id = ? ORDER BY position", (project_id,)).fetchall()
    items = [StoryItem(id=row["id"], kind=row["kind"], clip_id=row["clip_id"], text=row["text"], duration_seconds=row["duration_seconds"], position=row["position"], transition=row["transition"]) for row in rows]
    return StoryRead(project_id=project_id, items=items, estimated_duration_seconds=sum(item.duration_seconds for item in items))


@router.put("/projects/{project_id}/story", response_model=StoryRead)
def save_story(project_id: str, items: list[StoryItem]):
    ordered = [item.model_copy(update={"position": index}) for index, item in enumerate(items)]
    with connect() as db:
        if db.execute("SELECT 1 FROM projects WHERE id = ?", (project_id,)).fetchone() is None:
            raise HTTPException(status_code=404, detail="Project not found")
        for item in ordered:
            if item.kind == "clip":
                if not item.clip_id:
                    raise HTTPException(status_code=422, detail="Clip story items require a clip_id")
                clip = db.execute("SELECT project_id, rights_status, review_status, attribution, permission_info FROM clips WHERE id = ?", (item.clip_id,)).fetchone()
                if clip is None or clip["project_id"] != project_id:
                    raise HTTPException(status_code=422, detail="Clip must belong to this project")
                if clip["rights_status"] not in AUTHORIZED_RIGHTS:
                    raise HTTPException(status_code=403, detail="Pending or unauthorized footage cannot be added to a story")
                if clip["review_status"] != "accepted":
                    raise HTTPException(status_code=403, detail="A clip must be accepted in review before story assembly")
                if not (clip["attribution"].strip() or clip["permission_info"].strip()):
                    raise HTTPException(status_code=403, detail="Rights evidence must be recorded before story assembly")
            elif item.clip_id:
                raise HTTPException(status_code=422, detail="Only clip story items may reference footage")
        db.execute("DELETE FROM story_items WHERE project_id = ?", (project_id,))
        db.executemany("INSERT INTO story_items(id,project_id,kind,clip_id,text,duration_seconds,transition,position) VALUES(?,?,?,?,?,?,?,?)",
            [(item.id, project_id, item.kind, item.clip_id, item.text, item.duration_seconds, item.transition, item.position) for item in ordered])
    return StoryRead(project_id=project_id, items=ordered, estimated_duration_seconds=sum(item.duration_seconds for item in ordered))


@router.get("/projects/{project_id}/export/preflight")
def export_preflight(project_id: str):
    with connect() as db:
        if db.execute("SELECT 1 FROM projects WHERE id = ?", (project_id,)).fetchone() is None:
            raise HTTPException(status_code=404, detail="Project not found")
        rows = db.execute("""SELECT c.id, c.source_title, c.rights_status, c.review_status, c.attribution, c.permission_info
            FROM story_items s JOIN clips c ON c.id = s.clip_id WHERE s.project_id = ? AND s.kind = 'clip'""", (project_id,)).fetchall()
    blocked = [{"clip_id": row["id"], "source_title": row["source_title"], "rights_status": row["rights_status"], "review_status": row["review_status"]}
               for row in rows if row["rights_status"] not in AUTHORIZED_RIGHTS or row["review_status"] != "accepted" or not (row["attribution"].strip() or row["permission_info"].strip())]
    return {"eligible": not blocked, "clips_checked": len(rows), "blocked_clips": blocked,
            "message": "Rights preflight passed." if not blocked else "Remove pending or unauthorized footage before export."}


@router.post("/projects/{project_id}/render")
async def render_project(project_id: str) -> FileResponse:
    with connect() as db:
        if db.execute("SELECT 1 FROM projects WHERE id=?", (project_id,)).fetchone() is None:
            raise HTTPException(status_code=404, detail="Project not found.")
        items = db.execute("""SELECT s.kind,s.clip_id,c.asset_id,c.start_seconds,c.end_seconds,c.rights_status,c.review_status,
            c.attribution,c.permission_info,c.transcript,m.stored_name FROM story_items s LEFT JOIN clips c ON c.id=s.clip_id
            LEFT JOIN media_assets m ON m.id=c.asset_id WHERE s.project_id=? ORDER BY s.position""", (project_id,)).fetchall()
    if not items:
        raise HTTPException(status_code=422, detail="Add accepted video clips to the storyboard before rendering.")
    if any(item["kind"] != "clip" for item in items):
        raise HTTPException(status_code=422, detail="Opening, commentary, and ending cards are not included in this first renderer. Render a clips-only story for now.")
    blocked = [item for item in items if item["clip_id"] is None or item["rights_status"] not in AUTHORIZED_RIGHTS
        or item["review_status"] != "accepted" or not (item["attribution"] or item["permission_info"])
        or not item["asset_id"] or not item["stored_name"]]
    if blocked:
        raise HTTPException(status_code=403, detail="Rendering requires every story clip to be accepted, rights-cleared, documented, and backed by a local uploaded video.")
    media_directory = (settings.database_path.parent / "media").resolve()
    segments = []
    for item in items:
        source = (media_directory / item["stored_name"]).resolve()
        if source.parent != media_directory or not source.is_file():
            raise HTTPException(status_code=404, detail="A source video is missing from local media storage.")
        segments.append(RenderSegment(source_path=source, start_seconds=item["start_seconds"], end_seconds=item["end_seconds"]))
    output_directory = (settings.database_path.parent / "exports" / project_id).resolve()
    output_directory.mkdir(parents=True, exist_ok=True)
    filename = f"clipforge-{datetime.now().strftime('%Y%m%d-%H%M%S')}-{uuid4().hex[:6]}.mp4"
    subtitle_path = output_directory / f"{uuid4().hex}.srt"
    subtitles = []
    timeline = 0.0
    for item in items:
        transcript = (item["transcript"] or "").strip()
        duration = item["end_seconds"] - item["start_seconds"]
        if transcript and not transcript.startswith("[Visual moment]"):
            subtitles.extend(_srt_entries(transcript, timeline, timeline + duration))
        timeline += duration
    if subtitles:
        subtitles = [f"{index}\n{entry}" for index, entry in enumerate(subtitles, 1)]
        subtitle_path.write_text("\n\n".join(subtitles) + "\n", encoding="utf-8")
    plan = RenderPlan(project_id=project_id, output_path=output_directory / filename, segments=segments,
        subtitle_path=subtitle_path if subtitles else None)
    try:
        output = await ffmpeg_renderer.render(plan)
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    finally:
        subtitle_path.unlink(missing_ok=True)
    return FileResponse(output, media_type="video/mp4", filename=output.name)


def _srt_entries(text: str, start: float, end: float) -> list[str]:
    clean = " ".join(text.split())
    if not clean:
        return []
    parts = [clean[index:index + 90] for index in range(0, len(clean), 90)]
    entries = []
    span = max(1.0, end - start)
    for index, part in enumerate(parts):
        first = start + span * index / len(parts)
        last = start + span * (index + 1) / len(parts)
        entries.append(f"{_srt_time(first)} --> {_srt_time(last)}\n{part}")
    return entries


def _srt_time(seconds: float) -> str:
    milliseconds = int(max(0, seconds) * 1000)
    hours, remainder = divmod(milliseconds, 3_600_000)
    minutes, remainder = divmod(remainder, 60_000)
    whole_seconds, millis = divmod(remainder, 1000)
    return f"{hours:02}:{minutes:02}:{whole_seconds:02},{millis:03}"


@router.post("/projects/{project_id}/story/auto-build")
def auto_build_story(project_id: str):
    with connect() as db:
        project = db.execute("SELECT strategy_json FROM projects WHERE id=?", (project_id,)).fetchone()
        if project is None:
            raise HTTPException(status_code=404, detail="Project not found.")
        rows = db.execute("""SELECT c.id,c.asset_id,c.start_seconds,c.end_seconds,c.transcript,c.reaction_category,c.ai_score,
            c.rights_status,c.review_status,c.attribution,c.permission_info,m.stored_name
            FROM clips c JOIN media_assets m ON m.id=c.asset_id WHERE c.project_id=?
            AND c.review_status='accepted' AND c.rights_status IN ('user_owned','licensed','permission_granted','verified_public_domain')
            AND (trim(c.attribution)<>'' OR trim(c.permission_info)<>'') ORDER BY c.ai_score DESC,c.created_at""", (project_id,)).fetchall()
        if not rows:
            raise HTTPException(status_code=422, detail="Accept and rights-clear local clip suggestions in Clip Library before building the draft.")
        strategy = json.loads(project["strategy_json"] or "{}")
        try:
            desired_duration = min(600, max(30, int(strategy.get("target_duration_seconds", 90))))
        except (TypeError, ValueError):
            desired_duration = 90
        selected = []
        seen_categories = set()
        total = 0.0
        remaining = list(rows)
        while remaining and len(selected) < 24:
            best_index = None
            best_value = None
            for index, row in enumerate(remaining):
                length = row["end_seconds"] - row["start_seconds"]
                if total + length > desired_duration and selected:
                    continue
                if any(other["asset_id"] == row["asset_id"] and min(other["end_seconds"], row["end_seconds"]) - max(other["start_seconds"], row["start_seconds"]) > min(other["end_seconds"]-other["start_seconds"], length) * 0.65 for other in selected):
                    continue
                score = float(row["ai_score"] or 50)
                category_bonus = 18 if row["reaction_category"] not in seen_categories else 0
                value = score + category_bonus
                if best_value is None or value > best_value:
                    best_index, best_value = index, value
            if best_index is None:
                break
            choice = remaining.pop(best_index)
            selected.append(choice); seen_categories.add(choice["reaction_category"])
            total += choice["end_seconds"] - choice["start_seconds"]
        if not selected:
            raise HTTPException(status_code=422, detail="No accepted moments fit the draft duration. Increase the target or accept shorter clips.")
        db.execute("DELETE FROM story_items WHERE project_id=?", (project_id,))
        now = datetime.now().isoformat()
        items = []
        for position, row in enumerate(selected):
            item_id = str(uuid4())
            length = row["end_seconds"] - row["start_seconds"]
            db.execute("INSERT INTO story_items(id,project_id,kind,clip_id,text,duration_seconds,transition,position) VALUES(?,?,?,?,?,?,?,?)",
                (item_id, project_id, "clip", row["id"], "", length, "cut", position))
            items.append(StoryItem(id=item_id, kind="clip", clip_id=row["id"], duration_seconds=length, position=position, transition="cut"))
        db.execute("INSERT INTO pipeline_runs(id,project_id,stage,status,result,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
            (str(uuid4()), project_id, "edit", "ready", json.dumps({"summary": f"Selected {len(selected)} accepted local clips using their AI scores, category variety, and duplicate-overlap checks.", "target_duration_seconds": desired_duration, "selected_clip_ids": [row["id"] for row in selected]}), now, now))
    return {"project_id": project_id, "items": [item.model_dump(mode="json") for item in items],
        "estimated_duration_seconds": total, "selected_clip_count": len(selected), "target_duration_seconds": desired_duration,
        "message": "Draft storyboard built from accepted, rights-cleared clips using AI scores and category diversity. Review it before rendering."}


@router.post("/projects/{project_id}/story/auto-build-from-ai")
def auto_build_from_ai_suggestions(project_id: str):
    """Select this requested AI draft from pending visual suggestions and accept only clips used in it."""
    with connect() as db:
        project = db.execute("SELECT strategy_json FROM projects WHERE id=?", (project_id,)).fetchone()
        if project is None:
            raise HTTPException(status_code=404, detail="Project not found.")
        rows = db.execute("""SELECT c.id,c.asset_id,c.start_seconds,c.end_seconds,c.transcript,c.reaction_category,c.ai_score
            FROM clips c JOIN media_assets m ON m.id=c.asset_id WHERE c.project_id=?
            AND c.transcript LIKE '[Visual moment]%' AND c.review_status='pending'
            AND c.rights_status IN ('user_owned','licensed','permission_granted','verified_public_domain')
            AND (trim(c.attribution)<>'' OR trim(c.permission_info)<>'')
            ORDER BY c.ai_score DESC,c.created_at""", (project_id,)).fetchall()
        strategy = json.loads(project["strategy_json"] or "{}")
        try:
            duration = min(600, max(30, int(strategy.get("target_duration_seconds", 90))))
        except (TypeError, ValueError):
            duration = 90
        try:
            clip_limit = min(24, max(1, int(strategy.get("target_clip_count", 12))))
        except (TypeError, ValueError):
            clip_limit = 12
        selected, seen_categories, total = [], set(), 0.0
        remaining = list(rows)
        while remaining and len(selected) < clip_limit:
            best_index, best_value = None, None
            for index, row in enumerate(remaining):
                length = row["end_seconds"] - row["start_seconds"]
                if total + length > duration and selected:
                    continue
                overlaps = any(other["asset_id"] == row["asset_id"] and
                    min(other["end_seconds"], row["end_seconds"]) - max(other["start_seconds"], row["start_seconds"]) >
                    min(other["end_seconds"] - other["start_seconds"], length) * 0.65 for other in selected)
                if overlaps:
                    continue
                score = float(row["ai_score"] or 0)
                category_bonus = 18 if row["reaction_category"] not in seen_categories else 0
                value = score + category_bonus
                if best_value is None or value > best_value:
                    best_index, best_value = index, value
            if best_index is None:
                break
            choice = remaining.pop(best_index)
            selected.append(choice)
            seen_categories.add(choice["reaction_category"])
            total += choice["end_seconds"] - choice["start_seconds"]
        if not selected:
            raise HTTPException(status_code=422, detail="ClipForge found no rights-cleared visual moments that fit the production plan.")
        db.execute("DELETE FROM story_items WHERE project_id=?", (project_id,))
        now = datetime.now().isoformat()
        items = []
        for position, row in enumerate(selected):
            item_id = str(uuid4())
            length = row["end_seconds"] - row["start_seconds"]
            db.execute("UPDATE clips SET review_status='accepted',updated_at=? WHERE id=? AND review_status='pending'", (now, row["id"]))
            db.execute("INSERT INTO story_items(id,project_id,kind,clip_id,text,duration_seconds,transition,position) VALUES(?,?,?,?,?,?,?,?)",
                (item_id, project_id, "clip", row["id"], "", length, "cut", position))
            items.append(StoryItem(id=item_id, kind="clip", clip_id=row["id"], duration_seconds=length, position=position, transition="cut"))
        db.execute("INSERT INTO pipeline_runs(id,project_id,stage,status,result,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
            (str(uuid4()), project_id, "edit", "ready", json.dumps({"summary": f"ClipForge selected {len(items)} AI-scored scenic and candid moments. Only selected clips were accepted; other suggestions remain pending.", "target_duration_seconds": duration, "selected_clip_ids": [row["id"] for row in selected]}), now, now))
    return {"project_id": project_id, "items": [item.model_dump(mode="json") for item in items],
        "estimated_duration_seconds": total, "selected_clip_count": len(items), "target_duration_seconds": duration,
        "message": "ClipForge built the production draft from its highest-scoring, varied visual suggestions. Only clips in the draft were accepted."}
