from pathlib import Path

from app.agents.base import AgentContext, AgentResult, BaseAgent
from app.core.config import settings
from app.services.media_analysis import MediaAnalysisError, analyze_video, ffmpeg_executable


class VideoAnalystAgent(BaseAgent):
    name = "Video Analyst"
    stage = "analyze"
    capabilities = ["transcribe_authorized_media", "detect_reactions", "timestamp_moments", "create_clip_candidates"]

    async def run(self, context: AgentContext) -> AgentResult:
        media_path = context.options.get("media_path")
        duration = context.options.get("duration_seconds")
        if not media_path or not duration:
            return AgentResult("not_configured", "Choose an uploaded video to analyze.", {"clip_candidates": []}, ["This agent analyzes one local, user-authorized video at a time."])
        try:
            ffmpeg_executable()
        except MediaAnalysisError as exc:
            return AgentResult("not_configured", str(exc), {"clip_candidates": []}, [str(exc)])
        if not settings.openai_api_key:
            return AgentResult("not_configured", "OpenAI transcription is not configured.", {"clip_candidates": []}, ["Add OPENAI_API_KEY to backend/.env and restart ClipForge."])
        transcript, candidates = await analyze_video(Path(media_path), float(duration))
        return AgentResult(
            "ready",
            f"Transcribed {len(transcript)} segments and suggested {len(candidates)} transcript-based moments.",
            {
                "transcript": [segment.model_dump(mode="json") for segment in transcript],
                "clip_candidates": [candidate.model_dump(mode="json") for candidate in candidates],
            },
            ["Suggestions are based on speech and transcript timing; visual reactions have not been analyzed."],
        )

    def readiness(self) -> str:
        if not settings.openai_api_key:
            return "not_configured"
        try:
            ffmpeg_executable()
        except MediaAnalysisError:
            return "not_configured"
        return "ready"
