from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel


PipelineStage = Literal["research", "analyze", "curate", "storybuild", "edit", "export"]


class PipelineRunRead(BaseModel):
    id: str
    project_id: str
    stage: PipelineStage
    status: str
    result: dict[str, Any]
    created_at: datetime
    updated_at: datetime


class AgentStatus(BaseModel):
    name: str
    stage: PipelineStage
    status: Literal["ready", "not_configured"]
    capabilities: list[str]
