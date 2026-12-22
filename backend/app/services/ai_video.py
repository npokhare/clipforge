import base64
import json
import mimetypes
import shutil
import subprocess
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict

from app.core.config import settings
from app.db.database import connect, encode_json
from app.api.routes.projects import get_project
from app.services.media_analysis import ffmpeg_executable


VIDEO_ROOT = Path(__file__).resolve().parents[2] / "data" / "generated"
RUNWAY = "https://api.dev.runwayml.com/v1"
RUNWAY_VERSION = "2024-11-06"


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def request_json(url: str, payload: Dict[str, Any], key: str, version: str = "") -> Dict[str, Any]:
    headers = {"Authorization": "Bearer " + key, "Content-Type": "application/json"}
    if version:
        headers["X-Runway-Version"] = version
    req = urllib.request.Request(url, data=json.dumps(payload).encode(), headers=headers, method="POST")
    with urllib.request.urlopen(req, timeout=120) as response:
        return json.loads(response.read().decode())


def output_text(response: Dict[str, Any]) -> str:
    return "".join(content.get("text", "") for item in response.get("output", []) if item.get("type") == "message" for content in item.get("content", []) if content.get("type") == "output_text")


def generate_plan(project_id: str) -> Dict[str, Any]:
    if not settings.openai_api_key:
        raise ValueError("OpenAI is not configured. Add OPENAI_API_KEY to backend/.env.")
    project = get_project(project_id)
    brief = {"topic": project.topic, "description": project.description, "creative_instructions": project.creative_instructions,
             "production_strategy": project.strategy, "format": project.format}
    scene_properties = {
        "title": {"type": "string"}, "purpose": {"type": "string"}, "duration_seconds": {"type": "integer", "enum": [5, 10]},
        "visual_prompt": {"type": "string"}, "narration": {"type": "string"}, "caption": {"type": "string"}, "sound_design": {"type": "string"},
    }
    character_properties = {name: {"type": "string"} for name in ("name", "identity", "wardrobe", "personality", "voice")}
    schema = {"type": "object", "additionalProperties": False, "properties": {
        "title": {"type": "string"}, "logline": {"type": "string"}, "aspect_ratio": {"type": "string", "enum": ["16:9", "9:16"]},
        "visual_style": {"type": "string"}, "character": {"type": "object", "additionalProperties": False, "properties": character_properties,
            "required": list(character_properties)},
        "narration_style": {"type": "string"}, "music_direction": {"type": "string"},
        "thumbnail_concept": {"type": "string"}, "description": {"type": "string"}, "tags": {"type": "array", "items": {"type": "string"}},
        "scenes": {"type": "array", "minItems": 3, "maxItems": 4, "items": {"type": "object", "additionalProperties": False, "properties": scene_properties,
            "required": list(scene_properties)}},
    }, "required": ["title", "logline", "aspect_ratio", "visual_style", "character", "narration_style", "music_direction", "thumbnail_concept", "description", "tags", "scenes"]}
    prompt = {"model": settings.openai_model, "instructions": "Act as an award-winning short-form video director. Turn this brief into a production-ready 3-4 scene AI video plan. Infer the audience and format unless specified. Keep each scene visually generatable in one continuous shot, with one recurring fictional original character (not a real person). Include a sharp opening hook, escalation, payoff. Narration is original commentary, not claims of footage research. Avoid copyrighted characters and specific living-person likenesses. Include useful metadata for publishing. Return only the schema.",
              "input": json.dumps(brief, ensure_ascii=False), "text": {"format": {"type": "json_schema", "name": "clipforge_ai_video_plan", "strict": True, "schema": schema}}, "max_output_tokens": 2600}
    raw = request_json("https://api.openai.com/v1/responses", prompt, settings.openai_api_key)
    if raw.get("status") != "completed":
        raise ValueError("AI video plan was incomplete. Please retry.")
    plan = json.loads(output_text(raw))
    stamp = now()
    with connect() as db:
        db.execute("INSERT INTO ai_video_plans(project_id,plan_json,character_image_path,created_at,updated_at) VALUES(?,?, '',?,?) ON CONFLICT(project_id) DO UPDATE SET plan_json=excluded.plan_json, updated_at=excluded.updated_at",
                   (project_id, encode_json(plan), stamp, stamp))
    return plan


def load_plan(project_id: str):
    with connect() as db:
        row = db.execute("SELECT * FROM ai_video_plans WHERE project_id=?", (project_id,)).fetchone()
    if not row:
        raise ValueError("Build a video plan first.")
    return row, json.loads(row["plan_json"])


def generate_character(project_id: str) -> str:
    if not settings.openai_api_key:
        raise ValueError("OpenAI is not configured. Add OPENAI_API_KEY to backend/.env.")
    row, plan = load_plan(project_id)
    character = plan["character"]
    prompt = "Create one polished original fictional character reference portrait for a video-generation character sheet. Character: " + json.dumps(character) + ". " + plan["visual_style"] + ". Single subject, waist-up, centered, clean detailed face, simple unobtrusive background, no text, no logos, no famous person likeness. Landscape 16:9 composition."
    req = urllib.request.Request("https://api.openai.com/v1/images/generations", data=json.dumps({"model": "gpt-image-2", "prompt": prompt, "size": "1536x1024", "quality": "low", "output_format": "jpeg", "output_compression": 75}).encode(), headers={"Authorization": "Bearer " + settings.openai_api_key, "Content-Type": "application/json"}, method="POST")
    with urllib.request.urlopen(req, timeout=180) as response:
        data = json.loads(response.read().decode())
    if not data.get("data") or not data["data"][0].get("b64_json"):
        raise ValueError("Image provider returned no character reference.")
    path = VIDEO_ROOT / project_id / "character.jpg"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(base64.b64decode(data["data"][0]["b64_json"]))
    with connect() as db:
        db.execute("UPDATE ai_video_plans SET character_image_path=?,updated_at=? WHERE project_id=?", (str(path), now(), project_id))
    return str(path)


