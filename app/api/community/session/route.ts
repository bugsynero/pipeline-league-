import { NextRequest, NextResponse } from 'next/server'
import { randomBytes } from 'node:crypto'
import { connectToDatabase } from '@/lib/server/db'
import { CommunityParticipantModel } from '@/lib/server/community-models'
import { communityTokenHash, getCommunityParticipant } from '@/lib/server/community-auth'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    await connectToDatabase()
    const participant = await getCommunityParticipant(request)
    if (!participant) return NextResponse.json({ participant: null })
    return NextResponse.json({ participant: { id: String(participant._id), name: participant.name, blocked: Boolean(participant.blocked), blockedReason: participant.blockedReason ?? '', removed: Boolean(participant.removed), removedReason: participant.removedReason ?? '', flagged: Boolean(participant.flagged) } })
  } catch {
    return NextResponse.json({ code: 'COMMUNITY_UNAVAILABLE', message: 'The community service is temporarily unavailable.' }, { status: 503 })
  }
}

export async function POST(request: NextRequest) {
  try {
    await connectToDatabase()
    const body = await request.json().catch(() => ({}))
    const name = String(body.name ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim()
    if (name.length < 2 || name.length > 28) return NextResponse.json({ code: 'INVALID_NAME', message: 'Choose a display name between 2 and 28 characters.' }, { status: 400 })

    const token = randomBytes(32).toString('base64url')
    const participant = await CommunityParticipantModel.create({
      name,
      tokenHash: communityTokenHash(token),
      lastSeenAt: new Date(),
    })
    return NextResponse.json({
      token,
      participant: { id: String(participant._id), name: participant.name, blocked: false, flagged: false },
    }, { status: 201 })
  } catch {
    return NextResponse.json({ code: 'COMMUNITY_UNAVAILABLE', message: 'Your community session could not be created. Please try again.' }, { status: 503 })
  }
}
