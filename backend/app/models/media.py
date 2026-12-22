from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel


RightsAssertion = Literal["user_owned", "permission_granted"]
MediaStatus = Literal["uploaded", "analyzing", "analyzed", "failed"]


class MediaAssetRead(BaseModel):
    id: str
    project_id: str
    filename: str
    content_type: str
    size_bytes: int
    duration_seconds: Optional[float] = None
    rights_status: RightsAssertion
    status: MediaStatus
    candidate_count: int = 0
    error: str = ""
    created_at: datetime
    updated_at: datetime


class MediaAnalysisConsent(BaseModel):
    consent: bool


class MediaProductionRequest(MediaAnalysisConsent):
    include_visual_analysis: bool = False
    visual_consent: bool = False