def runway_call(method: str, path: str, payload: Dict[str, Any] = None) -> Dict[str, Any]:
    if not settings.runway_api_key:
        raise ValueError("Runway is not configured. Add RUNWAY_API_KEY to backend/.env to render video scenes.")
    headers = {"Authorization": "Bearer " + settings.runway_api_key, "X-Runway-Version": RUNWAY_VERSION}
    data = None if payload is None else json.dumps(payload).encode()
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(RUNWAY + path, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=120) as response:
        return json.loads(response.read().decode())


def generate_scene(project_id: str, scene_index: int) -> Dict[str, Any]:
    plan_row, plan = load_plan(project_id)
    scenes = plan["scenes"]
    if scene_index < 0 or scene_index >= len(scenes):
        raise ValueError("Scene not found.")
    if not plan_row["character_image_path"] or not Path(plan_row["character_image_path"]).is_file():
        raise ValueError("Generate the character reference first to keep scenes visually consistent.")
    scene = scenes[scene_index]
    duration = scene["duration_seconds"]
    if duration not in (5, 10):
        raise ValueError("Runway Gen-4 Turbo supports five or ten second shots in this workflow.")
    image_path = Path(plan_row["character_image_path"])
    mime = mimetypes.guess_type(str(image_path))[0] or "image/jpeg"
    data_uri = "data:" + mime + ";base64," + base64.b64encode(image_path.read_bytes()).decode()
    prompt_text = scene["visual_prompt"] + " Recurring character reference identity and wardrobe: " + json.dumps(plan["character"]) + ". Maintain the same person and clothes. " + plan["visual_style"]
    result = runway_call("POST", "/image_to_video", {"model": "gen4_turbo", "promptImage": data_uri, "promptText": prompt_text, "ratio": "1280:720" if plan["aspect_ratio"] == "16:9" else "720:1280", "duration": duration})
    job_id, stamp = __import__("uuid").uuid4().hex, now()
    cost = duration * 0.05
    with connect() as db:
        db.execute("INSERT INTO ai_video_jobs(id,project_id,scene_index,provider_task_id,status,cost_estimate,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)", (job_id, project_id, scene_index, result["id"], "running", cost, stamp, stamp))
    return {"id": job_id, "project_id": project_id, "scene_index": scene_index, "status": "running", "cost_estimate": cost, "provider_task_id": result["id"], "output_path": "", "error": ""}


def refresh_job(project_id: str, job_id: str) -> Dict[str, Any]:
    with connect() as db:
        row = db.execute("SELECT * FROM ai_video_jobs WHERE id=? AND project_id=?", (job_id, project_id)).fetchone()
    if not row:
        raise ValueError("Generation job not found.")
    job = dict(row)
    if job["status"] not in ("running", "queued"):
        return job
    task = runway_call("GET", "/tasks/" + job["provider_task_id"])
    status, path, error = task.get("status", "running"), "", ""
    if status == "SUCCEEDED":
        url = (task.get("output") or [None])[0]
        if not url:
            status, error = "failed", "Provider completed without a video output."
        else:
            path = VIDEO_ROOT / project_id / (job_id + ".mp4")
            path.parent.mkdir(parents=True, exist_ok=True)
            with urllib.request.urlopen(url, timeout=180) as response:
                path.write_bytes(response.read())
            path = str(path)
            status = "completed"
    elif status in ("FAILED", "CANCELED", "CANCELLED"): 
        status, error = "failed", "Video provider could not render this scene. Check provider task details and try again."
    else:
        status = "running"
    with connect() as db:
        db.execute("UPDATE ai_video_jobs SET status=?,output_path=?,error=?,updated_at=? WHERE id=?", (status, path, error, now(), job_id))
    job.update({"status": status, "output_path": path, "error": error})
    return job


def assemble(project_id: str) -> Path:
    with connect() as db:
        jobs = db.execute("SELECT * FROM ai_video_jobs WHERE project_id=? AND status='completed' ORDER BY scene_index,created_at", (project_id,)).fetchall()
    if not jobs:
        raise ValueError("Render at least one scene first.")
    configured_ffmpeg = ffmpeg_executable()
    ffmpeg = shutil.which(configured_ffmpeg) or (configured_ffmpeg if Path(configured_ffmpeg).is_file() else None)
    if not ffmpeg:
        raise ValueError("FFmpeg is required to assemble scenes. Install FFmpeg or configure FFMPEG_PATH.")
    root = VIDEO_ROOT / project_id
    root.mkdir(parents=True, exist_ok=True)
    output = root / "ai_video_draft.mp4"
    inputs = [job["output_path"] for job in jobs]
    _, plan = load_plan(project_id)
    width, height = (1280, 720) if plan["aspect_ratio"] == "16:9" else (720, 1280)
    filters = []
    for i in range(len(inputs)):
        filters.append(f"[{i}:v]scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2,fps=24,setsar=1,setpts=PTS-STARTPTS[v{i}]")
    filters.append("".join(f"[v{i}]" for i in range(len(inputs))) + f"concat=n={len(inputs)}:v=1:a=0[outv]")
    command = [ffmpeg, "-hide_banner", "-loglevel", "error", "-y"]
    for path in inputs:
        command += ["-i", path]
    command += ["-filter_complex", ";".join(filters), "-map", "[outv]", "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000", "-shortest", "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(output)]
    run = subprocess.run(command, capture_output=True, text=True, timeout=1800)
    if run.returncode:
        raise ValueError("FFmpeg could not assemble generated scenes: " + (run.stderr or "")[-500:])
    return output
