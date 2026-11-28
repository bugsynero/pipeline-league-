import { NextRequest } from 'next/server'
import { isValidObjectId } from 'mongoose'
import { connectToDatabase } from '@/lib/server/db'
import { CommunityMessageModel, CommunityParticipantModel, CommunityReportModel } from '@/lib/server/community-models'
import { communityFail } from '@/lib/server/community-auth'
import { getCommunityParticipant } from '@/lib/server/community-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  try {
    await connectToDatabase()
    const participant = await getCommunityParticipant(request)
    if (!participant) return communityFail('Enter the community before reporting a message.', 401, 'COMMUNITY_SESSION_REQUIRED')
    if (participant.removed || participant.blocked) return communityFail('Your community access is restricted.', 403, participant.removed ? 'COMMUNITY_REMOVED' : 'COMMUNITY_BLOCKED')
    const body = await request.json().catch(() => ({}))
    const messageId = String(body.messageId ?? '')
    const reason = String(body.reason ?? '').trim()
    if (!isValidObjectId(messageId)) return communityFail('Select a valid message.')
    if (reason.length < 5 || reason.length > 300) return communityFail('Please provide a report reason between 5 and 300 characters.')
    const message = await CommunityMessageModel.findById(messageId).select('_id participantId removedAt')
    if (!message || message.removedAt) return communityFail('That message is no longer available.', 404, 'NOT_FOUND')
    if (String(message.participantId) === String(participant._id)) return communityFail('You cannot report your own message.')
    const duplicate = await CommunityReportModel.findOne({ messageId, reporterId: participant._id, status: 'open' })
    if (duplicate) return communityFail('You have already reported this message.')
    await CommunityReportModel.create({ messageId, participantId: message.participantId, reporterId: participant._id, reason })
    await CommunityMessageModel.updateOne({ _id: messageId }, { $inc: { reportCount: 1 } })
    await CommunityParticipantModel.updateOne({ _id: participant._id }, { $set: { lastSeenAt: new Date() } })
    return Response.json({ success: true }, { status: 201 })
  } catch {
    return communityFail('Your report could not be submitted.', 503, 'COMMUNITY_UNAVAILABLE')
  }
}
