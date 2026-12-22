import { useState } from 'react'
import { AlertTriangle, ArrowRight, Check, Film, Shield } from 'lucide-react'
import { clipforgeApi } from '../services/api'

type Props = { projectId?: string; projects: { id?: string; title: string }[]; onProjectChange: (id: string) => void; notify: (message: string) => void }

export default function ExportGate({ projectId, projects, onProjectChange, notify }: Props) {
  const [checking, setChecking] = useState(false)
  const [result, setResult] = useState<Awaited<ReturnType<typeof clipforgeApi.exportPreflight>> | null>(null)
  const [rendering, setRendering] = useState(false)
  const [renderError, setRenderError] = useState('')
  const [building, setBuilding] = useState(false)
  const [draftSummary, setDraftSummary] = useState('')
  const runCheck = async () => {
    if (!projectId) return
    setChecking(true); setResult(null)
    try { setResult(await clipforgeApi.exportPreflight(projectId)) }
    catch { notify('Rights preflight unavailable · start the API and try again') }
    finally { setChecking(false) }
  }
  const render = async () => {
    if (!projectId) return
    setRendering(true); setRenderError('')
    try {
      const blob = await clipforgeApi.renderProject(projectId)
      const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = `${projectId}-clipforge-draft.mp4`; link.click(); URL.revokeObjectURL(url)
      notify('Draft video rendered and downloaded')
    } catch (cause) { setRenderError(cause instanceof Error ? cause.message : 'Render failed.') }
    finally { setRendering(false) }
  }
  const buildDraft = async () => {
    if (!projectId) return
    setBuilding(true); setRenderError(''); setDraftSummary('')
    try {
      const story = await clipforgeApi.autoBuildStory(projectId)
      setDraftSummary(`${story.message} ${story.selected_clip_count} clips · ${Math.round(story.estimated_duration_seconds)} sec.`)
      setResult(await clipforgeApi.exportPreflight(projectId))
    } catch (cause) { setRenderError(cause instanceof Error ? cause.message : 'Could not build the draft sequence.') }
    finally { setBuilding(false) }
  }
  return <div className="export-page page-enter"><div className="eyebrow"><span className="eyebrow-line"/> FINAL DELIVERY</div><h1>Export studio</h1><p className="export-intro">Let ClipForge assemble your accepted clips, check rights, and render a reviewable draft.</p><section className="export-panel"><div className="export-panel-head"><div className="export-icon"><Shield size={19}/></div><div><span>AI EDITING</span><h2>Build your draft</h2><p>Uses your reviewed clips and their existing AI scores. No additional AI request is made for the edit.</p></div></div><label className="export-project-select"><span>PROJECT</span><select value={projectId ?? ''} onChange={event => { onProjectChange(event.target.value); setResult(null); setRenderError(''); setDraftSummary('') }}><option value="">Choose a saved project</option>{projects.filter(project => project.id).map(project => <option key={project.id} value={project.id}>{project.title}</option>)}</select></label><button className="primary-button" disabled={!projectId || building || rendering} onClick={buildDraft}><Film size={14}/>{building ? 'Building sequence…' : 'AI build draft sequence'} <ArrowRight size={14}/></button>{draftSummary && <div className="preflight-result passed"><Check size={17}/><div><strong>Draft sequence ready to review</strong><span>{draftSummary}</span></div></div>}{result && <div className={`preflight-result ${result.eligible ? 'passed' : 'blocked'}`}>{result.eligible ? <Check size={17}/> : <AlertTriangle size={17}/>}<div><strong>{result.message}</strong><span>{result.clips_checked} story clips checked. {result.eligible ? 'Only accepted, documented footage passes.' : 'Remove blocked sources or update their rights evidence.'}</span></div></div>}{renderError && <div className="media-inline-error">{renderError}</div>}{result?.eligible && result.clips_checked > 0 && <button className="primary-button" disabled={rendering} onClick={render}><Film size={14}/>{rendering ? 'Rendering MP4…' : 'Render draft MP4'} <ArrowRight size={14}/></button>}</section><section className="export-status-panel"><div><Film size={16}/><strong>Draft rendering</strong></div><span className="not-configured">LOCAL · FFMPEG</span><p>Exports authorized clips in sequence order as a 1080p landscape MP4, with normalized source audio and selectable transcript subtitles. ClipForge caps this automatic draft at 12 clips and targets up to 3 minutes. Review the sequence in Story Builder before rendering.</p></section></div>
}
