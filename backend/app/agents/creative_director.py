from app.agents.base import AgentContext, AgentResult, BaseAgent
from app.core.config import settings
from app.models.project import ProjectRead
from app.services.strategy import generate_strategy


class CreativeDirectorAgent(BaseAgent):
    name = "Creative Director"
    stage = "storybuild"
    capabilities = ["build_storyline", "write_opening_hooks", "suggest_transitions", "create_editing_plan"]

    async def run(self, context: AgentContext) -> AgentResult:
        project = ProjectRead.model_validate({"id": context.project_id, "topic": context.topic,
            "description": context.description, "creative_instructions": context.creative_instructions,
            "audience": context.options.get("audience", ""), "format": context.options.get("format", "auto"),
            "target_duration": context.options.get("target_duration", "auto"),
            "content_style": context.options.get("content_style", "auto"),
            "sources": context.options.get("sources", []), "status": "draft",
            "strategy_status": "not_configured", "strategy": {},
            "created_at": "2000-01-01T00:00:00Z", "updated_at": "2000-01-01T00:00:00Z"})
        strategy = await generate_strategy(project)
        return AgentResult("ready", "Production strategy generated from the saved creative brief.",
                           {"strategy": strategy.model_dump(mode="json"), "model": settings.openai_model})

    def readiness(self) -> str:
        return "ready" if settings.openai_api_key else "not_configured"
