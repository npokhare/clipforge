from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class ProjectCreate(BaseModel):
    topic: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=4000)
    creative_instructions: str = Field(default="", max_length=4000)
    audience: str = Field(default="", max_length=240)
    format: Literal["auto", "youtube_16_9", "youtube_shorts_9_16", "instagram_reels_9_16", "tiktok_9_16"] = "auto"
    target_duration: str = "auto"
    content_style: str = "auto"
    sources: list[Literal["youtube", "uploaded_files", "authorized_external"]] = Field(default_factory=list)


class ProjectRead(ProjectCreate):
    id: str
    status: str
    strategy_status: Literal["not_started", "pending", "not_configured", "ready", "failed"] = "not_configured"
    strategy: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
    updated_at: datetime
