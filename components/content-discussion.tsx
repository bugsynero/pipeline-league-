'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { MessageCircle, Send, ThumbsUp, UserRound } from 'lucide-react'
import { communityApi, type CommunityParticipant } from '@/lib/community-api'
import { communityContentApi, type ContentDiscussionSnapshot, type DiscussionComment, type DiscussableContentType } from '@/lib/community-content-api'

const SESSION_KEY = 'pipeline-community-session'
const QUICK_REACTIONS = ['👍', '❤️', '👏', '💪', '🙏']

export function ContentDiscussion({ type, contentId, compact = false }: { type: DiscussableContentType; contentId: string; compact?: boolean }) {
  const [token, setToken] = useState('')
  const [participant, setParticipant] = useState<CommunityParticipant | null>(null)
  const [snapshot, setSnapshot] = useState<ContentDiscussionSnapshot | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [displayName, setDisplayName] = useState('')
  const [comment, setComment] = useState('')
  const [mentionIds, setMentionIds] = useState<string[]>([])
  const [mentionChoice, setMentionChoice] = useState('')
  const [notice, setNotice] = useState('')
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    const stored = window.localStorage.getItem(SESSION_KEY) ?? ''
    if (!stored) return
    setToken(stored)
    communityApi.session(stored).then(result => {
      if (result.participant) setParticipant(result.participant)
      else window.localStorage.removeItem(SESSION_KEY)
    }).catch(() => setNotice('Your community session could not be checked.'))
  }, [])

  async function refresh() {
    try {
      const result = await communityContentApi.get(type, contentId, token || undefined)
      setSnapshot(result)
      if (result.participant) setParticipant(result.participant)
      setLoadError('')
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Discussion is temporarily unavailable.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const result = await communityContentApi.get(type, contentId, token || undefined)
        if (!active) return
        setSnapshot(result)
        if (result.participant) setParticipant(result.participant)
        setLoadError('')
      } catch (error) {
        if (active) setLoadError(error instanceof Error ? error.message : 'Discussion is temporarily unavailable.')
      } finally { if (active) setLoading(false) }
    }
    void load()
    if (!expanded) return () => { active = false }
    const interval = window.setInterval(() => { void load() }, 5000)
    return () => { active = false; window.clearInterval(interval) }
  }, [type, contentId, token, expanded])

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    setNotice('')
    try {
      const result = await communityApi.enter(displayName.trim())
      window.localStorage.setItem(SESSION_KEY, result.token)
      setToken(result.token)
      setParticipant(result.participant)
      setDisplayName('')
      setNotice('You have joined the discussion.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not join the discussion.')
    } finally { setBusy(false) }
  }

  async function react(emoji: string) {
    if (!token) { setExpanded(true); setNotice('Enter your display name to react or comment.'); return }
    if (participant?.blocked || participant?.removed) { setNotice('Your access to the community is restricted.'); return }
    setBusy(true)
    try {
      await communityContentApi.react(type, contentId, emoji, token)
      await refresh()
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Reaction could not be saved.') }
    finally { setBusy(false) }
  }

  async function submitComment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!token || !comment.trim() || busy) return
    setBusy(true)
    setNotice('')
    try {
      await communityContentApi.comment(type, contentId, comment.trim(), mentionIds, token)
      setComment('')
      setMentionIds([])
      setMentionChoice('')
      await refresh()
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Your comment could not be posted.') }
    finally { setBusy(false) }
  }

  function addMention(id: string) {
    const person = snapshot?.comments.find(item => item.participantId === id)
    if (!person || mentionIds.includes(id) || mentionIds.length >= 5) return
    setMentionIds(current => [...current, id])
    setComment(current => (current.trim() ? current + ' ' : '') + '@' + person.authorName + ' ')
    setMentionChoice('')
  }

  async function reactToComment(commentId: string, emoji: string) {
    if (!token) { setExpanded(true); setNotice('Enter your display name to react.'); return }
    setBusy(true)
    try { await communityContentApi.reactToComment(commentId, emoji, token); await refresh() }
    catch (error) { setNotice(error instanceof Error ? error.message : 'Comment reaction could not be saved.') }
    finally { setBusy(false) }
  }

  const uniqueCommenters = [...new Map<string, DiscussionComment>((snapshot?.comments ?? []).filter(item => !item.removed && item.participantId !== participant?.id).map(item => [item.participantId, item] as const)).values()]
  const blocked = Boolean(participant?.blocked || participant?.removed)

  return <section className={'content-discussion' + (compact ? ' is-compact' : '')}>
    <div className="content-discussion-toolbar">
      <div className="content-discussion-actions">
        <button type="button" disabled={busy} onClick={() => react('👍')} className={'content-reaction-button' + (snapshot?.myReaction === '👍' ? ' is-selected' : '')}><ThumbsUp/> Like <span>{snapshot?.reactions.find(item => item.emoji === '👍')?.count ?? 0}</span></button>
        {QUICK_REACTIONS.slice(1).map(emoji => { const item = snapshot?.reactions.find(reaction => reaction.emoji === emoji); return <button type="button" key={emoji} disabled={busy} onClick={() => react(emoji)} className={'content-reaction-button emoji-reaction' + (snapshot?.myReaction === emoji ? ' is-selected' : '')}>{emoji} <span>{item?.count ?? 0}</span></button> })}
      </div>
      <button type="button" className="content-comments-toggle" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}><MessageCircle/> {snapshot?.totalComments ?? 0} comments</button>
    </div>
    {expanded && <div className="content-discussion-panel">
      <div className="content-discussion-heading"><b>Join the conversation</b><span>Respectful discussion only · updates automatically</span></div>
      {loading && !snapshot ? <p className="content-discussion-muted">Loading discussion…</p> : loadError ? <p className="content-discussion-error">{loadError}</p> : null}
      {!participant ? <form onSubmit={join} className="content-discussion-join"><label>Enter your display name<input value={displayName} onChange={event => setDisplayName(event.target.value)} minLength={2} maxLength={28} required placeholder="Your community name"/></label><button type="submit" disabled={busy || displayName.trim().length < 2}>{busy ? 'Joining…' : 'Join conversation'}</button></form>
      : blocked ? <p className="content-discussion-error">{participant.removedReason || participant.blockedReason || 'Your community access is restricted.'}</p>
      : <form onSubmit={submitComment} className="content-comment-form">
          <div className="content-comment-identity"><UserRound/><span>Commenting as <b>{participant.name}</b></span></div>
          <textarea value={comment} onChange={event => setComment(event.target.value)} rows={3} maxLength={1000} placeholder="Share your thoughts about this news or match…"/>
          <div className="content-comment-tools">
            <label>Tag a commenter<select value={mentionChoice} onChange={event => addMention(event.target.value)}><option value="">Choose someone in this discussion</option>{uniqueCommenters.filter(person => !mentionIds.includes(person.participantId)).map(person => <option key={person.participantId} value={person.participantId}>{person.authorName}</option>)}</select></label>
            <button type="submit" disabled={busy || !comment.trim()}><Send/> {busy ? 'Posting…' : 'Post comment'}</button>
          </div>
          {!!mentionIds.length && <p className="content-discussion-muted">Tagged {mentionIds.length} commenter(s). Their names will appear with your comment.</p>}
        </form>}
      <div className="content-comment-list">
        {(snapshot?.comments ?? []).map(item => <article key={item.id} className="content-comment">
          <div className="content-comment-meta"><b>{item.authorName}</b><time>{new Date(item.createdAt).toLocaleString('en-NG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time></div>
          <p className={item.removed ? 'is-removed' : ''}>{item.content}</p>
          {!!item.mentions.length && <div className="content-comment-mentions">{item.mentions.map(mention => <span key={mention.participantId}>@{mention.name}</span>)}</div>}
          {!item.removed && <div className="content-comment-reactions">{QUICK_REACTIONS.map(emoji => { const reaction = item.reactions.find(value => value.emoji === emoji); return <button type="button" key={emoji} disabled={busy} onClick={() => reactToComment(item.id, emoji)} className={reaction?.reacted ? 'is-selected' : ''}>{emoji} {reaction?.count ?? 0}</button> })}</div>}
        </article>)}
        {!loading && !snapshot?.comments.length && <p className="content-discussion-muted">No comments yet. Be the first to join in.</p>}
      </div>
      {notice && <p role="status" className="content-discussion-notice">{notice}<button type="button" onClick={() => setNotice('')}>Dismiss</button></p>}
    </div>}
    {!expanded && notice && <p role="status" className="content-discussion-notice">{notice}<button type="button" onClick={() => setNotice('')}>Dismiss</button></p>}
  </section>
}
