import mongoose from 'mongoose';

const queueSchema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    locationLabel: {
      type: String,
      trim: true,
      default: '',
    },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    isOpen: {
      type: Boolean,
      default: true,
    },
    maxCapacity: {
      type: Number,
      required: true,
      min: 1,
      max: 500,
    },
    graceMinutes: {
      type: Number,
      required: true,
      min: 1,
      max: 60,
      default: 5,
    },
    lastTokenNumber: {
      type: Number,
      default: 0,
      min: 0,
    },
    activeCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

export const Queue = mongoose.models.Queue || mongoose.model('Queue', queueSchema);

export default Queue;
