import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownUp, Check, ChevronDown, Clock3, ExternalLink, Filter, Plus, Search, Shield, SlidersHorizontal, ThumbsDown, ThumbsUp, Video, X } from 'lucide-react'
import { clipforgeApi, type ApiClip, type RightsStatus } from '../services/api'

type ProjectOption = { id?: string; title: string }
type Props = { projectId?: string; projects: ProjectOption[]; onProjectChange: (id: string) => void; notify: (message: string) => void }
const rights: { value: RightsStatus; label: string; authorized: boolean }[] = [
  { value: 'user_owned', label: 'User-owned', authorized: true }, { value: 'licensed', label: 'Licensed', authorized: true },
  { value: 'permission_granted', label: 'Permission granted', authorized: true }, { value: 'verified_public_domain', label: 'Public domain · verified', authorized: true },
  { value: 'pending_verification', label: 'Pending verification', authorized: false }, { value: 'not_authorized', label: 'Not authorized', authorized: false },
]
const authorized = rights.filter(item => item.authorized).map(item => item.value)
const prettyTime = (seconds: number) => `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`
const seconds = (value: string) => { const [m = '0', s = '0'] = value.split(':'); return Math.max(0, Number(m) * 60 + Number(s)) }

export default function ClipLibrary({ projectId, projects, onProjectChange, notify }: Props) {
  const [clips, setClips] = useState<ApiClip[]>([])
  const [search, setSearch] = useState('')
  const [rightsFilter, setRightsFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [loading, setLoading] = useState(false)
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>([])
  const [bulkBusy, setBulkBusy] = useState(false)
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)
  const [preview, setPreview] = useState<ApiClip | null>(null)
  const activeProjects = projects.filter(project => project.id)

  const reload = () => {
    if (!projectId) { setClips([]); return }
    setLoading(true); setError('')
    clipforgeApi.listClips(projectId, search, categoryFilter, rightsFilter)
      .then(setClips).catch(() => setError('Clip storage is unavailable. Start the ClipForge API to load or save clips.'))
      .finally(() => setLoading(false))
  }
  useEffect(() => { reload() }, [projectId, search, rightsFilter, categoryFilter])
  useEffect(() => { setClips([]) }, [projectId])
  useEffect(() => { setSelectedClipIds([]) }, [projectId, search, rightsFilter, categoryFilter])

  const categories = useMemo(() => [...new Set(clips.map(clip => clip.reaction_category).filter(value => value !== 'Uncategorized'))], [clips])
  const refreshOne = (updated: ApiClip) => setClips(current => current.map(clip => clip.id === updated.id ? updated : clip))
  const updateClip = async (clip: ApiClip, changes: Partial<ApiClip>): Promise<ApiClip | null> => {
    try { const updated = await clipforgeApi.updateClip(clip.id, changes); refreshOne(updated); return updated }
    catch { notify('Could not save clip changes · check the API connection'); return null }
  }
  const eligiblePending = clips.filter(clip => clip.review_status === 'pending' && authorized.includes(clip.rights_status) && Boolean(clip.attribution.trim() || clip.permission_info.trim()))
  const toggleSelected = (clipId: string) => setSelectedClipIds(current => current.includes(clipId) ? current.filter(id => id !== clipId) : [...current, clipId])
  const selectPending = () => setSelectedClipIds(current => current.length === eligiblePending.length ? [] : eligiblePending.map(clip => clip.id))
  const bulkReview = async (reviewStatus: 'accepted' | 'rejected') => {
    if (!projectId || !selectedClipIds.length) return
    const verb = reviewStatus === 'accepted' ? 'accept' : 'reject'
    if (!window.confirm(`${verb[0].toUpperCase()}${verb.slice(1)} ${selectedClipIds.length} selected clips?`)) return
    setBulkBusy(true); setError('')
    try {
      const result = await clipforgeApi.bulkReviewClips(projectId, selectedClipIds, reviewStatus)
      setClips(current => current.map(clip => selectedClipIds.includes(clip.id) ? { ...clip, review_status: reviewStatus } : clip))
      setSelectedClipIds([]); notify(`${result.updated} clips ${reviewStatus}`)
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Bulk review failed.') }
    finally { setBulkBusy(false) }
  }

  return <div className="library-page page-enter">
    <div className="library-header"><div><div className="eyebrow"><span className="eyebrow-line"/> SOURCE REVIEW</div><h1>Clip library</h1><p>Review the moment, confirm its rights, and choose what belongs in your story.</p></div><button className="primary-button" onClick={() => setAdding(true)} disabled={!projectId}><Plus size={16}/> Add a clip</button></div>
    <div className="library-project-bar"><div className="selected-project"><span className="project-select-label">PROJECT</span><label><Video size={15}/><select value={projectId ?? ''} onChange={event => onProjectChange(event.target.value)}><option value="">Choose a saved project</option>{activeProjects.map(project => <option key={project.id} value={project.id}>{project.title}</option>)}</select><ChevronDown size={14}/></label></div><div className="rights-summary"><Shield size={15}/><span><strong>Rights gate active</strong><small>Only authorized footage can enter a story or export</small></span></div></div>
    <div className="clip-toolbar"><label className="clip-search"><Search size={15}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search creators, titles, transcript"/><kbd>⌘ K</kbd></label><div className="filter-control"><Filter size={14}/><select value={rightsFilter} onChange={event => setRightsFilter(event.target.value)}><option value="">All rights statuses</option>{rights.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select><ChevronDown size={13}/></div><div className="filter-control"><SlidersHorizontal size={14}/><select value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}><option value="">All categories</option>{categories.map(item => <option key={item}>{item}</option>)}</select><ChevronDown size={13}/></div><span className="clip-count">{clips.length.toString().padStart(2, '0')} CLIPS</span></div>
    {error && <div className="inline-error">{error}</div>}
    {projectId && eligiblePending.length > 0 && <div className="bulk-review-toolbar"><button className="secondary-button" disabled={bulkBusy} onClick={selectPending}>{selectedClipIds.length === eligiblePending.length ? 'Clear selection' : `Select all ${eligiblePending.length} eligible pending`}</button><span>{selectedClipIds.length} selected · bulk actions require authorized rights</span><div><button className="review-button accept" disabled={!selectedClipIds.length || bulkBusy} onClick={() => bulkReview('accepted')}><ThumbsUp size={13}/>{bulkBusy ? 'Saving…' : 'Accept selected'}</button><button className="review-button reject" disabled={!selectedClipIds.length || bulkBusy} onClick={() => bulkReview('rejected')}><ThumbsDown size={13}/> Reject selected</button></div></div>}
    {!projectId ? <div className="clip-empty"><div className="empty-icon"><Video size={21}/></div><h2>Choose a project to review clips</h2><p>Create and sync a project first. Clips are stored with their source and rights record.</p></div> : loading && !clips.length ? <div className="clip-empty compact"><div className="loading-ring"/><p>Loading saved clips…</p></div> : clips.length === 0 ? <div className="clip-empty"><div className="empty-icon"><Video size={21}/></div><h2>No clips in this project yet</h2><p>Add a source moment and its rights details. Transcript and AI score are optional until those integrations exist.</p><button className="secondary-button" onClick={() => setAdding(true)}><Plus size={14}/> Add first clip</button></div> : <div className="clip-results"><div className="results-caption">{clips.length} SOURCE {clips.length === 1 ? 'MOMENT' : 'MOMENTS'} <span>·</span> Filtered results</div>{clips.map(clip => <ClipCard key={clip.id} clip={clip} selected={selectedClipIds.includes(clip.id)} onToggleSelected={() => toggleSelected(clip.id)} onPreview={() => setPreview(clip)} onUpdate={updateClip} onNotify={notify}/>)}</div>}
    {adding && <AddClipModal projectId={projectId ?? ''} projects={activeProjects} initialProjectId={projectId ?? ''} onClose={() => setAdding(false)} onCreated={clip => { if (clip.project_id === projectId) setClips(current => [clip, ...current]); onProjectChange(clip.project_id); notify('Clip saved with rights status'); setAdding(false) }} />}
    {preview && <PreviewModal clip={preview} onClose={() => setPreview(null)}/>}
  </div>
}

function ClipCard({ clip, selected, onToggleSelected, onPreview, onUpdate, onNotify }: { clip: ApiClip; selected: boolean; onToggleSelected: () => void; onPreview: () => void; onUpdate: (clip: ApiClip, changes: Partial<ApiClip>) => Promise<ApiClip | null>; onNotify: (message: string) => void }) {
  const [start, setStart] = useState(prettyTime(clip.start_seconds))
  const [end, setEnd] = useState(prettyTime(clip.end_seconds))
  const [editingRights, setEditingRights] = useState(false)
  const rightsInfo = rights.find(item => item.value === clip.rights_status)!
  const updateRights = (value: RightsStatus) => onUpdate(clip, { rights_status: value })
  const saveRange = () => {
    const startValue = seconds(start), endValue = seconds(end)
    if (endValue <= startValue) { onNotify('End time must be later than start time'); return }
    onUpdate(clip, { start_seconds: startValue, end_seconds: endValue })
  }
  return <article className="clip-card">
    <button className={`clip-thumb ${clip.thumbnail_url ? 'has-thumbnail' : ''}`} style={clip.thumbnail_url ? { backgroundImage: `linear-gradient(0deg,#080a08aa,transparent 70%),url(${clip.thumbnail_url})` } : undefined} onClick={onPreview} aria-label={`Preview ${clip.source_title}`}><span className="clip-thumb-badge">SOURCE CLIP</span><span className="clip-play"><Video size={16}/></span><span className="clip-thumb-time">{prettyTime(clip.end_seconds - clip.start_seconds)}</span></button>
    <div className="clip-detail"><div className="clip-title-line"><label className="clip-select-one"><input type="checkbox" checked={selected} onChange={onToggleSelected} aria-label={`Select ${clip.source_title}`}/></label><div className="clip-source"><span className="creator-avatar">{clip.source_creator.slice(0, 1).toUpperCase()}</span><span><strong>{clip.source_creator}</strong><small>{clip.source_title}</small></span></div><span className={`review-state review-${clip.review_status}`}>{clip.review_status === 'accepted' ? 'ACCEPTED' : clip.review_status === 'rejected' ? 'REJECTED' : 'NEEDS REVIEW'}</span></div>
      <div className="clip-transcript">{clip.transcript ? `“${clip.transcript}”` : <span className="muted-italic">No transcript added</span>}</div>
      <div className="clip-meta-row"><span className="reaction-tag">{clip.reaction_category}</span><span className="clip-score">AI score <b>{clip.ai_score === null ? 'Not scored' : `${clip.ai_score}/100`}</b></span><span className="clip-timestamp"><Clock3 size={12}/><input aria-label="Clip start time" value={start} onChange={event => setStart(event.target.value)} onBlur={saveRange}/><span>–</span><input aria-label="Clip end time" value={end} onChange={event => setEnd(event.target.value)} onBlur={saveRange}/><button title="Save range" onClick={saveRange}><Check size={11}/></button></span></div>
      <div className={`rights-record ${rightsInfo.authorized ? 'rights-authorized' : rightsInfo.value === 'not_authorized' ? 'rights-blocked' : 'rights-pending'}`}><Shield size={14}/><div><strong>{rightsInfo.label}</strong><small>{clip.attribution || clip.permission_info || 'No attribution or permission evidence recorded'}</small></div><button className="edit-rights-button" onClick={() => setEditingRights(true)}>Edit record</button></div>
      {clip.permission_info && <div className="permission-note">Permission record: {clip.permission_info}</div>}
      <div className="clip-card-actions">{clip.source_url && <a className="source-link" href={clip.source_url} target="_blank" rel="noreferrer"><ExternalLink size={13}/> Open source</a>}<span className="rights-warning">{!rightsInfo.authorized && 'Blocked from storyboard and export'}</span><div className="review-actions"><button className={`review-button accept ${clip.review_status === 'accepted' ? 'chosen' : ''}`} onClick={() => onUpdate(clip, { review_status: 'accepted' })}><ThumbsUp size={13}/> Accept</button><button className={`review-button reject ${clip.review_status === 'rejected' ? 'chosen' : ''}`} onClick={() => onUpdate(clip, { review_status: 'rejected' })}><ThumbsDown size={13}/> Reject</button></div></div>
    </div>
    {editingRights && <RightsModal clip={clip} onClose={() => setEditingRights(false)} onSave={async changes => { const updated = await onUpdate(clip, changes); if (updated) setEditingRights(false); return Boolean(updated) }} />}
  </article>
}

function RightsModal({ clip, onClose, onSave }: { clip: ApiClip; onClose: () => void; onSave: (changes: Partial<ApiClip>) => Promise<boolean> }) {
  const [status, setStatus] = useState(clip.rights_status)
  const [attribution, setAttribution] = useState(clip.attribution)
  const [permissionInfo, setPermissionInfo] = useState(clip.permission_info)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError('')
    const saved = await onSave({ rights_status: status, attribution, permission_info: permissionInfo })
    if (!saved) setError(status === 'pending_verification' || status === 'not_authorized' ? 'The rights record could not be saved.' : 'Add attribution or permission evidence before marking footage authorized.')
    setBusy(false)
  }
  return <div className="modal-backdrop rights-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}><form className="rights-edit-modal" onSubmit={submit}><div className="modal-top"><div className="modal-mark"><Shield size={17}/></div><button type="button" className="quiet-icon" onClick={onClose}><X size={18}/></button></div><div className="modal-eyebrow">SOURCE RIGHTS</div><h2>Rights record</h2><p className="modal-intro">Record the source credit and the basis for reuse. Public access alone is not permission.</p><div className="rights-source-title">{clip.source_title}<small>{clip.source_creator}</small></div><label className="field-label">Rights status<select value={status} onChange={event => setStatus(event.target.value as RightsStatus)}>{rights.map(item => <option value={item.value} key={item.value}>{item.label}</option>)}</select></label><label className="field-label">Source attribution<input value={attribution} onChange={event => setAttribution(event.target.value)} placeholder="Creator credit or license attribution"/></label><label className="field-label">Permission / verification evidence<textarea rows={3} value={permissionInfo} onChange={event => setPermissionInfo(event.target.value)} placeholder="License terms, permission reference, or public-domain verification notes"/></label><div className="rights-modal-foot"><span>Evidence is required for authorized status.</span><button className="primary-button" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save rights record'} <Check size={14}/></button></div>{error && <div className="inline-error">{error}</div>}</form></div>
}

