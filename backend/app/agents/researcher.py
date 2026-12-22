from app.agents.base import AgentContext, AgentResult, BaseAgent


class ResearcherAgent(BaseAgent):
    name = "Researcher"
    stage = "research"
    capabilities = ["discover_authorized_sources", "collect_video_metadata", "deduplicate_sources", "organize_research"]

    async def run(self, context: AgentContext) -> AgentResult:
        return AgentResult("not_configured", "Connect a source provider to discover videos.", {"query": context.topic, "sources": []}, ["YouTube Data API integration is not configured."])
