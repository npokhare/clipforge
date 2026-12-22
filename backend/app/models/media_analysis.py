from typing import Literal

from pydantic import BaseModel, Field


class TranscriptSegment(BaseModel):
    start: float = Field(ge=0)
    end: float = Field(gt=0)
    text: str = Field(min_length=1)


class ClipCandidate(BaseModel):
    start_seconds: float = Field(ge=0)
    end_seconds: float = Field(gt=0)
    transcript: str = Field(min_length=1, max_length=1200)
    reaction_category: Literal["Funny", "Surprising", "Emotional", "Controversial", "High energy", "Insightful"]
    score: int = Field(ge=1, le=100)
    reason: str = Field(min_length=2, max_length=360)


class ClipCandidateBatch(BaseModel):
    candidates: list[ClipCandidate]


class VisualMoment(BaseModel):
    start_seconds: float = Field(ge=0)
    end_seconds: float = Field(gt=0)
    description: str = Field(min_length=4, max_length=1200)
    reaction_category: Literal["Funny", "Surprising", "Emotional", "Controversial", "High energy", "Insightful", "Scenic", "Candid", "Atmospheric"]
    score: int = Field(ge=1, le=100)
    reason: str = Field(min_length=2, max_length=360)


class VisualMomentBatch(BaseModel):
    moments: list[VisualMoment]


VISUAL_MOMENT_SCHEMA = {
    "type": "object", "additionalProperties": False,
    "properties": {"moments": {"type": "array", "items": {
        "type": "object", "additionalProperties": False,
        "properties": {
            "start_seconds": {"type": "number"}, "end_seconds": {"type": "number"},
            "description": {"type": "string"},
            "reaction_category": {"type": "string", "enum": ["Funny", "Surprising", "Emotional", "Controversial", "High energy", "Insightful", "Scenic", "Candid", "Atmospheric"]},
            "score": {"type": "integer"}, "reason": {"type": "string"},
        }, "required": ["start_seconds", "end_seconds", "description", "reaction_category", "score", "reason"],
    }}}, "required": ["moments"],
}


CLIP_CANDIDATE_SCHEMA = {
    "type": "object", "additionalProperties": False,
    "properties": {"candidates": {"type": "array", "items": {
        "type": "object", "additionalProperties": False,
        "properties": {
            "start_seconds": {"type": "number"}, "end_seconds": {"type": "number"},
            "transcript": {"type": "string"},
            "reaction_category": {"type": "string", "enum": ["Funny", "Surprising", "Emotional", "Controversial", "High energy", "Insightful"]},
            "score": {"type": "integer"}, "reason": {"type": "string"},
        },
        "required": ["start_seconds", "end_seconds", "transcript", "reaction_category", "score", "reason"],
    }}},
    "required": ["candidates"],
}
