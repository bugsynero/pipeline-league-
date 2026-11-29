import type { CommunityParticipant } from '@/lib/community-api'

const base = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') || '/api'
export type DiscussableContentType = 'announcement' | 'match'
export type DiscussionReaction = { emoji: string; count: number; reacted: boolean }
export type DiscussionComment = {
  id: string
  participantId: string
  authorName: string
  content: string
  removed: boolean
  mentions: { participantId: string; name: string }[]
  reactions: DiscussionReaction[]
  createdAt: string
}
export type ContentDiscussionSnapshot = {
  reactions: DiscussionReaction[]
  myReaction: string | null
  totalComments: number
  comments: DiscussionComment[]
  availableReactions: string[]
  participant: CommunityParticipant | null
}

async function request<T>(path: string, token?: string, init?: RequestInit): Promise<T> {
  const response = await fetch(base + '/community/content' + path, {
    ...init,
    credentials: 'include',
    headers: {
      accept: 'application/json',
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
      ...(token ? { 'x-community-session': token } : {}),
      ...init?.headers,
    },
  })
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { message?: string; code?: string } | null
    const error = new Error(body?.message ?? 'The discussion request could not be completed.') as Error & { status?: number; code?: string }
    error.status = response.status
    error.code = body?.code
    throw error
  }
  return response.json() as Promise<T>
}

export const communityContentApi = {
  get: (type: DiscussableContentType, id: string, token?: string) =>
    request<ContentDiscussionSnapshot>('?' + new URLSearchParams({ type, id }).toString(), token),
  react: (type: DiscussableContentType, id: string, emoji: string, token: string) =>
    request<{ success: boolean; myReaction: string | null }>('/reactions', token, { method: 'POST', body: JSON.stringify({ type, id, emoji }) }),
  comment: (type: DiscussableContentType, id: string, content: string, mentionIds: string[], token: string) =>
    request<{ comment: DiscussionComment }>('', token, { method: 'POST', body: JSON.stringify({ type, id, content, mentionIds }) }),
  reactToComment: (commentId: string, emoji: string, token: string) =>
    request<{ success: boolean }>('/comments/' + encodeURIComponent(commentId), token, { method: 'PATCH', body: JSON.stringify({ emoji }) }),
}
