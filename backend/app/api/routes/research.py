import json
from typing import Optional
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from fastapi import APIRouter, HTTPException, Query

from app.core.config import settings
from app.models.research import YouTubeConnectionStatus, YouTubeSearchResponse, YouTubeVideoResult

router = APIRouter(prefix="/youtube", tags=["research"])


@router.get("/status", response_model=YouTubeConnectionStatus)
def youtube_status() -> YouTubeConnectionStatus:
    return YouTubeConnectionStatus(configured=bool(settings.youtube_api_key))


@router.get("/search", response_model=YouTubeSearchResponse)
def search_youtube(
    q: str = Query(min_length=2, max_length=200),
    page_token: Optional[str] = Query(default=None, max_length=500),
    max_results: int = Query(default=20, ge=1, le=50),
) -> YouTubeSearchResponse:
    if not settings.youtube_api_key:
        raise HTTPException(status_code=503, detail="YouTube discovery is not configured. Add YOUTUBE_API_KEY to backend/.env and restart ClipForge.")

    params = {
        "part": "snippet", "type": "video", "videoEmbeddable": "true",
        "maxResults": str(max_results), "q": q.strip(), "key": settings.youtube_api_key,
    }
    if page_token:
        params["pageToken"] = page_token
    request = Request(f"https://www.googleapis.com/youtube/v3/search?{urlencode(params)}", headers={"Accept": "application/json"})
    try:
        with urlopen(request, timeout=20) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except HTTPError as exc:
        if exc.code == 403:
            raise HTTPException(status_code=503, detail="YouTube rejected the request. Check the key, API restrictions, and daily quota in Google Cloud Console.") from exc
        if exc.code in (400, 401):
            raise HTTPException(status_code=502, detail="YouTube rejected the search request. Check that YouTube Data API v3 is enabled and the key is valid.") from exc
        raise HTTPException(status_code=502, detail=f"YouTube search failed with HTTP {exc.code}.") from exc
    except (URLError, TimeoutError, OSError) as exc:
        raise HTTPException(status_code=502, detail="Could not reach YouTube. Check your network and try again.") from exc
    except (json.JSONDecodeError, UnicodeDecodeError) as exc:
        raise HTTPException(status_code=502, detail="YouTube returned an unreadable search response.") from exc

    results = []
    seen = set()
    for item in payload.get("items", []):
        video_id = item.get("id", {}).get("videoId")
        snippet = item.get("snippet", {})
        channel_id = snippet.get("channelId", "")
        if not video_id or video_id in seen:
            continue
        seen.add(video_id)
        thumbnails = snippet.get("thumbnails", {})
        thumbnail = thumbnails.get("high") or thumbnails.get("medium") or thumbnails.get("default") or {}
        results.append(YouTubeVideoResult(
            video_id=video_id,
            title=snippet.get("title", "Untitled video"),
            description=snippet.get("description", ""),
            channel_id=channel_id,
            channel_title=snippet.get("channelTitle", "Unknown creator"),
            published_at=snippet.get("publishedAt", ""),
            thumbnail_url=thumbnail.get("url", ""),
            video_url=f"https://www.youtube.com/watch?v={video_id}",
        ))
    return YouTubeSearchResponse(query=q.strip(), results=results, next_page_token=payload.get("nextPageToken"), result_count=len(results))
