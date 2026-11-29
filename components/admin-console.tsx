'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useMemo, useRef, useState } from 'react'
import useSWR, { useSWRConfig } from 'swr'
import { Activity, Bell, CalendarDays, FileText, LayoutDashboard, ListOrdered, LogOut, Plus, Search, Settings2, Shield, ShieldAlert, Swords, Trophy, Users, RefreshCw, MessageCircle } from 'lucide-react'
import { api } from '@/lib/services/api'
import type { Announcement, AuditLog, DashboardSummary, LeagueStanding, Match, Player, Team, TopScorer, DisciplineRecord } from '@/lib/types'
import { AdminStandingsEditor } from '@/components/admin-standings-editor'
import { AdminDisciplineEditor } from '@/components/admin-discipline-editor'
import { AdminScorersEditor } from '@/components/admin-scorers-editor'
import { AdminMatchManager } from '@/components/admin-match-manager'
import { CommunityModeration } from '@/components/community-moderation'
import { adminInviteSchema, announcementSchema, matchEventSchema, matchSchema, playerSchema, teamSchema, tournamentSettingsSchema } from '@/lib/validation'

const nav = [['Overview','/admin',LayoutDashboard],['Teams','/admin/teams',Shield],['Players','/admin/players',Users],['Fixtures','/admin/fixtures',CalendarDays],['Matches & results','/admin/matches',Swords],['Standings','/admin/standings',ListOrdered],['Top scorers','/admin/scorers',Trophy],['Discipline','/admin/discipline',ShieldAlert],['Announcements','/admin/announcements',Bell],['Community chat','/admin/community',MessageCircle],['Settings','/admin/settings',Settings2],['Admin users','/admin/users',Users],['Audit logs','/admin/audit-logs',Activity]] as const
const descriptions: Record<string,string> = { teams:'Manage participating clubs, activation and squad details.',players:'Register players, assign squads and review recorded statistics.',fixtures:'Create and maintain the official schedule.',matches:'Record match events and confirm results.',standings:'Review, adjust and publish the official league table.',scorers:'Manually enter and publish official player goals, assists and appearances.',discipline:'Manually record yellow cards, red cards and match suspensions.',announcements:'Create and publish tournament communications.',community:'Monitor messages, member reports, flags and chat access.',settings:'Configure tournament information and competition rules.',users:'Manage administrator accounts, roles and permissions.', 'audit-logs':'Review the immutable record of administrative changes.' }
const titles: Record<string,string> = { overview:'Overview',matches:'Matches & results','audit-logs':'Audit logs',scorers:'Top scorers',users:'Admin users',community:'Community chat' }
type Row = Record<string, unknown> & { id: string }
function pretty(value: unknown) { if (value == null || value === '') return '—'; if (typeof value === 'boolean') return value ? 'Active' : 'Inactive'; if (typeof value === 'object') return JSON.stringify(value); return String(value) }
function ErrorState({ error, retry }: { error: unknown; retry: () => void }) { return <div className="empty-state" role="alert"><b>Records unavailable</b><p>{error instanceof Error ? error.message : 'The request could not be completed.'}</p><button className="button-outline" onClick={retry}><RefreshCw/> Try again</button></div> }
function LoadingState() { return <div className="empty-state" role="status">Loading records from the tournament service…</div> }

