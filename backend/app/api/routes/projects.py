import json
from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, HTTPException

from app.db.database import connect, encode_json
from app.models.project import ProjectCreate, ProjectRead
from app.models.strategy import CreativeStrategy
from app.services.strategy import StrategyProviderError
from app.services.pipeline import pipeline_service
from app.agents import AgentContext

router = APIRouter()


@router.post("", response_model=ProjectRead, status_code=201)
def create_project(payload: ProjectCreate) -> ProjectRead:
    now = datetime.now(timezone.utc)
    project = ProjectRead(id=str(uuid4()), **payload.model_dump(), status="draft", strategy_status="not_configured", strategy={}, created_at=now, updated_at=now)
    with connect() as db:
        db.execute(
            "INSERT INTO projects(id,topic,description,creative_instructions,audience,format,target_duration,content_style,sources,status,strategy_status,strategy_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (project.id, project.topic, project.description, project.creative_instructions, project.audience, project.format, project.target_duration, project.content_style, encode_json(project.sources), project.status, project.strategy_status, encode_json(project.strategy), now.isoformat(), now.isoformat()),
        )
    return project


@router.get("", response_model=list[ProjectRead])
def list_projects() -> list[ProjectRead]:
    with connect() as db:
        rows = db.execute("SELECT * FROM projects ORDER BY updated_at DESC").fetchall()
    return [_project_from_row(row) for row in rows]


def _project_from_row(row) -> ProjectRead:
    return ProjectRead(id=row["id"], topic=row["topic"], description=row["description"], creative_instructions=row["creative_instructions"], audience=row["audience"], format=row["format"], target_duration=row["target_duration"], content_style=row["content_style"], sources=json.loads(row["sources"]), status=row["status"], strategy_status=row["strategy_status"], strategy=json.loads(row["strategy_json"]), created_at=row["created_at"], updated_at=row["updated_at"])


@router.get("/{project_id}", response_model=ProjectRead)
def get_project(project_id: str) -> ProjectRead:
    with connect() as db:
        row = db.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Project not found")
    return _project_from_row(row)


@router.post("/{project_id}/strategy", response_model=ProjectRead)
async def generate_project_strategy(project_id: str) -> ProjectRead:
    project = get_project(project_id)
    if not pipeline_service.get_agent("storybuild"):
        raise HTTPException(status_code=503, detail="Creative Director is unavailable.")
    now = datetime.now(timezone.utc)
    with connect() as db:
        db.execute("UPDATE projects SET strategy_status='pending', updated_at=? WHERE id=?", (now.isoformat(), project_id))
    context = AgentContext(project_id=project.id, topic=project.topic, description=project.description,
        creative_instructions=project.creative_instructions,
        options={"audience": project.audience, "format": project.format,
            "target_duration": project.target_duration, "content_style": project.content_style, "sources": project.sources})
    try:
        result = await pipeline_service.run_stage("storybuild", context)
        if result.status != "ready" or "strategy" not in result.data:
            raise StrategyProviderError(result.summary)
        strategy = result.data["strategy"]
    except StrategyProviderError as exc:
        now = datetime.now(timezone.utc)
        with connect() as db:
            db.execute("UPDATE projects SET strategy_status='failed', updated_at=? WHERE id=?", (now.isoformat(), project_id))
        raise HTTPException(status_code=503, detail=str(exc)) from exc
    except Exception as exc:
        now = datetime.now(timezone.utc)
        with connect() as db:
            db.execute("UPDATE projects SET strategy_status='failed', updated_at=? WHERE id=?", (now.isoformat(), project_id))
        raise HTTPException(status_code=502, detail="Strategy generation failed. Check backend logs and retry.") from exc

    now = datetime.now(timezone.utc)
    with connect() as db:
        db.execute("UPDATE projects SET strategy_status='ready', strategy_json=?, updated_at=? WHERE id=?",
            (encode_json(strategy), now.isoformat(), project_id))
        db.execute("INSERT INTO pipeline_runs(id,project_id,stage,status,result,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
            (str(uuid4()), project_id, "storybuild", "ready", encode_json({"summary": result.summary, **result.data}), now.isoformat(), now.isoformat()))
    return get_project(project_id)


@router.put("/{project_id}/strategy", response_model=ProjectRead)
def update_project_strategy(project_id: str, strategy: CreativeStrategy) -> ProjectRead:
    get_project(project_id)
    now = datetime.now(timezone.utc)
    with connect() as db:
        db.execute("UPDATE projects SET strategy_status='ready', strategy_json=?, updated_at=? WHERE id=?",
            (encode_json(strategy.model_dump(mode="json")), now.isoformat(), project_id))
    return get_project(project_id)