function AddClipModal({ projectId, projects, initialProjectId, onClose, onCreated }: { projectId: string; projects: ProjectOption[]; initialProjectId: string; onClose: () => void; onCreated: (clip: ApiClip) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [form, setForm] = useState({ project_id: projectId || initialProjectId, source_creator: '', source_title: '', source_url: '', preview_url: '', thumbnail_url: '', start: '00:00', end: '00:20', transcript: '', reaction_category: 'Uncategorized', rights_status: 'pending_verification' as RightsStatus, attribution: '', permission_info: '' })
  const update = (key: string, value: string) => setForm(current => ({ ...current, [key]: value }))
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError('')
    if (seconds(form.end) <= seconds(form.start)) { setError('End timestamp must be later than start timestamp.'); return }
    setBusy(true)
    try {
      const clip = await clipforgeApi.createClip({ ...form, start_seconds: seconds(form.start), end_seconds: seconds(form.end), ai_score: null })
      onCreated(clip)
    } catch { setError('Clip could not be saved. Confirm the backend is running and try again.') }
    finally { setBusy(false) }
  }
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}><form className="create-modal clip-modal" onSubmit={submit}><div className="modal-top"><div className="modal-mark"><Video size={18}/></div><button type="button" className="quiet-icon" onClick={onClose}><X size={18}/></button></div><div className="modal-eyebrow">SOURCE RECORD</div><h2>Add a clip moment</h2><p className="modal-intro">Record the source and rights evidence. AI transcript and score are not generated in this milestone.</p>
    <label className="field-label">Project<select value={form.project_id} onChange={event => update('project_id', event.target.value)} required>{projects.map(project => <option key={project.id} value={project.id}>{project.title}</option>)}</select></label>
    <div className="form-pair"><label className="field-label">Creator / channel<input value={form.source_creator} onChange={event => update('source_creator', event.target.value)} required placeholder="Creator name"/></label><label className="field-label">Moment category<select value={form.reaction_category} onChange={event => update('reaction_category', event.target.value)}>{['Uncategorized','Funny','Emotional','Surprising','Controversial','Scenic','Candid','Atmospheric','Mixed'].map(item => <option key={item}>{item}</option>)}</select></label></div>
    <label className="field-label">Original video title<input value={form.source_title} onChange={event => update('source_title', event.target.value)} required placeholder="Title as published at source"/></label>
    <label className="field-label">Source URL<input value={form.source_url} onChange={event => update('source_url', event.target.value)} placeholder="https://…"/></label>
    <div className="form-pair"><label className="field-label">Start (MM:SS)<input value={form.start} onChange={event => update('start', event.target.value)}/></label><label className="field-label">End (MM:SS)<input value={form.end} onChange={event => update('end', event.target.value)}/></label></div>
    <label className="field-label">Preview video URL <input value={form.preview_url} onChange={event => update('preview_url', event.target.value)} placeholder="Optional direct video URL for in-app preview"/></label>
    <label className="field-label">Transcript<textarea rows={2} value={form.transcript} onChange={event => update('transcript', event.target.value)} placeholder="Optional transcript text"/></label>
    <div className="rights-form-panel"><div className="rights-form-heading"><Shield size={15}/><span>Rights and attribution</span></div><label className="field-label">Rights status<select value={form.rights_status} onChange={event => update('rights_status', event.target.value)}>{rights.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label><label className="field-label">Attribution<input value={form.attribution} onChange={event => update('attribution', event.target.value)} placeholder="Credit line / license details"/></label><label className="field-label">Permission evidence<textarea rows={2} value={form.permission_info} onChange={event => update('permission_info', event.target.value)} placeholder="Record license URL, consent reference, or verification notes"/></label><p>Pending verification and not authorized footage are blocked from stories and exports.</p></div>
    {error && <div className="inline-error">{error}</div>}<div className="modal-actions"><span><Shield size={14}/> Rights checked before story assembly</span><button type="submit" disabled={busy} className="primary-button">{busy ? 'Saving…' : 'Save source clip'} <Check size={14}/></button></div>
  </form></div>
}

function PreviewModal({ clip, onClose }: { clip: ApiClip; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const seekToStart = () => { if (videoRef.current) videoRef.current.currentTime = clip.start_seconds }
  const stopAtEnd = () => { if (videoRef.current && videoRef.current.currentTime >= clip.end_seconds) videoRef.current.pause() }
  return <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}><div className="preview-modal"><div className="preview-modal-head"><div><span>CLIP PREVIEW</span><strong>{clip.source_title}</strong></div><button className="quiet-icon" onClick={onClose}><X size={18}/></button></div>{clip.preview_url ? <video ref={videoRef} controls autoPlay src={clip.preview_url} poster={clip.thumbnail_url || undefined} onLoadedMetadata={seekToStart} onTimeUpdate={stopAtEnd}/> : <div className="preview-unavailable"><Video size={26}/><strong>Preview media is not attached</strong><p>Add a direct, authorized preview URL to this source record. The original source link remains available from the clip card.</p></div>}<div className="preview-modal-foot"><span>{clip.source_creator}</span><span>{prettyTime(clip.start_seconds)} – {prettyTime(clip.end_seconds)}</span><span className="rights-mini"><Shield size={12}/> {rights.find(item => item.value === clip.rights_status)?.label}</span></div></div></div>
}
