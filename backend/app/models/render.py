from pathlib import Path
from typing import Literal, Optional

from pydantic import BaseModel, Field


class RenderSegment(BaseModel):
    source_path: Path
    start_seconds: float = Field(ge=0)
    end_seconds: float = Field(gt=0)
    transition: Literal["cut", "crossfade", "dip_black"] = "cut"


class RenderPlan(BaseModel):
    project_id: str
    output_path: Path
    segments: list[RenderSegment]
    width: int = 1920
    height: int = 1080
    frame_rate: int = 30
    subtitle_path: Optional[Path] = None
    licensed_music_path: Optional[Path] = None
    normalize_audio: bool = True
