import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity, ArrowDownRight, ArrowRight, AudioLines, Bell, Check, ChevronDown,
  ChevronRight, CircleHelp, Clapperboard, Command, Download, Film,
  ExternalLink, FolderOpen, Gauge, HardDrive, Layers3, LayoutDashboard, ListVideo,
  MoreHorizontal, Play, Plus, Search, Settings2, Shield, Sparkles, WandSparkles,
  X, Youtube, type LucideIcon
} from 'lucide-react'
import { clipforgeApi, toProjectPayload, type ApiProject, type CreativeStrategy, type YouTubeVideo } from './services/api'
import ClipLibrary from './components/ClipLibrary'
import VideoLibrary from './components/VideoLibrary'
import StoryBuilder from './components/StoryBuilder'
import EditorTimeline from './components/EditorTimeline'
import ExportGate from './components/ExportGate'
import AIVideoStudio from './components/AIVideoStudio'

type Project = { id?: string; title: string; stage: string; progress: number; clips: number; updated: string; image: string; tone: string }
type Page = 'Dashboard' | 'Research' | 'AI Video' | 'Video Library' | 'Clip Library' | 'Story Builder' | 'Video Editor' | 'Export' | 'Settings'

const initialProjects: Project[] = []

const navMain: { name: Page | 'New Project'; icon: LucideIcon }[] = [
  { name: 'Dashboard', icon: LayoutDashboard }, { name: 'New Project', icon: Plus }, { name: 'Research', icon: Search },
]
const navStudio: { name: Page; icon: LucideIcon }[] = [
  { name: 'AI Video', icon: WandSparkles }, { name: 'Video Library', icon: ListVideo }, { name: 'Clip Library', icon: Clapperboard },
  { name: 'Story Builder', icon: Layers3 }, { name: 'Video Editor', icon: Film }, { name: 'Export', icon: Download },
]

