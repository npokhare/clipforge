from app.agents.base import AgentContext, AgentResult, BaseAgent


class VideoEditorAgent(BaseAgent):
    name = "Video Editor"
    stage = "edit"
    capabilities = ["trim_authorized_media", "assemble_timeline", "add_subtitles", "normalize_audio", "render_video"]

    async def run(self, context: AgentContext) -> AgentResult:
        return AgentResult("not_configured", "The render adapter is ready for an FFmpeg or Remotion implementation.", {"render_job": None}, ["Rendering is unavailable until media paths and an FFmpeg configuration are provided."])
