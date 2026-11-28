import { createHash } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/server/authorization'
import { CommunityParticipantModel } from '@/lib/server/community-models'

export const communityTokenHash = (token: string) => createHash('sha256').update(token).digest('hex')

export async function getCommunityParticipant(request: NextRequest) {
  const token = request.headers.get('x-community-session') ?? ''
  if (!token || token.length > 200) return null
  const participant = await CommunityParticipantModel.findOne({ tokenHash: communityTokenHash(token) }).select('+tokenHash')
  if (participant) await CommunityParticipantModel.updateOne({ _id: participant._id }, { $set: { lastSeenAt: new Date() } })
  return participant
}

export async function requireCommunityModerator(request: NextRequest) {
  const gate = await requireAdmin(request)
  if (!gate.user) return { user: null, response: NextResponse.json(gate.response, { status: gate.status }) }
  if (!['super_admin', 'tournament_admin'].includes(gate.user.role)) {
    return { user: null, response: NextResponse.json({ code: 'FORBIDDEN', message: 'Only tournament and super administrators can moderate the community.' }, { status: 403 }) }
  }
  return { user: gate.user, response: null }
}

export const communityFail = (message: string, status = 400, code = 'INVALID_REQUEST') =>
  NextResponse.json({ code, message }, { status })