function App() {
  const [active, setActive] = useState<Page>('Dashboard')
  const [projects, setProjects] = useState(initialProjects)
  const [activeProjectId, setActiveProjectId] = useState<string | undefined>()
  const [apiStatus, setApiStatus] = useState<'checking' | 'connected' | 'offline'>('checking')
  const [showCreate, setShowCreate] = useState(false)
  const [searchText, setSearchText] = useState('')
  const [toast, setToast] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)
  const [form, setForm] = useState({ topic: '', description: '', creativeInstructions: '', audience: '', format: '', duration: '', style: '', sources: [] as string[] })
  useEffect(() => {
    clipforgeApi.listProjects().then(rows => {
      setApiStatus('connected')
      if (rows.length) {
        setProjects(current => [...rows.map(projectFromApi), ...current.filter(item => !rows.some(remote => remote.topic === item.title))])
        setActiveProjectId(current => current ?? rows[0].id)
      }
    }).catch(() => setApiStatus('offline'))
  }, [])
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return
      if (event.key.toLowerCase() === 'n') { event.preventDefault(); setShowCreate(true) }
      if (event.key.toLowerCase() === 'k') { event.preventDefault(); setActive('Dashboard'); window.setTimeout(() => searchInputRef.current?.focus(), 0) }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])
  const filtered = useMemo(() => projects.filter(p => p.title.toLowerCase().includes(searchText.toLowerCase())), [projects, searchText])
  const notify = (message: string) => { setToast(message); window.setTimeout(() => setToast(''), 2600) }
  const selectPage = (page: string) => {
    if (page === 'New Project') { setShowCreate(true); return }
    setActive(page as Page)
  }
  const createProject = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!form.topic.trim()) return
    try {
      const created = await clipforgeApi.createProject(toProjectPayload(form))
      const project = projectFromApi(created)
      setProjects(current => [project, ...current.filter(item => item.id !== project.id)])
      setActiveProjectId(created.id)
      setApiStatus('connected')
      setShowCreate(false)
      setActive('Research')
      setForm({ topic: '', description: '', creativeInstructions: '', audience: '', format: '', duration: '', style: '', sources: [] })
      notify('Brief saved · AI strategy integration is not configured')
    } catch {
      setApiStatus('offline')
      notify('Project was not saved · local API unavailable')
    }
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Clapperboard size={19} strokeWidth={2.2} /></div><span>clipforge<span className="brand-ai"> AI</span></span><span className="brand-beta">BETA</span></div>
      <button className="workspace-switch"><div className="workspace-avatar">N</div><div className="workspace-copy"><strong>Northstar Studio</strong><small>Creator workspace</small></div><ChevronDown size={15} /></button>
      <div className="nav-caption">WORKSPACE</div>
      <nav className="nav-list">{navMain.map(item => <NavItem key={item.name} item={item} active={active === item.name} onClick={() => selectPage(item.name)} />)}</nav>
      <div className="nav-caption studio-caption">PRODUCTION</div>
      <nav className="nav-list">{navStudio.map(item => <NavItem key={item.name} item={item} active={active === item.name} onClick={() => selectPage(item.name)} />)}</nav>
      <div className="sidebar-project-head"><span>RECENT PROJECTS</span><button onClick={() => setShowCreate(true)} aria-label="Create project"><Plus size={14}/></button></div>
      <div className="sidebar-projects">{projects.slice(0, 3).map((p, i) => <button key={p.title} className="mini-project" onClick={() => { setActive('Dashboard'); notify(`Opened ${p.title}`) }}><span className={`mini-dot dot-${i}`} /><span>{p.title}</span></button>)}</div>
      <div className="sidebar-bottom"><div className="storage-label"><span>Storage</span><span>6.8 / 20 GB</span></div><div className="storage-track"><i /></div><div className="storage-upgrade"><span>13.2 GB available</span><button onClick={() => notify('Plan options are coming soon')}>Upgrade <ArrowRight size={12}/></button></div>
        <button className="nav-item settings-item" onClick={() => selectPage('Settings')}><Settings2 size={17}/><span>Settings</span></button>
        <button className="profile-button"><div className="profile-avatar">AL</div><div className="profile-copy"><strong>Alex Morgan</strong><small>Pro plan</small></div><MoreHorizontal size={17}/></button>
      </div>
    </aside>

    <main className="main-panel">
      <header className="topbar"><div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14}/><strong>{active}</strong></div><div className="topbar-actions"><div className={`system-status api-${apiStatus}`}><span className="status-pulse"/>{apiStatus === 'connected' ? 'Local API connected' : apiStatus === 'offline' ? 'API offline' : 'Checking API'}</div><span className="top-divider"/><button className="icon-button" onClick={() => notify('Notifications are not configured')} aria-label="Notifications"><Bell size={17}/></button><button className="icon-button" onClick={() => notify('Help center is coming soon')} aria-label="Help"><CircleHelp size={17}/></button><div className="top-avatar">AL</div></div></header>
      {active === 'Dashboard' ? <Dashboard projects={filtered} searchText={searchText} setSearchText={setSearchText} searchInputRef={searchInputRef} onCreate={() => setShowCreate(true)} onNavigate={selectPage} onProjectSelect={project => { setActiveProjectId(project.id); setActive('Research') }} notify={notify} apiStatus={apiStatus} /> : active === 'Research' ? <ResearchWorkspace projectId={activeProjectId} projects={projects} onCreate={() => setShowCreate(true)} /> : active === 'AI Video' ? <AIVideoStudio projectId={activeProjectId} projects={projects} onProjectChange={setActiveProjectId} notify={notify} /> : active === 'Video Library' ? <VideoLibrary projectId={activeProjectId} projects={projects} onProjectChange={setActiveProjectId} onReviewClips={() => setActive('Clip Library')} notify={notify} /> : active === 'Clip Library' ? <ClipLibrary projectId={activeProjectId} projects={projects} onProjectChange={setActiveProjectId} notify={notify} /> : active === 'Story Builder' ? <StoryBuilder projectId={activeProjectId} projects={projects} onProjectChange={setActiveProjectId} notify={notify} /> : active === 'Video Editor' ? <EditorTimeline projectId={activeProjectId} projects={projects} onProjectChange={setActiveProjectId} notify={notify} onClipLibrary={() => setActive('Clip Library')} /> : active === 'Export' ? <ExportGate projectId={activeProjectId} projects={projects} onProjectChange={setActiveProjectId} notify={notify} /> : <WorkspacePage page={active} onCreate={() => setShowCreate(true)} notify={notify} />}
    </main>

    {showCreate && <CreateModal form={form} setForm={setForm} onClose={() => setShowCreate(false)} onSubmit={createProject} />}
    {toast && <div className="toast"><span className="toast-check"><Check size={14}/></span>{toast}</div>}
  </div>
}

function projectFromApi(project: ApiProject): Project {
  const date = new Date(project.updated_at)
  const elapsed = Math.max(0, Date.now() - date.getTime())
  const updated = elapsed < 60_000 ? 'Just now' : elapsed < 3_600_000 ? `${Math.floor(elapsed / 60_000)} min ago` : elapsed < 86_400_000 ? `${Math.floor(elapsed / 3_600_000)} hour ago` : date.toLocaleDateString()
  const complete = ['completed', 'ready_to_export'].includes(project.status)
  return { id: project.id, title: project.topic, stage: project.status.replace(/_/g, ' '), progress: complete ? 100 : 0, clips: 0, updated, image: 'photo-1492619375914-88005aa9e8fb', tone: 'studio' }
}

function NavItem({ item, active, onClick }: { item: { name: string; icon: LucideIcon }; active: boolean; onClick: () => void }) {
  const Icon = item.icon
  return <button className={`nav-item ${active ? 'active' : ''} ${item.name === 'New Project' ? 'nav-new' : ''}`} onClick={onClick}><Icon size={17} strokeWidth={active ? 2.2 : 1.8}/><span>{item.name}</span>{item.name === 'New Project' && <span className="nav-shortcut">⌘ N</span>}</button>
}

