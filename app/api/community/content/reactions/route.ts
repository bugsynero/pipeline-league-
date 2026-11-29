import { NextRequest, NextResponse } from 'next/server'
import { isValidObjectId } from 'mongoose'
import { connectToDatabase } from '@/lib/server/db'
import { AnnouncementModel, MatchModel } from '@/lib/server/models'
import { CommunityContentReactionModel } from '@/lib/server/community-content-models'
import { communityFail, getCommunityParticipant } from '@/lib/server/community-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
const ALLOWED_REACTIONS = ['👍', '❤️', '👋', '🙏', '👏', '💪', '😂', '😮', '⚽']

export async function POST(request: NextRequest) {
  try {
    await connectToDatabase()
    const participant = await getCommunityParticipant(request)
    if (!participant) return communityFail('Enter the community before reacting.', 401, 'COMMUNITY_SESSION_REQUIRED')
    if (participant.blocked || participant.removed) return communityFail('Your community access is restricted.', 403, 'COMMUNITY_RESTRICTED')
    const body = await request.json().catch(() => ({}))
    const type = String(body.type ?? '')
    const id = String(body.id ?? '')
    const emoji = String(body.emoji ?? '')
    if (!['announcement', 'match'].includes(type) || !isValidObjectId(id)) return communityFail('Choose a valid announcement or fixture.')
    if (!ALLOWED_REACTIONS.includes(emoji)) return communityFail('Choose a supported reaction.')
    const exists = type === 'announcement'
      ? await AnnouncementModel.exists({ _id: id, published: true })
      : await MatchModel.exists({ _id: id })
    if (!exists) return communityFail('This content is not available for reactions.', 404, 'CONTENT_NOT_FOUND')

    const current = await CommunityContentReactionModel.findOne({ contentType: type, contentId: id, participantId: participant._id })
    if (current?.emoji === emoji) {
      await CommunityContentReactionModel.deleteOne({ _id: current._id })
      return NextResponse.json({ success: true, myReaction: null })
    }
    if (current) current.emoji = emoji
    else await CommunityContentReactionModel.create({ contentType: type, contentId: id, participantId: participant._id, emoji })
    if (current) await current.save()
    return NextResponse.json({ success: true, myReaction: emoji })
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) return communityFail('Your reaction is already recorded. Refresh and try again.', 409, 'REACTION_CONFLICT')
    return communityFail('Your reaction could not be saved.', 503, 'COMMUNITY_UNAVAILABLE')
  }
}
