from typing import Optional

from app.agents import AgentContext, BaseAgent, ClipCuratorAgent, CreativeDirectorAgent, ResearcherAgent, VideoAnalystAgent, VideoEditorAgent


class PipelineService:
    """Coordinates independent agent stages; adapters can be replaced without changing API routes."""

    def __init__(self, agents: Optional[list[BaseAgent]] = None) -> None:
        self.agents = agents or [ResearcherAgent(), VideoAnalystAgent(), ClipCuratorAgent(), CreativeDirectorAgent(), VideoEditorAgent()]

    def list_agents(self) -> list[dict[str, object]]:
        return [{"name": agent.name, "stage": agent.stage, "status": agent.readiness(), "capabilities": agent.capabilities} for agent in self.agents]

    def get_agent(self, stage: str) -> Optional[BaseAgent]:
        return next((agent for agent in self.agents if agent.stage == stage), None)

    async def run_stage(self, stage: str, context: AgentContext):
        agent = self.get_agent(stage)
        if not agent:
            raise ValueError(f"Unknown pipeline stage: {stage}")
        return await agent.run(context)


pipeline_service = PipelineService()
