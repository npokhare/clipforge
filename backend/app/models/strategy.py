from typing import Literal

from pydantic import BaseModel, Field


class StoryBeat(BaseModel):
    beat: str = Field(min_length=1, max_length=80)
    purpose: str = Field(min_length=1, max_length=240)
    estimated_seconds: int = Field(ge=1, le=600)


class CreativeStrategy(BaseModel):
    audience: str = Field(min_length=2, max_length=240)
    audience_rationale: str = Field(min_length=2, max_length=500)
    platform: Literal["YouTube", "YouTube Shorts", "Instagram Reels", "TikTok"]
    platform_rationale: str = Field(min_length=2, max_length=500)
    aspect_ratio: Literal["16:9", "9:16"]
    target_duration_seconds: int = Field(ge=30, le=3600)
    duration_rationale: str = Field(min_length=2, max_length=500)
    target_clip_count: int = Field(ge=1, le=100)
    clip_count_rationale: str = Field(min_length=2, max_length=500)
    research_strategy: str = Field(min_length=2, max_length=1200)
    source_plan: str = Field(min_length=2, max_length=800)
    clip_selection_strategy: str = Field(min_length=2, max_length=1000)
    story_structure: list[StoryBeat] = Field(min_length=3, max_length=8)
    opening_hook: str = Field(min_length=2, max_length=500)
    narration_style: str = Field(min_length=2, max_length=500)
    editing_approach: str = Field(min_length=2, max_length=800)
    music_direction: str = Field(min_length=2, max_length=500)
    sound_effects: str = Field(min_length=2, max_length=500)
    subtitle_style: str = Field(min_length=2, max_length=500)
    thumbnail_concept: str = Field(min_length=2, max_length=500)
    title: str = Field(min_length=2, max_length=120)
    video_description: str = Field(min_length=2, max_length=1200)
    tags: list[str] = Field(max_length=15)


STRATEGY_JSON_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "properties": {
        "audience": {"type": "string"}, "audience_rationale": {"type": "string"},
        "platform": {"type": "string", "enum": ["YouTube", "YouTube Shorts", "Instagram Reels", "TikTok"]},
        "platform_rationale": {"type": "string"},
        "aspect_ratio": {"type": "string", "enum": ["16:9", "9:16"]},
        "target_duration_seconds": {"type": "integer"}, "duration_rationale": {"type": "string"},
        "target_clip_count": {"type": "integer"}, "clip_count_rationale": {"type": "string"},
        "research_strategy": {"type": "string"}, "source_plan": {"type": "string"},
        "clip_selection_strategy": {"type": "string"},
        "story_structure": {"type": "array", "items": {"type": "object", "additionalProperties": False,
            "properties": {"beat": {"type": "string"}, "purpose": {"type": "string"}, "estimated_seconds": {"type": "integer"}},
            "required": ["beat", "purpose", "estimated_seconds"]}},
        "opening_hook": {"type": "string"}, "narration_style": {"type": "string"},
        "editing_approach": {"type": "string"}, "music_direction": {"type": "string"},
        "sound_effects": {"type": "string"}, "subtitle_style": {"type": "string"},
        "thumbnail_concept": {"type": "string"}, "title": {"type": "string"},
        "video_description": {"type": "string"}, "tags": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["audience", "audience_rationale", "platform", "platform_rationale", "aspect_ratio",
        "target_duration_seconds", "duration_rationale", "target_clip_count", "clip_count_rationale",
        "research_strategy", "source_plan", "clip_selection_strategy", "story_structure", "opening_hook",
        "narration_style", "editing_approach", "music_direction", "sound_effects", "subtitle_style",
        "thumbnail_concept", "title", "video_description", "tags"],
}
