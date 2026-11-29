import { NextRequest, NextResponse } from 'next/server'
import { isValidObjectId } from 'mongoose'
import { connectToDatabase } from '@/lib/server/db'
import { AnnouncementModel, MatchModel } from '@/lib/server/models'
import { CommunityParticipantModel } from '@/lib/server/community-models'
import { CommunityContentCommentModel, CommunityContentReactionModel } from '@/lib/server/community-content-models'
import { communityFail, getCommunityParticipant } from '@/lib/server/community-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ALLOWED_REACTIONS = ['👍', '❤️', '👋', '🙏', '👏', '💪', '😂', '😮', '⚽']
const TYPES = ['announcement', 'match'] as const
type ContentType = typeof TYPES[number]

async function validContent(type: string, id: string) {
  if (!TYPES.includes(type as ContentType) || !isValidObjectId(id)) return false
  if (type === 'announcement') return Boolean(await AnnouncementModel.exists({ _id: id, published: true }))
  return Boolean(await MatchModel.exists({ _id: id }))
}

function aggregateReactions(rows: any[], participantId?: string) {
  const groups = new Map<string, { emoji: string; count: number; reacted: boolean }>()
  for (const row of rows) {
    const emoji = String(row.emoji)
    const group = groups.get(emoji) ?? { emoji, count: 0, reacted: false }
    group.count += 1
    if (participantId && String(row.participantId) === participantId) group.reacted = true
    groups.set(emoji, group)
  }
  return [...groups.values()].sort((a, b) => b.count - a.count)
}

export async function GET(request: NextRequest) {
  try {
    await connectToDatabase()
    const type = request.nextUrl.searchParams.get('type') ?? ''
    const id = request.nextUrl.searchParams.get('id') ?? ''
    if (!await validContent(type, id)) return communityFail('This announcement or fixture is not available for discussion.', 404, 'CONTENT_NOT_FOUND')

    const participant = await getCommunityParticipant(request)
    const participantId = participant ? String(participant._id) : undefined
    const [reactionRows, comments, totalComments] = await Promise.all([
      CommunityContentReactionModel.find({ contentType: type, contentId: id }).lean(),
      CommunityContentCommentModel.find({ contentType: type, contentId: id }).sort({ createdAt: 1 }).limit(100).lean(),
      CommunityContentCommentModel.countDocuments({ contentType: type, contentId: id }),
    ])
    return NextResponse.json({
      reactions: aggregateReactions(reactionRows, participantId),
      myReaction: reactionRows.find(row => participantId && String(row.participantId) === participantId)?.emoji ?? null,
      totalComments,
      comments: comments.map(comment => ({
        id: String(comment._id),
        participantId: String(comment.participantId),
        authorName: comment.authorName,
        content: comment.removedAt ? 'This comment was removed by a moderator.' : comment.content,
        removed: Boolean(comment.removedAt),
        mentions: comment.mentions ?? [],
        reactions: aggregateReactions(comment.reactions ?? [], participantId),
        createdAt: comment.createdAt,
      })),
      availableReactions: ALLOWED_REACTIONS,
      participant: participant ? { id: participantId, name: participant.name, blocked: Boolean(participant.blocked), blockedReason: participant.blockedReason ?? '', removed: Boolean(participant.removed), removedReason: participant.removedReason ?? '', flagged: Boolean(participant.flagged) } : null,
    })
  } catch {
    return communityFail('Discussion could not be loaded. Please try again.', 503, 'COMMUNITY_UNAVAILABLE')
  }
}

export async function POST(request: NextRequest) {
  try {
    await connectToDatabase()
    const participant = await getCommunityParticipant(request)
    if (!participant) return communityFail('Enter the community with your display name before commenting.', 401, 'COMMUNITY_SESSION_REQUIRED')
    if (participant.blocked || participant.removed) return communityFail(participant.removedReason || participant.blockedReason || 'Your community access is restricted.', 403, 'COMMUNITY_RESTRICTED')

    const body = await request.json().catch(() => ({}))
    const type = String(body.type ?? '')
    const id = String(body.id ?? '')
    if (!await validContent(type, id)) return communityFail('This announcement or fixture is not available for discussion.', 404, 'CONTENT_NOT_FOUND')
    const content = String(body.content ?? '').trim()
    if (!content || content.length > 1000) return communityFail('Comments must contain between 1 and 1,000 characters.')
    const now = new Date()
    const recentCount = await CommunityContentCommentModel.countDocuments({ participantId: participant._id, createdAt: { $gte: new Date(now.getTime() - 60_000) } })
    if (recentCount >= 15) return communityFail('You have reached the comment limit. Please try again in a minute.', 429, 'RATE_LIMITED')

    const mentionIds = Array.isArray(body.mentionIds) ? [...new Set(body.mentionIds.map((value: unknown) => String(value)))] : []
    if (mentionIds.length > 5 || mentionIds.some((value: string) => !isValidObjectId(value))) return communityFail('You can tag up to five commenters in this discussion.')
    let mentions: { participantId: unknown; name: string }[] = []
    if (mentionIds.length) {
      const commenters = await CommunityContentCommentModel.distinct('participantId', { contentType: type, contentId: id, removedAt: { $exists: false } })
      const commenterIds = new Set(commenters.map(value => String(value)))
      if (mentionIds.some((value: string) => !commenterIds.has(value))) return communityFail('You can only tag people who have already commented on this item.')
      const people = await CommunityParticipantModel.find({ _id: { $in: mentionIds }, blocked: { $ne: true }, removed: { $ne: true } }).select('_id name').lean()
      if (people.length !== mentionIds.length) return communityFail('One of the selected commenters is no longer available to tag.')
      mentions = people.map(person => ({ participantId: person._id, name: person.name }))
    }

    const comment = await CommunityContentCommentModel.create({
      contentType: type,
      contentId: id,
      participantId: participant._id,
      authorName: participant.name,
      content,
      mentions,
    })
    return NextResponse.json({
      comment: {
        id: String(comment._id),
        participantId: String(participant._id),
        authorName: participant.name,
        content: comment.content,
        removed: false,
        mentions: comment.mentions,
        reactions: [],
        createdAt: comment.createdAt,
      },
    }, { status: 201 })
  } catch {
    return communityFail('Your comment could not be posted. Please try again.', 503, 'COMMUNITY_UNAVAILABLE')
  }
}