function Dashboard({ projects, searchText, setSearchText, searchInputRef, onCreate, onNavigate, onProjectSelect, notify, apiStatus }: { projects: Project[]; searchText: string; setSearchText: (v: string) => void; searchInputRef: React.RefObject<HTMLInputElement>; onCreate: () => void; onNavigate: (p: string) => void; onProjectSelect: (project: Project) => void; notify: (m: string) => void; apiStatus: 'checking' | 'connected' | 'offline' }) {
  return <div className="dashboard page-enter">
    <div className="welcome-row"><div><div className="eyebrow"><span className="eyebrow-line"/> CREATOR WORKSPACE</div><h1>Your next great cut<br/><span>starts here.</span></h1><p className="welcome-sub">Research, find the moments, make something worth watching.</p></div><button className="primary-button hero-cta" onClick={onCreate}><Plus size={17}/> New project <span className="button-shortcut">⌘ N</span></button></div>
    <section className="stats-grid"><StatCard icon={FolderOpen} label="Projects in workspace" value={String(projects.length).padStart(2, '0')} detail={apiStatus === 'connected' ? 'Project sync is connected' : 'Create a project to begin'} tint="lime" change={apiStatus === 'connected' ? 'SQLite API online' : 'API sync unavailable'}/><StatCard icon={Clapperboard} label="Clips reviewed" value="—" detail="Add source clips to begin" tint="violet" change="No source data"/><StatCard icon={Gauge} label="AI analysis" value="—" detail="Provider integration required" tint="blue" change="Not configured"/><StatCard icon={Download} label="Exports" value="00" detail="Rendering adapter required" tint="amber" change="Not rendered"/></section>
    <div className="dashboard-columns"><section className="projects-section"><div className="section-heading"><div><div className="section-kicker">YOUR WORK</div><h2>Recent projects <span className="count-pill">{projects.length.toString().padStart(2, '0')}</span></h2></div><div className="section-controls"><label className="project-search"><Search size={14}/><input ref={searchInputRef} value={searchText} onChange={e => setSearchText(e.target.value)} placeholder="Find a project"/><kbd>⌘ K</kbd></label><button className="text-button" onClick={() => notify('Showing all saved projects')}>View all <ArrowRight size={14}/></button></div></div>
      <div className="project-list">{projects.length ? projects.map((project, index) => <ProjectCard key={`${project.title}-${index}`} project={project} index={index} onClick={() => onProjectSelect(project)} />) : <div className="empty-projects"><div className="empty-icon"><FolderOpen size={19}/></div><strong>{searchText ? `No projects match “${searchText}”.` : 'Your workspace is ready for a project.'}</strong><span>{searchText ? 'Try another search.' : 'Create a research brief to begin. Projects save to SQLite when the API is running.'}</span><button className="secondary-button" onClick={onCreate}><Plus size={13}/> Create project</button></div>}</div>
    </section><aside className="activity-section"><div className="section-heading activity-heading"><div><div className="section-kicker">IN THE STUDIO</div><h2>AI activity <span className="live-label adapter-idle">NOT ACTIVE</span></h2></div><button className="quiet-icon" onClick={() => notify('No active agent runs')} aria-label="Agent status"><Activity size={16}/></button></div>
       <div className="agent-card"><div className="agent-card-title"><div><Sparkles size={15}/><span>Agent adapters</span></div><span className="adapter-state">PLACEHOLDERS</span></div>{[['Source discovery','YouTube provider not configured',Search,'lime'],['Transcription','Whisper provider not configured',AudioLines,'violet'],['Rendering','FFmpeg adapter not configured',Film,'blue']].map(([name, task, icon, color]) => {const Icon = icon as LucideIcon; return <div className="agent-row" key={name as string}><div className={`agent-icon ${color as string}`}><Icon size={14}/></div><div className="agent-info"><div className="agent-line"><strong>{name as string}</strong><span className="queued">Not configured</span></div><div className="agent-task">{task as string}</div></div></div>})}<button className="activity-link" onClick={() => onNavigate('Settings')}>View integration settings <ArrowRight size={14}/></button></div>
       <div className="recent-activity"><div className="section-kicker">WORKFLOW</div><ActivityLine icon={Check} color="green" title="Projects save to SQLite" detail="Local backend persistence" time="READY"/><ActivityLine icon={Shield} color="purple" title="Rights checks are enforced" detail="Story and export preflight" time="ACTIVE"/></div>
    </aside></div>
    <footer className="dashboard-footer"><span><span className="footer-dot"/> {apiStatus === 'connected' ? 'Local API is connected' : apiStatus === 'offline' ? 'API offline · new project sync unavailable' : 'Checking local API'}</span><span>ClipForge AI <i/> Your creative work, in motion.</span><button onClick={() => notify('Keyboard shortcuts: ⌘ N new project · ⌘ K search')}><Command size={13}/> Shortcuts</button></footer>
  </div>
}

