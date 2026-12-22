from app.agents.base import AgentContext, AgentResult, BaseAgent


class ClipCuratorAgent(BaseAgent):
    name = "Clip Curator"
    stage = "curate"
    capabilities = ["score_clip_candidates", "rank_moments", "detect_repetition", "recommend_clips"]

    async def run(self, context: AgentContext) -> AgentResult:
        return AgentResult("not_configured", "Clip candidates will be ranked when analysis is available.", {"ranked_clips": []})
