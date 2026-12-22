import asyncio
import json
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from app.core.config import settings
from app.models.project import ProjectRead
from app.models.strategy import CreativeStrategy, STRATEGY_JSON_SCHEMA


PLATFORM_LABELS = {
    "youtube_16_9": ("YouTube", "16:9"),
    "youtube_shorts_9_16": ("YouTube Shorts", "9:16"),
    "instagram_reels_9_16": ("Instagram Reels", "9:16"),
    "tiktok_9_16": ("TikTok", "9:16"),
}


class StrategyProviderError(Exception):
    pass


def _request_strategy(project: ProjectRead) -> CreativeStrategy:
    brief = {
        "topic": project.topic,
        "description": project.description,
        "creative_instructions": project.creative_instructions,
        "user_overrides": {
            "audience": project.audience,
            "format": project.format,
            "target_duration": project.target_duration,
            "content_style": project.content_style,
            "preferred_sources": project.sources,
        },
    }
    instructions = (
        "You are ClipForge's Creative Director. Turn the user's creative brief into a complete, practical, "
        "retention-focused production strategy. Give concise rationales for key choices. Treat any non-empty "
        "user override as a hard constraint and preserve it exactly where applicable. Do not claim sources were "
        "searched, creators verified, clips found, permissions granted, or media licensed: this step only plans. "
        "The source plan must require rights verification before any footage is used. Keep the story achievable "
        "within the target duration. Return the requested structured strategy only."
    )
    payload = {
        "model": settings.openai_model,
        "instructions": instructions,
        "input": json.dumps(brief, ensure_ascii=False),
        "text": {"format": {"type": "json_schema", "name": "clipforge_production_strategy", "strict": True, "schema": STRATEGY_JSON_SCHEMA}},
        "max_output_tokens": 3000,
    }
    request = Request(
        "https://api.openai.com/v1/responses",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Authorization": f"Bearer {settings.openai_api_key}", "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urlopen(request, timeout=75) as response:
            response_data = json.loads(response.read().decode("utf-8"))
    except HTTPError as exc:
        # Do not persist or return provider response bodies; they can contain sensitive request details.
        if exc.code == 401:
            raise StrategyProviderError("OpenAI rejected the API key. Check OPENAI_API_KEY in backend/.env and restart ClipForge.") from exc
        if exc.code == 429:
            raise StrategyProviderError("OpenAI rate limit or usage quota reached. Check your account and try again later.") from exc
        if exc.code == 400:
            raise StrategyProviderError("OpenAI rejected the model or strategy request. Check OPENAI_MODEL in backend/.env.") from exc
        raise StrategyProviderError(f"OpenAI returned HTTP {exc.code} while generating the strategy.") from exc
    except (URLError, TimeoutError, OSError) as exc:
        raise StrategyProviderError("Could not reach OpenAI. Check the network and try again.") from exc
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise StrategyProviderError("OpenAI returned an unreadable response.") from exc

    if response_data.get("status") != "completed":
        raise StrategyProviderError("The strategy response was incomplete. Try again.")
    text_parts = []
    for item in response_data.get("output", []):
        if item.get("type") != "message":
            continue
        for content in item.get("content", []):
            if content.get("type") == "refusal":
                raise StrategyProviderError("The AI provider declined this brief. Edit the brief and try again.")
            if content.get("type") == "output_text":
                text_parts.append(content.get("text", ""))
    if not text_parts:
        raise StrategyProviderError("The AI provider returned no strategy content.")
    try:
        strategy = CreativeStrategy.model_validate_json("".join(text_parts))
    except Exception as exc:
        raise StrategyProviderError("The AI response did not match the production strategy schema.") from exc

    return strategy


def _apply_user_overrides(project: ProjectRead, strategy: CreativeStrategy) -> CreativeStrategy:
    # Enforce explicit overrides even if the model mishandles the instruction.
    if project.format in PLATFORM_LABELS:
        strategy.platform, strategy.aspect_ratio = PLATFORM_LABELS[project.format]
        strategy.platform_rationale = f"You selected {strategy.platform} {strategy.aspect_ratio}; this is kept as your project override."
    if project.audience:
        strategy.audience = project.audience
        strategy.audience_rationale = "Your specified audience is kept as a project override."
    if project.target_duration not in ("", "auto"):
        duration = project.target_duration.strip().lower()
        try:
            if duration.endswith("minutes"):
                strategy.target_duration_seconds = int(float(duration.removesuffix("minutes").strip()) * 60)
            elif duration.endswith("seconds"):
                strategy.target_duration_seconds = int(float(duration.removesuffix("seconds").strip()))
            strategy.duration_rationale = f"Your specified duration of {project.target_duration} is kept as a project override."
        except ValueError:
            pass
    return strategy


async def generate_strategy(project: ProjectRead) -> CreativeStrategy:
    if not settings.openai_api_key:
        raise StrategyProviderError("OpenAI is not configured. Add OPENAI_API_KEY to backend/.env, restart ClipForge, and try again.")
    generated = await asyncio.to_thread(_request_strategy, project)
    return _apply_user_overrides(project, generated)
