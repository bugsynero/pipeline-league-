import { NextRequest, NextResponse } from 'next/server'
import { isValidObjectId } from 'mongoose'
import { connectToDatabase } from '@/lib/server/db'
import { TeamModel } from '@/lib/server/models'
import { CommunityMessageModel, CommunityParticipantModel } from '@/lib/server/community-models'
import { communityFail, getCommunityParticipant } from '@/lib/server/community-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const json = (data: unknown, status = 200) => NextResponse.json(data, { status })
const REACTIONS = ['👍', '❤️', '👋', '🙏', '👏', '💪', '😂', '😮', '⚽']

function output(message: any, participantId?: string) {
  const groups = new Map<string, { emoji: string; count: number; reacted: boolean }>()
  for (const reaction of message.reactions ?? []) {
    const current = groups.get(reaction.emoji) ?? { emoji: reaction.emoji, count: 0, reacted: false }
    current.count += 1
    if (participantId && String(reaction.participantId) === participantId) current.reacted = true
    groups.set(reaction.emoji, current)
  }
  return {
    id: String(message._id),
    participantId: String(message.participantId),
    authorName: message.authorName,
    content: message.removedAt ? 'This message was removed by a moderator.' : message.content,
    removed: Boolean(message.removedAt),
    teamTags: (message.teamTags ?? []).map((tag: any) => ({ teamId: String(tag.teamId), name: tag.name })),
    reactions: [...groups.values()],
    createdAt: message.createdAt,
  }
}

export async function GET(request: NextRequest) {
  try {
    await connectToDatabase()
    const participant = await getCommunityParticipant(request)
    const beforeParam = request.nextUrl.searchParams.get('before')
    const before = beforeParam ? new Date(beforeParam) : null
    const query: any = {}
    if (before && !Number.isNaN(before.getTime())) query.createdAt = { $lt: before }
    const limit = Math.min(Math.max(Number(request.nextUrl.searchParams.get('limit')) || 50, 1), 80)
    const rows = await CommunityMessageModel.find(query).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean()
    const hasMore = rows.length > limit
    const items = rows.slice(0, limit).reverse().map(message => output(message, participant ? String(participant._id) : undefined))
    return json({ items, hasMore, participant: participant ? { id: String(participant._id), name: participant.name, blocked: Boolean(participant.blocked), blockedReason: participant.blockedReason ?? '', removed: Boolean(participant.removed), removedReason: participant.removedReason ?? '', flagged: Boolean(participant.flagged) } : null })
  } catch {
    return communityFail('Messages could not be loaded. Please refresh the page.', 503, 'COMMUNITY_UNAVAILABLE')
  }
}

export async function POST(request: NextRequest) {
  try {
    await connectToDatabase()
    const participant = await getCommunityParticipant(request)
    if (!participant) return communityFail('Enter the community with your display name before posting.', 401, 'COMMUNITY_SESSION_REQUIRED')
    if (participant.removed || participant.blocked) return communityFail(participant.removedReason || participant.blockedReason || 'Your access to the community has been restricted by a moderator.', 403, participant.removed ? 'COMMUNITY_REMOVED' : 'COMMUNITY_BLOCKED')

    const body = await request.json().catch(() => ({}))
    const content = String(body.content ?? '').trim()
    if (!content || content.length > 1000) return communityFail('Messages must contain between 1 and 1,000 characters.')
    const now = new Date()
    if (participant.lastMessageAt && now.getTime() - new Date(participant.lastMessageAt).getTime() < 1500) {
      return communityFail('Please wait a moment before sending another message.', 429, 'SLOW_DOWN')
    }
    const recentCount = await CommunityMessageModel.countDocuments({ participantId: participant._id, createdAt: { $gte: new Date(now.getTime() - 60_000) } })
    if (recentCount >= 20) return communityFail('You have reached the chat limit. Please try again in a minute.', 429, 'RATE_LIMITED')

    const requestedIds = Array.isArray(body.teamIds) ? [...new Set(body.teamIds.map((value: unknown) => String(value)))] : []
    if (requestedIds.length > 5 || requestedIds.some((id: string) => !isValidObjectId(id))) return communityFail('Select up to five valid registered teams.')
    const teams = requestedIds.length ? await TeamModel.find({ _id: { $in: requestedIds }, active: true }).select('_id name').lean() : []
    if (teams.length !== requestedIds.length) return communityFail('One or more selected teams are no longer active in the tournament.')
    const message = await CommunityMessageModel.create({
      participantId: participant._id,
      authorName: participant.name,
      content,
      teamTags: teams.map(team => ({ teamId: team._id, name: team.name })),
    })
    await CommunityParticipantModel.updateOne({ _id: participant._id }, { $set: { lastMessageAt: now, lastSeenAt: now } })
    return json({ item: output(message.toObject(), String(participant._id)) }, 201)
  } catch {
    return communityFail('Your message could not be sent. Please try again.', 503, 'COMMUNITY_UNAVAILABLE')
  }
}
