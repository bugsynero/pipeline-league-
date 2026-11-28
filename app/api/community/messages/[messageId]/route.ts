import { NextRequest, NextResponse } from 'next/server'
import { isValidObjectId } from 'mongoose'
import { connectToDatabase } from '@/lib/server/db'
import { CommunityMessageModel } from '@/lib/server/community-models'
import { communityFail, getCommunityParticipant } from '@/lib/server/community-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const ALLOWED_REACTIONS = ['👍', '❤️', '👋', '🙏', '👏', '💪', '😂', '😮', '⚽']

export async function PATCH(request: NextRequest, context: { params: Promise<{ messageId: string }> }) {
  try {
    await connectToDatabase()
    const participant = await getCommunityParticipant(request)
    if (!participant) return communityFail('Enter the community before reacting.', 401, 'COMMUNITY_SESSION_REQUIRED')
    if (participant.removed || participant.blocked) return communityFail(participant.removedReason || participant.blockedReason || 'Your community access is restricted.', 403, participant.removed ? 'COMMUNITY_REMOVED' : 'COMMUNITY_BLOCKED')
    const { messageId } = await context.params
    if (!isValidObjectId(messageId)) return communityFail('Message not found.', 404, 'NOT_FOUND')
    const body = await request.json().catch(() => ({}))
    const emoji = String(body.emoji ?? '')
    if (!ALLOWED_REACTIONS.includes(emoji)) return communityFail('That reaction is not available.')
    const message = await CommunityMessageModel.findById(messageId)
    if (!message || message.removedAt) return communityFail('This message is no longer available for reactions.', 404, 'NOT_FOUND')

    const existing = (message.reactions as any[]).find(item => String(item.participantId) === String(participant._id) && item.emoji === emoji)
    if (existing) {
      message.reactions = (message.reactions as any).filter((item: any) => !(String(item.participantId) === String(participant._id) && item.emoji === emoji)) as any
    } else {
      message.reactions = (message.reactions as any).filter((item: any) => String(item.participantId) !== String(participant._id)) as any
      ;(message.reactions as any).push({ participantId: participant._id, emoji })
    }
    await message.save()
    return NextResponse.json({ success: true })
  } catch {
    return communityFail('Your reaction could not be saved.', 503, 'COMMUNITY_UNAVAILABLE')
  }
}
