import asyncio
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal, Optional, Union
from uuid import uuid4

from fastapi import APIRouter, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse

from app.core.config import settings
from app.db.database import connect, encode_json
from app.models.clip import AUTHORIZED_RIGHTS
from app.models.media import MediaAnalysisConsent, MediaAssetRead, MediaProductionRequest, RightsAssertion
from app.models.media_analysis import ClipCandidate
from app.agents import AgentContext
from app.services.pipeline import pipeline_service
from app.services.media_analysis import MediaAnalysisError, analyze_video_visuals, ffmpeg_executable, video_duration_seconds

router = APIRouter(prefix="/media", tags=["local media"])
MAX_VIDEO_BYTES = 16 * 1024 * 1024 * 1024
SUPPORTED_EXTENSIONS = {".mp4", ".mov", ".m4v", ".mkv", ".webm", ".avi"}
CONTENT_TYPES = {".mp4": "video/mp4", ".mov": "video/quicktime", ".m4v": "video/mp4", ".mkv": "video/x-matroska", ".webm": "video/webm", ".avi": "video/x-msvideo"}


def _media_directory() -> Path:
    directory = (settings.database_path.parent / "media").resolve()
    directory.mkdir(parents=True, exist_ok=True)
    return directory


def _asset_path(stored_name: str) -> Path:
    directory = _media_directory()
    path = (directory / stored_name).resolve()
    if path.parent != directory or not path.is_file():
        raise HTTPException(status_code=404, detail="Local video file is unavailable.")
    return path


def _read_asset(row, candidate_count: Optional[int] = None) -> MediaAssetRead:
    count = candidate_count
    if count is None:
        with connect() as db:
            count = db.execute("SELECT COUNT(*) AS count FROM clips WHERE asset_id=?", (row["id"],)).fetchone()["count"]
    return MediaAssetRead(id=row["id"], project_id=row["project_id"], filename=row["filename"],
        content_type=row["content_type"], size_bytes=row["size_bytes"], duration_seconds=row["duration_seconds"],
        rights_status=row["rights_status"], status=row["status"], candidate_count=count, error=row["error"],
        created_at=row["created_at"], updated_at=row["updated_at"])


