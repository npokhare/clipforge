# ClipForge AI architecture and coding rules

## Structure

- `src/` contains the Electron renderer: React, TypeScript, and reusable UI components. Keep backend secrets out of this process.
- `electron/` contains the desktop process. Enable context isolation and keep Node integration disabled in the renderer.
- `backend/app/api/` defines HTTP endpoints, `models/` defines validated contracts, `db/` owns SQLite access, `services/` orchestrates workflows, and `agents/` contains optional AI/provider adapters.
- New persistent concepts need a Pydantic schema, SQLite table, API route, typed renderer client, and an explicit empty/loading/error state in the UI.

## Product and rights rules

- Never represent placeholder, sample, or unimplemented AI output as real analysis. Use explicit “Not scored”, “Not configured”, or “Unavailable” labels.
- Public availability does not imply reuse rights. Store rights state and attribution with every source clip.
- Only `user_owned`, `licensed`, `permission_granted`, and `verified_public_domain` footage is eligible for story assembly or export. Reject pending and unauthorized footage on the server as well as in the UI.
- Preserve permission evidence/attribution fields when updating a source. Never infer rights from a URL or platform.
- Keep API keys in environment variables consumed by the backend.
- AI-generated video is a separate production mode from compilation of sourced clips. Keep its character/scene generation jobs isolated and persistent; never silently trigger paid image/video provider calls. Explain current estimates, confirm each paid render, and provide honest provider-setup and failure states. Character consistency should use a saved generated reference image across shots. Do not claim licensed music, narration, or captions are attached unless those assets have actually been generated and included.
- YouTube search results are temporary discovery metadata: do not persist them to SQLite or cache audiovisual content. Play public videos only with YouTube's official embedded player and retain attribution.
- Every YouTube discovery result starts as `pending_verification`. A public listing, embeddable setting, or YouTube license label alone must not be treated as permission for compilation/export; preserve the existing server-side rights gate.
- User-imported media is copied under the configured SQLite data directory's `media/` folder using a generated storage name; never construct that path from a raw user filename.
- The original uploaded video stays local. Send extracted audio or transcript text to a provider only after the user opts into analysis for that asset; the renderer must explain what leaves the device and that provider charges may apply.
- Transcript-derived candidates are suggestions. Do not claim visual/emotion analysis from transcript-only evidence, and do not auto-accept candidates into the story.
- Frame-based visual analysis requires a separate explicit user consent before frames leave the device. Sample and resize frames locally first; never upload the original video for this feature.
- Keep media rights assertions attached to both the media asset and its candidate clips. Deleting an asset also removes its generated clips and dangling storyboard references.
- Before rendering, revalidate every storyboard clip on the server, including acceptance, rights evidence, and local source existence. Never trust a renderer/UI-only preflight.
- Automatic draft production may mark selected candidates accepted only within the user-requested production action, only for a local asset whose rights were asserted during import, and only after its own server-side rights checks. Disclose storyboard replacement and keep nonselected candidates pending.
- Avoid redundant provider calls: reuse persisted transcripts/candidates, aggregate transcript curation into one request per source, and cap optional visual sampling.
- Keep upload limits, supported formats, temporary-file cleanup, and API error states explicit. Avoid loading full large uploads into memory.

## Conventions

- Use small modules and explicit types. Keep React components focused on one workflow.
- Validate timestamps, formats, and status transitions at the API boundary.
- Persist user changes through the API; local UI state is only an optimistic view of that data.
- Keep renderer APIs asynchronous and handle unavailable backend connections visibly.
- Run `npm run build` after frontend changes. For backend changes, check imports and exercise HTTP paths when feasible.
