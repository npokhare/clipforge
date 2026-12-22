import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, Clapperboard, Clock3, Film, MessageSquareText, Play, Plus, Shield, Sparkles, Trash2, X } from 'lucide-react'
import { clipforgeApi, type ApiClip, type ApiProject, type CreativeStrategy, type StoryItem } from '../services/api'

type ProjectOption = { id?: string; title: string }
type Props = { projectId?: string; projects: ProjectOption[]; onProjectChange: (id: string) => void; notify: (message: string) => void }
const authorized = ['user_owned', 'licensed', 'permission_granted', 'verified_public_domain']
const uuid = () => crypto.randomUUID()
const timeLabel = (seconds: number) => `${Math.floor(seconds / 60)}:${Math.round(seconds % 60).toString().padStart(2, '0')}`

export default function StoryBuilder({ projectId, projects, onProjectChange, notify }: Props) {
  const [items, setItems] = useState<StoryItem[]>([])
  const [clips, setClips] = useState<ApiClip[]>([])
  const [projectBrief, setProjectBrief] = useState<ApiProject | null>(null)
  const [selectedClip, setSelectedClip] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [previewIndex, setPreviewIndex] = useState<number | null>(null)
  const eligibleClips = useMemo(() => clips.filter(clip => clip.review_status === 'accepted' && authorized.includes(clip.rights_status)), [clips])
  const estimated = items.reduce((total, item) => total + item.duration_seconds, 0)

  useEffect(() => {
    if (!projectId) { setItems([]); setClips([]); setProjectBrief(null); return }
    setItems([]); setClips([]); setProjectBrief(null)
    setLoading(true); setError('')
    Promise.all([clipforgeApi.getStory(projectId), clipforgeApi.listClips(projectId), clipforgeApi.getProject(projectId)])
      .then(([story, sourceClips, project]) => {
        setItems(story.items.map(item => {
          const source = sourceClips.find(clip => clip.id === item.clip_id)
          return item.kind === 'clip' && source ? { ...item, duration_seconds: source.end_seconds - source.start_seconds } : item
        }))
        setClips(sourceClips)
        setProjectBrief(project)
      })
      .catch(() => setError('Storyboard storage is unavailable. Start the ClipForge API to load or save this project.'))
      .finally(() => setLoading(false))
  }, [projectId])

  const save = async () => {
    if (!projectId) return
    setSaving(true); setError('')
    try {
      const result = await clipforgeApi.saveStory(projectId, items.map((item, position) => ({ ...item, position })))
      setItems(result.items); notify('Storyboard saved · rights verified')
    } catch (reason) {
      const message = reason instanceof Error && reason.message.includes('403') ? 'Rights gate blocked this storyboard. Remove footage pending verification.' : 'Could not save storyboard. Check the API connection.'
      setError(message)
    } finally { setSaving(false) }
  }

  const addClip = () => {
    const clip = eligibleClips.find(item => item.id === selectedClip)
    if (!clip) return
    setItems(current => [...current, { id: uuid(), kind: 'clip', clip_id: clip.id, text: '', duration_seconds: Math.max(1, clip.end_seconds - clip.start_seconds), position: current.length, transition: 'cut' }])
    setSelectedClip('')
  }
  const addSegment = (kind: StoryItem['kind']) => {
    const defaults = { opening: 'Opening hook', commentary: '', ending: 'Closing thought' }
    setItems(current => [...current, { id: uuid(), kind, clip_id: null, text: defaults[kind as keyof typeof defaults] ?? '', duration_seconds: kind === 'commentary' ? 8 : 6, position: current.length, transition: 'cut' }])
  }
  const changeItem = (id: string, changes: Partial<StoryItem>) => setItems(current => current.map(item => item.id === id ? { ...item, ...changes } : item))
  const move = (index: number, delta: number) => setItems(current => {
    const target = index + delta
    if (target < 0 || target >= current.length) return current
    const copy = [...current]; [copy[index], copy[target]] = [copy[target], copy[index]]
    return copy.map((item, position) => ({ ...item, position }))
  })
  const remove = (id: string) => setItems(current => current.filter(item => item.id !== id).map((item, position) => ({ ...item, position })))
  const checkRights = async () => {
    if (!projectId) return
    try { const result = await clipforgeApi.exportPreflight(projectId); notify(result.message) }
    catch { notify('Could not check export rights · backend unavailable') }
  }

  return <div className="story-page page-enter">
    <div className="library-header"><div><div className="eyebrow"><span className="eyebrow-line"/> STORY SEQUENCE</div><h1>Story builder</h1><p>Arrange cleared moments into a sequence. Clips must be accepted and rights-authorized.</p></div><div className="story-header-actions"><button className="secondary-button" onClick={checkRights} disabled={!projectId}><Shield size={14}/> Check rights</button><button className="primary-button" onClick={save} disabled={!projectId || saving}><Check size={15}/>{saving ? 'Saving…' : 'Save storyboard'}</button></div></div>
    <div className="story-project-bar"><label><span>PROJECT</span><select value={projectId ?? ''} onChange={event => onProjectChange(event.target.value)}><option value="">Choose a saved project</option>{projects.filter(project => project.id).map(project => <option key={project.id} value={project.id}>{project.title}</option>)}</select></label><div className="story-duration"><Clock3 size={15}/><span>ESTIMATED RUNTIME</span><strong>{timeLabel(estimated)}</strong></div><button className="story-preview-button" disabled={!items.length} onClick={() => setPreviewIndex(0)}><Play size={14} fill="currentColor"/> Preview sequence</button></div>
    {error && <div className="inline-error">{error}</div>}
    {projectBrief && <StoryBrief project={projectBrief}/>}
    {!projectId ? <div className="clip-empty"><div className="empty-icon"><Clapperboard size={21}/></div><h2>Select a saved project</h2><p>Your storyboard is stored per project.</p></div> : loading ? <div className="clip-empty compact"><div className="loading-ring"/><p>Loading storyboard…</p></div> : <div className="story-layout"><section className="story-sequence"><div className="story-sequence-head"><div><span className="section-kicker">YOUR CUT</span><h2>Sequence <span>{items.length.toString().padStart(2, '0')} segments</span></h2></div><span className="sequence-duration">{timeLabel(estimated)} total</span></div>
      {items.length === 0 ? <div className="story-empty"><div className="empty-icon"><Film size={20}/></div><strong>Your story starts with a moment</strong><span>Choose a cleared clip or add an opening beat.</span></div> : <div className="story-items">{items.map((item, index) => <StoryCard key={item.id} item={item} index={index} total={items.length} clip={clips.find(clip => clip.id === item.clip_id)} onMove={move} onChange={changeItem} onRemove={remove}/>)}</div>}
      <div className="story-add-row"><select value={selectedClip} onChange={event => setSelectedClip(event.target.value)}><option value="">Select cleared clip…</option>{eligibleClips.map(clip => <option key={clip.id} value={clip.id}>{clip.source_creator} · {clip.source_title}</option>)}</select><button className="secondary-button" onClick={addClip} disabled={!selectedClip}><Plus size={14}/> Add clip</button><span className="add-divider"/><button className="add-segment-button" onClick={() => addSegment('opening')}><Plus size={13}/> Opening</button><button className="add-segment-button" onClick={() => addSegment('commentary')}><Plus size={13}/> Commentary</button><button className="add-segment-button" onClick={() => addSegment('ending')}><Plus size={13}/> Ending</button></div>
    </section><aside className="story-side-panel"><div className="side-panel-heading"><Sparkles size={15}/><span>STORY NOTES</span></div><h3>A clean arc, one moment at a time.</h3><p>Start with an opening, build through contrasting reactions, then close with a final beat.</p><div className="story-arc"><span><i className="arc-open"/> Opening</span><ArrowRight size={13}/><span><i className="arc-middle"/> Moments</span><ArrowRight size={13}/><span><i className="arc-end"/> Ending</span></div><div className="side-rights-note"><Shield size={14}/><span>Rights gate enforced on save. A clip must be accepted and have a verified rights status before it can be added.</span></div><div className="eligible-summary"><span>AVAILABLE CLEARED CLIPS</span><strong>{eligibleClips.length.toString().padStart(2, '0')}</strong></div></aside></div>}
    {previewIndex !== null && <SequencePreview items={items} clips={clips} index={previewIndex} setIndex={setPreviewIndex} onClose={() => setPreviewIndex(null)}/>}
  </div>
}

