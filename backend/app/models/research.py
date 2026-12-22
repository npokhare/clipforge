from typing import Literal, Optional

from pydantic import BaseModel, Field


class YouTubeVideoResult(BaseModel):
    video_id: str
    title: str
    description: str
    channel_id: str
    channel_title: str
    published_at: str
    thumbnail_url: str
    video_url: str
    rights_status: Literal["pending_verification"] = "pending_verification"


class YouTubeSearchResponse(BaseModel):
    query: str
    results: list[YouTubeVideoResult]
    next_page_token: Optional[str] = None
    result_count: int = Field(ge=0)


class YouTubeConnectionStatus(BaseModel):
    configured: bool