function StatCard({ icon: Icon, label, value, detail, tint, change }: { icon: LucideIcon; label: string; value: string; detail: string; tint: string; change: string }) {
  return <div className="stat-card"><div className="stat-top"><div className={`stat-icon ${tint}`}><Icon size={16}/></div><span className="stat-change">{change.startsWith('+') || change.startsWith('↑') ? <ArrowDownRight size={12}/> : null}{change}</span></div><div className="stat-value">{value}</div><div className="stat-label">{label}</div><div className="stat-detail">{detail}</div></div>
}

function ProjectCard({ project, index, onClick }: { project: Project; index: number; onClick: () => void }) {
  return <button className="project-card" onClick={onClick}><div className={`project-thumb ${project.tone}`}><span className="project-kind">PROJECT</span><div className="thumb-art"><Clapperboard size={23}/></div><span className="thumb-duration">{project.stage}</span></div><div className="project-main"><div className="project-title-row"><strong>{project.title}</strong><MoreHorizontal size={17}/></div><div className="project-meta"><span className={`stage-dot stage-${index % 3}`}/>{project.stage}<span className="meta-separator">·</span>{project.updated}</div><div className="project-progress-track"><i style={{ width: `${project.progress}%` }}/></div><div className="project-progress-copy"><span>{project.progress === 100 ? 'Ready to export' : project.progress === 0 ? 'Workspace created' : `${project.progress}% complete`}</span><span>{project.progress}%</span></div></div></button>
}

function ActivityLine({ icon: Icon, color, title, detail, time }: { icon: LucideIcon; color: string; title: string; detail: string; time: string }) {
  return <div className="activity-line"><div className={`activity-icon ${color}`}><Icon size={13}/></div><div className="activity-copy"><strong>{title}</strong><span>{detail}</span></div><time>{time}</time></div>
}

function CreateModal({ form, setForm, onClose, onSubmit }: { form: { topic: string; description: string; creativeInstructions: string; audience: string; format: string; duration: string; style: string; sources: string[] }; setForm: (v: any) => void; onClose: () => void; onSubmit: (e: React.FormEvent) => void }) {
  const update = (key: string, value: string) => setForm({ ...form, [key]: value })
  const toggleSource = (source: string) => setForm({ ...form, sources: form.sources.includes(source) ? form.sources.filter(item => item !== source) : [...form.sources, source] })
  return <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}><form className="create-modal brief-modal" onSubmit={onSubmit}><div className="modal-top"><div className="modal-mark"><WandSparkles size={19}/></div><button type="button" className="quiet-icon" onClick={onClose}><X size={18}/></button></div><div className="modal-eyebrow">YOUR CREATIVE BRIEF</div><h2>What should we make?</h2><p className="modal-intro">Share the idea in your own words. Production choices are optional; the AI planning step will make and explain them once connected.</p>
    <label className="field-label">Topic <span>REQUIRED</span><input autoFocus value={form.topic} onChange={e => update('topic', e.target.value)} placeholder="e.g. GTA 6 pre-release reactions" required /></label>
    <label className="field-label">Describe the video you want<textarea value={form.description} onChange={e => update('description', e.target.value)} placeholder={'Create an entertaining reaction compilation. Find the funniest and most surprising moments, build an engaging story, and keep viewers watching.'} rows={4}/></label>
    <label className="field-label">Optional creative instructions<textarea value={form.creativeInstructions} onChange={e => update('creativeInstructions', e.target.value)} placeholder="Tone, creators to include or avoid, pacing, references…" rows={2}/></label>
    <details className="brief-overrides"><summary><Settings2 size={14}/> Optional production overrides <span>AI decides by default</span></summary><div className="override-content">
      <label className="field-label">Target audience<input value={form.audience} onChange={e => update('audience', e.target.value)} placeholder="Leave blank for AI decision"/></label>
      <div className="form-pair"><label className="field-label">Format<select value={form.format} onChange={e => update('format', e.target.value)}><option value="">AI decides</option><option>YouTube · 16:9</option><option>YouTube Shorts · 9:16</option><option>Instagram Reels · 9:16</option><option>TikTok · 9:16</option></select></label><label className="field-label">Target length<select value={form.duration} onChange={e => update('duration', e.target.value)}><option value="">AI decides</option><option>60 seconds</option><option>3 minutes</option><option>5 minutes</option><option>10 minutes</option><option>Custom</option></select></label></div>
      <label className="field-label">Style<select value={form.style} onChange={e => update('style', e.target.value)}><option value="">AI decides</option>{['Funny reactions','Emotional reactions','Surprising reactions','Controversial opinions','Mixed compilation'].map(style => <option key={style}>{style}</option>)}</select></label>
      <div className="source-row"><div><strong>Preferred sources</strong><span>All footage still requires verified reuse rights</span></div><div className="source-options">{['YouTube','Uploaded files','Authorized sources'].map(source => <button type="button" key={source} onClick={() => toggleSource(source)} className={`source-chip ${form.sources.includes(source) ? 'source-selected' : ''}`}>{source === 'YouTube' ? <Youtube size={14}/> : source === 'Uploaded files' ? <FolderOpen size={14}/> : <HardDrive size={14}/>} {source}{form.sources.includes(source) && <Check size={12}/>}</button>)}</div></div>
    </div></details>
    <div className="brief-assurance"><Sparkles size={15}/><span><strong>You direct. AI plans the production.</strong><small>Research, audience, format, duration, story, edit and packaging decisions are not generated until an AI provider is connected.</small></span></div>
    <div className="modal-actions"><span><Shield size={14}/> Rights verified before export</span><button type="submit" className="primary-button">Save brief <ArrowRight size={15}/></button></div>
  </form></div>
}

