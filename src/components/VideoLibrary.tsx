import { useEffect, useState } from 'react'
import { AlertCircle, CheckCircle2, ChevronDown, Clock3, FileVideo2, LoaderCircle, LockKeyhole, Play, ShieldCheck, Trash2, Upload, WandSparkles, X, ScanEye } from 'lucide-react'
import { clipforgeApi, type MediaAsset, type MediaStatus } from '../services/api'

type ProjectOption = { id?: string; title: string }
type Props = { projectId?: string; projects: ProjectOption[]; onProjectChange: (id: string) => void; onReviewClips: () => void; notify: (message: string) => void }

const timeLabel = (seconds?: number | null) => {
  if (seconds == null) return 'Duration unavailable'
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}
const sizeLabel = (bytes: number) => bytes > 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${(bytes / 1024 ** 2).toFixed(0)} MB`
const audioEstimate = (seconds?: number | null) => seconds == null ? 'estimate unavailable' : `transcription estimate ~$${(seconds / 60 * 0.006).toFixed(3)}`

export default function VideoLibrary({ projectId, projects, onProjectChange, onReviewClips, notify }: Props) {
  const [assets, setAssets] = useState<MediaAsset[]>([])
  const [mediaStatus, setMediaStatus] = useState<MediaStatus | null>(null)
  const [statusError, setStatusError] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [rights, setRights] = useState<MediaAsset['rights_status']>('user_owned')
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [analyzeTarget, setAnalyzeTarget] = useState<MediaAsset | null>(null)
  const [audioConsent, setAudioConsent] = useState(false)
  const [visualTarget, setVisualTarget] = useState<MediaAsset | null>(null)
  const [visualConsent, setVisualConsent] = useState(false)
  const [produceTarget, setProduceTarget] = useState<MediaAsset | null>(null)
  const [productionConsent, setProductionConsent] = useState(false)
  const [includeVisual, setIncludeVisual] = useState(false)
  const [draftUrl, setDraftUrl] = useState('')
  const [draftFilename, setDraftFilename] = useState('')
  const [deleting, setDeleting] = useState<string | null>(null)

  useEffect(() => {
    clipforgeApi.mediaStatus().then(setMediaStatus).catch(() => setStatusError('Local media service is unavailable. Restart ClipForge.'))
  }, [])
  useEffect(() => {
    setAssets([])
    if (projectId) clipforgeApi.listMedia(projectId).then(setAssets).catch(() => setError('Could not load local video records.'))
  }, [projectId])

  const upload = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!projectId || !file || !confirmed || busy) return
    setBusy(true); setError('')
    try {
      const asset = await clipforgeApi.uploadMedia(projectId, file, rights)
      setAssets(current => [asset, ...current]); setFile(null); setConfirmed(false)
      const input = document.getElementById('local-video-file') as HTMLInputElement | null
      if (input) input.value = ''
      notify('Video copied into ClipForge’s local media folder')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Video import failed.') }
    finally { setBusy(false) }
  }

  const analyze = async () => {
    if (!analyzeTarget || !audioConsent || busy) return
    setBusy(true); setError(''); setAssets(current => current.map(item => item.id === analyzeTarget.id ? { ...item, status: 'analyzing', error: '' } : item))
    try {
      const updated = await clipforgeApi.analyzeMedia(analyzeTarget.id)
      setAssets(current => current.map(item => item.id === updated.id ? updated : item))
      setAnalyzeTarget(null); setAudioConsent(false)
      notify(`${updated.candidate_count} clip candidates are ready for review`)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Video analysis failed.'
      setError(message); clipforgeApi.listMedia(projectId!).then(setAssets).catch(() => undefined)
    } finally { setBusy(false) }
  }

  const removeAsset = async (asset: MediaAsset) => {
    const accepted = window.confirm(`Delete “${asset.filename}” from ClipForge? This also deletes its generated clip candidates and removes them from any storyboard.`)
    if (!accepted) return
    setDeleting(asset.id)
    try { await clipforgeApi.deleteMedia(asset.id); setAssets(current => current.filter(item => item.id !== asset.id)); notify('Local video and its clip candidates were deleted') }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not delete the local video.') }
    finally { setDeleting(null) }
  }

  const analyzeVisuals = async () => {
    if (!visualTarget || !visualConsent || busy) return
    setBusy(true); setError('')
    try {
      const result = await clipforgeApi.analyzeMediaVisuals(visualTarget.id)
      setVisualTarget(null); setVisualConsent(false)
      const refreshed = await clipforgeApi.listMedia(projectId!)
      setAssets(refreshed)
      notify(`${result.visual_moments} visual moments are ready for review`)
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Visual analysis failed.') }
    finally { setBusy(false) }
  }

  const produceDraft = async () => {
    if (!produceTarget || !productionConsent || (includeVisual && !visualConsent) || busy) return
    setBusy(true); setError('')
    try {
      const blob = await clipforgeApi.produceMediaDraft(produceTarget.id, includeVisual)
      if (draftUrl) URL.revokeObjectURL(draftUrl)
      setDraftUrl(URL.createObjectURL(blob)); setDraftFilename(`${produceTarget.filename.replace(/\.[^.]+$/, '')}-clipforge-draft.mp4`)
      setProduceTarget(null); setProductionConsent(false); setIncludeVisual(false); setVisualConsent(false)
      if (projectId) setAssets(await clipforgeApi.listMedia(projectId))
      notify('Your AI-assembled draft is ready to review')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not produce the draft video.') }
    finally { setBusy(false) }
  }

  const selectedProject = projects.find(project => project.id === projectId)
  return <div className="media-library page-enter">
    <div className="library-header media-library-header"><div><div className="eyebrow"><span className="eyebrow-line"/> YOUR FOOTAGE · STORED LOCALLY</div><h1>Video library</h1><p>Import your own video, transcribe its audio, then review timestamped clip suggestions.</p></div></div>
    <div className="library-project-bar"><div className="selected-project"><span className="project-select-label">PROJECT</span><label><FileVideo2 size={15}/><select value={projectId ?? ''} onChange={event => onProjectChange(event.target.value)}><option value="">Choose a saved project</option>{projects.filter(project => project.id).map(project => <option key={project.id} value={project.id}>{project.title}</option>)}</select><ChevronDown size={14}/></label></div><div className="media-local-badge"><LockKeyhole size={14}/><span>Original video stays on this machine</span></div></div>
    {!projectId ? <div className="clip-empty"><div className="empty-icon"><FileVideo2 size={21}/></div><h2>Choose a project</h2><p>Imported footage and its candidate clips are organized inside the selected project.</p></div> : <>
      <form className="local-upload-panel" onSubmit={upload}><div className="upload-panel-title"><div className="media-icon"><Upload size={17}/></div><div><strong>Import a local video</strong><span>MP4, MOV, M4V, MKV, WebM, AVI · up to 16 GB</span></div></div>
        <label className="local-file-picker" htmlFor="local-video-file"><FileVideo2 size={16}/><span>{file ? file.name : 'Choose a video from this computer'}</span><input id="local-video-file" type="file" accept="video/mp4,video/quicktime,video/x-m4v,video/x-matroska,video/webm,video/x-msvideo,.mp4,.mov,.m4v,.mkv,.webm,.avi" onChange={event => setFile(event.target.files?.[0] ?? null)}/></label>
        <div className="import-assertions"><label><input type="radio" name="footage-rights" checked={rights === 'user_owned'} onChange={() => setRights('user_owned')}/> I own this footage</label><label><input type="radio" name="footage-rights" checked={rights === 'permission_granted'} onChange={() => setRights('permission_granted')}/> I have permission to use it</label></div>
        <label className="media-confirm"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)}/><span>I confirm I own or have permission to use and analyze this video.</span></label>
        <div className="upload-panel-foot"><span><ShieldCheck size={14}/> Rights record is attached to every suggested clip.</span><button className="primary-button" type="submit" disabled={!file || !confirmed || busy || !mediaStatus?.ffmpeg_ready}><Upload size={14}/>{busy ? 'Working…' : 'Import video'}</button></div>
        {!mediaStatus?.ffmpeg_ready && !statusError && <div className="media-inline-notice"><AlertCircle size={14}/> FFmpeg is required for local video inspection and audio extraction.</div>}
        {statusError && <div className="media-inline-error">{statusError}</div>}
      </form>
      {mediaStatus && !mediaStatus.transcription_configured && <div className="media-inline-notice"><AlertCircle size={14}/> OpenAI transcription is not configured. Add <code>OPENAI_API_KEY</code> in <code>backend/.env</code> to analyze audio.</div>}
      {error && <div className="media-inline-error"><AlertCircle size={14}/>{error}</div>}
      <div className="media-list-heading"><div><span className="section-kicker">PROJECT FOOTAGE</span><h2>{selectedProject?.title ?? 'Uploaded videos'}</h2></div><span>{assets.length.toString().padStart(2, '0')} VIDEOS</span></div>
      {!assets.length ? <div className="media-empty"><FileVideo2 size={20}/><strong>No local videos yet</strong><span>Import a video above. It will be copied into this machine’s ClipForge data folder.</span></div> : <div className="media-asset-list">{assets.map(asset => <article className="media-asset-card" key={asset.id}><div className="media-asset-preview"><video controls preload="metadata" src={clipforgeApi.mediaUrl(asset.id)} /><span><Clock3 size={12}/>{timeLabel(asset.duration_seconds)}</span></div><div className="media-asset-body"><div className="media-asset-head"><div><h3>{asset.filename}</h3><span>{sizeLabel(asset.size_bytes)} · {asset.rights_status === 'user_owned' ? 'You own this footage' : 'Permission asserted'}</span></div><span className={`asset-status asset-${asset.status}`}>{asset.status === 'analyzed' ? 'ANALYZED' : asset.status === 'analyzing' ? 'ANALYZING' : asset.status === 'failed' ? 'NEEDS ATTENTION' : 'READY'}</span></div>
        <p className="media-analysis-note">{asset.status === 'analyzed' ? `${asset.candidate_count} transcript-based candidates. AI scores and reaction labels are suggestions; no visual emotion detection was performed.` : asset.status === 'failed' ? asset.error : 'Audio-only transcription and transcript-based moment scoring run only when you start analysis.'}</p>
        <div className="media-asset-actions">{asset.candidate_count > 0 && <button className="secondary-button" onClick={onReviewClips}><Play size={13}/> Review {asset.candidate_count} clip candidates</button>}{asset.status !== 'analyzing' && <><button className="primary-button" disabled={!mediaStatus?.transcription_configured || !mediaStatus?.ffmpeg_ready} onClick={() => { setProduceTarget(asset); setProductionConsent(false); setIncludeVisual(false); setVisualConsent(false) }}><WandSparkles size={14}/>Produce draft</button><button className="secondary-button" disabled={!mediaStatus?.transcription_configured || !mediaStatus?.ffmpeg_ready} onClick={() => { setAnalyzeTarget(asset); setAudioConsent(false) }}><WandSparkles size={14}/>{asset.status === 'analyzed' ? 'Analyze audio' : asset.status === 'failed' ? 'Retry audio analysis' : 'Find audio moments'}</button><button className="secondary-button" disabled={!mediaStatus?.transcription_configured || !mediaStatus?.ffmpeg_ready} onClick={() => { setVisualTarget(asset); setVisualConsent(false) }}><ScanEye size={14}/> Find visual moments</button></>}<button className="media-delete-button" disabled={deleting === asset.id} aria-label={`Delete ${asset.filename}`} onClick={() => removeAsset(asset)}>{deleting === asset.id ? <LoaderCircle size={14} className="spin"/> : <Trash2 size={14}/>}</button></div>
      </div></article>)}</div>}
    </>}
    {analyzeTarget && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setAnalyzeTarget(null) }}><div className="analyze-consent-modal"><div className="modal-top"><div className="modal-mark"><WandSparkles size={18}/></div><button className="quiet-icon" disabled={busy} onClick={() => setAnalyzeTarget(null)}><X size={17}/></button></div><div className="modal-eyebrow">AUDIO ANALYSIS</div><h2>Find moments in your video</h2><p className="modal-intro">ClipForge extracts an audio-only copy for transcription. Your original video remains in the local media folder and is not sent to OpenAI.</p><div className="consent-file-row"><FileVideo2 size={16}/><span>{analyzeTarget.filename}<small>{timeLabel(analyzeTarget.duration_seconds)} · {sizeLabel(analyzeTarget.size_bytes)} · {audioEstimate(analyzeTarget.duration_seconds)}</small></span></div><label className="audio-consent"><input type="checkbox" checked={audioConsent} onChange={event => setAudioConsent(event.target.checked)}/><span>I understand extracted audio and transcript text will be sent to OpenAI. Current Whisper transcription estimate is $0.006/minute; the separate text-analysis call also incurs model usage.</span></label><div className="analysis-steps"><span>1. Extract audio locally</span><span>2. Transcribe with timestamps</span><span>3. One compact scoring request</span></div><div className="modal-actions"><span>Nothing is added to your story automatically.</span><button className="primary-button" disabled={!audioConsent || busy} onClick={analyze}>{busy ? <><LoaderCircle size={14} className="spin"/> Analyzing…</> : <><WandSparkles size={14}/> Analyze audio</>}</button></div></div></div>}
    {visualTarget && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setVisualTarget(null) }}><div className="analyze-consent-modal"><div className="modal-top"><div className="modal-mark"><ScanEye size={18}/></div><button className="quiet-icon" disabled={busy} onClick={() => setVisualTarget(null)}><X size={17}/></button></div><div className="modal-eyebrow">VISUAL ANALYSIS</div><h2>Find moments in the picture</h2><p className="modal-intro">ClipForge samples at most 12 low-resolution frames locally and sends only those images to OpenAI. Your complete video stays on this machine.</p><div className="consent-file-row"><FileVideo2 size={16}/><span>{visualTarget.filename}<small>Frames are sampled across the full duration</small></span></div><label className="audio-consent"><input type="checkbox" checked={visualConsent} onChange={event => setVisualConsent(event.target.checked)}/><span>I understand selected video frames will be sent to OpenAI for visual analysis. API usage charges may apply.</span></label><div className="analysis-steps"><span>1. Sample up to 12 frames</span><span>2. One compact AI request</span><span>3. Review candidate moments</span></div><div className="modal-actions"><span>Nothing is accepted into your story automatically.</span><button className="primary-button" disabled={!visualConsent || busy} onClick={analyzeVisuals}>{busy ? <><LoaderCircle size={14} className="spin"/> Analyzing…</> : <><ScanEye size={14}/> Analyze frames</>}</button></div></div></div>}
    {produceTarget && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setProduceTarget(null) }}><div className="analyze-consent-modal"><div className="modal-top"><div className="modal-mark"><WandSparkles size={18}/></div><button className="quiet-icon" disabled={busy} onClick={() => setProduceTarget(null)}><X size={17}/></button></div><div className="modal-eyebrow">AUTOMATIC DRAFT · COST CONTROL</div><h2>Let ClipForge make your first cut</h2><p className="modal-intro">ClipForge will analyze your video's audio, choose varied moments, assemble a short sequence, add transcript subtitles, check rights, and render an MP4 for your review. It will replace this project's current storyboard. AI will accept its selected clips into this draft; other candidates stay pending.</p><div className="consent-file-row"><FileVideo2 size={16}/><span>{produceTarget.filename}<small>{timeLabel(produceTarget.duration_seconds)} · {produceTarget.status === 'analyzed' ? 'transcript already available; no repeat transcription' : audioEstimate(produceTarget.duration_seconds)}</small></span></div><label className="audio-consent"><input type="checkbox" checked={productionConsent} onChange={event => setProductionConsent(event.target.checked)}/><span>I authorize audio extraction and OpenAI transcription/clip analysis. The audio cost is about $0.006 per minute, plus a small text-analysis request.</span></label><label className="audio-consent"><input type="checkbox" checked={includeVisual} onChange={event => { setIncludeVisual(event.target.checked); setVisualConsent(false) }}/><span>Also analyze up to 12 sampled frames for visual moments. This sends selected images to OpenAI and adds variable image-token charges.</span></label>{includeVisual && <label className="audio-consent"><input type="checkbox" checked={visualConsent} onChange={event => setVisualConsent(event.target.checked)}/><span>I separately consent to sending the sampled frames for visual analysis.</span></label>}<div className="analysis-steps"><span>Audio analysis runs once</span><span>Visual analysis is optional</span><span>AI-selected clips build the draft</span></div><div className="modal-actions"><span>Only your authorized local video is eligible.</span><button className="primary-button" disabled={!productionConsent || (includeVisual && !visualConsent) || busy} onClick={produceDraft}>{busy ? <><LoaderCircle size={14} className="spin"/> Producing…</> : <><WandSparkles size={14}/> Produce &amp; review</>}</button></div></div></div>}
    {draftUrl && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) { URL.revokeObjectURL(draftUrl); setDraftUrl('') } }}><div className="analyze-consent-modal draft-review-modal"><div className="modal-top"><div className="modal-mark"><CheckCircle2 size={18}/></div><button className="quiet-icon" onClick={() => { URL.revokeObjectURL(draftUrl); setDraftUrl('') }}><X size={17}/></button></div><div className="modal-eyebrow">DRAFT COMPLETE · READY FOR YOUR REVIEW</div><h2>Your first cut is ready</h2><video className="production-review-video" controls autoPlay src={draftUrl}/><div className="analysis-steps"><span>AI selected from authorized footage</span><span>Captions are selectable subtitles</span><span>Rendered locally · no render charge</span></div><div className="modal-actions"><span>Review and keep or discard this draft.</span><a className="primary-button" href={draftUrl} download={draftFilename}>Download MP4</a></div></div></div>}
  </div>
}
