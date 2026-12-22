from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any


@dataclass
class AgentContext:
    project_id: str
    topic: str
    description: str = ""
    creative_instructions: str = ""
    options: dict[str, Any] = field(default_factory=dict)


@dataclass
class AgentResult:
    status: str
    summary: str
    data: dict[str, Any] = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)


class BaseAgent(ABC):
    name: str
    stage: str
    capabilities: list[str]

    @abstractmethod
    async def run(self, context: AgentContext) -> AgentResult:
        """Run an agent stage and return structured, persistable output."""

    def readiness(self) -> str:
        """Subclasses may report not_configured when required integrations are absent."""
        return "not_configured"