function ResearchWorkspace({ projectId, projects, onCreate }: { projectId?: string; projects: Project[]; onCreate: () => void }) {
  const [project, setProject] = useState<ApiProject | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<CreativeStrategy | null>(null)
  const [researchTab, setResearchTab] = useState<'strategy' | 'discovery'>('strategy')
  useEffect(() => {
    setProject(null); setError(''); setEditing(false); setDraft(null)
    if (projectId) clipforgeApi.getProject(projectId).then(remote => { setProject(remote); setResearchTab(remote.strategy_status === 'ready' ? 'discovery' : 'strategy') }).catch(() => setError('Could not load the saved brief from the local API.'))
  }, [projectId])
  const runPlanning = async () => {
    if (!projectId) return
    setBusy(true); setError('')
    try { setProject(await clipforgeApi.generateStrategy(projectId)); setDraft(null) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Strategy generation failed.'); clipforgeApi.getProject(projectId).then(setProject).catch(() => undefined) }
    finally { setBusy(false) }
  }
  const savePlanning = async () => {
    if (!projectId || !draft) return
    setBusy(true); setError('')
    try { setProject(await clipforgeApi.saveStrategy(projectId, draft)); setEditing(false) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save strategy edits.') }
    finally { setBusy(false) }
  }
  const setField = <K extends keyof CreativeStrategy>(key: K, value: CreativeStrategy[K]) => setDraft(current => {
    if (!current) return current
    const rationale = ({ audience: 'audience_rationale', platform: 'platform_rationale', target_duration_seconds: 'duration_rationale', target_clip_count: 'clip_count_rationale' } as Partial<Record<keyof CreativeStrategy, keyof CreativeStrategy>>)[key]
    return { ...current, [key]: value, ...(rationale ? { [rationale]: 'Adjusted by you.' } : {}) } as CreativeStrategy
  })
  const current = draft ?? project?.strategy as unknown as CreativeStrategy | undefined
  const generated = project?.strategy_status === 'ready' && Boolean(project.strategy?.title)
  return <div className="research-workspace page-enter"><div className="eyebrow"><span className="eyebrow-line"/> RESEARCH & PLANNING</div><div className="research-heading"><div><h1>{project?.topic ?? 'Research workspace'}</h1><p>{project?.description || 'Discover public video sources and shape your production plan.'}</p></div><button className="secondary-button" onClick={onCreate}><Plus size={14}/> New brief</button></div>
    <div className="research-tabs"><button className={researchTab === 'strategy' ? 'selected' : ''} onClick={() => setResearchTab('strategy')}><WandSparkles size={14}/> Production strategy</button><button className={researchTab === 'discovery' ? 'selected' : ''} onClick={() => setResearchTab('discovery')}><Search size={14}/> YouTube discovery</button></div>
    {researchTab === 'discovery' ? <YouTubeDiscovery initialQuery={project?.topic ?? ''}/> : !projectId ? <div className="strategy-empty"><Sparkles size={20}/><h2>Start with the idea.</h2><p>Share the topic and creative direction. Production details stay optional.</p><button className="primary-button" onClick={onCreate}><Plus size={15}/> Create a brief</button></div> : <>
      <div className={`strategy-status-card ${generated ? 'strategy-ready' : ''}`}><div className="strategy-status-icon"><WandSparkles size={18}/></div><div><span className="strategy-label">PRODUCTION STRATEGY</span><h2>{generated ? 'Strategy ready for your review' : project?.strategy_status === 'pending' || busy ? 'Creative Director is planning…' : project?.strategy_status === 'failed' ? 'Planning needs attention' : 'Turn your brief into a production plan'}</h2><p>{generated ? 'AI decisions and rationales are saved. Review the plan, then adjust anything you want.' : error || 'Generate an explainable plan for audience, format, research, story, edit and packaging.'}</p></div><span className="adapter-state">{generated ? 'READY TO REVIEW' : project?.strategy_status === 'pending' || busy ? 'PLANNING' : project?.strategy_status === 'failed' ? 'RETRY AVAILABLE' : 'AI PLANNING'}</span></div>
      <div className="brief-summary-grid"><section className="brief-summary"><span className="section-kicker">CREATIVE INTENT</span><h3>{project?.topic ?? projects.find(item => item.id === projectId)?.title ?? 'Loading brief…'}</h3><p>{project?.description || 'No additional description supplied.'}</p>{project?.creative_instructions && <div className="instruction-note"><strong>Creative instructions</strong><p>{project.creative_instructions}</p></div>}</section>{!generated && <section className="decision-list"><span className="section-kicker">WHAT THE CREATIVE DIRECTOR WILL PLAN</span>{['Audience, platform and ideal duration', 'Research strategy and source criteria', 'Clip count, selection and story structure', 'Opening hook, narration and editing', 'Music, sound design and subtitles', 'Thumbnail concept, title and metadata'].map((decision, i) => <div className="decision-row" key={decision}><span>{String(i + 1).padStart(2, '0')}</span><strong>{decision}</strong><small>Waiting</small></div>)}</section>}</div>
      {generated && current && <StrategyReview strategy={current} editing={editing} busy={busy} onEdit={() => { setDraft(project!.strategy as unknown as CreativeStrategy); setEditing(true) }} onCancel={() => { setDraft(null); setEditing(false) }} onSave={savePlanning} setField={setField}/>}
      {error && !project?.strategy_status.includes('pending') && <div className="strategy-error"><CircleHelp size={15}/>{error}</div>}
      <div className="research-actions">{generated ? <>{editing ? <><button className="secondary-button" onClick={() => { setDraft(null); setEditing(false) }}>Cancel edits</button><button className="primary-button" disabled={busy} onClick={savePlanning}><Check size={14}/> Save changes</button></> : <><button className="secondary-button" disabled={busy} onClick={runPlanning}><WandSparkles size={14}/> Regenerate strategy</button><button className="primary-button" onClick={() => { setDraft(project!.strategy as unknown as CreativeStrategy); setEditing(true) }}><Settings2 size={14}/> Adjust decisions</button></>}</> : <button className="primary-button" disabled={busy || !project} onClick={runPlanning}><WandSparkles size={15}/>{busy ? 'Planning…' : 'Generate production strategy'}<ArrowRight size={14}/></button>}</div>
      <div className="rights-note"><Shield size={16}/><span><strong>Rights checks stay in the workflow.</strong> Public videos are not automatically authorized. Strategy generation does not discover or approve footage; only verified sources can pass export preflight.</span></div>
    </>}
  </div>
}

function YouTubeDiscovery({ initialQuery }: { initialQuery: string }) {
  const [query, setQuery] = useState(initialQuery)
  const [configured, setConfigured] = useState<boolean | null>(null)
  const [statusFailed, setStatusFailed] = useState(false)
  const [results, setResults] = useState<Awaited<ReturnType<typeof clipforgeApi.searchYouTube>>['results']>([])
  const [selected, setSelected] = useState<YouTubeVideo | null>(null)
  const [nextPage, setNextPage] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { setQuery(initialQuery) }, [initialQuery])
  useEffect(() => { clipforgeApi.youtubeStatus().then(result => { setConfigured(result.configured); setStatusFailed(false) }).catch(() => { setConfigured(false); setStatusFailed(true) }) }, [])
  const search = async (event?: React.FormEvent, token?: string) => {
    event?.preventDefault()
    if (query.trim().length < 2 || loading) return
    setLoading(true); setError('')
    try {
      const page = await clipforgeApi.searchYouTube(query.trim(), token)
      setResults(current => token ? [...current, ...page.results.filter(result => !current.some(item => item.video_id === result.video_id))] : page.results)
      setNextPage(page.next_page_token)
      if (!token) setSelected(page.results[0] ?? null)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'YouTube search failed.')
    } finally { setLoading(false) }
  }
  return <section className="youtube-discovery">
    <div className="discovery-title-row"><div><div className="section-kicker">PUBLIC VIDEO SEARCH</div><h2>Find videos to review</h2><p>Search public YouTube listings and watch through YouTube's player. Search results remain temporary in this workspace.</p></div><span className={`youtube-connection ${configured ? 'connected' : ''}`}><span/>{statusFailed ? 'API UNAVAILABLE' : configured ? 'API KEY CONNECTED' : configured === null ? 'CHECKING API KEY' : 'API KEY REQUIRED'}</span></div>
    <form className="youtube-search-form" onSubmit={event => search(event)}><label><Search size={16}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search YouTube videos…" minLength={2} maxLength={200}/></label><button className="primary-button" disabled={loading || !query.trim()}><Search size={14}/>{loading ? 'Searching…' : 'Search YouTube'}</button></form>
    {configured === false && !statusFailed && <div className="youtube-notice"><CircleHelp size={16}/><div><strong>YouTube API key needed</strong><p>Add <code>YOUTUBE_API_KEY</code> to <code>backend/.env</code>, enable YouTube Data API v3 in Google Cloud, then restart ClipForge. The key stays in the local backend; each search consumes YouTube API quota.</p></div></div>}
    {configured && <div className="youtube-quota-note">Each search uses YouTube Data API quota. Google currently documents a default allowance of 100 <code>search.list</code> calls per day.</div>}
    {error && <div className="strategy-error"><CircleHelp size={15}/>{error}</div>}
    {results.length > 0 && <div className="youtube-results-layout"><div className="youtube-result-list"><div className="result-count">{results.length} results <span>· video listing metadata</span></div>{results.map(video => <button key={video.video_id} className={`youtube-result ${selected?.video_id === video.video_id ? 'active' : ''}`} onClick={() => setSelected(video)}><img src={video.thumbnail_url} alt=""/><span className="youtube-result-copy"><strong>{video.title}</strong><span>{video.channel_title} · {video.published_at ? new Date(video.published_at).toLocaleDateString() : 'Date unavailable'}</span><small>{video.description || 'No description provided.'}</small></span><Play size={15}/></button>)}{nextPage && <button className="secondary-button load-more-button" disabled={loading} onClick={() => search(undefined, nextPage)}>{loading ? 'Loading…' : 'Load more results'}<ArrowRight size={14}/></button>}</div>
      <div className="youtube-viewer">{selected ? <><div className="youtube-player-frame"><iframe title={`YouTube video player: ${selected.title}`} src={`https://www.youtube.com/embed/${encodeURIComponent(selected.video_id)}?controls=1&playsinline=1`} referrerPolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen/></div><div className="viewer-title"><h3>{selected.title}</h3><span>{selected.channel_title}</span></div><div className="viewer-attribution"><Shield size={14}/><span><strong>Reuse rights: pending verification</strong><small>Publicly viewable does not mean licensed for reuse. This video cannot be added to the story or exported from this result.</small></span></div><a className="open-youtube-link" href={selected.video_url} target="_blank" rel="noreferrer"><Youtube size={14}/> Open on YouTube <ExternalLink size={13}/></a></> : <div className="youtube-viewer-empty"><Play size={20}/><span>Select a result to preview</span></div>}</div>
    </div>}
    {results.length === 0 && !loading && !error && configured && <div className="discovery-empty"><Search size={20}/><strong>Search the topic</strong><span>Results show public video metadata; each result’s reuse rights remain unverified.</span></div>}
    <div className="youtube-policy-note"><Shield size={14}/><span>Playback uses YouTube’s embedded player with its standard controls. ClipForge does not download or copy video/audio. Only footage you own or are licensed to reuse can pass export checks.</span><a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube Terms <ExternalLink size={11}/></a></div>
  </section>
}

