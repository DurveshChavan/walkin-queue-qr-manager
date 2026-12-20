import crypto from 'node:crypto';
import mongoose from 'mongoose';

export const TOKEN_STATUSES = Object.freeze([
  'WAITING',
  'CALLED',
  'SERVING',
  'COMPLETED',
  'EXPIRED',
  'CANCELLED',
]);

const tokenSchema = new mongoose.Schema({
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
tokenSchema.index({ closedAt: 1 }, { expireAfterSeconds: 604800 });

export const Token = mongoose.models.Token || mongoose.model('Token', tokenSchema);

export default Token;
