from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, Field, model_validator

RightsStatus = Literal["user_owned", "licensed", "permission_granted", "verified_public_domain", "pending_verification", "not_authorized"]
ReviewStatus = Literal["pending", "accepted", "rejected"]
AUTHORIZED_RIGHTS = {"user_owned", "licensed", "permission_granted", "verified_public_domain"}


class ClipCreate(BaseModel):
    project_id: str
    asset_id: Optional[str] = None
    source_creator: str = Field(min_length=1, max_length=180)
    source_title: str = Field(min_length=1, max_length=300)
    source_url: str = ""
    preview_url: str = ""
    thumbnail_url: str = ""
    start_seconds: float = Field(ge=0)
    end_seconds: float = Field(gt=0)
    transcript: str = ""
    reaction_category: str = "Uncategorized"
    ai_score: Optional[float] = Field(default=None, ge=0, le=100)
    rights_status: RightsStatus = "pending_verification"
    attribution: str = ""
    permission_info: str = ""

    @model_validator(mode="after")
    def end_after_start(self):
        if self.end_seconds <= self.start_seconds:
            raise ValueError("end_seconds must be greater than start_seconds")
        return self


class ClipUpdate(BaseModel):
    source_creator: Optional[str] = None
    source_title: Optional[str] = None
    source_url: Optional[str] = None
    preview_url: Optional[str] = None
    thumbnail_url: Optional[str] = None
    start_seconds: Optional[float] = Field(default=None, ge=0)
    end_seconds: Optional[float] = Field(default=None, gt=0)
    transcript: Optional[str] = None
    reaction_category: Optional[str] = None
    ai_score: Optional[float] = Field(default=None, ge=0, le=100)
    rights_status: Optional[RightsStatus] = None
    attribution: Optional[str] = None
    permission_info: Optional[str] = None
    review_status: Optional[ReviewStatus] = None


class BulkReviewRequest(BaseModel):
    project_id: str = Field(min_length=1)
    clip_ids: list[str] = Field(min_length=1, max_length=500)
    review_status: Literal["accepted", "rejected"]


class ClipRead(ClipCreate):
    id: str
    review_status: ReviewStatus
    created_at: datetime
    updated_at: datetime