function StrategyReview({ strategy, editing, busy, onEdit, onCancel, onSave, setField }: { strategy: CreativeStrategy; editing: boolean; busy: boolean; onEdit: () => void; onCancel: () => void; onSave: () => void; setField: <K extends keyof CreativeStrategy>(key: K, value: CreativeStrategy[K]) => void }) {
  const duration = `${Math.floor(strategy.target_duration_seconds / 60)}:${String(strategy.target_duration_seconds % 60).padStart(2, '0')}`
  const item = (label: string, key: keyof CreativeStrategy, rationale?: keyof CreativeStrategy, multiline = false) => {
    const value = strategy[key]
    const update = (next: string) => {
      const parsed = key === 'target_duration_seconds' || key === 'target_clip_count' ? (Number(next) || 0) : Array.isArray(value) ? next.split(',').map(tag => tag.trim()).filter(Boolean) : next
      setField(key, parsed as never)
    }
    return <div className="strategy-detail" key={key}><label>{label}</label>{editing ? key === 'platform' ? <select value={String(value)} onChange={event => update(event.target.value)}>{['YouTube','YouTube Shorts','Instagram Reels','TikTok'].map(option => <option key={option}>{option}</option>)}</select> : key === 'aspect_ratio' ? <select value={String(value)} onChange={event => update(event.target.value)}><option>16:9</option><option>9:16</option></select> : multiline ? <textarea value={String(value)} onChange={event => update(event.target.value)} rows={3}/> : <input type={typeof value === 'number' ? 'number' : 'text'} min={typeof value === 'number' ? 1 : undefined} value={Array.isArray(value) ? value.join(', ') : String(value)} onChange={event => update(event.target.value)}/> : <p>{Array.isArray(value) ? value.join(' · ') : String(value)}</p>}{rationale && !editing && <small>{String(strategy[rationale])}</small>}</div>
  }
  return <section className="strategy-review"><div className="strategy-review-head"><div><span className="section-kicker">CREATIVE DIRECTOR’S PLAN</span><h2>{strategy.title}</h2><p>{strategy.platform} · {strategy.aspect_ratio} · {duration} · {strategy.target_clip_count} clips</p></div>{!editing && <button className="secondary-button" onClick={onEdit}><Settings2 size={14}/> Adjust any decision</button>}</div>
    <div className="strategy-detail-grid">{item('Target audience','audience','audience_rationale')}{item('Platform','platform','platform_rationale')}{item('Aspect ratio','aspect_ratio')}{item('Target duration (seconds)','target_duration_seconds','duration_rationale')}{item('Clip count','target_clip_count','clip_count_rationale')}{item('Research strategy','research_strategy',undefined,true)}{item('Source plan','source_plan',undefined,true)}{item('Clip selection','clip_selection_strategy',undefined,true)}{item('Opening hook','opening_hook',undefined,true)}{item('Narration style','narration_style',undefined,true)}{item('Editing approach','editing_approach',undefined,true)}{item('Music direction','music_direction',undefined,true)}{item('Sound effects','sound_effects',undefined,true)}{item('Subtitle style','subtitle_style',undefined,true)}{item('Thumbnail concept','thumbnail_concept',undefined,true)}{item('Video title','title')}{item('Tags (comma separated)','tags')}{item('Description','video_description',undefined,true)}</div>
    <div className="strategy-story"><div className="strategy-story-head"><span className="section-kicker">STORY STRUCTURE</span>{editing && <button className="quiet-text-button" onClick={() => setField('story_structure', [...strategy.story_structure, { beat: 'New story beat', purpose: 'Describe the moment this beat should deliver.', estimated_seconds: 15 }])}><Plus size={13}/> Add beat</button>}</div>{strategy.story_structure.map((beat, i) => <div className="strategy-beat" key={`${i}-${beat.beat}`}><span>{String(i + 1).padStart(2, '0')}</span>{editing ? <><input aria-label="Story beat" value={beat.beat} onChange={event => setField('story_structure', strategy.story_structure.map((part, index) => index === i ? { ...part, beat: event.target.value } : part))}/><textarea aria-label="Beat purpose" value={beat.purpose} rows={2} onChange={event => setField('story_structure', strategy.story_structure.map((part, index) => index === i ? { ...part, purpose: event.target.value } : part))}/><input aria-label="Beat seconds" type="number" min={1} value={beat.estimated_seconds} onChange={event => setField('story_structure', strategy.story_structure.map((part, index) => index === i ? { ...part, estimated_seconds: Number(event.target.value) } : part))}/><button className="quiet-icon" aria-label="Remove beat" onClick={() => setField('story_structure', strategy.story_structure.filter((_, index) => index !== i))}><X size={14}/></button></> : <><strong>{beat.beat}</strong><p>{beat.purpose}</p><small>{beat.estimated_seconds}s</small></>}</div>)}</div>
    <p className="strategy-note">AI generated strategy · Review and adjust before research or production. Model output can be incorrect; source rights and facts need verification.</p>
    {editing && <div className="strategy-inline-actions"><button className="secondary-button" disabled={busy} onClick={onCancel}>Discard edits</button><button className="primary-button" disabled={busy} onClick={onSave}><Check size={14}/> Save reviewed strategy</button></div>}
  </section>
}

