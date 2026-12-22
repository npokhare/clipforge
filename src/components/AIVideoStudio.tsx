import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, Check, CircleHelp, Clapperboard, Download, Film, LoaderCircle, Play, RefreshCw, Shield, Sparkles, UserRound } from 'lucide-react'
import { clipforgeApi, type AIVideoJob, type AIVideoState, type AIVideoStatus } from '../services/api'

type Project = { id?: string; title: string }

export default function AIVideoStudio({ projectId, projects, onProjectChange, notify }: { projectId?: string; projects: Project[]; onProjectChange: (id: string) => void; notify: (message: string) => void }) {
  const [state, setState] = useState<AIVideoState>({ plan: null, character_reference_url: null, jobs: [] })
  const [status, setStatus] = useState<AIVideoStatus | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const project = projects.find(item => item.id === projectId)
  const refreshAll = useCallback(async () => {
    if (!projectId) return
    const [next, readiness] = await Promise.all([clipforgeApi.aiVideoGet(projectId), clipforgeApi.aiVideoStatus(projectId)])
    setState(next); setStatus(readiness)
  }, [projectId])
  useEffect(() => { setState({ plan: null, character_reference_url: null, jobs: [] }); setError(''); refreshAll().catch(e => setError(e.message)) }, [refreshAll])
  useEffect(() => {
    const activeJobs = state.jobs.filter(job => job.status === 'running' || job.status === 'queued')
    if (!projectId || !activeJobs.length) return
    const timer = window.setInterval(() => { activeJobs.forEach(job => clipforgeApi.aiVideoRefresh(projectId, job.id).then(updated => setState(current => ({ ...current, jobs: current.jobs.map(item => item.id === updated.id ? updated : item) }))).catch(cause => setError(cause.message))) }, 7000)
    return () => window.clearInterval(timer)
  }, [projectId, state.jobs])
  const run = async (name: string, action: () => Promise<AIVideoState>) => {
    setBusy(name); setError('')
    try { setState(await action()); await refreshAll() } catch (cause) { setError(cause instanceof Error ? cause.message : 'Request failed.') } finally { setBusy('') }
  }
  const generateScene = async (index: number) => {
    if (!projectId || !state.plan) return
    const seconds = state.plan.scenes[index].duration_seconds
    const estimate = seconds * 0.05
    if (!window.confirm(`Generate Scene ${index + 1} with Runway Gen-4 Turbo? Estimated provider charge: about $${estimate.toFixed(2)}. Provider billing and retries may change the final charge.`)) return
    setBusy(`scene-${index}`); setError('')
    try {
      const job = await clipforgeApi.aiVideoGenerateScene(projectId, index)
      setState(current => ({ ...current, jobs: [...current.jobs, job] }))
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Scene request failed.') } finally { setBusy('') }
  }
  const assemble = async () => {
    if (!projectId) return
    setBusy('assemble'); setError('')
    try {
      const blob = await clipforgeApi.aiVideoAssemble(projectId)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a'); link.href = url; link.download = 'clipforge-ai-video-draft.mp4'; link.click(); URL.revokeObjectURL(url)
      notify('AI video draft assembled and downloaded')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Assembly failed.') } finally { setBusy('') }
  }
  const completed = state.jobs.filter(job => job.status === 'completed')
  const cost = state.jobs.reduce((sum, job) => sum + job.cost_estimate, 0)
  const plan = state.plan

  return <div className="ai-video-studio page-enter">
    <div className="eyebrow"><span className="eyebrow-line"/> AI VIDEO PRODUCTION</div>
    <div className="ai-video-heading"><div><h1>{plan?.title ?? project?.title ?? 'Build an original video'}</h1><p>From your brief to a character-led, scene-by-scene video draft.</p></div>{projects.length > 1 && <select value={projectId ?? ''} onChange={event => onProjectChange(event.target.value)} aria-label="Select project">{projects.filter(p => p.id).map(p => <option value={p.id} key={p.id}>{p.title}</option>)}</select>}</div>
    {!projectId ? <div className="ai-video-empty"><Sparkles size={24}/><h2>Start with a saved brief</h2><p>Create a project with your topic and creative direction, then build its video here.</p></div> : <>
      <div className="ai-video-statusbar"><span className={`ai-provider-pill ${status?.openai_configured ? 'ready' : ''}`}><i/>{status?.openai_configured ? 'AI planning ready' : 'OpenAI key required'}</span><span className={`ai-provider-pill ${status?.runway_configured ? 'ready' : ''}`}><i/>{status?.runway_configured ? 'Runway connected' : 'Runway key required for motion'}</span><span className={`ai-provider-pill ${status?.ffmpeg_ready ? 'ready' : ''}`}><i/>{status?.ffmpeg_ready ? 'Local assembly ready' : 'FFmpeg required for assembly'}</span></div>
      <div className="ai-cost-callout"><div className="ai-cost-icon"><Shield size={17}/></div><div><strong>Keep generation spend in your control</strong><p>Planning uses your configured OpenAI text model. Character art is a separate image request. Motion renders are charged by the video provider: current estimate about $0.25 per 5 seconds. Generate one scene at a time; ClipForge asks before every paid render.</p></div><span className="ai-spend-total">This project<br/><b>${cost.toFixed(2)}</b> submitted</span></div>
      {!plan ? <section className="ai-video-start"><div className="ai-start-art"><div className="ai-start-orbit"/><div className="ai-start-core"><Clapperboard size={24}/></div><span className="ai-start-spark spark-a"><Sparkles size={13}/></span><span className="ai-start-spark spark-b"><Film size={13}/></span></div><div><span className="section-kicker">PRODUCTION DIRECTOR</span><h2>Build the video from your brief</h2><p>AI will shape the story, recurring fictional character, visual style, narration, captions, music direction, thumbnail, and publishing copy. You can review the storyboard before spending on image or video generation.</p><button className="primary-button" disabled={busy !== '' || !status?.openai_configured} onClick={() => run('plan', () => clipforgeApi.aiVideoPlan(projectId))}><Sparkles size={15}/>{busy === 'plan' ? 'Building storyboard…' : 'Create AI video plan'}<ArrowRight size={14}/></button></div></section> : <>
        <div className="ai-video-summary-grid"><article><span className="section-kicker">THE CONCEPT</span><h2>{plan.logline}</h2><p>{plan.visual_style}</p><div className="ai-meta-row"><span>{plan.aspect_ratio}</span><span>{plan.scenes.length} scenes</span><span>{plan.scenes.reduce((n, scene) => n + scene.duration_seconds, 0)} sec planned</span></div></article><article className="ai-character-card"><div className="ai-character-title"><span className="ai-character-icon"><UserRound size={17}/></span><div><span className="section-kicker">RECURRING CHARACTER</span><h3>{plan.character.name}</h3></div></div><p><b>Identity</b> {plan.character.identity}</p><p><b>Wardrobe</b> {plan.character.wardrobe}</p><p><b>Personality</b> {plan.character.personality}</p><p><b>Voice</b> {plan.character.voice}</p></article></div>
        <section className="ai-character-reference">{state.character_reference_url ? <img src={clipforgeApi.aiVideoCharacterUrl(projectId)} alt={`${plan.character.name} character reference`}/> : <div className="ai-character-placeholder"><UserRound size={27}/><span>Character reference image</span></div>}<div><span className="section-kicker">VISUAL CONSISTENCY</span><h3>Lock the character look</h3><p>Generate one original reference image. ClipForge reuses it as the visual anchor for each scene.</p>{!state.character_reference_url && <button className="secondary-button" disabled={Boolean(busy) || !status?.openai_configured} onClick={() => { if (window.confirm('Generate one low-quality character reference image using OpenAI Images? This makes a paid image request (typically around one cent; check current provider pricing).')) run('character', () => clipforgeApi.aiVideoCharacter(projectId)) }}><UserRound size={14}/>{busy === 'character' ? 'Creating character…' : 'Generate character reference'}</button>}</div></section>
        <div className="ai-scenes-head"><div><span className="section-kicker">SCENE-BY-SCENE STORYBOARD</span><h2>Review your production plan</h2></div><button className="quiet-text-button" disabled={Boolean(busy)} onClick={() => run('plan', () => clipforgeApi.aiVideoPlan(projectId))}><RefreshCw size={13}/> Regenerate plan</button></div>
        <div className="ai-scene-list">{plan.scenes.map((scene, index) => { const jobs = state.jobs.filter(job => job.scene_index === index); const latest = jobs[jobs.length - 1]; const isBusy = busy === `scene-${index}`; return <article className="ai-scene-card" key={`${index}-${scene.title}`}><div className="ai-scene-number">{String(index + 1).padStart(2, '0')}<span>{scene.duration_seconds}s</span></div><div className="ai-scene-body"><div className="ai-scene-title"><div><h3>{scene.title}</h3><span>{scene.purpose}</span></div>{latest?.status === 'completed' ? <span className="ai-job-done"><Check size={12}/> RENDERED</span> : latest?.status === 'running' ? <span className="ai-job-running"><LoaderCircle size={12}/> GENERATING</span> : null}</div><div className="ai-prompt-box"><small>VISUAL DIRECTION</small><p>{scene.visual_prompt}</p></div><div className="ai-scene-script"><p><b>NARRATION</b> {scene.narration}</p><p><b>CAPTION</b> {scene.caption}</p><p><b>SOUND</b> {scene.sound_design}</p></div><div className="ai-scene-actions">{latest?.status === 'completed' && <video controls preload="metadata" src={clipforgeApi.aiVideoPreviewUrl(projectId, latest.id)} className="ai-generated-preview"/>}{latest?.status === 'failed' && <span className="ai-job-error">{latest.error}</span>}<button className="secondary-button" disabled={Boolean(busy) || !status?.runway_configured || !state.character_reference_url} onClick={() => generateScene(index)}><Play size={13}/>{isBusy ? 'Submitting…' : latest?.status === 'completed' ? `Regenerate · ~$${(scene.duration_seconds * 0.05).toFixed(2)}` : `Generate scene · ~$${(scene.duration_seconds * 0.05).toFixed(2)}`}</button></div></div></article> })}</div>
        <div className="ai-video-deliverables"><div><span className="section-kicker">PUBLISHING KIT</span><h2>{plan.title}</h2><p>{plan.description}</p><p><b>Thumbnail:</b> {plan.thumbnail_concept}</p><p><b>Music direction:</b> {plan.music_direction} <span className="ai-placeholder-tag">Direction only · licensed audio not attached</span></p><div className="ai-tag-list">{plan.tags.map(tag => <span key={tag}>#{tag}</span>)}</div></div><aside><strong>{completed.length}/{plan.scenes.length} scenes ready</strong><span>Draft download includes completed scenes in storyboard order.</span><button className="primary-button" disabled={Boolean(busy) || completed.length === 0 || !status?.ffmpeg_ready} onClick={assemble}>{busy === 'assemble' ? <LoaderCircle size={14}/> : <Download size={14}/>} Assemble and download draft</button><small>Generated Runway clips are silent. This first pass adds silent audio; narration recording, licensed music and burned-in captions are the next production layer.</small></aside></div>
      </>}
      {error && <div className="ai-video-error"><CircleHelp size={15}/>{error}<button onClick={() => setError('')}>Dismiss</button></div>}
      <div className="ai-video-footer-note"><Shield size={14}/><span>Generated fictional character and original scenes. Provider output may vary. Music is guidance only until licensed audio is selected. Scene video generation is paid and controlled by your provider account.</span></div>
    </>}
  </div>
}
