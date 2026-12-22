from typing import Literal, Optional

from pydantic import BaseModel, Field


class StoryItem(BaseModel):
    id: str
    kind: Literal["clip", "commentary", "opening", "ending"]
    clip_id: Optional[str] = None
    text: str = ""
    duration_seconds: float = Field(default=8, ge=1, le=3600)
    position: int = Field(ge=0)
    transition: Literal["cut", "crossfade", "dip_black"] = "cut"


class StoryRead(BaseModel):
    project_id: str
    items: list[StoryItem]
    estimated_duration_seconds: float
