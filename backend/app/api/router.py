from fastapi import APIRouter

from app.api.routes import agents, clips, media, projects, research, story, ai_video

api_router = APIRouter()
api_router.include_router(projects.router, prefix="/projects", tags=["projects"])
api_router.include_router(research.router, prefix="/research", tags=["research"])
api_router.include_router(media.router, tags=["local media"])
api_router.include_router(agents.router, prefix="/agents", tags=["agents"])
api_router.include_router(clips.router, prefix="/clips", tags=["clips"])
api_router.include_router(story.router, tags=["story", "export"])
api_router.include_router(ai_video.router, prefix="/projects", tags=["AI video studio"])
