import mongoose, { Schema, type Model } from 'mongoose'

const options = { timestamps: true, versionKey: false }

const commentSchema = new Schema({
  contentType: { type: String, enum: ['announcement', 'match'], required: true, index: true },
  contentId: { type: Schema.Types.ObjectId, required: true, index: true },
  participantId: { type: Schema.Types.ObjectId, ref: 'CommunityParticipant', required: true, index: true },
  authorName: { type: String, required: true, trim: true, maxlength: 28 },
  content: { type: String, required: true, trim: true, maxlength: 1000 },
  mentions: [{ _id: false, participantId: { type: Schema.Types.ObjectId, ref: 'CommunityParticipant', required: true }, name: { type: String, required: true, maxlength: 28 } }],
  reactions: [{ _id: false, participantId: { type: Schema.Types.ObjectId, ref: 'CommunityParticipant', required: true }, emoji: { type: String, required: true, maxlength: 8 } }],
  removedAt: Date,
  removedBy: String,
  removedReason: { type: String, maxlength: 300 },
}, options)
commentSchema.index({ contentType: 1, contentId: 1, createdAt: 1 })
commentSchema.index({ participantId: 1, createdAt: -1 })

const reactionSchema = new Schema({
  contentType: { type: String, enum: ['announcement', 'match'], required: true },
  contentId: { type: Schema.Types.ObjectId, required: true },
  participantId: { type: Schema.Types.ObjectId, ref: 'CommunityParticipant', required: true },
  emoji: { type: String, required: true, maxlength: 8 },
}, options)
reactionSchema.index({ contentType: 1, contentId: 1, participantId: 1 }, { unique: true })
reactionSchema.index({ contentType: 1, contentId: 1 })

function model<T = any>(name: string, schema: Schema): Model<T> {
  return (mongoose.models[name] as Model<T>) || mongoose.model<T>(name, schema)
}

export const CommunityContentCommentModel = model('CommunityContentComment', commentSchema)
export const CommunityContentReactionModel = model('CommunityContentReaction', reactionSchema)