function WorkspacePage({ page, onCreate, notify }: { page: Page; onCreate: () => void; notify: (m: string) => void }) {
  const descriptions: Record<Page, [string, string]> = {
    Dashboard: ['Your creative workspace', 'See what’s moving and pick up where you left off.'], Research: ['Research workspace', 'Find authorized sources and shape the story behind your next compilation.'],
    'AI Video': ['AI video studio', 'Turn your brief into a character-led original video.'],
    'Video Library': ['Video library', 'Your source footage, organized and ready for analysis.'], 'Clip Library': ['Clip library', 'The moments worth keeping, all in one place.'],
    'Story Builder': ['Story builder', 'Shape your strongest moments into a story people want to watch.'], 'Video Editor': ['Video editor', 'Bring your selected clips together on a focused editing timeline.'],
    Export: ['Export studio', 'Prepare a polished final video for the platform your audience loves.'], Settings: ['Studio settings', 'Tune your workspace, sources, and AI preferences.']
  }
  const [title, desc] = descriptions[page]
  return <div className="workspace-empty page-enter"><div className="eyebrow"><span className="eyebrow-line"/> CLIPFORGE WORKSPACE</div><h1>{title}</h1><p>{desc}</p><div className="workspace-visual"><div className="visual-orbit orbit-one"/><div className="visual-orbit orbit-two"/><div className="visual-center"><Sparkles size={26}/></div><div className="visual-node node-a"><Search size={15}/></div><div className="visual-node node-b"><AudioLines size={15}/></div><div className="visual-node node-c"><Layers3 size={15}/></div></div><h2>Your studio is ready when you are.</h2><p className="workspace-hint">Start a project and your research, clips, and story will live here.</p><button className="primary-button" onClick={onCreate}><Plus size={16}/> Create a project</button><div className="workspace-capabilities"><span><Search size={14}/> Find sources</span><span><AudioLines size={14}/> Analyze footage</span><span><Layers3 size={14}/> Build a story</span></div></div>
}

export default App
