from pathlib import Path
from typing import Optional

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="CLIPFORGE_", env_file=".env", extra="ignore")

    database_path: Path = Path("./data/clipforge.db")
    allowed_origins: list[str] = ["http://127.0.0.1:5173", "http://localhost:5173", "file://", "null"]
    openai_api_key: Optional[str] = Field(default=None, validation_alias=AliasChoices("OPENAI_API_KEY", "CLIPFORGE_OPENAI_API_KEY"))
    openai_model: str = Field(default="gpt-4.1-mini", validation_alias=AliasChoices("OPENAI_MODEL", "CLIPFORGE_OPENAI_MODEL"))
    openai_vision_model: str = Field(default="gpt-4.1-mini", validation_alias=AliasChoices("OPENAI_VISION_MODEL", "CLIPFORGE_OPENAI_VISION_MODEL"))
    youtube_api_key: Optional[str] = Field(default=None, validation_alias=AliasChoices("YOUTUBE_API_KEY", "CLIPFORGE_YOUTUBE_API_KEY"))
    ffmpeg_path: Optional[str] = Field(default=None, validation_alias=AliasChoices("FFMPEG_PATH", "CLIPFORGE_FFMPEG_PATH"))
    runway_api_key: Optional[str] = Field(default=None, validation_alias=AliasChoices("RUNWAY_API_KEY", "CLIPFORGE_RUNWAY_API_KEY"))


settings = Settings()
