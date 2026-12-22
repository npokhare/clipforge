import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowRight, ArrowUp, AudioLines, Captions, Check, Clock3, Film, Music2, Play, Shield, SlidersHorizontal, Volume2 } from 'lucide-react'
import { clipforgeApi, type ApiClip, type StoryItem } from '../services/api'

type ProjectOption = { id?: string; title: string }
type Props = { projectId?: string; projects: ProjectOption[]; onProjectChange: (id: string) => void; notify: (message: string) => void; onClipLibrary: () => void }
const fmt = (n: number) => `${Math.floor(n / 60).toString().padStart(2, '0')}:${Math.floor(n % 60).toString().padStart(2, '0')}`

export default function EditorTimeline({ projectId, projects, onProjectChange, notify, onClipLibrary }: Props) {
  const [story, setStory] = useState<StoryItem[]>([])
  const [clips, setClips] = useState<ApiClip[]>([])
  const [selected, setSelected] = useState(0)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  const runtime = story.reduce((sum, item) => sum + item.duration_seconds, 0)
  const selectedItem = story[selected]
  const selectedClip = selectedItem?.clip_id ? clips.find(clip => clip.id === selectedItem.clip_id) : undefined
  const sequenceClips = useMemo(() => story.map(item => item.clip_id ? clips.find(clip => clip.id === item.clip_id) : undefined), [story, clips])

  useEffect(() => {
    if (!projectId) { setStory([]); setClips([]); return }
    setStory([]); setClips([])
    setLoading(true)
    Promise.all([clipforgeApi.getStory(projectId), clipforgeApi.listClips(projectId)])
      .then(([result, rows]) => {
        setStory(result.items.map(item => {
          const source = rows.find(clip => clip.id === item.clip_id)
          return item.kind === 'clip' && source ? { ...item, duration_seconds: source.end_seconds - source.start_seconds } : item
        }))
        setClips(rows)
      })
      .catch(() => notify('Timeline could not load · start the ClipForge API'))
      .finally(() => setLoading(false))
  }, [projectId])

  const saveOrder = async (next: StoryItem[]) => {
    setStory(next)
    if (!projectId) return
    try { const result = await clipforgeApi.saveStory(projectId, next.map((item, position) => ({ ...item, position }))); setStory(result.items) }
    catch { notify('Timeline order could not be saved') }
  }
  const move = (index: number, delta: number) => {
    const target = index + delta
    if (target < 0 || target >= story.length) return
    const next = [...story]; [next[index], next[target]] = [next[target], next[index]]
    saveOrder(next.map((item, position) => ({ ...item, position })))
    setSelected(target)
  }
  const trim = async (clip: ApiClip, key: 'start_seconds' | 'end_seconds', value: number) => {
    const start = key === 'start_seconds' ? value : clip.start_seconds
    const end = key === 'end_seconds' ? value : clip.end_seconds
    if (start < 0 || end <= start) { notify('End must be after start'); return }
    setBusy(true)
    try {
      const updated = await clipforgeApi.updateClip(clip.id, { [key]: value })
      setClips(current => current.map(row => row.id === clip.id ? updated : row))
      setStory(current => current.map(item => item.clip_id === clip.id ? { ...item, duration_seconds: updated.end_seconds - updated.start_seconds } : item))
      notify('Source trim saved')
    } catch { notify('Could not update this clip range') }
    finally { setBusy(false) }
  }
  const renderCheck = async () => {
    if (!projectId) return
    try {
      const result = await clipforgeApi.exportPreflight(projectId)
      notify(result.eligible ? 'Rights check passed · FFmpeg rendering is not configured yet' : result.message)
    } catch { notify('Rights preflight unavailable · check the API') }
  }
  const blocks = (lane: 'video' | 'audio' | 'subtitles') => story.map((item, index) => {
    const clip = sequenceClips[index]
    const width = Math.max(10, runtime ? item.duration_seconds / runtime * 100 : 10)
    const content = lane === 'video' ? (clip?.source_title ?? (item.kind === 'commentary' ? 'Narration segment' : item.kind)) : lane === 'audio' ? (clip ? 'Source audio' : 'No audio media') : (clip?.transcript || item.text || 'No subtitle text')
    return <button key={`${lane}-${item.id}`} className={`timeline-block ${lane} ${selected === index ? 'current' : ''}`} style={{ width: `${width}%` }} onClick={() => setSelected(index)} title={content}><span>{content}</span><small>{fmt(item.duration_seconds)}</small>{lane === 'video' && item.transition !== 'cut' && <i className="transition-mark">{item.transition === 'crossfade' ? 'XF' : 'DIP'}</i>}</button>
  })

  return <div className="editor-page page-enter"><div className="library-header"><div><div className="eyebrow"><span className="eyebrow-line"/> MULTITRACK WORKSPACE</div><h1>Video editor</h1><p>Timeline foundation · source trims and sequence order sync with your storyboard.</p></div><div className="story-header-actions"><button className="secondary-button" onClick={onClipLibrary}><Film size={14}/> Clip library</button><button className="primary-button" onClick={renderCheck} disabled={!projectId}><Play size={14} fill="currentColor"/> Render check</button></div></div>
    <div className="editor-project-bar"><label><span>PROJECT</span><select value={projectId ?? ''} onChange={event => onProjectChange(event.target.value)}><option value="">Choose a saved project</option>{projects.filter(project => project.id).map(project => <option key={project.id} value={project.id}>{project.title}</option>)}</select></label><div className="render-status"><span className="status-pulse"/> FFmpeg adapter <b>NOT CONFIGURED</b></div><button className="icon-button" onClick={() => notify('Timeline settings are not configured')}><SlidersHorizontal size={16}/></button></div>
    {!projectId ? <div className="clip-empty editor-empty"><div className="empty-icon"><Film size={21}/></div><h2>Choose a project to open the timeline</h2><p>The editor is built from the rights-cleared storyboard for that project.</p></div> : loading ? <div className="clip-empty compact"><div className="loading-ring"/><p>Loading timeline…</p></div> : <><div className="editor-preview-area"><div className="editor-preview"><div className="preview-toolbar"><span>PROGRAM PREVIEW</span><span>{selectedItem ? `${String(selected + 1).padStart(2, '0')} / ${String(story.length).padStart(2, '0')}` : 'EMPTY SEQUENCE'}</span></div>{selectedClip?.preview_url ? <video controls src={selectedClip.preview_url} poster={selectedClip.thumbnail_url || undefined}/> : <div className="editor-preview-empty"><Play size={20}/><strong>{selectedItem ? 'Preview media unavailable' : 'Add cleared clips in Story Builder'}</strong><span>{selectedItem ? 'Attach a direct authorized preview URL to this clip.' : 'The preview monitor will display source footage here.'}</span></div>}<div className="preview-timecode"><span>{selectedClip ? fmt(selectedClip.start_seconds) : '00:00'}</span><span>{fmt(runtime)} total</span><button onClick={() => notify('Playback requires an attached preview URL')}><Play size={14} fill="currentColor"/></button></div></div><div className="editor-inspector"><div className="inspector-kicker">{selectedClip ? 'CLIP INSPECTOR' : 'SEGMENT INSPECTOR'}</div><h2>{selectedClip?.source_title ?? selectedItem?.text ?? 'No segment selected'}</h2>{selectedClip ? <><div className="inspector-source">{selectedClip.source_creator}</div><div className="inspector-rights"><Shield size={13}/> {selectedClip.rights_status.replace(/_/g, ' ')}</div><div className="trim-control"><label>IN <input type="number" min="0" step="0.1" value={selectedClip.start_seconds} onChange={event => setClips(rows => rows.map(row => row.id === selectedClip.id ? { ...row, start_seconds: Number(event.target.value) } : row))} onBlur={event => trim(selectedClip, 'start_seconds', Number(event.target.value))}/><span>s</span></label><label>OUT <input type="number" min="0.1" step="0.1" value={selectedClip.end_seconds} onChange={event => setClips(rows => rows.map(row => row.id === selectedClip.id ? { ...row, end_seconds: Number(event.target.value) } : row))} onBlur={event => trim(selectedClip, 'end_seconds', Number(event.target.value))}/><span>s</span></label></div><div className="inspector-note">{busy ? 'Saving source trim…' : 'Trim points update the source clip and storyboard runtime.'}</div></> : <div className="inspector-note">Select a video block in the timeline to inspect its source, rights status, and trim points.</div>}</div></div>
    <section className="timeline-panel"><div className="timeline-top"><div><span className="section-kicker">SEQUENCE TIMELINE</span><span className="timeline-scale"><Clock3 size={12}/> {fmt(runtime)} runtime</span></div><div className="timeline-tools"><button onClick={() => notify('Zoom controls are not connected yet')}>−</button><span>FIT</span><button onClick={() => notify('Zoom controls are not connected yet')}>+</button></div></div><div className="timeline-ruler"><span>00:00</span><span>{fmt(runtime / 4)}</span><span>{fmt(runtime / 2)}</span><span>{fmt(runtime * .75)}</span><span>{fmt(runtime)}</span></div><TimelineLane icon={Film} title="V1 · VIDEO" note="Story order" onMove={move} count={story.length}>{blocks('video')}</TimelineLane><TimelineLane icon={Volume2} title="A1 · SOURCE AUDIO" note="Original audio" onMove={move} count={story.length}>{blocks('audio')}</TimelineLane><TimelineLane icon={Music2} title="A2 · MUSIC" note="Licensed music slot" onMove={move} count={0}><div className="timeline-placeholder"><AudioLines size={14}/> Add licensed music when an audio source is connected</div></TimelineLane><TimelineLane icon={Captions} title="S1 · SUBTITLES" note="Transcript text" onMove={move} count={story.length}>{blocks('subtitles')}</TimelineLane><div className="timeline-footnote">Reposition clips in Story Builder. Trimming updates the source range. Transition and subtitle decisions are stored in the storyboard.</div></section></>}
  </div>
}

function TimelineLane({ icon: Icon, title, note, children }: { icon: typeof Film; title: string; note: string; children: React.ReactNode; onMove?: (index: number, delta: number) => void; count?: number }) {
  return <div className="timeline-lane"><div className="lane-label"><Icon size={14}/><strong>{title}</strong><span>{note}</span></div><div className="lane-content">{children || <div className="lane-empty">No segments</div>}</div></div>
}
