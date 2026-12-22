from fastapi import APIRouter, HTTPException

from app.agents import AgentContext
from app.models.pipeline import AgentStatus, PipelineRunRead, PipelineStage
from app.services.pipeline import pipeline_service

router = APIRouter()


@router.get("", response_model=list[AgentStatus])
def list_agents() -> list[AgentStatus]:
    return [AgentStatus(**agent) for agent in pipeline_service.list_agents()]


@router.post("/projects/{project_id}/run/{stage}", response_model=PipelineRunRead, status_code=202)
async def start_stage(project_id: str, stage: PipelineStage) -> PipelineRunRead:
    from datetime import datetime, timezone
    from uuid import uuid4
    from app.api.routes.projects import get_project
    from app.db.database import connect, encode_json

    project = get_project(project_id)
    now = datetime.now(timezone.utc)
    try:
        result = await pipeline_service.run_stage(stage, AgentContext(project_id=project_id, topic=project.topic, description=project.description))
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    run = PipelineRunRead(id=str(uuid4()), project_id=project_id, stage=stage, status=result.status, result={"summary": result.summary, **result.data, "warnings": result.warnings}, created_at=now, updated_at=now)
    with connect() as db:
        db.execute("INSERT INTO pipeline_runs(id,project_id,stage,status,result,created_at,updated_at) VALUES(?,?,?,?,?,?,?)", (run.id, project_id, stage, run.status, encode_json(run.result), now.isoformat(), now.isoformat()))
    return run
