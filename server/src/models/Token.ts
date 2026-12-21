import crypto from 'node:crypto';
import mongoose, { type Model, type Types } from 'mongoose';

export const TOKEN_STATUSES = [
  'WAITING',
  'CALLED',
  'SERVING',
  'COMPLETED',
  'EXPIRED',
  'CANCELLED',
] as const;

export type TokenStatus = (typeof TOKEN_STATUSES)[number];

export interface IToken {
  _id: Types.ObjectId;
  queueId: Types.ObjectId;
  tokenNumber: number;
  visitorName: string;
  visitorNote: string;
  status: TokenStatus;
  issuedAt: Date;
  calledAt: Date | null;
  checkInExpiresAt: Date | null;
  servedAt: Date | null;
  completedAt: Date | null;
  closedAt: Date | null;
  publicSecret: string;
}

const tokenSchema = new mongoose.Schema<IToken>({
  queueId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Queue',
    required: true,
  },
  tokenNumber: {
    type: Number,
    required: true,
    min: 1,
  },
  visitorName: {
    type: String,
    required: true,
    trim: true,
  },
  visitorNote: {
    type: String,
    trim: true,
    default: '',
  },
  status: {
    type: String,
    enum: TOKEN_STATUSES,
    default: 'WAITING',
  },
  issuedAt: {
    type: Date,
    required: true,
    default: () => new Date(),
  },
  calledAt: {
    type: Date,
    default: null,
  },
  checkInExpiresAt: {
    type: Date,
    default: null,
  },
  servedAt: {
    type: Date,
    default: null,
  },
  completedAt: {
    type: Date,
    default: null,
  },
  closedAt: {
    type: Date,
    default: null,
  },
  publicSecret: {
    type: String,
    required: true,
    default: () => crypto.randomBytes(16).toString('hex'),
  },
});

tokenSchema.index({ queueId: 1, tokenNumber: 1 }, { unique: true });
tokenSchema.index({ queueId: 1, status: 1, tokenNumber: 1 });
tokenSchema.index({ queueId: 1, status: 1, checkInExpiresAt: 1 });
tokenSchema.index({ closedAt: 1 }, { expireAfterSeconds: 604800 });

export const Token: Model<IToken> =
  (mongoose.models.Token as Model<IToken>) || mongoose.model<IToken>('Token', tokenSchema);

export default Token;
