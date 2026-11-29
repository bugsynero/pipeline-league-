import { NextRequest, NextResponse } from 'next/server'
import { isValidObjectId } from 'mongoose'
import { connectToDatabase } from '@/lib/server/db'
import { AuditLogModel } from '@/lib/server/models'
import { CommunityMessageModel, CommunityParticipantModel, CommunityReportModel } from '@/lib/server/community-models'
import { CommunityContentCommentModel } from '@/lib/server/community-content-models'
import { communityFail, requireCommunityModerator } from '@/lib/server/community-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    await connectToDatabase()
    const gate = await requireCommunityModerator(request)
    if (gate.response) return gate.response
    const [messages, participants, reports, contentComments, counts] = await Promise.all([
      CommunityMessageModel.find().sort({ createdAt: -1 }).limit(100).lean(),
      CommunityParticipantModel.find().select('-tokenHash').sort({ lastSeenAt: -1 }).limit(200).lean(),
      CommunityReportModel.find().sort({ createdAt: -1 }).limit(100).populate('reporterId', 'name').populate('participantId', 'name').lean(),
      CommunityContentCommentModel.find().sort({ createdAt: -1 }).limit(150).lean(),
      Promise.all([CommunityMessageModel.countDocuments(), CommunityParticipantModel.countDocuments(), CommunityReportModel.countDocuments({ status: 'open' }), CommunityContentCommentModel.countDocuments()]),
    ])
    return NextResponse.json({
      messages: messages.map(message => ({ id: String(message._id), participantId: String(message.participantId), authorName: message.authorName, content: message.content, removed: Boolean(message.removedAt), removedReason: message.removedReason ?? '', reportCount: message.reportCount ?? 0, teamTags: message.teamTags ?? [], createdAt: message.createdAt })),
      participants: participants.map(person => ({ id: String(person._id), name: person.name, blocked: Boolean(person.blocked), blockedReason: person.blockedReason ?? '', removed: Boolean(person.removed), removedReason: person.removedReason ?? '', flagged: Boolean(person.flagged), flagReason: person.flagReason ?? '', lastSeenAt: person.lastSeenAt, createdAt: person.createdAt })),
      reports: reports.map(report => ({ id: String(report._id), messageId: String(report.messageId), participantId: String(report.participantId?._id ?? report.participantId), participantName: (report.participantId as any)?.name ?? 'Community member', reporterName: (report.reporterId as any)?.name ?? 'Community member', reason: report.reason, status: report.status, createdAt: report.createdAt })),
      contentComments: contentComments.map(comment => ({ id: String(comment._id), contentType: comment.contentType, contentId: String(comment.contentId), participantId: String(comment.participantId), authorName: comment.authorName, content: comment.content, removed: Boolean(comment.removedAt), removedReason: comment.removedReason ?? '', mentions: comment.mentions ?? [], createdAt: comment.createdAt })),
      totals: { messages: counts[0], participants: counts[1], openReports: counts[2], contentComments: counts[3] },
    })
  } catch {
    return communityFail('The moderation workspace could not be loaded.', 503, 'COMMUNITY_UNAVAILABLE')
  }
}

export async function POST(request: NextRequest) {
  try {
    await connectToDatabase()
    const gate = await requireCommunityModerator(request)
    if (gate.response) return gate.response
    const body = await request.json().catch(() => ({}))
    const action = String(body.action ?? '')
    const reason = String(body.reason ?? '').trim()
    const targetId = String(body.targetId ?? '')
    if (!isValidObjectId(targetId)) return communityFail('Select a valid moderation record.')
    const actor = gate.user!
    let resource = 'participant'
    let resourceId = targetId
    let metadata: Record<string, unknown> = { reason }

    if (action === 'remove_message' || action === 'restore_message') {
      resource = 'message'
      const message = await CommunityMessageModel.findById(targetId)
      if (!message) return communityFail('Message not found.', 404, 'NOT_FOUND')
      if (action === 'remove_message') {
        if (reason.length < 5 || reason.length > 300) return communityFail('A moderation reason of at least five characters is required.')
        if (message.removedAt) return communityFail('This message is already hidden.')
        message.removedAt = new Date()
        message.removedBy = actor.email
        message.removedReason = reason
      } else {
        message.removedAt = undefined
        message.removedBy = undefined
        message.removedReason = undefined
      }
      await message.save()
      metadata = { ...metadata, authorName: message.authorName, contentRetained: true }
    } else if (action === 'remove_content_comment' || action === 'restore_content_comment') {
      resource = 'content-comment'
      const comment = await CommunityContentCommentModel.findById(targetId)
      if (!comment) return communityFail('Discussion comment not found.', 404, 'NOT_FOUND')
      if (action === 'remove_content_comment') {
        if (reason.length < 5 || reason.length > 300) return communityFail('A moderation reason of at least five characters is required.')
        if (comment.removedAt) return communityFail('This comment is already hidden.')
        comment.removedAt = new Date()
        comment.removedBy = actor.email
        comment.removedReason = reason
      } else {
        comment.removedAt = undefined
        comment.removedBy = undefined
        comment.removedReason = undefined
      }
      await comment.save()
      metadata = { ...metadata, authorName: comment.authorName, contentType: comment.contentType, contentId: String(comment.contentId), contentRetained: true }
    } else if (['flag_user', 'unflag_user', 'block_user', 'unblock_user', 'remove_user', 'restore_user'].includes(action)) {
      const person = await CommunityParticipantModel.findById(targetId)
      if (!person) return communityFail('Community member not found.', 404, 'NOT_FOUND')
      if (['flag_user', 'block_user', 'remove_user'].includes(action) && (reason.length < 5 || reason.length > 300)) return communityFail('A moderation reason of at least five characters is required.')
      if (action === 'flag_user') { person.flagged = true; person.flagReason = reason }
      if (action === 'unflag_user') { person.flagged = false; person.flagReason = '' }
      if (action === 'block_user') { person.blocked = true; person.blockedReason = reason }
      if (action === 'unblock_user') { person.blocked = false; person.blockedReason = '' }
      if (action === 'remove_user') { person.removed = true; person.removedReason = reason }
      if (action === 'restore_user') { person.removed = false; person.removedReason = '' }
      await person.save()
      metadata = { ...metadata, memberName: person.name, blocked: person.blocked, removed: Boolean(person.removed), flagged: person.flagged }
    } else if (action === 'resolve_report') {
      resource = 'report'
      const report = await CommunityReportModel.findById(targetId)
      if (!report) return communityFail('Report not found.', 404, 'NOT_FOUND')
      report.status = 'resolved'
      report.reviewedBy = actor.email
      report.reviewedAt = new Date()
      await report.save()
      metadata = { reason: report.reason, reportStatus: 'resolved', messageId: String(report.messageId) }
    } else {
      return communityFail('Unknown moderation action.')
    }

    await AuditLogModel.create({
      actorId: actor.id,
      actor: actor.email,
      action: 'community.' + action,
      resource: 'community_' + resource,
      resourceId,
      metadata,
    })
    return NextResponse.json({ success: true })
  } catch {
    return communityFail('The moderation action could not be completed.', 503, 'COMMUNITY_UNAVAILABLE')
  }
}
