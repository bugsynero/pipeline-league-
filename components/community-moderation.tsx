'use client'

import { useState } from 'react'
import useSWR from 'swr'
import { communityApi, type ModerationSnapshot } from '@/lib/community-api'
import { AlertTriangle, Ban, Check, Flag, MessageCircle, RefreshCw, Shield, ShieldCheck, Users } from 'lucide-react'

export function CommunityModeration() {
  const { data, error, isLoading, mutate } = useSWR<ModerationSnapshot>('admin-community-moderation', () => communityApi.moderation(), { refreshInterval: 4000, revalidateOnFocus: true })
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  async function act(action: string, targetId: string, reasonRequired = false) {
    let reason = ''
    if (reasonRequired) {
      const promptText = action.includes('message') ? 'Reason for hiding this message:' : action.includes('comment') ? 'Reason for hiding this discussion comment:' : 'Reason for this member moderation action:'
      const value = window.prompt(promptText)
      if (!value || value.trim().length < 5) return
      reason = value.trim()
    }
    setBusy(true)
    setNotice('')
    try {
      await communityApi.moderate(action, targetId, reason)
      await mutate()
      setNotice('Moderation action completed and recorded.')
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'The moderation action failed.')
    } finally { setBusy(false) }
  }

  if (isLoading && !data) return <div className="empty-state">Loading community moderation records…</div>
  if (error && !data) return <div className="empty-state" role="alert"><p>{error instanceof Error ? error.message : 'Community moderation is unavailable.'}</p><button className="button-outline" onClick={() => mutate()}><RefreshCw/> Try again</button></div>
  if (!data) return <div className="empty-state">Community moderation is unavailable.</div>

  return <div className="space-y-5">
    {notice && <div role="status" className="rounded-lg border border-stone-200 bg-white p-3 text-sm">{notice}</div>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {[{ label: 'Stored messages', value: data.totals.messages, Icon: MessageCircle }, { label: 'Community names', value: data.totals.participants, Icon: Users }, { label: 'Open reports', value: data.totals.openReports, Icon: AlertTriangle }, { label: 'News & match comments', value: data.totals.contentComments, Icon: MessageCircle }].map(({label,value,Icon}) => <div key={label} className="rounded-lg border border-stone-200 bg-white p-4"><Icon className="mb-2 h-5 w-5 text-[#B51F35]"/><div className="text-xs text-stone-500">{label}</div><strong className="text-2xl">{value}</strong></div>)}
    </div>

    <section className="rounded-lg border border-stone-200 bg-white p-4">
      <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="font-bold">Community reports</h2><p className="mt-1 text-xs text-stone-500">Review messages reported by community members.</p></div><button className="button-outline" onClick={() => mutate()}><RefreshCw/> Refresh</button></div>
      {!data.reports.length ? <p className="empty-state">No reports have been submitted.</p> : <div className="space-y-3">{data.reports.map(report => <article key={report.id} className="rounded-lg border border-stone-200 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{report.participantName}</b><span className={'rounded-full px-2 py-1 text-[10px] font-bold ' + (report.status === 'open' ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800')}>{report.status}</span></div><p className="mt-2 text-sm text-stone-700">{report.reason}</p><p className="mt-1 text-[10px] text-stone-400">Reported by {report.reporterName} · {new Date(report.createdAt).toLocaleString()}</p>{report.status === 'open' && <div className="mt-3 flex flex-wrap gap-2"><button disabled={busy} className="button-outline" onClick={() => act('resolve_report', report.id)}><Check/> Resolve report</button><button disabled={busy} className="button-outline" onClick={() => act('remove_message', report.messageId, true)}>Hide reported message</button></div>}</article>)}</div>}
    </section>

    <section className="rounded-lg border border-stone-200 bg-white p-4">
      <div className="mb-4 flex items-center gap-2"><Shield className="h-5 w-5 text-[#B51F35]"/><div><h2 className="font-bold">Member management</h2><p className="mt-1 text-xs text-stone-500">Flag accounts for review, or block and restore chat access.</p></div></div>
      <div className="space-y-2">{data.participants.map(person => <article key={person.id} className="flex flex-col gap-3 rounded-lg border border-stone-200 p-3 sm:flex-row sm:items-center sm:justify-between"><div><b className="text-sm">{person.name}</b><div className="mt-1 flex flex-wrap gap-2 text-[10px]">{person.flagged && <span className="rounded bg-amber-50 px-2 py-1 font-bold text-amber-800">Flagged: {person.flagReason}</span>}{person.blocked && <span className="rounded bg-red-50 px-2 py-1 font-bold text-red-700">Blocked: {person.blockedReason}</span>}{person.removed && <span className="rounded bg-red-50 px-2 py-1 font-bold text-red-800">Removed: {person.removedReason}</span>}{!person.flagged && !person.blocked && !person.removed && <span className="text-stone-500">No active restrictions</span>}</div><small className="mt-1 block text-[10px] text-stone-400">Last active {person.lastSeenAt ? new Date(person.lastSeenAt).toLocaleString() : 'not available'}</small></div><div className="flex flex-wrap gap-2">{person.flagged ? <button disabled={busy} className="button-outline" onClick={() => act('unflag_user', person.id)}><ShieldCheck/> Clear flag</button> : <button disabled={busy} className="button-outline" onClick={() => act('flag_user', person.id, true)}><Flag/> Flag</button>}{person.blocked ? <button disabled={busy} className="button-outline" onClick={() => act('unblock_user', person.id)}>Unblock</button> : <button disabled={busy} className="button-outline" onClick={() => act('block_user', person.id, true)}><Ban/> Block</button>}{person.removed ? <button disabled={busy} className="button-outline" onClick={() => act('restore_user', person.id)}>Restore member</button> : <button disabled={busy} className="button-outline" onClick={() => act('remove_user', person.id, true)}>Remove from chat</button>}</div></article>)}</div>
    </section>

    <section className="rounded-lg border border-stone-200 bg-white p-4">
      <div className="mb-4 flex items-center gap-2"><MessageCircle className="h-5 w-5 text-[#B51F35]"/><div><h2 className="font-bold">News & fixture comment monitor</h2><p className="mt-1 text-xs text-stone-500">Review discussions attached to individual announcements and fixtures. Hiding a comment keeps its original text in the database and audit trail.</p></div></div>
      {!data.contentComments.length ? <p className="empty-state">No content comments yet.</p> : <div className="space-y-3">{data.contentComments.map(comment => <article key={comment.id} className="rounded-lg border border-stone-200 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{comment.authorName}</b><small className="text-[10px] text-stone-400">{comment.contentType === 'match' ? 'Fixture / match' : 'Announcement'} · {new Date(comment.createdAt).toLocaleString()}</small></div><p className="mt-2 whitespace-pre-wrap break-words text-sm text-stone-700">{comment.content}</p>{comment.mentions.length > 0 && <p className="mt-2 text-[10px] font-bold text-[#8b293e]">Tagged: {comment.mentions.map(person => '@' + person.name).join(' · ')}</p>}<div className="mt-3 flex items-center justify-between gap-2"><small className="text-[10px] text-stone-500">{comment.removed ? 'Hidden from public discussion' : 'Visible to community'} · ID {comment.contentId.slice(-6)}</small>{comment.removed ? <button disabled={busy} className="button-outline" onClick={() => act('restore_content_comment', comment.id)}><ShieldCheck/> Restore comment</button> : <button disabled={busy} className="button-outline" onClick={() => act('remove_content_comment', comment.id, true)}>Hide comment</button>}</div></article>)}</div>}
    </section>

    <section className="rounded-lg border border-stone-200 bg-white p-4">
      <div className="mb-4 flex items-center gap-2"><MessageCircle className="h-5 w-5 text-[#B51F35]"/><div><h2 className="font-bold">Live message monitor</h2><p className="mt-1 text-xs text-stone-500">Recent public messages update automatically. Hiding a message never deletes its stored content.</p></div></div>
      {!data.messages.length ? <p className="empty-state">No messages yet.</p> : <div className="space-y-3">{data.messages.map(message => <article key={message.id} className="rounded-lg border border-stone-200 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-sm">{message.authorName}</b><small className="text-[10px] text-stone-400">{new Date(message.createdAt).toLocaleString()}</small></div><p className="mt-2 whitespace-pre-wrap break-words text-sm text-stone-700">{message.content}</p>{message.teamTags.length > 0 && <p className="mt-2 text-[10px] font-bold text-[#8b293e]">{message.teamTags.map(team => '@' + team.name).join(' · ')}</p>}<div className="mt-3 flex flex-wrap items-center justify-between gap-2"><small className="text-[10px] text-stone-500">{message.reportCount} report(s) · {message.removed ? 'Hidden from public chat' : 'Visible to community'}</small>{message.removed ? <button disabled={busy} className="button-outline" onClick={() => act('restore_message', message.id)}><ShieldCheck/> Restore visibility</button> : <button disabled={busy} className="button-outline" onClick={() => act('remove_message', message.id, true)}>Remove from public view</button>}</div></article>)}</div>}
    </section>
  </div>
}
