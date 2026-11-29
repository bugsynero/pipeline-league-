import { NextRequest, NextResponse } from 'next/server'
import { isValidObjectId } from 'mongoose'
import { connectToDatabase } from '@/lib/server/db'
import { CommunityContentCommentModel } from '@/lib/server/community-content-models'
import { communityFail, getCommunityParticipant } from '@/lib/server/community-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const ALLOWED_REACTIONS = ['👍', '❤️', '👋', '🙏', '👏', '💪', '😂', '😮', '⚽']

export async function PATCH(request: NextRequest, context: { params: Promise<{ commentId: string }> }) {
  try {
    await connectToDatabase()
    const participant = await getCommunityParticipant(request)
    if (!participant) return communityFail('Enter the community before reacting.', 401, 'COMMUNITY_SESSION_REQUIRED')
    if (participant.blocked || participant.removed) return communityFail('Your community access is restricted.', 403, 'COMMUNITY_RESTRICTED')
    const { commentId } = await context.params
    if (!isValidObjectId(commentId)) return communityFail('Comment not found.', 404, 'NOT_FOUND')
    const body = await request.json().catch(() => ({}))
    const emoji = String(body.emoji ?? '')
    if (!ALLOWED_REACTIONS.includes(emoji)) return communityFail('Choose a supported reaction.')
    const comment = await CommunityContentCommentModel.findById(commentId)
    if (!comment || comment.removedAt) return communityFail('This comment is no longer available for reactions.', 404, 'NOT_FOUND')
    const reactions = comment.reactions as any[]
    const existing = reactions.find(item => String(item.participantId) === String(participant._id) && item.emoji === emoji)
    if (existing) {
      comment.reactions = reactions.filter(item => !(String(item.participantId) === String(participant._id) && item.emoji === emoji)) as any
    } else {
      comment.reactions = reactions.filter(item => String(item.participantId) !== String(participant._id)) as any
      ;(comment.reactions as any).push({ participantId: participant._id, emoji })
    }
    await comment.save()
    return NextResponse.json({ success: true })
  } catch {
    return communityFail('Your comment reaction could not be saved.', 503, 'COMMUNITY_UNAVAILABLE')
  }
}
