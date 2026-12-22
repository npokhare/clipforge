# ClipForge AI

ClipForge AI is a desktop-first research and compilation workspace. Milestone 1 provides project persistence, clip review with rights records, a storyboard editor, a multitrack timeline foundation, and an export rights preflight.

## What works

- Electron desktop shell with an isolated React/TypeScript renderer.
- Dark dashboard and navigation with a brief-first project workflow backed by a FastAPI/SQLite API.
- Project creation asks for a topic and natural-language creative brief. Audience, format, length, style, and source preferences are optional overrides; unspecified production choices remain explicitly ungenerated until an AI provider is connected.
- Research workspace shows the saved brief, outstanding production decisions, and the current AI integration status without presenting placeholder output as real strategy.
- Creative Director production strategy generation using OpenAI's Responses API with schema-constrained output, server-side validation, persistence, explained decisions, explicit override enforcement, and editable saved results.
- YouTube public video search with result attribution, pagination, an official YouTube embedded player, and a direct YouTube link. Search results stay in workspace memory and are not saved to SQLite. Every result remains `pending_verification` and cannot be sent to the story/export flow from discovery.
- Clip Library with source creator/title, timestamps, transcript, reaction category, optional score, preview link, review state, source attribution, and rights status.
- Local Video Library: import an MP4, MOV, M4V, MKV, WebM, or AVI up to 16 GB into ClipForge's local data folder; preview and remove it there.
- On explicit per-video consent, extract audio locally, transcribe it with timestamps, and produce transcript-based clip suggestions for review in Clip Library. The original video stays local; only audio chunks and transcript text are sent to OpenAI. Suggested moments are not automatically accepted or added to the story.
- On separate explicit consent, sample up to 12 low-resolution frames locally and request project-directed visual moment suggestions; only those selected frames are sent to OpenAI. Suggestions remain pending review.
- Auto-build a clips-only draft sequence from accepted clips using existing AI scores and category diversity, without another AI request. Export it as a local 1080p landscape MP4 with normalized source audio and selectable transcript subtitles using FFmpeg. Rendering rechecks rights and requires local uploaded sources.
- One-button **Produce draft** orchestrates audio analysis (only if not already done), optional separately consented visual analysis, AI selection of the local asset's candidates, rights validation, storyboard assembly, and local render. It replaces the project's current storyboard and opens the generated MP4 for review.
- Clip search and filtering, accept/reject, timestamp edits, and direct-video preview when a preview URL is attached.
- Story Builder with accepted and documented authorized clips, reorder controls, opening/commentary/ending segments, transition decisions, sequence preview, and estimated runtime.
- Video Editor timeline foundation with video, original-audio, music placeholder, and subtitles tracks. Trim edits update stored source clip timestamps; clip ordering syncs from the storyboard.
- Export rights preflight. The backend blocks pending, unauthorized, unaccepted, or undocumented sources from story assembly and flags them in export preflight.

Creative Director AI production planning is implemented when an OpenAI API key is configured. YouTube search-based public video discovery and official-player playback are implemented when a YouTube Data API key is configured. Local audio transcription and transcript-based clip suggestions are implemented for uploaded videos. Visual analysis samples frames locally and sends only those selected images to OpenAI after separate explicit consent. Auto-build assembles user-accepted clips from existing AI scores, avoids overlaps, balances reaction categories, and targets a concise cut without making another AI request. A clips-only local storyboard renders to MP4 through FFmpeg, with selectable subtitles from transcript candidates. Visual/audio suggestions need human review; neither gets auto-accepted. Generated commentary, music licensing, text cards, vertical output, YouTube rendering, and publishing metadata are **not implemented**. Search results are temporary metadata, not authorized footage. No media is downloaded from YouTube. Clip previews use direct media URLs; a source-page URL is never treated as media.

The timestamp transcription adapter currently uses OpenAI's `whisper-1` verbose JSON response for segment timestamps. OpenAI lists this model as deprecated with a February 26, 2027 shutdown date; replace the adapter before that date. The transcription API has a 25 MB per-file limit, so ClipForge extracts audio in 15-minute chunks and checks the resulting size before upload. See [OpenAI speech-to-text documentation](https://developers.openai.com/api/docs/guides/speech-to-text).

## Requirements

- Node.js 20.19+ or 22.12+ and npm.
- Python 3.9 or newer (the Windows `py` launcher is used below).

## Install and launch on Windows

From the project root:

```powershell
npm install
cd backend
py -3.9 -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -e .
Copy-Item .env.example .env
cd ..
npm run dev
```

`npm run dev` starts the Vite renderer, FastAPI backend, and Electron window. The desktop app waits for both local services before it opens. The renderer is at `http://127.0.0.1:5173`, the API docs are at `http://127.0.0.1:8000/docs`, and SQLite is created at `backend/data/clipforge.db`.

Build the renderer with `npm run build`. To run the desktop shell against that build, use `npm run desktop` (the API virtual environment must be installed first).

## Configuration

Copy `backend/.env.example` to `backend/.env`. Provider credentials belong in the backend environment only:

- `OPENAI_API_KEY` / `OPENAI_MODEL` / `OPENAI_VISION_MODEL`
- `RUNWAY_API_KEY` (optional; enables paid Gen-4 Turbo scene renders)
- `YOUTUBE_API_KEY`
- `FFMPEG_PATH` (optional executable path; bundled `imageio-ffmpeg` is used by default for local inspection/audio extraction; video rendering remains a placeholder)
- `CLIPFORGE_DATABASE_PATH` (optional SQLite path override)