export function AdminConsole() {
  const path = usePathname() ?? '/admin'
  const router = useRouter()
  const { mutate } = useSWRConfig()
  const { data: adminSession } = useSWR('admin-session', api.auth.session, { refreshInterval: 30000, revalidateOnFocus: true })
  const roles = [...new Set([...(adminSession?.roles ?? []), ...(adminSession?.user?.role ? [adminSession.user.role] : [])])]
  const section = path.split('/')[2] ?? 'overview'
  const roleSections: Record<string,string[]> = { match_manager: ['overview','fixtures','matches','teams','players'], statistician: ['overview','standings','scorers','discipline','matches'], content_manager: ['overview','announcements'], tournament_admin: nav.map(([label,href])=>href.split('/')[2]??'overview'), super_admin: nav.map(([label,href])=>href.split('/')[2]??'overview') }
  const allowedSections = new Set(roles.flatMap(role => roleSections[role] ?? []))
  const visibleNav = nav.filter(([,href]) => allowedSections.has(href.split('/')[2] ?? 'overview'))
  const title = titles[section] ?? section.replaceAll('-',' ').replace(/\b\w/g, letter => letter.toUpperCase())
  const [query,setQuery] = useState('')
  const [page,setPage] = useState(1)
  const [sortDesc,setSortDesc] = useState(false)
  const [statusFilter,setStatusFilter] = useState('all')
  const [formOpen,setFormOpen] = useState(false)
  const [editing,setEditing] = useState<Row | null>(null)
  const [notice,setNotice] = useState('')
  const [pending,setPending] = useState(false)
  const [formError,setFormError] = useState('')
  const [imageTarget,setImageTarget] = useState<Row | null>(null)
  const matchImageInput = useRef<HTMLInputElement>(null)
  const { data: summary, error: summaryError, isLoading: summaryLoading, mutate: refreshSummary } = useSWR<DashboardSummary>(section === 'overview' ? 'admin-dashboard' : null, api.dashboard.summary, { refreshInterval: 10000, revalidateOnFocus: true })
  const { data: teamOptions = [] } = useSWR<Team[]>(['overview','players','fixtures','matches'].includes(section) ? 'admin-team-options' : null, api.teams.list, { refreshInterval: 15000, revalidateOnFocus: true })
  const { data: playerOptions = [] } = useSWR<Player[]>(section === 'matches' ? 'admin-player-options' : null, api.players.list, { refreshInterval: 15000, revalidateOnFocus: true })
  const { data: matchOptions = [] } = useSWR<Match[]>(section === 'discipline' ? 'admin-discipline-match-options' : null, api.matches.list, { refreshInterval: 15000, revalidateOnFocus: true })
  const selectedKey = section === 'teams' ? 'admin-teams' : section === 'players' ? 'admin-players' : section === 'fixtures' ? 'admin-fixtures' : section === 'matches' ? 'admin-matches' : section === 'standings' ? 'admin-standings' : section === 'scorers' ? 'admin-scorers' : section === 'discipline' ? 'admin-discipline' : section === 'announcements' ? 'admin-announcements' : section === 'users' ? 'admin-users' : section === 'audit-logs' ? 'admin-audit-logs' : section === 'settings' ? 'admin-settings' : null
  const fetcher = section === 'teams' ? api.teams.list : section === 'players' ? api.players.list : section === 'fixtures' ? api.fixtures.list : section === 'matches' ? api.matches.list : section === 'standings' ? api.standings.admin : section === 'scorers' || section === 'discipline' ? api.playerStatistics.adminList : section === 'announcements' ? api.announcements.list : section === 'users' ? api.users.list : section === 'audit-logs' ? api.auditLogs.list : section === 'settings' ? api.settings.get : null
  const { data, error, isLoading, mutate: refreshRecords } = useSWR<Row[] | object>(selectedKey, fetcher as (() => Promise<Row[] | object>) | null, { refreshInterval: 10000, revalidateOnFocus: true })
  const records = Array.isArray(data) ? data as Row[] : []
  const filtered = useMemo(() => records.filter(row => JSON.stringify(row).toLowerCase().includes(query.toLowerCase())).filter(row => statusFilter === 'all' || (statusFilter === 'active' ? row.active === true : statusFilter === 'inactive' ? row.active === false : statusFilter === 'published' ? row.published === true : statusFilter === 'draft' ? row.published === false : row.status === statusFilter)).sort((a,b) => { const key = String(a.name ?? a.title ?? a.date ?? a.id).localeCompare(String(b.name ?? b.title ?? b.date ?? b.id)); return sortDesc ? -key : key }), [records,query,statusFilter,sortDesc])
  const pageSize = 10
  const visible = filtered.slice((page-1)*pageSize,page*pageSize)
  const canCreate = ['teams','players','fixtures','matches','announcements','users'].includes(section)
  const schema = section === 'teams' ? teamSchema : section === 'players' ? playerSchema : section === 'fixtures' || section === 'matches' ? matchSchema : section === 'announcements' ? announcementSchema : section === 'users' ? adminInviteSchema : null

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPending(true); setFormError('')
    const form = new FormData(event.currentTarget)
    const input: Record<string, unknown> = Object.fromEntries(form.entries())
    const photoFile = form.get('photoFile')
    const imageFiles = form.getAll('imageFiles').filter((file): file is File => file instanceof File && file.size > 0)
    const logoFile = form.get('logoFile')
    delete input.photoFile
    delete input.imageFiles
    delete input.logoFile
    if (section === 'teams') input.active = form.get('active') === 'on'
    if (section === 'announcements') { input.pinned = form.get('pinned') === 'on'; input.featured = form.get('featured') === 'on' }
    if (section === 'users') input.active = form.get('active') === 'on'
    const parsed = schema?.safeParse(input)
    if (schema && parsed && !parsed.success) { setFormError(parsed.error.issues[0]?.message ?? 'Check the entered information.'); setPending(false); return }
    try {
      const values: Record<string, unknown> = { ...(parsed?.success ? parsed.data : input) }
      if (photoFile instanceof File && photoFile.size > 0) values.photoUrl = (await api.uploads.image(photoFile)).url
      
      if (logoFile instanceof File && logoFile.size > 0) values.logoUrl = (await api.uploads.image(logoFile)).url
      if (['announcements','fixtures','matches'].includes(section)) {
        if (imageFiles.length > 12) throw new Error('Select no more than 12 gallery images at a time.')
        const uploadedImages = await Promise.all(imageFiles.map(file => api.uploads.image(file)))
        const existingImages = Array.isArray(editing?.imageUrls) ? editing.imageUrls.filter((value): value is string => typeof value === 'string') : []
        const legacyImages = [editing?.imageUrl, editing?.highlightImageUrl].filter((value): value is string => typeof value === 'string' && value.length > 0)
        const externalImages = typeof values.imageUrl === 'string' && values.imageUrl.startsWith('https://') ? [values.imageUrl] : []
        const mergedImages = [...new Set([...existingImages, ...legacyImages, ...externalImages, ...uploadedImages.map(image => image.url)])]
        if (mergedImages.length > 12) throw new Error('This item can contain a maximum of 12 images. Remove an existing photo before adding more.')
        if (mergedImages.length) values.imageUrls = mergedImages
        if (section === 'announcements' && mergedImages.length && !values.imageUrl) values.imageUrl = mergedImages[0]
        if ((section === 'fixtures' || section === 'matches') && mergedImages.length && !values.highlightImageUrl) values.highlightImageUrl = mergedImages[0]
      }
      if (section === 'teams') editing ? await api.teams.update(editing.id, values as never) : await api.teams.create(values as never)
      else if (section === 'players') editing ? await api.players.update(editing.id, values as never) : await api.players.create(values as never)
      else if (section === 'fixtures') editing ? await api.fixtures.update(editing.id, values as never) : await api.fixtures.create(values as never)
      else if (section === 'matches') editing ? await api.matches.update(editing.id, values as never) : await api.matches.create(values as never)
      else if (section === 'announcements') editing ? await api.announcements.update(editing.id, values as never) : await api.announcements.create(values as never)
      else if (section === 'users') { if (editing) await api.users.update(editing.id, values as never); else { const invited = await api.users.invite(values as never); setNotice(`Administrator created. Share this temporary password securely: ${invited.temporaryPassword}`) } }
      await refreshRecords(); if (section !== 'users' || editing) setNotice(editing ? 'Changes saved.' : 'Record created.'); setFormOpen(false); setEditing(null)
    } catch (saveError) { setFormError(saveError instanceof Error ? saveError.message : 'The record could not be saved.') }
    finally { setPending(false) }
  }
  async function remove(row: Row) {
    const label = pretty(row.name ?? row.title ?? row.id)
    const reason = section === 'fixtures' || section === 'matches' ? window.prompt('Reason for deleting this fixture and its match events (at least five characters):') : ''
    if ((section === 'fixtures' || section === 'matches') && (!reason || reason.trim().length < 5)) return
    if (!window.confirm(`Delete ${label}? This action will be recorded by the backend and cannot be undone.`)) return
    try {
      if (section === 'teams') await api.teams.remove(row.id)
      else if (section === 'players') await api.players.remove(row.id)
      else if (section === 'fixtures') await api.fixtures.removeWithReason(row.id, reason!.trim())
      else if (section === 'matches') await api.matches.removeWithReason(row.id, reason!.trim())
      else if (section === 'announcements') await api.announcements.remove(row.id)
      else if (section === 'users') await api.users.remove(row.id)
      await refreshRecords()
      setNotice('Record deleted.')
    } catch (deleteError) { setNotice(deleteError instanceof Error ? deleteError.message : 'Delete request failed.') }
  }
  async function toggleTeam(row: Row) { const nextActive = !Boolean(row.active); if (!nextActive && !window.confirm('Deactivate this team’s tournament participation? The backend will retain its records.')) return; try { await api.teams.setActive(row.id, nextActive); await refreshRecords(); setNotice('Participation updated.') } catch (e) { setNotice(e instanceof Error ? e.message : 'Participation could not be updated.') } }
  async function logout() { try { await api.auth.logout(); await mutate('admin-session', undefined, false); router.replace('/admin/login') } catch(e) { setNotice(e instanceof Error ? e.message : 'Could not sign out.') } }
  async function action(row: Row, kind: 'start'|'complete'|'publish'|'unpublish') { try { if (kind === 'start') await api.matches.start(row.id); if (kind === 'complete') await api.matches.complete(row.id); if (kind === 'publish' || kind === 'unpublish') await api.announcements.publish(row.id, kind === 'publish'); await refreshRecords(); setNotice('Request completed.') } catch(e) { setNotice(e instanceof Error ? e.message : 'The request failed.') } }
  async function cancelFixture(row: Row) { const reason = window.prompt('Reason for cancelling this fixture:'); if (!reason || reason.trim().length < 5) return; try { await api.fixtures.cancel(row.id, reason.trim()); await refreshRecords(); setNotice('Fixture cancelled and recorded.') } catch(e) { setNotice(e instanceof Error ? e.message : 'Fixture could not be cancelled.') } }
  async function recordMatchEvent(row: Row) { const eligible = playerOptions.filter(player => [String(row.homeId), String(row.awayId)].includes(player.teamId)); if (!eligible.length) { setNotice('Register players for both teams before recording match events.'); return } const choices = eligible.map((player, index) => `${index + 1}. ${player.name} (#${player.number}) — ${teamOptions.find(team => team.id === player.teamId)?.name ?? 'Team'}`).join('\n'); const selection = window.prompt(`Select the player by number:\n${choices}`); if (selection === null) return; const player = eligible[Number(selection) - 1]; if (!player || !Number.isInteger(Number(selection))) { setNotice('Select a valid player number from the list.'); return } const type = window.prompt('Event type: goal, assist, yellow_card, red_card, own_goal'); if (!type) return; const minute = window.prompt('Match minute:'); if (minute === null) return; const parsed = matchEventSchema.safeParse({ playerId: player.id, type, minute }); if (!parsed.success) { setNotice(parsed.error.issues[0]?.message ?? 'Event details are invalid.'); return } try { await api.matches.addEvent(row.id, parsed.data); await refreshRecords(); setNotice('Match event recorded.') } catch(e) { setNotice(e instanceof Error ? e.message : 'Event could not be recorded.') } }
  async function correctMatchScore(row: Row) { const homeScore = window.prompt('Correct home score:', String(row.homeScore ?? 0)); if (homeScore === null) return; const awayScore = window.prompt('Correct away score:', String(row.awayScore ?? 0)); if (awayScore === null) return; const reason = window.prompt('Correction reason (required):'); if (!reason) return; const scores = [Number(homeScore), Number(awayScore)]; if (scores.some(score => !Number.isInteger(score) || score < 0)) { setNotice('Scores must be whole numbers greater than or equal to zero.'); return } try { await api.matches.correct(row.id, { homeScore: scores[0], awayScore: scores[1], reason }); await refreshRecords(); setNotice('Score correction submitted and recorded for audit.') } catch(e) { setNotice(e instanceof Error ? e.message : 'Score correction failed.') } }
  async function enterMatchResult(row: Row) { const homeScore = window.prompt('Final HOME score:', '0'); if (homeScore === null) return; const awayScore = window.prompt('Final AWAY score:', '0'); if (awayScore === null) return; const scores = [Number(homeScore), Number(awayScore)]; if (scores.some(score => !Number.isInteger(score) || score < 0 || score > 99)) { setNotice('Scores must be whole numbers from 0 to 99.'); return } const resultHeadline = window.prompt('Result headline (optional):', 'Match result'); if (resultHeadline === null) return; const resultSummary = window.prompt('Short match report (optional):', ''); if (resultSummary === null) return; try { await api.matches.publishResult(row.id, { homeScore: scores[0], awayScore: scores[1], resultHeadline, resultSummary, featured: window.confirm('Feature this result on the homepage?') }); await refreshRecords(); setNotice('Final result published. Use the Upload image action on this match to add a photo directly from your device.') } catch(e) { setNotice(e instanceof Error ? e.message : 'The match result could not be published.') } }
  async function editMatchStory(row: Row) { const resultHeadline = window.prompt('Match report headline:', String(row.resultHeadline ?? '')); if (resultHeadline === null) return; const resultSummary = window.prompt('Match report / highlights:', String(row.resultSummary ?? '')); if (resultSummary === null) return; try { await api.matches.updateStory(row.id, { resultHeadline, resultSummary, featured: window.confirm('Show this match as a featured homepage highlight?') }); await refreshRecords(); setNotice('Match story updated. Use Upload image to add or replace its photo from your device.') } catch(e) { setNotice(e instanceof Error ? e.message : 'The match story could not be saved.') } }
  function chooseMatchImage(row: Row) { setImageTarget(row); matchImageInput.current?.click() }
  async function uploadMatchImage(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? [])
    const target = imageTarget
    event.currentTarget.value = ''
    if (!files.length || !target) return
    if (files.length > 12) { setNotice('Select no more than 12 images at a time.'); setImageTarget(null); return }
    setPending(true)
    try {
      const uploaded = await Promise.all(files.map(file => api.uploads.image(file)))
      const currentGallery = Array.isArray(target.imageUrls) ? target.imageUrls.filter((url): url is string => typeof url === 'string') : []
      const gallery = [...new Set([...currentGallery, ...(target.highlightImageUrl ? [target.highlightImageUrl] : []), ...uploaded.map(image => image.url)])]
      if (gallery.length > 12) throw new Error('This match can contain a maximum of 12 images.')
      await api.matches.updateDetails(target.id, { imageUrls: gallery })
      await refreshRecords()
      setNotice(uploaded.length + ' match photo(s) uploaded and added to the gallery.')
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'The match images could not be uploaded.')
    } finally {
      setPending(false)
      setImageTarget(null)
    }
  }
  const formFields: Record<string, {name:string;label:string;type?:string;value?:unknown}[]> = {
    teams:[{name:'name',label:'Team name'},{name:'initials',label:'Short name / initials'},{name:'logoFile',label:'Upload team logo from your device (recommended)',type:'file'},{name:'logoUrl',label:'Optional external HTTPS logo URL',type:'url'},{name:'active',label:'Active participant',type:'checkbox'}],
    players:[{name:'name',label:'Player name'},{name:'teamId',label:'Team'},{name:'number',label:'Shirt number',type:'number'},{name:'photoFile',label:'Upload player photo from your device (recommended)',type:'file'},{name:'photoUrl',label:'Optional external HTTPS photo URL',type:'url'}],
    fixtures:[{name:'homeId',label:'Home team ID'},{name:'awayId',label:'Away team ID'},{name:'date',label:'Date',type:'date'},{name:'time',label:'Kick-off time'},{name:'venue',label:'Venue'},{name:'round',label:'Round / matchday'},{name:'imageFiles',label:'Add match gallery photos (select multiple)',type:'file'}],
    matches:[{name:'homeId',label:'Home team ID'},{name:'awayId',label:'Away team ID'},{name:'date',label:'Date',type:'date'},{name:'time',label:'Kick-off time'},{name:'venue',label:'Venue'},{name:'round',label:'Round / matchday'},{name:'imageFiles',label:'Add match gallery photos (select multiple)',type:'file'}],
    announcements:[{name:'title',label:'News headline'},{name:'body',label:'Story / match report',type:'textarea'},{name:'category',label:'News category',type:'category'},{name:'imageFiles',label:'Add news gallery photos (select multiple, up to 12)',type:'file'},{name:'imageUrl',label:'Optional external HTTPS image URL',type:'url'},{name:'imageAlt',label:'Image description'},{name:'featured',label:'Feature on homepage',type:'checkbox'},{name:'pinned',label:'Pin this news item',type:'checkbox'}],
    users:[{name:'name',label:'Administrator name'},{name:'email',label:'Email',type:'email'},{name:'role',label:'Administrator role',type:'role'},{name:'active',label:'Administrator account active',type:'checkbox'}],
  }
  const fields = formFields[section] ?? []
  const editImageUrl = section === 'teams' && typeof editing?.logoUrl === 'string' ? editing.logoUrl : section === 'players' && typeof editing?.photoUrl === 'string' ? editing.photoUrl : section === 'announcements' && typeof editing?.imageUrl === 'string' ? editing.imageUrl : ''
  const editImageLabel = section === 'teams' ? 'Current team logo' : section === 'players' ? 'Current player photograph' : 'Current announcement image'
  const editGallery = editing ? [...new Set([...(Array.isArray(editing.imageUrls) ? editing.imageUrls.filter((value): value is string => typeof value === 'string') : []), ...[editing.imageUrl, editing.highlightImageUrl].filter((value): value is string => typeof value === 'string' && value.length > 0)])] : []
  if (!allowedSections.has(section)) return <main className="public-page"><section className="panel admin-login-panel"><h1>Access restricted</h1><p>Your administrator role does not include access to this section.</p><Link className="button-primary" href="/admin">Return to your dashboard</Link></section></main>
  return <div className="admin-shell"><input ref={matchImageInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden onChange={uploadMatchImage}/><aside className="admin-sidebar"><Link href="/admin" className="brand-lockup"><span className="brand-mark"><Trophy/></span><span><b>PIPELINE</b><small>TOURNAMENT HQ</small></span></Link><nav aria-label="Administration">{visibleNav.map(([label,href,Icon])=><Link key={href} href={href} className={path===href?'active':''}><Icon/> {label}</Link>)}</nav><button className="admin-logout" onClick={logout}><LogOut/> Sign out</button></aside><main className="admin-main"><header className="admin-topbar"><div className="breadcrumbs">Tournament HQ <span>/</span> <strong>{title}</strong></div><span className="eyebrow">BACKEND CONNECTED WORKSPACE</span></header><section className="admin-content"><div className="admin-page-heading"><div><div className="eyebrow">PIPELINE · 2026 SEASON</div><h1>{title}</h1><p>{descriptions[section] ?? 'Tournament administration.'}</p></div>{canCreate&&<button className="button-primary" onClick={()=>{setEditing(null);setFormError('');setFormOpen(true)}}><Plus/> {section==='users'?'Invite administrator':section==='players'?'Register player':section==='fixtures'?'Create fixture':section==='announcements'?'New announcement':'Create record'}</button>}</div>
    {notice&&<div className="admin-notice" role="status">{notice}<button onClick={()=>setNotice('')} aria-label="Dismiss">×</button></div>}
    {section==='overview' ? summaryLoading ? <LoadingState/> : summaryError ? <ErrorState error={summaryError} retry={()=>refreshSummary()}/> : !summary ? <div className="empty-state">Dashboard information is not available.</div> : <><div className="stats-grid">{([{label:'Teams',value:summary.teams,Icon:Shield},{label:'Players',value:summary.players,Icon:Users},{label:'Matches',value:summary.matches,Icon:Swords},{label:'Goals',value:summary.goals,Icon:Trophy}]).map(({label,value,Icon})=><div className="stat-card" key={label}><Icon/><span>{label}</span><strong>{value}</strong></div>)}</div><div className="admin-grid"><section className="panel admin-table-panel"><h2>Upcoming fixtures</h2>{summary.upcoming.length?summary.upcoming.map(match=><MatchRow key={match.id} match={match} teams={teamOptions} />):<p className="empty-state">No upcoming fixtures are available.</p>}</section><section className="panel admin-table-panel"><h2>Recent activity</h2>{summary.recentActivity.length?summary.recentActivity.map(log=><div className="generic-row" key={log.id}><Activity/><div className="generic-main"><b>{log.action}</b><span>{log.actor} · {log.resource}</span></div><time>{new Date(log.createdAt).toLocaleString()}</time></div>):<p className="empty-state">No administrative activity is available.</p>}</section></div><section className="panel admin-table-panel"><h2>Recent confirmed results</h2>{summary.recentResults.length?summary.recentResults.map(match=><MatchRow key={match.id} match={match} teams={teamOptions} />):<p className="empty-state">No confirmed results are available.</p>}</section></> : section==='standings' ? <AdminStandingsEditor data={data as never} loading={isLoading} error={error} refresh={()=>refreshRecords()} /> : section==='scorers' ? <AdminScorersEditor rows={records as never} loading={isLoading} error={error} refresh={()=>refreshRecords()} /> : section==='discipline' ? <AdminDisciplineEditor rows={records as never} matches={matchOptions} loading={isLoading} error={error} refresh={()=>refreshRecords()} /> : section==='matches' ? <AdminMatchManager rows={records as Match[]} teams={teamOptions} players={playerOptions} loading={isLoading} error={error} refresh={()=>refreshRecords()} /> : section==='community' ? <CommunityModeration /> : section==='settings' ? <SettingsPanel data={data as never} loading={isLoading} error={error} refresh={()=>refreshRecords()} /> : isLoading ? <LoadingState/> : error ? <ErrorState error={error} retry={()=>refreshRecords()}/> : section==='scorers' ? <ScorersTable rows={records as unknown as TopScorer[]}/> : section==='audit-logs' ? <AuditTable rows={records as unknown as AuditLog[]} query={query} setQuery={setQuery}/> : <section className="panel admin-table-panel"><div className="table-toolbar"><label className="search-field"><Search/><input aria-label={`Search ${title}`} value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}} placeholder={`Search ${title.toLowerCase()}…`}/></label><div className="toolbar-actions"><select aria-label="Filter records" value={statusFilter} onChange={e=>{setStatusFilter(e.target.value);setPage(1)}}><option value="all">All records</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="published">Published</option><option value="draft">Draft</option><option value="scheduled">Scheduled</option><option value="live">Live</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option></select><button className="button-outline" onClick={()=>setSortDesc(value=>!value)}>Sort {sortDesc?'Z–A':'A–Z'}</button><span className="muted">{filtered.length} records</span></div></div>{!filtered.length?<div className="empty-state">No records match this view.</div>:<div className="table-wrap"><table className="standings-table admin-data-table"><thead><tr><th>RECORD</th><th>DETAILS</th><th>STATUS / STATISTICS</th><th>ACTIONS</th></tr></thead><tbody>{visible.map(row=><tr key={row.id}><td><div className="admin-record-identity">{section==='teams'&&typeof row.logoUrl==='string'&&row.logoUrl&&<span className="admin-record-thumb" role="img" aria-label={String(row.name)+' logo'} style={{backgroundImage:'url("'+row.logoUrl+'")'}}/>}{section==='players'&&typeof row.photoUrl==='string'&&row.photoUrl&&<span className="admin-record-thumb is-player" role="img" aria-label={String(row.name)+' photograph'} style={{backgroundImage:'url("'+row.photoUrl+'")'}}/>}{section==='announcements'&&typeof row.imageUrl==='string'&&row.imageUrl&&<span className="admin-record-thumb is-news" role="img" aria-label={String(row.title)+' image'} style={{backgroundImage:'url("'+row.imageUrl+'")'}}/>}<b>{pretty(row.name??row.title??row.id)}</b></div></td><td>{section==='players'?`${teamOptions.find(team=>team.id===String(row.teamId))?.name??'Team'} · #${pretty(row.number)}`:section==='matches'||section==='fixtures'?`${teamOptions.find(team=>team.id===String(row.homeId))?.name??pretty(row.homeId)} v ${teamOptions.find(team=>team.id===String(row.awayId))?.name??pretty(row.awayId)} · ${pretty(row.date)} ${pretty(row.time)}`:section==='announcements'?pretty(row.body):section==='users'?pretty(row.email):pretty(row.teamId??row.round??row.resource??'—')}</td><td>{section==='teams'?pretty(row.active):section==='players'?`${pretty(row.goals)} goals · ${pretty(row.appearances)} apps`:section==='matches'||section==='fixtures'?`${pretty(row.status)}${row.homeScore!=null?` · ${row.homeScore}–${pretty(row.awayScore)}`:''}`:section==='announcements'?pretty(row.published?'Published':'Draft'):section==='users'?`${pretty(row.role)} · ${pretty(row.active)}`:pretty(row.createdAt??'—')}</td><td><div className="record-actions">{section==='teams'&&<button className="button-outline" onClick={()=>toggleTeam(row)}>{row.active?'Deactivate':'Activate'}</button>}{(section==='matches'||section==='fixtures')&&row.status==='scheduled'&&<button className="button-outline" onClick={()=>action(row,'start')}>Start</button>}{(section==='matches'||section==='fixtures')&&['scheduled','live'].includes(String(row.status))&&<button className="button-outline" onClick={()=>action(row,'complete')}>Complete</button>}{section==='fixtures'&&row.status==='scheduled'&&<button className="button-outline" onClick={()=>cancelFixture(row)}>Cancel</button>}{section==='matches'&&['scheduled','live'].includes(String(row.status))&&<><button className="button-outline" onClick={()=>recordMatchEvent(row)}>Record event</button><button className="button-primary" onClick={()=>enterMatchResult(row)}>Enter result</button></>}{(section==='matches'||section==='fixtures')&&<button className="button-outline" onClick={()=>editMatchStory(row)}>Match story</button>}{(section==='matches'||section==='fixtures')&&<button className="button-outline" onClick={()=>chooseMatchImage(row)}>Add gallery photos</button>}{section==='matches'&&row.status==='completed'&&<button className="button-outline" onClick={()=>correctMatchScore(row)}>Correct score</button>}{section==='announcements'&&<button className="button-outline" onClick={()=>action(row,row.published?'unpublish':'publish')}>{row.published?'Unpublish':'Publish'}</button>}{canCreate&&<button className="button-outline" onClick={()=>{setEditing(row);setFormError('');setFormOpen(true)}}>Edit</button>}{canCreate&&<button className="button-outline" onClick={()=>remove(row)}>Delete</button>}</div></td></tr>)}</tbody></table></div>}<div className="table-footer"><span>Page {page} of {Math.max(1,Math.ceil(filtered.length/pageSize))}</span><div><button disabled={page<=1} onClick={()=>setPage(p=>p-1)}>Previous</button><button disabled={page*pageSize>=filtered.length} onClick={()=>setPage(p=>p+1)}>Next</button></div></div></section>}
    {formOpen&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setFormOpen(false)}}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="record-form-title"><button className="modal-close" onClick={()=>setFormOpen(false)} aria-label="Close">×</button><div className="eyebrow">TOURNAMENT MANAGEMENT</div><h2 id="record-form-title">{editing?'Edit':'Create'} {section==='teams'?'team':section==='players'?'player':section==='fixtures'?'fixture':section==='matches'?'match':section==='announcements'?'announcement':'administrator invitation'}</h2>{editImageUrl&&<div className="admin-current-image"><span className="eyebrow">{editImageLabel}</span><div role="img" aria-label={editImageLabel} style={{backgroundImage:'url("'+editImageUrl+'")'}}/></div>}{editGallery.length>0&&<div className="admin-current-gallery"><span className="eyebrow">Current gallery · {editGallery.length} photo(s)</span><div>{editGallery.map((url,index)=><span key={url} role="img" aria-label={'Gallery photo '+(index+1)} style={{backgroundImage:'url("'+url+'")'}}/>)}</div><small>New uploads are added to the existing gallery. Maximum 12 photos per item.</small></div>}<form onSubmit={save} className="admin-record-form">{fields.map(field=><label key={field.name}>{field.label}{field.type==='textarea'?<textarea name={field.name} required defaultValue={pretty(editing?.[field.name])==='—'?'':pretty(editing?.[field.name])}/>:field.type==='checkbox'?<input name={field.name} type="checkbox" defaultChecked={editing?Boolean(editing[field.name]):field.name==='active'} />:field.type==='category'?<select name="category" required defaultValue={editing?pretty(editing.category):'general'}><option value="match_report">Match report</option><option value="team_news">Team news</option><option value="tournament_update">Tournament update</option><option value="general">General</option></select>:field.name==='role'?<select name="role" required defaultValue={editing?pretty(editing.role):'match_manager'}><option value="super_admin">Super Admin</option><option value="tournament_admin">Tournament Admin</option><option value="match_manager">Match Manager</option><option value="statistician">Statistics Manager</option><option value="content_manager">Content Manager</option></select>:field.type==='file'?<input name={field.name} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple={field.name==='imageFiles'}/>:(['teamId','homeId','awayId'].includes(field.name)?<select name={field.name} required defaultValue={editing?pretty(editing[field.name]):''}><option value="">Choose a team</option>{teamOptions.filter(team=>team.active).map(team=><option key={team.id} value={team.id}>{team.name}</option>)}</select>:<input name={field.name} type={field.type??'text'} required={!['initials','imageUrl','imageAlt','photoUrl','matchId','photoFile','imageFile','imageFiles','logoFile','logoUrl'].includes(field.name)} defaultValue={editing?pretty(editing[field.name]):''}/>)}</label>)}{formError&&<p className="form-error" role="alert">{formError}</p>}<button className="button-primary" disabled={pending}>{pending?'Saving…':'Save to backend'}</button></form></section></div>}
    </section></main></div>
}
function MatchRow({match,teams}: {match:Match; teams:Team[]}) { const names = new Map(teams.map(team => [team.id, team.name])); return <div className="generic-row"><CalendarDays/><div className="generic-main"><b>{names.get(match.homeId) ?? 'Home team'} vs {names.get(match.awayId) ?? 'Away team'}</b><span>{match.date} · {match.time} · {match.venue}</span></div><span className="participation">{match.status==='completed'?`${match.homeScore}–${match.awayScore}`:match.status}</span></div> }
function StandingsTable({rows}:{rows:LeagueStanding[]}){return <RecordTable empty="Standings have not been returned by the backend." headers={['POS','TEAM','P','W','D','L','GF','GA','GD','PTS']} rows={rows.map(r=>[r.position,r.team.name,r.played,r.wins,r.draws,r.losses,r.gf,r.ga,r.gd,r.points])}/>}
function ScorersTable({rows}:{rows:TopScorer[]}){return <RecordTable empty="Goal scorer records are not available." headers={['PLAYER','TEAM','APPS','GOALS']} rows={rows.map(r=>[r.name,r.team.name,r.appearances ?? '—',r.goals])}/>}
function DisciplineTable({rows}:{rows:DisciplineRecord[]}){return <RecordTable empty="Disciplinary records are not available." headers={['PLAYER','TEAM','YELLOW','RED']} rows={rows.map(r=>[r.name,r.team.name,r.yellow,r.red])}/>}
function AuditTable({rows,query,setQuery}:{rows:AuditLog[];query:string;setQuery:(q:string)=>void}){const visible=rows.filter(r=>JSON.stringify(r).toLowerCase().includes(query.toLowerCase()));return <><label className="search-field"><Search/><input aria-label="Search audit logs" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search audit log"/></label><RecordTable empty="No audit records have been returned." headers={['TIME','ACTOR','ACTION','RESOURCE']} rows={visible.map(r=>[new Date(r.createdAt).toLocaleString(),r.actor,r.action,`${r.resource} ${r.resourceId}`])}/></>}
function RecordTable({headers,rows,empty}:{headers:string[];rows:(string|number)[][];empty:string}){return <section className="panel admin-table-panel"><div className="table-wrap"><table className="standings-table"><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={i}>{row.map((cell,j)=><td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>{!rows.length&&<p className="empty-state">{empty}</p>}</section>}
function SettingsPanel({data,loading,error,refresh}:{data?:unknown;loading:boolean;error:unknown;refresh:()=>void}) {
  const [message,setMessage]=useState('')
  const [pending,setPending]=useState(false)
  const settings=data as {tournament?:{name?:string;tagline?:string;venue?:string;startDate?:string;kickOff?:string;status?:'upcoming'|'ongoing'|'completed';format?:string};points?:{win?:number;draw?:number;loss?:number};tieBreakers?:string[];contactEmail?:string;organizerPhone?:string;rules?:string}|undefined
  if(loading)return <LoadingState/>
  if(error)return <ErrorState error={error} retry={refresh}/>
  if(!settings)return <div className="empty-state">Tournament settings are unavailable.</div>
  async function submit(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form=new FormData(event.currentTarget)
    const input={
      tournament:{
        name:String(form.get('name')??''),
        tagline:String(form.get('tagline')??''),
        venue:String(form.get('venue')??''),
        startDate:String(form.get('startDate')??''),
        kickOff:String(form.get('kickOff')??''),
        status:String(form.get('status')??'upcoming'),
        format:String(form.get('format')??'')
      },
      points:{win:form.get('win'),draw:form.get('draw'),loss:form.get('loss')},
      tieBreakers:String(form.get('tieBreakers')??'points,goalDifference,goalsFor').split(',').map(value=>value.trim()).filter(Boolean),
      contactEmail:String(form.get('contactEmail')??''),
      organizerPhone:String(form.get('organizerPhone')??''),
      rules:String(form.get('rules')??'')
    }
    const parsed=tournamentSettingsSchema.safeParse(input)
    if(!parsed.success){setMessage(parsed.error.issues[0]?.message??'Check the tournament settings.');return}
    setPending(true);setMessage('')
    try{await api.settings.update(parsed.data);setMessage('Tournament settings saved. Public pages will refresh automatically.');refresh()}
    catch(err){setMessage(err instanceof Error?err.message:'Settings could not be saved.')}
    finally{setPending(false)}
  }
  return <form className="panel settings-card admin-record-form" onSubmit={submit}>
    <h2>Tournament configuration</h2>
    <label>Tournament name<input name="name" required defaultValue={settings.tournament?.name??''}/></label>
    <label>Tournament tagline<input name="tagline" defaultValue={settings.tournament?.tagline??''}/></label>
    <label>Venue<input name="venue" required defaultValue={settings.tournament?.venue??''}/></label>
    <label>Start date<input name="startDate" type="date" required defaultValue={settings.tournament?.startDate??''}/></label>
    <label>Kick-off time<input name="kickOff" type="time" defaultValue={settings.tournament?.kickOff??'16:00'}/></label>
    <label>Tournament status<select name="status" defaultValue={settings.tournament?.status??'upcoming'}><option value="upcoming">Upcoming</option><option value="ongoing">Ongoing</option><option value="completed">Completed</option></select></label>
    <label>Competition format<input name="format" defaultValue={settings.tournament?.format??''} placeholder="For example, round_robin or knockout"/></label>
    <label>Points for a win<input name="win" type="number" min="0" max="20" required defaultValue={settings.points?.win??3}/></label>
    <label>Points for a draw<input name="draw" type="number" min="0" max="20" required defaultValue={settings.points?.draw??1}/></label>
    <label>Points for a loss<input name="loss" type="number" min="0" max="20" required defaultValue={settings.points?.loss??0}/></label>
    <label>Tie-break order<input name="tieBreakers" defaultValue={(settings.tieBreakers??['points','goalDifference','goalsFor']).join(',')} placeholder="points, goalDifference, goalsFor"/><small>Supported values: points, goalDifference, goalsFor.</small></label>
    <label>Public contact email<input name="contactEmail" type="email" defaultValue={settings.contactEmail??''}/></label>
    <label>Organizer phone number<input name="organizerPhone" defaultValue={settings.organizerPhone??'09061206522'}/></label>
    <label>Tournament rules<textarea name="rules" defaultValue={settings.rules??''}/></label>
    {message&&<p role="status">{message}</p>}
    <button className="button-primary" disabled={pending}>{pending?'Saving…':'Save configuration'}</button>
  </form>
}
