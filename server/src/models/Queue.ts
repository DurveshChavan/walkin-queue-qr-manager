import mongoose, { type Model, type Types } from 'mongoose';

export interface IQueue {
  _id: Types.ObjectId;
  ownerId: Types.ObjectId;
  name: string;
  locationLabel: string;
  slug: string;
  isOpen: boolean;
  maxCapacity: number;
  graceMinutes: number;
  lastTokenNumber: number;
  activeCount: number;
  createdAt?: Date;
  updatedAt?: Date;
}

const queueSchema = new mongoose.Schema<IQueue>(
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

export const Queue: Model<IQueue> =
  (mongoose.models.Queue as Model<IQueue>) || mongoose.model<IQueue>('Queue', queueSchema);

export default Queue;