function StoryBrief({ project }: { project: ApiProject }) {
  const strategy = project.strategy as Partial<CreativeStrategy>
  const beats = Array.isArray(strategy.story_structure) ? strategy.story_structure : []
  return <section className="story-brief-card">
    <div className="story-brief-icon"><Sparkles size={16}/></div>
    <div className="story-brief-content"><div className="story-brief-heading"><span>VIDEO BRIEF · KEEP THIS STORY IN VIEW</span>{strategy.platform && <small>{strategy.platform} · {strategy.aspect_ratio ?? 'AI format'}</small>}</div>
      <h2>{project.topic}</h2><p>{project.description || 'Use the saved project brief to guide the sequence.'}</p>
      {project.creative_instructions && <p className="story-brief-direction"><b>Creative direction</b> {project.creative_instructions}</p>}
      {strategy.opening_hook && <p className="story-brief-hook"><b>Opening hook</b> {strategy.opening_hook}</p>}
      {beats.length > 0 && <div className="story-brief-beats">{beats.map((beat, index) => <span key={`${index}-${beat.beat}`}><i>{String(index + 1).padStart(2, '0')}</i><b>{beat.beat}</b><small>{beat.purpose}</small></span>)}</div>}
    </div>
  </section>
}

function StoryCard({ item, index, total, clip, onMove, onChange, onRemove }: { item: StoryItem; index: number; total: number; clip?: ApiClip; onMove: (index: number, delta: number) => void; onChange: (id: string, changes: Partial<StoryItem>) => void; onRemove: (id: string) => void }) {
  const icons = { clip: Film, commentary: MessageSquareText, opening: Sparkles, ending: ArrowRight }
  const labels = { clip: 'SOURCE CLIP', commentary: 'COMMENTARY', opening: 'OPENING', ending: 'ENDING' }
  const Icon = icons[item.kind]
  return <article className={`story-item story-${item.kind}`}><div className="story-index">{(index + 1).toString().padStart(2, '0')}</div><div className="story-item-icon"><Icon size={16}/></div><div className="story-item-main"><div className="story-item-title"><span>{labels[item.kind]}</span>{item.kind === 'clip' ? <strong>{clip ? clip.source_title : 'Source clip unavailable'}</strong> : <strong>{item.kind === 'commentary' ? 'Narration beat' : item.text || labels[item.kind]}</strong>}</div>{item.kind === 'clip' && clip ? <div className="story-clip-source"><span>{clip.source_creator}</span><span>·</span><span>{timeLabel(clip.start_seconds)} – {timeLabel(clip.end_seconds)}</span><span className="story-cleared"><Shield size={11}/> RIGHTS CLEARED</span></div> : <textarea value={item.text} onChange={event => onChange(item.id, { text: event.target.value })} placeholder="Write original narration or describe this segment…" rows={2}/>}</div><div className="story-item-runtime"><Clock3 size={12}/>{item.kind === 'clip' ? timeLabel(item.duration_seconds) : <><input aria-label="Segment duration in seconds" type="number" min="1" max="3600" value={item.duration_seconds} onChange={event => onChange(item.id, { duration_seconds: Number(event.target.value) })}/><span>s</span></>}</div><label className="story-transition"><span>TRANSITION</span><select aria-label="Transition" value={item.transition} onChange={event => onChange(item.id, { transition: event.target.value as StoryItem['transition'] })}><option value="cut">Cut</option><option value="crossfade">Crossfade</option><option value="dip_black">Dip to black</option></select></label><div className="story-order-actions"><button title="Move earlier" disabled={index === 0} onClick={() => onMove(index, -1)}><ArrowUp size={14}/></button><button title="Move later" disabled={index === total - 1} onClick={() => onMove(index, 1)}><ArrowDown size={14}/></button><button title="Remove segment" onClick={() => onRemove(item.id)}><Trash2 size={14}/></button></div></article>
}