def _get_asset(asset_id: str):
    with connect() as db:
        row = db.execute("SELECT * FROM media_assets WHERE id=?", (asset_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Uploaded video not found.")
    return row


@router.get("/status")
def media_status() -> dict[str, bool]:
    try:
        ffmpeg_executable()
        ffmpeg_ready = True
    except MediaAnalysisError:
        ffmpeg_ready = False
    return {"transcription_configured": bool(settings.openai_api_key), "ffmpeg_ready": ffmpeg_ready}


@router.get("/assets", response_model=list[MediaAssetRead])
def list_media_assets(project_id: str = Query(min_length=1)) -> list[MediaAssetRead]:
    with connect() as db:
        rows = db.execute("SELECT * FROM media_assets WHERE project_id=? ORDER BY created_at DESC", (project_id,)).fetchall()
        return [_read_asset(row, db.execute("SELECT COUNT(*) AS count FROM clips WHERE asset_id=?", (row["id"],)).fetchone()["count"]) for row in rows]


@router.post("/assets", response_model=MediaAssetRead, status_code=201)
async def upload_media_asset(
    project_id: str = Form(...),
    rights_status: RightsAssertion = Form(...),
    rights_confirmed: bool = Form(...),
    file: UploadFile = File(...),
) -> MediaAssetRead:
    if not rights_confirmed:
        raise HTTPException(status_code=422, detail="Confirm that you own or are authorized to use this video before importing it.")
    if not file.filename:
        raise HTTPException(status_code=422, detail="Choose a video file to import.")
    safe_name = Path(file.filename.replace("\\", "/")).name
    extension = Path(safe_name).suffix.lower()
    if extension not in SUPPORTED_EXTENSIONS:
        raise HTTPException(status_code=415, detail="Supported video formats: MP4, MOV, M4V, MKV, WebM, and AVI.")
    with connect() as db:
        if db.execute("SELECT 1 FROM projects WHERE id=?", (project_id,)).fetchone() is None:
            raise HTTPException(status_code=404, detail="Project not found.")

    asset_id = str(uuid4())
    stored_name = f"{asset_id}{extension}"
    directory = _media_directory()
    temporary_path = directory / f"{asset_id}.uploading"
    final_path = directory / stored_name
    size_bytes = 0
    try:
        with temporary_path.open("wb") as output:
            while chunk := await file.read(1024 * 1024):
                size_bytes += len(chunk)
                if size_bytes > MAX_VIDEO_BYTES:
                    raise HTTPException(status_code=413, detail="Video is larger than ClipForge's 16 GB per-file import limit.")
                output.write(chunk)
        if size_bytes == 0:
            raise HTTPException(status_code=422, detail="The selected video file is empty.")
        os.replace(temporary_path, final_path)
    except Exception:
        temporary_path.unlink(missing_ok=True)
        final_path.unlink(missing_ok=True)
        raise
    finally:
        await file.close()

    try:
        duration = await asyncio.to_thread(video_duration_seconds, final_path)
    except MediaAnalysisError:
        duration = None
    now = datetime.now(timezone.utc).isoformat()
    with connect() as db:
        db.execute("INSERT INTO media_assets(id,project_id,filename,stored_name,content_type,size_bytes,duration_seconds,rights_status,transcript_json,status,error,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (asset_id, project_id, safe_name, stored_name, CONTENT_TYPES[extension], size_bytes, duration, rights_status, "[]", "uploaded", "", now, now))
        row = db.execute("SELECT * FROM media_assets WHERE id=?", (asset_id,)).fetchone()
    return _read_asset(row, 0)


@router.get("/assets/{asset_id}/stream")
def stream_media_asset(asset_id: str) -> FileResponse:
    row = _get_asset(asset_id)
    path = _asset_path(row["stored_name"])
    return FileResponse(path, media_type=row["content_type"], content_disposition_type="inline", filename=row["filename"])


@router.post("/assets/{asset_id}/analyze", response_model=MediaAssetRead)
async def analyze_media_asset(asset_id: str, request: Request, consent: MediaAnalysisConsent) -> MediaAssetRead:
    if not consent.consent:
        raise HTTPException(status_code=422, detail="Explicit consent is required before sending extracted audio and transcript to OpenAI.")
    row = _get_asset(asset_id)
    if not settings.openai_api_key:
        raise HTTPException(status_code=503, detail="OpenAI transcription is not configured. Add OPENAI_API_KEY to backend/.env and restart ClipForge.")
    if not row["duration_seconds"]:
        raise HTTPException(status_code=422, detail="ClipForge could not read this video's duration. Try re-encoding it as MP4 or MOV.")
    path = _asset_path(row["stored_name"])
    now = datetime.now(timezone.utc).isoformat()
    with connect() as db:
        db.execute("UPDATE media_assets SET status='analyzing', error='', updated_at=? WHERE id=?", (now, asset_id))
    try:
        result = await pipeline_service.run_stage(
            "analyze",
            AgentContext(
                project_id=row["project_id"],
                topic=row["filename"],
                description="Generate timestamped clip suggestions from this user-authorized local video.",
                options={"media_path": str(path), "duration_seconds": row["duration_seconds"]},
            ),
        )
        transcript = result.data["transcript"]
        candidates = [ClipCandidate.model_validate(candidate) for candidate in result.data["clip_candidates"]]
    except MediaAnalysisError as exc:
        now = datetime.now(timezone.utc).isoformat()
        with connect() as db:
            db.execute("UPDATE media_assets SET status='failed', error=?, updated_at=? WHERE id=?", (str(exc), now, asset_id))
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    except Exception as exc:
        error = "Media analysis failed unexpectedly. Check the backend log and retry."
        now = datetime.now(timezone.utc).isoformat()
        with connect() as db:
            db.execute("UPDATE media_assets SET status='failed', error=?, updated_at=? WHERE id=?", (error, now, asset_id))
        raise HTTPException(status_code=502, detail=error) from exc

    now = datetime.now(timezone.utc)
    asset_url = f"{str(request.base_url).rstrip('/')}/api/v1/media/assets/{asset_id}/stream"
    rights_status = row["rights_status"]
    attribution = "Uploaded from your machine by the user."
    permission_info = "User confirmed this footage is their own." if rights_status == "user_owned" else "User confirmed permission to use and analyze this footage."
    with connect() as db:
        for candidate in candidates:
            db.execute("INSERT INTO clips(id,project_id,asset_id,source_creator,source_title,source_url,preview_url,thumbnail_url,start_seconds,end_seconds,transcript,reaction_category,ai_score,rights_status,attribution,permission_info,review_status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (str(uuid4()), row["project_id"], asset_id, "Your uploaded footage", row["filename"], "", asset_url, "",
                 candidate.start_seconds, candidate.end_seconds, candidate.transcript, candidate.reaction_category,
                 candidate.score, rights_status, attribution, permission_info, "pending", now.isoformat(), now.isoformat()))
        db.execute("UPDATE media_assets SET transcript_json=?,status='analyzed',error='',updated_at=? WHERE id=?",
            (encode_json(transcript), now.isoformat(), asset_id))
        saved = db.execute("SELECT * FROM media_assets WHERE id=?", (asset_id,)).fetchone()
        count = db.execute("SELECT COUNT(*) AS count FROM clips WHERE asset_id=?", (asset_id,)).fetchone()["count"]
    return _read_asset(saved, count)


@router.delete("/assets/{asset_id}", status_code=204)
def delete_media_asset(asset_id: str) -> None:
    row = _get_asset(asset_id)
    path = _media_directory() / row["stored_name"]
    with connect() as db:
        clip_rows = db.execute("SELECT id FROM clips WHERE asset_id=?", (asset_id,)).fetchall()
        for clip in clip_rows:
            db.execute("DELETE FROM story_items WHERE clip_id=?", (clip["id"],))
            db.execute("DELETE FROM clips WHERE id=?", (clip["id"],))
        db.execute("DELETE FROM media_assets WHERE id=?", (asset_id,))
    path.unlink(missing_ok=True)


@router.post("/assets/{asset_id}/visual-analysis")
async def analyze_media_visuals(asset_id: str, request: Request, consent: MediaAnalysisConsent) -> dict[str, Union[int, str]]:
    if not consent.consent:
        raise HTTPException(status_code=422, detail="Explicit consent is required before sending sampled frames to OpenAI.")
    row = _get_asset(asset_id)
    if not settings.openai_api_key:
        raise HTTPException(status_code=503, detail="OpenAI is not configured. Add OPENAI_API_KEY to backend/.env.")
    if not row["duration_seconds"]:
        raise HTTPException(status_code=422, detail="ClipForge could not read this video's duration.")
    path = _asset_path(row["stored_name"])
    try:
        with connect() as db:
            project = db.execute("SELECT topic,description,creative_instructions,strategy_json FROM projects WHERE id=?", (row["project_id"],)).fetchone()
        strategy = json.loads(project["strategy_json"] or "{}") if project else {}
        focus = " ".join(filter(None, [project["topic"] if project else "", project["description"] if project else "",
            project["creative_instructions"] if project else "", strategy.get("clip_selection_strategy", ""),
            strategy.get("editing_approach", "")]))
        moments = await analyze_video_visuals(path, row["duration_seconds"], focus)
    except MediaAnalysisError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    now = datetime.now(timezone.utc).isoformat()
    media_url = f"{str(request.base_url).rstrip('/')}/api/v1/media/assets/{asset_id}/stream"
    with connect() as db:
        for moment in moments:
            db.execute("""INSERT INTO clips(id,project_id,asset_id,source_creator,source_title,source_url,preview_url,thumbnail_url,
                start_seconds,end_seconds,transcript,reaction_category,ai_score,rights_status,attribution,permission_info,review_status,created_at,updated_at)
                VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
                (str(uuid4()), row["project_id"], asset_id, "Your uploaded footage", row["filename"], "", media_url, "",
                 moment.start_seconds, moment.end_seconds, f"[Visual moment] {moment.description}", moment.reaction_category,
                 moment.score, row["rights_status"], "Uploaded from your machine by the user.",
                 "User confirmed permission for visual analysis.", "pending", now, now))
    return {"visual_moments": len(moments), "message": "Sampled-frame visual analysis complete. Review each suggestion before story assembly."}


@router.post("/assets/{asset_id}/produce")
async def produce_local_draft(asset_id: str, request: Request, consent: MediaProductionRequest) -> FileResponse:
    if not consent.consent:
        raise HTTPException(status_code=422, detail="Consent to audio transcription is required before starting draft production.")
    if consent.include_visual_analysis and not consent.visual_consent:
        raise HTTPException(status_code=422, detail="Confirm visual-analysis consent or turn off visual analysis.")
    row = _get_asset(asset_id)
    if row["status"] != "analyzed":
        await analyze_media_asset(asset_id, request, MediaAnalysisConsent(consent=True))
    if consent.include_visual_analysis:
        with connect() as db:
            already_sampled = db.execute("SELECT 1 FROM clips WHERE asset_id=? AND transcript LIKE '[Visual moment]%' LIMIT 1", (asset_id,)).fetchone()
        if not already_sampled:
            await analyze_media_visuals(asset_id, request, MediaAnalysisConsent(consent=True))
    with connect() as db:
        # The user opted into draft production; AI may select its own candidates for this draft.
        db.execute("UPDATE clips SET review_status='accepted',updated_at=? WHERE asset_id=? AND review_status='pending' AND rights_status IN ('user_owned','permission_granted')",
            (datetime.now(timezone.utc).isoformat(), asset_id))
    from app.api.routes.story import auto_build_story, render_project
    auto_build_story(row["project_id"])
    rendered = await render_project(row["project_id"])
    rendered.headers["X-ClipForge-Production"] = "automated-draft"
    return rendered
