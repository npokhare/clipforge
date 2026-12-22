import json
from pathlib import Path
from typing import Any, Dict

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel

from app.core.config import settings
from app.db.database import connect
from app.services import ai_video

router = APIRouter()


class Consent(BaseModel):
    consent: bool


def jobs_for(project_id: str):
    with connect() as db:
        return [dict(row) for row in db.execute("SELECT * FROM ai_video_jobs WHERE project_id=? ORDER BY created_at", (project_id,)).fetchall()]


@router.get("/{project_id}/ai-video/status")
def status(project_id: str):
    try:
        ai_video.get_project(project_id)
    except HTTPException:
        raise
    with connect() as db:
        row = db.execute("SELECT character_image_path FROM ai_video_plans WHERE project_id=?", (project_id,)).fetchone()
    configured_ffmpeg = ai_video.ffmpeg_executable()
    ffmpeg = ai_video.shutil.which(configured_ffmpeg) is not None or Path(configured_ffmpeg).is_file()
    return {"openai_configured": bool(settings.openai_api_key), "runway_configured": bool(settings.runway_api_key), "ffmpeg_ready": ffmpeg,
            "character_reference_ready": bool(row and row["character_image_path"] and Path(row["character_image_path"]).is_file()), "video_model": "Runway Gen-4 Turbo", "estimated_usd_per_second": 0.05}


@router.get("/{project_id}/ai-video")
def get_plan(project_id: str):
    try:
        row, plan = ai_video.load_plan(project_id)
    except ValueError:
        return {"plan": None, "character_reference_url": None, "jobs": jobs_for(project_id)}
    return {"plan": plan, "character_reference_url": f"/api/v1/projects/{project_id}/ai-video/character-reference" if row["character_image_path"] else None, "jobs": jobs_for(project_id)}


@router.post("/{project_id}/ai-video/plan")
def build_plan(project_id: str):
    try:
        plan = ai_video.generate_plan(project_id)
        return {"plan": plan, "character_reference_url": None, "jobs": jobs_for(project_id)}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.post("/{project_id}/ai-video/character-reference")
def create_character(project_id: str, body: Consent):
    if not body.consent:
        raise HTTPException(status_code=400, detail="Confirm image generation and its provider charge to continue.")
    try:
        ai_video.generate_character(project_id)
        row, plan = ai_video.load_plan(project_id)
        return {"plan": plan, "character_reference_url": f"/api/v1/projects/{project_id}/ai-video/character-reference", "jobs": jobs_for(project_id)}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.get("/{project_id}/ai-video/character-reference")
def character_reference(project_id: str):
    try:
        row, _ = ai_video.load_plan(project_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    path = Path(row["character_image_path"])
    if not path.is_file():
        raise HTTPException(status_code=404, detail="Character reference not generated.")
    return FileResponse(path, media_type="image/jpeg")


@router.post("/{project_id}/ai-video/scenes/{scene_index}/generate")
def generate_scene(project_id: str, scene_index: int, body: Consent):
    if not body.consent:
        raise HTTPException(status_code=400, detail="Confirm this paid scene render to continue.")
    try:
        return ai_video.generate_scene(project_id, scene_index)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.post("/{project_id}/ai-video/jobs/{job_id}/refresh")
def refresh(project_id: str, job_id: str):
    try:
        return ai_video.refresh_job(project_id, job_id)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@router.get("/{project_id}/ai-video/jobs")
def list_jobs(project_id: str):
    ai_video.get_project(project_id)
    return jobs_for(project_id)


@router.get("/{project_id}/ai-video/jobs/{job_id}/preview")
def preview_job(project_id: str, job_id: str):
    with connect() as db:
        row = db.execute("SELECT output_path,status FROM ai_video_jobs WHERE project_id=? AND id=?", (project_id, job_id)).fetchone()
    if not row or row["status"] != "completed" or not Path(row["output_path"]).is_file():
        raise HTTPException(status_code=404, detail="Generated scene is not ready.")
    return FileResponse(row["output_path"], media_type="video/mp4")


@router.post("/{project_id}/ai-video/assemble")
def assemble(project_id: str):
    try:
        path = ai_video.assemble(project_id)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return FileResponse(path, media_type="video/mp4", filename="clipforge-ai-video-draft.mp4")