function SequencePreview({ items, clips, index, setIndex, onClose }: { items: StoryItem[]; clips: ApiClip[]; index: number; setIndex: (index: number | null) => void; onClose: () => void }) {
  const item = items[index]
  const clip = item.clip_id ? clips.find(entry => entry.id === item.clip_id) : undefined
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}><div className="preview-modal sequence-preview"><div className="preview-modal-head"><div><span>STORYBOARD PREVIEW · {String(index + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')}</span><strong>{clip?.source_title ?? item.text ?? item.kind}</strong></div><button className="quiet-icon" onClick={onClose}><X size={18}/></button></div>{clip?.preview_url ? <video controls autoPlay src={clip.preview_url} poster={clip.thumbnail_url || undefined}/> : <div className="preview-unavailable"><Sparkles size={25}/><strong>{item.kind === 'clip' ? 'No preview media attached' : `${item.kind[0].toUpperCase()}${item.kind.slice(1)} segment`}</strong><p>{clip ? `Authorized source · ${clip.source_creator}` : item.text || 'Add original copy for this story beat.'}</p></div>}<div className="preview-modal-foot"><button className="secondary-button" disabled={index === 0} onClick={() => setIndex(index - 1)}><ArrowLeft size={13}/> Previous</button><span>{timeLabel(items.slice(0, index).reduce((sum, entry) => sum + entry.duration_seconds, 0))} / {timeLabel(items.reduce((sum, entry) => sum + entry.duration_seconds, 0))}</span><button className="secondary-button" disabled={index >= items.length - 1} onClick={() => setIndex(index + 1)}>Next <ArrowRight size={13}/></button></div></div></div>
}
