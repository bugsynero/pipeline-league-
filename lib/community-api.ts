const base = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, '') || '/api'

export type CommunityParticipant = { id: string; name: string; blocked: boolean; blockedReason?: string; removed?: boolean; removedReason?: string; flagged: boolean }
export type CommunityReaction = { emoji: string; count: number; reacted: boolean }
export type CommunityMessage = { id: string; participantId: string; authorName: string; content: string; removed: boolean; teamTags: { teamId: string; name: string }[]; reactions: CommunityReaction[]; createdAt: string }
export type CommunityPage = { items: CommunityMessage[]; hasMore: boolean; participant?: CommunityParticipant | null }
export type ModerationSnapshot = {
  messages: { id: string; participantId: string; authorName: string; content: string; removed: boolean; removedReason: string; reportCount: number; teamTags: { teamId: string; name: string }[]; createdAt: string }[]
  participants: { id: string; name: string; blocked: boolean; blockedReason: string; removed: boolean; removedReason: string; flagged: boolean; flagReason: string; lastSeenAt?: string; createdAt?: string }[]
  reports: { id: string; messageId: string; participantId: string; participantName: string; reporterName: string; reason: string; status: 'open'|'resolved'; createdAt: string }[]
  contentComments: { id: string; contentType: 'announcement'|'match'; contentId: string; participantId: string; authorName: string; content: string; removed: boolean; removedReason: string; mentions: { participantId: string; name: string }[]; createdAt: string }[]
  totals: { messages: number; participants: number; openReports: number; contentComments: number }
}

async function request<T>(path: string, token?: string, init?: RequestInit): Promise<T> {
  const response = await fetch(base + '/community' + path, {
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
    const error = new Error(body?.message ?? 'The community request could not be completed.') as Error & { status?: number; code?: string }
    error.status = response.status
    error.code = body?.code
    throw error
  }
  return response.json() as Promise<T>
}

export const communityApi = {
  session: (token: string) => request<{ participant: CommunityParticipant | null }>('/session', token),
  enter: (name: string) => request<{ token: string; participant: CommunityParticipant }>('/session', undefined, { method: 'POST', body: JSON.stringify({ name }) }),
  messages: (token: string, before?: string) => request<CommunityPage>('/messages?limit=50' + (before ? '&before=' + encodeURIComponent(before) : ''), token),
  send: (token: string, content: string, teamIds: string[]) => request<{ item: CommunityMessage }>('/messages', token, { method: 'POST', body: JSON.stringify({ content, teamIds }) }),
  react: (token: string, messageId: string, emoji: string) => request<{ success: boolean }>('/messages/' + encodeURIComponent(messageId), token, { method: 'PATCH', body: JSON.stringify({ emoji }) }),
  report: (token: string, messageId: string, reason: string) => request<{ success: boolean }>('/reports', token, { method: 'POST', body: JSON.stringify({ messageId, reason }) }),
  moderation: () => request<ModerationSnapshot>('/moderation'),
  moderate: (action: string, targetId: string, reason = '') => request<{ success: boolean }>('/moderation', undefined, { method: 'POST', body: JSON.stringify({ action, targetId, reason }) }),
}