The backend reads `OPENAI_API_KEY`, `OPENAI_MODEL`, and `YOUTUBE_API_KEY` from `backend/.env`. Enable YouTube Data API v3 for the Google Cloud project, restrict the key to that API, add it to the backend environment, and restart ClipForge. The key is used only by the local backend and is not sent to the renderer. The **YouTube discovery** tab searches video-only, embeddable results and plays selected videos using YouTube's embedded player. Search calls consume API quota; Google's Search: list documentation currently describes 100 calls per day. Results remain in UI memory only. YouTube API clients must follow Google's current developer policies; before distributing ClipForge, provide the required app terms/privacy disclosures. [YouTube developer policies](https://developers.google.com/youtube/terms/developer-policies).

The **AI Video** studio creates a character-led 3–4 scene production plan from a saved brief. Planning uses OpenAI; generating the optional character still uses OpenAI Images. Motion generation uses Runway Gen-4 Turbo and requires a separate `RUNWAY_API_KEY`. Each scene is submitted separately after an in-app cost confirmation; ClipForge never automatically renders a whole storyboard. The current UI estimate is approximately $0.05/second for Gen-4 Turbo (provider prices and retries can change). Completed shots can be previewed and assembled locally with FFmpeg. These first-pass generated shots have no narration, licensed music, or burned-in captions attached yet; the plan includes narration/caption/music direction for the next milestone. Sora is not used: OpenAI's Videos API was discontinued in 2026. See [Runway API pricing](https://docs.dev.runwayml.com/guides/pricing/) and [Runway API setup](https://docs.dev.runwayml.com/guides/using-the-api/).

Strategy generation sends the project's topic and brief to OpenAI. Video analysis sends extracted audio and its transcript only after you select **Analyze audio** and confirm consent; audio is transcribed at the published Whisper rate of $0.006 per minute plus a small text-analysis request. The UI estimates transcription cost from video duration. Visual analysis separately sends at most 12 sampled low-detail frames only after you confirm the visual-analysis prompt; image token usage varies. Auto-build uses existing scores locally with no additional AI charge. Prices may change; check [OpenAI model pricing](https://developers.openai.com/api/docs/models/whisper-1). If no key is configured, the app explains how to configure it and does not fabricate output.

The renderer uses `VITE_API_URL` from the root `.env.example` by default: `http://127.0.0.1:8000/api/v1`. Never put provider secrets in the root environment file or the Electron renderer.

## Backend/API structure

- `backend/app/api/routes`: project, clip, local media, story, agent, and export-preflight routes.
- `backend/app/models`: validated project, clip/rights, pipeline, and storyboard contracts.
- `backend/app/db`: SQLite schema and persistence.
- `backend/app/agents`: five swappable agent interfaces; the Creative Director uses OpenAI when configured, while discovery provider plumbing is separate from the other unconfigured analysis/editing agents.
- `backend/app/services/pipeline.py`: stage orchestration boundary; local audio analysis runs through the Video Analyst agent.
- `backend/app/services/media_analysis.py`: local FFmpeg audio extraction, OpenAI timestamp transcription, and transcript-based moment suggestions.
- `src/services/api.ts`: typed renderer API client.
- `src/components`: Clip Library, Story Builder, Video Editor, and Export Gate workflows.
- `src/components/AIVideoStudio.tsx` and `backend/app/services/ai_video.py`: cost-gated original character and Runway scene generation workflow.

### Main endpoints

- `GET /health`
- `GET|POST /api/v1/projects`; `GET /api/v1/projects/{id}`
- `POST /api/v1/projects/{id}/strategy` generates and persists a Creative Director plan; `PUT` on the same path saves user-reviewed edits.
- `GET /api/v1/research/youtube/status`; `GET /api/v1/research/youtube/search?q=...` searches public, embeddable video metadata without persisting results.
- `GET|POST /api/v1/clips`; `PATCH /api/v1/clips/{id}`
- `GET /api/v1/media/status`; `GET /api/v1/media/assets?project_id=...`; `POST /api/v1/media/assets`; `GET /api/v1/media/assets/{id}/stream`; `POST /api/v1/media/assets/{id}/analyze`; `DELETE /api/v1/media/assets/{id}`
- `POST /api/v1/media/assets/{id}/visual-analysis` samples frames and creates pending visual candidates after consent.
- `POST /api/v1/media/assets/{id}/produce` runs the user-consented automatic draft path, optionally samples visuals, selects candidates, and returns the rendered MP4.
- `GET|PUT /api/v1/projects/{id}/story`
- `GET /api/v1/projects/{id}/export/preflight`
- `POST /api/v1/projects/{id}/render` revalidates story rights and streams the rendered MP4; only local uploaded clip items are supported.
- `/api/v1/projects/{id}/ai-video/*` builds the brief-based video plan, generates a character still, submits and polls individual Runway scenes, previews completed clips, and assembles a silent local draft.
- `POST /api/v1/projects/{id}/story/auto-build` selects accepted, rights-cleared local clips using stored AI scores and variety rules, then saves a concise storyboard without an AI API request.
- `GET /api/v1/agents`; `POST /api/v1/agents/projects/{id}/run/{stage}`

The storyboard accepts clips only when the clip review is accepted, rights status is authorized, and attribution or permission evidence is recorded. Export preflight repeats the check against persisted story contents. Preflight is not a video render.

Project architecture and contribution rules are in [AGENTS.md](AGENTS.md).

## Test/build checks

`npm run build` compiles TypeScript and produces the Vite renderer build. Backend HTTP flows can be exercised through the API docs or local requests. Do not interpret the unconfigured agent endpoints as completed integrations.
