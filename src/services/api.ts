const API_BASE = import.meta.env.VITE_API_URL ?? 'http://127.0.0.1:8000/api/v1'

export type ProjectPayload = {
  topic: string
  description: string
  creative_instructions: string
  audience: string
  format: 'auto' | 'youtube_16_9' | 'youtube_shorts_9_16' | 'instagram_reels_9_16' | 'tiktok_9_16'
  target_duration: string
  content_style: string
  sources: ('youtube' | 'uploaded_files' | 'authorized_external')[]
}

export type ApiProject = ProjectPayload & { id: string; status: string; strategy_status: 'not_started' | 'pending' | 'not_configured' | 'ready' | 'failed'; strategy: Record<string, unknown>; created_at: string; updated_at: string }
export type StrategyBeat = { beat: string; purpose: string; estimated_seconds: number }
export type CreativeStrategy = {
  audience: string; audience_rationale: string; platform: 'YouTube' | 'YouTube Shorts' | 'Instagram Reels' | 'TikTok'; platform_rationale: string
  aspect_ratio: '16:9' | '9:16'; target_duration_seconds: number; duration_rationale: string
  target_clip_count: number; clip_count_rationale: string; research_strategy: string; source_plan: string
  clip_selection_strategy: string; story_structure: StrategyBeat[]; opening_hook: string; narration_style: string
  editing_approach: string; music_direction: string; sound_effects: string; subtitle_style: string
  thumbnail_concept: string; title: string; video_description: string; tags: string[]
}
export type RightsStatus = 'user_owned' | 'licensed' | 'permission_granted' | 'verified_public_domain' | 'pending_verification' | 'not_authorized'
export type ClipReviewStatus = 'pending' | 'accepted' | 'rejected'
export type ApiClip = {
  id: string; project_id: string; asset_id?: string | null; source_creator: string; source_title: string; source_url: string
  preview_url: string; thumbnail_url: string; start_seconds: number; end_seconds: number
  transcript: string; reaction_category: string; ai_score: number | null; rights_status: RightsStatus
  attribution: string; permission_info: string; review_status: ClipReviewStatus; created_at: string; updated_at: string
}
export type StoryItem = { id: string; kind: 'clip' | 'commentary' | 'opening' | 'ending'; clip_id: string | null; text: string; duration_seconds: number; position: number; transition: 'cut' | 'crossfade' | 'dip_black' }
export type Story = { project_id: string; items: StoryItem[]; estimated_duration_seconds: number }
export type YouTubeVideo = { video_id: string; title: string; description: string; channel_id: string; channel_title: string; published_at: string; thumbnail_url: string; video_url: string; rights_status: 'pending_verification' }
export type YouTubeSearch = { query: string; results: YouTubeVideo[]; next_page_token: string | null; result_count: number }
export type MediaAsset = { id: string; project_id: string; filename: string; content_type: string; size_bytes: number; duration_seconds: number | null; rights_status: 'user_owned' | 'permission_granted'; status: 'uploaded' | 'analyzing' | 'analyzed' | 'failed'; candidate_count: number; error: string; created_at: string; updated_at: string }
export type MediaStatus = { transcription_configured: boolean; ffmpeg_ready: boolean }
export type AIVideoScene = { title: string; purpose: string; duration_seconds: number; visual_prompt: string; narration: string; caption: string; sound_design: string }
export type AIVideoPlan = { title: string; logline: string; aspect_ratio: '16:9' | '9:16'; visual_style: string; character: { name: string; identity: string; wardrobe: string; personality: string; voice: string }; narration_style: string; music_direction: string; thumbnail_concept: string; description: string; tags: string[]; scenes: AIVideoScene[] }
export type AIVideoJob = { id: string; project_id: string; scene_index: number; status: 'queued' | 'running' | 'completed' | 'failed'; cost_estimate: number; output_path: string; error: string }
export type AIVideoState = { plan: AIVideoPlan | null; character_reference_url: string | null; jobs: AIVideoJob[] }
export type AIVideoStatus = { openai_configured: boolean; runway_configured: boolean; ffmpeg_ready: boolean; character_reference_ready: boolean; video_model: string; estimated_usd_per_second: number }

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const isFormData = typeof FormData !== 'undefined' && init?.body instanceof FormData
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { ...(isFormData ? {} : { 'Content-Type': 'application/json' }), ...init?.headers },
  })
  if (!response.ok) {
    let message = `ClipForge API returned ${response.status}`
    try { const body = await response.json() as { detail?: string }; if (body.detail) message = body.detail } catch { /* keep the status message */ }
    throw new Error(message)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export const clipforgeApi = {
  aiVideoStatus: (id: string) => request<AIVideoStatus>(`/projects/${id}/ai-video/status`),
  aiVideoGet: (id: string) => request<AIVideoState>(`/projects/${id}/ai-video`),
  aiVideoPlan: (id: string) => request<AIVideoState>(`/projects/${id}/ai-video/plan`, { method: 'POST' }),
  aiVideoCharacter: (id: string) => request<AIVideoState>(`/projects/${id}/ai-video/character-reference`, { method: 'POST', body: JSON.stringify({ consent: true }) }),
  aiVideoGenerateScene: (id: string, index: number) => request<AIVideoJob>(`/projects/${id}/ai-video/scenes/${index}/generate`, { method: 'POST', body: JSON.stringify({ consent: true }) }),
  aiVideoRefresh: (id: string, jobId: string) => request<AIVideoJob>(`/projects/${id}/ai-video/jobs/${jobId}/refresh`, { method: 'POST' }),
  aiVideoAssemble: async (id: string) => { const response = await fetch(`${API_BASE}/projects/${id}/ai-video/assemble`, { method: 'POST' }); if (!response.ok) { let message = `ClipForge API returned ${response.status}`; try { const body = await response.json() as { detail?: string }; if (body.detail) message = body.detail } catch { /* use status */ }; throw new Error(message) }; return response.blob() },
  aiVideoCharacterUrl: (id: string) => `${API_BASE}/projects/${id}/ai-video/character-reference`,
  aiVideoPreviewUrl: (id: string, jobId: string) => `${API_BASE}/projects/${id}/ai-video/jobs/${jobId}/preview`,
  listProjects: () => request<ApiProject[]>('/projects'),
  getProject: (id: string) => request<ApiProject>(`/projects/${id}`),
  createProject: (payload: ProjectPayload) => request<ApiProject>('/projects', { method: 'POST', body: JSON.stringify(payload) }),
  generateStrategy: (id: string) => request<ApiProject>(`/projects/${id}/strategy`, { method: 'POST' }),
  saveStrategy: (id: string, strategy: CreativeStrategy) => request<ApiProject>(`/projects/${id}/strategy`, { method: 'PUT', body: JSON.stringify(strategy) }),
  youtubeStatus: () => request<{ configured: boolean }>('/research/youtube/status'),
  searchYouTube: (query: string, pageToken?: string) => {
    const params = new URLSearchParams({ q: query, max_results: '20' })
    if (pageToken) params.set('page_token', pageToken)
    return request<YouTubeSearch>(`/research/youtube/search?${params.toString()}`)
  },
  mediaStatus: () => request<MediaStatus>('/media/status'),
  listMedia: (projectId: string) => request<MediaAsset[]>(`/media/assets?project_id=${encodeURIComponent(projectId)}`),
  uploadMedia: (projectId: string, file: File, rightsStatus: MediaAsset['rights_status']) => {
    const body = new FormData()
    body.set('project_id', projectId); body.set('rights_status', rightsStatus); body.set('rights_confirmed', 'true'); body.set('file', file)
    return request<MediaAsset>('/media/assets', { method: 'POST', body })
  },
  analyzeMedia: (assetId: string) => request<MediaAsset>(`/media/assets/${assetId}/analyze`, { method: 'POST', body: JSON.stringify({ consent: true }) }),
  analyzeMediaVisuals: (assetId: string) => request<{ visual_moments: number; message: string }>(`/media/assets/${assetId}/visual-analysis`, { method: 'POST', body: JSON.stringify({ consent: true }) }),
  produceMediaDraft: async (assetId: string, includeVisualAnalysis: boolean) => {
    const response = await fetch(`${API_BASE}/media/assets/${assetId}/produce`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ consent: true, include_visual_analysis: includeVisualAnalysis, visual_consent: includeVisualAnalysis }) })
    if (!response.ok) { let message = `ClipForge API returned ${response.status}`; try { const body = await response.json() as { detail?: string }; if (body.detail) message = body.detail } catch { /* use status */ }; throw new Error(message) }
    return response.blob()
  },
  deleteMedia: (assetId: string) => request<void>(`/media/assets/${assetId}`, { method: 'DELETE' }),
  mediaUrl: (assetId: string) => `${API_BASE}/media/assets/${assetId}/stream`,
  listClips: (projectId: string, search = '', reaction = '', rights = '') => {
    const query = new URLSearchParams({ project_id: projectId })
    if (search) query.set('search', search)
    if (reaction) query.set('reaction', reaction)
    if (rights) query.set('rights', rights)
    return request<ApiClip[]>(`/clips?${query.toString()}`)
  },
  createClip: (payload: Omit<ApiClip, 'id' | 'review_status' | 'created_at' | 'updated_at'>) => request<ApiClip>('/clips', { method: 'POST', body: JSON.stringify(payload) }),
  updateClip: (id: string, changes: Partial<ApiClip>) => request<ApiClip>(`/clips/${id}`, { method: 'PATCH', body: JSON.stringify(changes) }),
  bulkReviewClips: (projectId: string, clipIds: string[], reviewStatus: 'accepted' | 'rejected') => request<{ updated: number; review_status: 'accepted' | 'rejected' }>('/clips/bulk-review', { method: 'POST', body: JSON.stringify({ project_id: projectId, clip_ids: clipIds, review_status: reviewStatus }) }),
  getStory: (projectId: string) => request<Story>(`/projects/${projectId}/story`),
  saveStory: (projectId: string, items: StoryItem[]) => request<Story>(`/projects/${projectId}/story`, { method: 'PUT', body: JSON.stringify(items) }),
  autoBuildStory: (projectId: string) => request<{ project_id: string; items: StoryItem[]; estimated_duration_seconds: number; selected_clip_count: number; target_duration_seconds: number; message: string }>(`/projects/${projectId}/story/auto-build`, { method: 'POST' }),
  exportPreflight: (projectId: string) => request<{ eligible: boolean; clips_checked: number; blocked_clips: { clip_id: string; source_title: string; rights_status: RightsStatus; review_status: ClipReviewStatus }[]; message: string }>(`/projects/${projectId}/export/preflight`),
  renderProject: async (projectId: string) => {
    const response = await fetch(`${API_BASE}/projects/${projectId}/render`, { method: 'POST' })
    if (!response.ok) { let message = `ClipForge API returned ${response.status}`; try { const body = await response.json() as { detail?: string }; if (body.detail) message = body.detail } catch { /* use status */ }; throw new Error(message) }
    return response.blob()
  },
}

export function toProjectPayload(form: { topic: string; description: string; creativeInstructions: string; audience: string; format: string; duration: string; style: string; sources: string[] }): ProjectPayload {
  const formats: Record<string, ProjectPayload['format']> = {
    'YouTube · 16:9': 'youtube_16_9', 'YouTube Shorts · 9:16': 'youtube_shorts_9_16',
    'Instagram Reels · 9:16': 'instagram_reels_9_16', 'TikTok · 9:16': 'tiktok_9_16',
  }
  const sources: Record<string, ProjectPayload['sources'][number]> = {
    YouTube: 'youtube', 'Uploaded files': 'uploaded_files', 'Authorized sources': 'authorized_external',
  }
  return {
    topic: form.topic, description: form.description, creative_instructions: form.creativeInstructions, audience: form.audience,
    format: formats[form.format] ?? 'auto', target_duration: form.duration || 'auto',
    content_style: form.style || 'auto', sources: form.sources.map(source => sources[source]).filter((value): value is ProjectPayload['sources'][number] => Boolean(value)),
  }
}
