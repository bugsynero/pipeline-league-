import mongoose, { Schema, type Model } from 'mongoose'

const options = { timestamps: true, versionKey: false }

const participantSchema = new Schema({
  name: { type: String, required: true, trim: true, maxlength: 28 },
  tokenHash: { type: String, required: true, unique: true, select: false },
  blocked: { type: Boolean, default: false, index: true },
  blockedReason: { type: String, trim: true, maxlength: 300 },
  removed: { type: Boolean, default: false, index: true },
  removedReason: { type: String, trim: true, maxlength: 300 },
  flagged: { type: Boolean, default: false, index: true },
  flagReason: { type: String, trim: true, maxlength: 300 },
  lastSeenAt: { type: Date, default: Date.now, index: true },
  lastMessageAt: Date,
}, options)

const messageSchema = new Schema({
  participantId: { type: Schema.Types.ObjectId, ref: 'CommunityParticipant', required: true, index: true },
  authorName: { type: String, required: true, trim: true, maxlength: 28 },
  content: { type: String, required: true, trim: true, maxlength: 1000 },
  teamTags: [{ _id: false, teamId: { type: Schema.Types.ObjectId, ref: 'Team', required: true }, name: { type: String, required: true, maxlength: 60 } }],
  reactions: [{ _id: false, participantId: { type: Schema.Types.ObjectId, ref: 'CommunityParticipant', required: true }, emoji: { type: String, required: true, maxlength: 8 } }],
  reportCount: { type: Number, default: 0, min: 0 },
  removedAt: Date,
  removedBy: String,
  removedReason: { type: String, maxlength: 300 },
}, options)
messageSchema.index({ createdAt: -1 })
messageSchema.index({ participantId: 1, createdAt: -1 })

const reportSchema = new Schema({
  messageId: { type: Schema.Types.ObjectId, ref: 'CommunityMessage', required: true, index: true },
  participantId: { type: Schema.Types.ObjectId, ref: 'CommunityParticipant', required: true, index: true },
  reporterId: { type: Schema.Types.ObjectId, ref: 'CommunityParticipant', required: true },
  reason: { type: String, required: true, trim: true, maxlength: 300 },
  status: { type: String, enum: ['open', 'resolved'], default: 'open', index: true },
  reviewedBy: String,
  reviewedAt: Date,
}, options)
reportSchema.index({ createdAt: -1 })

function model<T = any>(name: string, schema: Schema): Model<T> {
  return (mongoose.models[name] as Model<T>) || mongoose.model<T>(name, schema)
}

export const CommunityParticipantModel = model('CommunityParticipant', participantSchema)
export const CommunityMessageModel = model('CommunityMessage', messageSchema)
export const CommunityReportModel = model('CommunityReport', reportSchema)
