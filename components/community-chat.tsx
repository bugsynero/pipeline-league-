'use client'

import Link from 'next/link'
import { FormEvent, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Flag, MessageCircle, Send, ShieldCheck, Smile, Users, X } from 'lucide-react'
import { api } from '@/lib/services/api'
import { communityApi, type CommunityMessage, type CommunityParticipant } from '@/lib/community-api'
import type { Team } from '@/lib/types'

const SESSION_KEY = 'pipeline-community-session'
const REACTION_OPTIONS = ['👍', '❤️', '👋', '🙏', '👏', '💪', '😂', '😮', '⚽']

function mergeMessages(current: CommunityMessage[], incoming: CommunityMessage[]) {
  const merged = new Map<string, CommunityMessage>()
  for (const message of [...current, ...incoming]) merged.set(message.id, message)
  return [...merged.values()].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
}

export function CommunityChat() {
  const [token, setToken] = useState('')
  const [participant, setParticipant] = useState<CommunityParticipant | null>(null)
  const [booting, setBooting] = useState(true)
  const [name, setName] = useState('')
  const [messages, setMessages] = useState<CommunityMessage[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [content, setContent] = useState('')
  const [selectedTeam, setSelectedTeam] = useState('')
  const [taggedTeams, setTaggedTeams] = useState<Team[]>([])
  const [teams, setTeams] = useState<Team[]>([])
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState('')
  const [enterError, setEnterError] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const initialPageLoaded = useRef(false)
  const newestId = messages[messages.length - 1]?.id

  useEffect(() => {
    let active = true
    const stored = window.localStorage.getItem(SESSION_KEY) ?? ''
    setToken(stored)
    if (!stored) { setBooting(false); return }
    communityApi.session(stored).then(result => {
      if (!active) return
      if (result.participant) setParticipant(result.participant)
      else { window.localStorage.removeItem(SESSION_KEY); setToken('') }
    }).catch(() => {
      if (active) setNotice('Your community session could not be checked. Please refresh the page.')
    }).finally(() => { if (active) setBooting(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    let active = true
    api.teams.list().then(list => { if (active) setTeams(list.filter(team => team.active)) }).catch(() => { if (active) setTeams([]) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!token || !participant) return
    let active = true
    const load = async () => {
      try {
        const page = await communityApi.messages(token)
        if (!active) return
        if (page.participant) setParticipant(page.participant)
        setMessages(current => mergeMessages(current, page.items))
        if (!initialPageLoaded.current) { setHasMore(page.hasMore); initialPageLoaded.current = true }
      } catch (error) {
        if (active) setNotice(error instanceof Error ? error.message : 'New messages could not be loaded.')
      }
    }
    void load()
    const interval = window.setInterval(() => { void load() }, 3000)
    return () => { active = false; window.clearInterval(interval) }
  }, [token, participant?.id])

  useEffect(() => {
    if (newestId) bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [newestId])

  async function enter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setEnterError('')
    try {
      const result = await communityApi.enter(name.trim())
      window.localStorage.setItem(SESSION_KEY, result.token)
      setToken(result.token)
      setParticipant(result.participant)
      initialPageLoaded.current = false
      setName('')
    } catch (error) {
      setEnterError(error instanceof Error ? error.message : 'Your community session could not be created.')
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token || !content.trim() || sending) return
    setSending(true)
    setNotice('')
    try {
      const result = await communityApi.send(token, content.trim(), taggedTeams.map(team => team.id))
      setMessages(current => mergeMessages(current, [result.item]))
      setContent('')
      setTaggedTeams([])
      setSelectedTeam('')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Your message could not be sent.')
    } finally {
      setSending(false)
    }
  }

  async function react(message: CommunityMessage, emoji: string) {
    if (!token || message.removed) return
    try { await communityApi.react(token, message.id, emoji); const page = await communityApi.messages(token); setMessages(current => mergeMessages(current, page.items)) }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Reaction could not be saved.') }
  }

  async function report(message: CommunityMessage) {
    const reason = window.prompt('Why are you reporting this message?')
    if (!reason || reason.trim().length < 5) return
    try { await communityApi.report(token, message.id, reason.trim()); setNotice('Thank you. Your report has been sent to the moderators.') }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Your report could not be submitted.') }
  }

  async function loadOlder() {
    const oldest = messages[0]
    if (!token || !oldest || loadingOlder) return
    setLoadingOlder(true)
    try {
      const page = await communityApi.messages(token, oldest.createdAt)
      setMessages(current => mergeMessages(page.items, current))
      setHasMore(page.hasMore)
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Older messages could not be loaded.') }
    finally { setLoadingOlder(false) }
  }

  function leaveChat() {
    window.localStorage.removeItem(SESSION_KEY)
    setToken('')
    setParticipant(null)
    setMessages([])
    setHasMore(false)
    initialPageLoaded.current = false
    setNotice('')
  }

  return <main className="min-h-screen bg-[#F8F4F3] text-[#3F1420]">
    <header className="sticky top-0 z-20 border-b border-[#e8e5dc] bg-[#fbf9f5]/95 px-4 py-3 backdrop-blur sm:px-8">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
        <Link href="/" className="flex items-center gap-2 text-sm font-bold tracking-[.16em]"><span className="grid h-10 w-10 place-items-center rounded-sm bg-[#591C2B] text-white"><MessageCircle/></span><span>PIPELINE <small className="block text-[9px] font-medium tracking-[.13em] text-stone-500">COMMUNITY CHAT</small></span></Link>
        <nav className="flex items-center gap-3 text-xs font-semibold"><Link href="/" className="text-stone-600 hover:text-[#B51F35]"><ArrowLeft className="mr-1 inline h-4 w-4"/> Tournament home</Link>{participant && <button type="button" onClick={leaveChat} className="rounded border border-stone-300 px-3 py-2">Change name</button>}</nav>
      </div>
    </header>

    <section className="mx-auto grid max-w-6xl gap-5 px-4 py-7 lg:grid-cols-[minmax(0,1fr)_280px] sm:px-8">
      <div className="overflow-hidden rounded-xl border border-[#e8dfe0] bg-white shadow-sm">
        <div className="bg-[#591C2B] px-5 py-5 text-white sm:px-7">
          <div className="flex items-center justify-between gap-3"><div><div className="mb-2 flex items-center gap-2 text-[10px] font-bold tracking-[.2em] text-[#e7bd86]"><span className="h-2 w-2 rounded-full bg-emerald-400"/> OPEN TO THE TOURNAMENT COMMUNITY</div><h1 className="font-serif text-3xl sm:text-4xl">The Matchday Stand</h1><p className="mt-2 max-w-2xl text-sm text-white/75">Discuss the teams, performances, match outcomes, refereeing decisions and tournament activities respectfully.</p></div><div className="hidden rounded-lg border border-white/20 p-3 sm:block"><Users className="h-6 w-6"/></div></div>
        </div>

        {!booting && !participant ? <div className="mx-auto max-w-md px-5 py-10 sm:px-8"><div className="mb-3 text-xs font-bold tracking-[.18em] text-[#B51F35]">JOIN THE CONVERSATION</div><h2 className="text-2xl font-bold">What should the community call you?</h2><p className="mt-2 text-sm leading-6 text-stone-600">Enter a display name to join. Your name will appear beside your messages for everyone in the chat. No tournament account is required.</p><form onSubmit={enter} className="mt-6 space-y-3"><label className="block text-xs font-bold">Display name<input value={name} onChange={event => setName(event.target.value)} required minLength={2} maxLength={28} autoComplete="nickname" placeholder="e.g. Pipeline Fan" className="mt-2 w-full rounded-lg border border-stone-300 px-4 py-3 text-sm outline-none focus:border-[#B51F35]"/></label>{enterError && <p role="alert" className="text-sm text-red-700">{enterError}</p>}<button disabled={name.trim().length < 2} className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#B51F35] px-4 py-3 text-sm font-bold text-white disabled:opacity-50">Enter the live chat <Send className="h-4 w-4"/></button></form><p className="mt-5 text-xs leading-5 text-stone-500">Keep discussions respectful. Moderators can flag or block accounts that break community rules.</p></div>
        : booting ? <div className="px-6 py-12 text-center text-sm text-stone-500">Preparing your community session…</div>
        : participant ? <div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 px-5 py-3"><div className="text-xs text-stone-600">Posting as <b className="text-[#591C2B]">{participant.name}</b>{participant.flagged && <span className="ml-2 rounded bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-800">UNDER MODERATOR REVIEW</span>}</div><span className="text-[10px] text-stone-500">Messages refresh automatically</span></div>
          {participant.blocked || participant.removed ? <div className="m-5 rounded-lg border border-red-200 bg-red-50 p-5 text-sm text-red-800"><b>{participant.removed ? 'Removed from community chat' : 'Chat access blocked'}</b><p className="mt-2">{participant.removed ? participant.removedReason || 'A moderator has removed this guest session from the community.' : participant.blockedReason || 'A moderator has blocked this community session.'} Contact the tournament organizers if you believe this is a mistake.</p></div> : <div>
            <div className="max-h-[62vh] min-h-[360px] space-y-4 overflow-y-auto bg-[#fbfaf8] p-4 sm:p-6">
              {hasMore && <div className="text-center"><button type="button" onClick={loadOlder} disabled={loadingOlder} className="rounded-full border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-600">{loadingOlder ? 'Loading older messages…' : 'Load older conversation'}</button></div>}
              {!messages.length && <div className="py-16 text-center"><MessageCircle className="mx-auto mb-3 h-8 w-8 text-stone-300"/><b className="text-sm">Start the conversation</b><p className="mt-2 text-xs text-stone-500">Talk about the latest match or tag one of the registered teams.</p></div>}
              {messages.map(message => <article key={message.id} className="max-w-3xl rounded-xl border border-stone-200 bg-white p-4 shadow-[0_2px_10px_rgba(44,20,27,.035)]">
                <div className="flex items-center justify-between gap-3"><div className="flex min-w-0 items-center gap-2"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#f3e8e9] text-xs font-bold text-[#7a2639]">{message.authorName.slice(0,1).toUpperCase()}</span><b className="truncate text-sm">{message.authorName}</b></div><time className="shrink-0 text-[10px] text-stone-400">{new Date(message.createdAt).toLocaleString('en-NG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time></div>
                <p className={'mt-3 whitespace-pre-wrap break-words text-sm leading-6 ' + (message.removed ? 'italic text-stone-400' : 'text-stone-700')}>{message.content}</p>
                {!!message.teamTags.length && <div className="mt-3 flex flex-wrap gap-2">{message.teamTags.map(team => <span key={team.teamId} className="rounded-full bg-[#f7e9eb] px-3 py-1 text-[10px] font-bold text-[#8b293e]">@{team.name}</span>)}</div>}
                {!message.removed && <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-stone-100 pt-3"><div className="flex flex-wrap gap-1">{REACTION_OPTIONS.map(emoji => { const reaction = message.reactions.find(item => item.emoji === emoji); return <button key={emoji} type="button" onClick={() => react(message, emoji)} aria-label={'React ' + emoji} aria-pressed={Boolean(reaction?.reacted)} className={'rounded-full border px-2 py-1 text-xs ' + (reaction?.reacted ? 'border-[#B51F35] bg-[#fbecee]' : 'border-stone-200 bg-white hover:bg-stone-50')}>{emoji}{reaction ? ' ' + reaction.count : ''}</button> })}</div>{message.participantId !== participant.id && <button type="button" onClick={() => report(message)} className="ml-auto flex items-center gap-1 text-[10px] font-semibold text-stone-500 hover:text-red-700"><Flag className="h-3 w-3"/> Report</button>}</div>}
              </article>)}
              <div ref={bottomRef}/>
            </div>
            <form onSubmit={send} className="border-t border-stone-200 bg-white p-4 sm:p-5">
              <div className="mb-3 flex flex-wrap items-center gap-2"><label className="text-[10px] font-bold uppercase tracking-wider text-stone-500">Tag a team</label><select value={selectedTeam} onChange={event => { setSelectedTeam(event.target.value); const team = teams.find(item => item.id === event.target.value); if (team && !taggedTeams.some(item => item.id === team.id)) setTaggedTeams(current => [...current, team].slice(0,5)) }} className="max-w-[240px] rounded-md border border-stone-300 px-2 py-2 text-xs"><option value="">Choose registered team</option>{teams.filter(team => !taggedTeams.some(tag => tag.id === team.id)).map(team => <option key={team.id} value={team.id}>{team.name}</option>)}</select>{taggedTeams.map(team => <button key={team.id} type="button" onClick={() => setTaggedTeams(current => current.filter(item => item.id !== team.id))} className="flex items-center gap-1 rounded-full bg-[#f7e9eb] px-3 py-1 text-[10px] font-bold text-[#8b293e]">@{team.name}<X className="h-3 w-3"/></button>)}</div>
              <div className="flex items-end gap-2"><textarea value={content} onChange={event => setContent(event.target.value)} rows={2} maxLength={1000} placeholder="Share your thoughts about the match, players, referee or tournament…" className="min-h-[74px] flex-1 resize-y rounded-lg border border-stone-300 px-4 py-3 text-sm outline-none focus:border-[#B51F35]"/><button type="submit" disabled={sending || !content.trim()} className="flex h-11 items-center gap-2 rounded-lg bg-[#B51F35] px-4 text-xs font-bold text-white disabled:opacity-50">{sending ? 'Sending…' : 'Send'}<Send className="h-4 w-4"/></button></div>
              <div className="mt-2 flex items-center justify-between text-[10px] text-stone-400"><span>Be fair to players, teams, officials and other supporters.</span><span>{content.length}/1000</span></div>
            </form>
          </div>}
        </div> : null}
      </div>

      <aside className="space-y-4">
        <div className="rounded-xl border border-[#e8dfe0] bg-white p-5"><div className="mb-3 flex items-center gap-2 text-[#B51F35]"><ShieldCheck className="h-5 w-5"/><b className="text-sm">Community standards</b></div><ul className="space-y-3 text-xs leading-5 text-stone-600"><li>Debate decisions and performances without personal attacks.</li><li>Do not post threats, abuse, spam or private information.</li><li>Respect players, referees, teams and supporters.</li><li>Use the report action when a message breaks the rules.</li><li>Moderators may flag members, hide messages or block access.</li></ul></div>
        <div className="rounded-xl border border-[#e8dfe0] bg-white p-5"><div className="mb-3 flex items-center gap-2 text-[#B51F35]"><Users className="h-5 w-5"/><b className="text-sm">How this chat works</b></div><p className="text-xs leading-5 text-stone-600">Messages are stored in the tournament database and remain in the conversation history. The chat checks for new posts every few seconds. Moderator removals hide a message from public view but retain its original record for accountability.</p></div>
        {participant && <div className="rounded-xl border border-[#e8dfe0] bg-white p-5"><div className="mb-2 flex items-center gap-2 text-[#B51F35]"><Smile className="h-5 w-5"/><b className="text-sm">Your community profile</b></div><p className="text-sm font-bold">{participant.name}</p><p className="mt-1 text-xs text-stone-500">Your display name is visible to other community members.</p></div>}
      </aside>
      {notice && <div role="status" className="fixed bottom-4 left-1/2 z-30 w-[min(92vw,520px)] -translate-x-1/2 rounded-lg border border-stone-200 bg-white px-4 py-3 text-sm shadow-xl">{notice}<button className="ml-3 float-right font-bold" onClick={() => setNotice('')}>×</button></div>}
    </section>
  </main>
}
