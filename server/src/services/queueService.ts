import crypto from 'node:crypto';
import type { Types } from 'mongoose';
import Queue, { type IQueue } from '../models/Queue.js';
import Token, { type IToken, type TokenStatus } from '../models/Token.js';
import { AppError } from '../utils/AppError.js';
import { expireOverdueCalledTokens } from './tokenService.js';
import type { CreateQueueInput, UpdateQueueInput } from '../schemas/queueSchemas.js';

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export interface SerializedQueue {
  id: string;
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

interface TokenBrief {
  id: string;
  tokenNumber: number;
  visitorName: string;
  status: TokenStatus;
  calledAt: Date | null;
  checkInExpiresAt: Date | null;
}

function serializeQueue(queue: IQueue): SerializedQueue {
  return {
    id: queue._id.toString(),
    name: queue.name,
    locationLabel: queue.locationLabel || '',
    slug: queue.slug,
    isOpen: queue.isOpen,
    maxCapacity: queue.maxCapacity,
    graceMinutes: queue.graceMinutes,
    lastTokenNumber: queue.lastTokenNumber,
    activeCount: queue.activeCount,
    createdAt: queue.createdAt,
    updatedAt: queue.updatedAt,
  };
}

function serializeOwnerToken(token: Omit<IToken, 'publicSecret'>) {
  return {
    id: token._id.toString(),
    queueId: token.queueId.toString(),
    tokenNumber: token.tokenNumber,
    visitorName: token.visitorName,
    visitorNote: token.visitorNote || '',
    status: token.status,
    issuedAt: token.issuedAt,
    calledAt: token.calledAt ?? null,
    checkInExpiresAt: token.checkInExpiresAt ?? null,
    servedAt: token.servedAt ?? null,
    completedAt: token.completedAt ?? null,
    closedAt: token.closedAt ?? null,
  };
}

function summarizeTokenBrief(
  token: Pick<IToken, '_id' | 'tokenNumber' | 'visitorName' | 'status' | 'calledAt' | 'checkInExpiresAt'> | null
): TokenBrief | null {
  if (!token) return null;
  return {
    id: token._id.toString(),
    tokenNumber: token.tokenNumber,
    visitorName: token.visitorName,
    status: token.status,
    calledAt: token.calledAt ?? null,
    checkInExpiresAt: token.checkInExpiresAt ?? null,
  };
}

async function computeRollingAvgWaitMinutes(queueId: Types.ObjectId): Promise<number> {
  const result = await Token.aggregate<{ avgWaitMs: number }>([
    { $match: { queueId, status: 'COMPLETED' } },
    { $sort: { completedAt: -1, tokenNumber: -1 } },
    { $limit: 10 },
    {
      $project: {
        waitMs: {
          $max: [
            0,
            {
              $subtract: [
                { $ifNull: ['$servedAt', { $ifNull: ['$calledAt', '$completedAt'] }] },
                '$issuedAt',
              ],
            },
          ],
        },
      },
    },
    {
      $group: {
        _id: null,
        avgWaitMs: { $avg: '$waitMs' },
      },
    },
  ]);

  if (!result.length || typeof result[0].avgWaitMs !== 'number') {
    return 0;
  }

  return Math.round((result[0].avgWaitMs / 60000) * 10) / 10;
}

export async function createQueue(
  ownerId: string,
  { name, locationLabel = '', slug, maxCapacity, graceMinutes = 5 }: CreateQueueInput
) {
  const hasExplicitSlug = Boolean(slug);
  let targetSlug = hasExplicitSlug && slug ? slugify(slug) : slugify(name);

  if (!targetSlug) {
    targetSlug = `queue-${crypto.randomBytes(3).toString('hex')}`;
  }

  // Optimistic insert: rely on MongoDB's unique index on slug instead of a pre-flight findOne round trip.
  let queue: IQueue;
  try {
    queue = await Queue.create({
      ownerId,
      name: name.trim(),
      locationLabel: locationLabel.trim(),
      slug: targetSlug,
      maxCapacity,
      graceMinutes,
    });
  } catch (err: unknown) {
    if ((err as { code?: number })?.code === 11000) {
      if (hasExplicitSlug) {
        throw new AppError(409, `A queue with slug "${targetSlug}" already exists`, 'SLUG_IN_USE');
      }
      const fallbackSlug = `${targetSlug}-${crypto.randomBytes(2).toString('hex')}`;
      queue = await Queue.create({
        ownerId,
        name: name.trim(),
        locationLabel: locationLabel.trim(),
        slug: fallbackSlug,
        maxCapacity,
        graceMinutes,
      });
    } else {
      throw err;
    }
  }

  return { queue: serializeQueue(queue) };
}

export async function listOwnerQueues(ownerId: string) {
  const queues = await Queue.find({ ownerId }).sort({ createdAt: -1 }).lean();
  if (queues.length === 0) {
    return { queues: [] };
  }

  const queueIds = queues.map((q) => q._id);

  // Run expiry checks in parallel across owned queues rather than serially.
  const expiredCounts = await Promise.all(queueIds.map((id) => expireOverdueCalledTokens(id)));
  const anyExpired = expiredCounts.some((c) => c > 0);

  const [freshQueues, stats] = await Promise.all([
    anyExpired ? Queue.find({ ownerId }).sort({ createdAt: -1 }).lean() : Promise.resolve(queues),
    Token.aggregate<{
      _id: Types.ObjectId;
      waitingCount: number;
      calledTokens: Array<Pick<IToken, '_id' | 'tokenNumber' | 'visitorName' | 'status' | 'calledAt' | 'checkInExpiresAt'>>;
      servingTokens: Array<Pick<IToken, '_id' | 'tokenNumber' | 'visitorName' | 'status' | 'calledAt' | 'checkInExpiresAt'>>;
    }>([
      { $match: { queueId: { $in: queueIds }, status: { $in: ['WAITING', 'CALLED', 'SERVING'] } } },
      { $sort: { tokenNumber: 1 } },
      {
        $group: {
          _id: '$queueId',
          waitingCount: { $sum: { $cond: [{ $eq: ['$status', 'WAITING'] }, 1, 0] } },
          calledTokens: {
            $push: {
              $cond: [
                { $eq: ['$status', 'CALLED'] },
                {
                  _id: '$_id',
                  tokenNumber: '$tokenNumber',
                  visitorName: '$visitorName',
                  status: '$status',
                  calledAt: '$calledAt',
                  checkInExpiresAt: '$checkInExpiresAt',
                },
                '$$REMOVE',
              ],
            },
          },
          servingTokens: {
            $push: {
              $cond: [
                { $eq: ['$status', 'SERVING'] },
                {
                  _id: '$_id',
                  tokenNumber: '$tokenNumber',
                  visitorName: '$visitorName',
                  status: '$status',
                  calledAt: '$calledAt',
                  checkInExpiresAt: '$checkInExpiresAt',
                },
                '$$REMOVE',
              ],
            },
          },
        },
      },
    ]),
  ]);

  const statsByQueue = new Map(stats.map((row) => [row._id.toString(), row]));

  const enriched = freshQueues.map((q) => {
    const row = statsByQueue.get(q._id.toString());
    return {
      ...serializeQueue(q),
      waitingCount: row?.waitingCount ?? 0,
      calledToken: summarizeTokenBrief(row?.calledTokens?.[0] ?? null),
      servingToken: summarizeTokenBrief(row?.servingTokens?.[0] ?? null),
    };
  });

  return { queues: enriched };
}

export async function updateQueue(ownerId: string, slug: string, updates: UpdateQueueInput) {
  const normalizedSlug = slug.trim().toLowerCase();
  const queue = await Queue.findOne({ slug: normalizedSlug });
  if (!queue) {
    throw new AppError(404, 'Queue not found', 'QUEUE_NOT_FOUND');
  }
  if (queue.ownerId.toString() !== ownerId) {
    throw new AppError(403, 'You do not have permission to modify this queue', 'FORBIDDEN');
  }

  if (updates.name !== undefined) queue.name = updates.name;
  if (updates.locationLabel !== undefined) queue.locationLabel = updates.locationLabel;
  if (updates.isOpen !== undefined) queue.isOpen = updates.isOpen;
  if (updates.maxCapacity !== undefined) queue.maxCapacity = updates.maxCapacity;
  if (updates.graceMinutes !== undefined) queue.graceMinutes = updates.graceMinutes;

  await queue.save();

  return { queue: serializeQueue(queue) };
}

export async function getPublicQueue(slug: string) {
  const normalizedSlug = slug.trim().toLowerCase();
  const queue = await Queue.findOne({ slug: normalizedSlug });
  if (!queue) {
    throw new AppError(404, 'Queue not found', 'QUEUE_NOT_FOUND');
  }

  const expiredCount = await expireOverdueCalledTokens(queue._id);
  const freshQueue = expiredCount > 0 ? (await Queue.findById(queue._id).lean()) || queue : queue;

  const [waitingCount, calledToken, servingToken, rollingAvgWaitMinutes] = await Promise.all([
    Token.countDocuments({ queueId: freshQueue._id, status: 'WAITING' }),
    Token.findOne({ queueId: freshQueue._id, status: 'CALLED' }).sort({ tokenNumber: 1 }).lean(),
    Token.findOne({ queueId: freshQueue._id, status: 'SERVING' }).sort({ tokenNumber: 1 }).lean(),
    computeRollingAvgWaitMinutes(freshQueue._id),
  ]);

  const perVisitorEstimate =
    rollingAvgWaitMinutes > 0 ? rollingAvgWaitMinutes : freshQueue.graceMinutes;
  const activeAhead = waitingCount + (calledToken ? 1 : 0) + (servingToken ? 1 : 0);
  const estimatedWaitMinutes = Math.round(activeAhead * perVisitorEstimate);

  return {
    queue: {
      id: freshQueue._id.toString(),
      name: freshQueue.name,
      locationLabel: freshQueue.locationLabel || '',
      slug: freshQueue.slug,
      isOpen: freshQueue.isOpen,
      maxCapacity: freshQueue.maxCapacity,
      graceMinutes: freshQueue.graceMinutes,
      activeCount: freshQueue.activeCount,
      waitingCount,
      currentlyServing: summarizeTokenBrief(servingToken),
      calledToken: summarizeTokenBrief(calledToken),
      estimatedWaitMinutes,
      rollingAvgWaitMinutes,
    },
  };
}

export async function getOwnerQueueTokens(ownerId: string, slug: string) {
  const normalizedSlug = slug.trim().toLowerCase();
  const queue = await Queue.findOne({ slug: normalizedSlug });
  if (!queue) {
    throw new AppError(404, 'Queue not found', 'QUEUE_NOT_FOUND');
  }
  if (queue.ownerId.toString() !== ownerId) {
    throw new AppError(
      403,
      'You do not have permission to view tokens for this queue',
      'FORBIDDEN'
    );
  }

  const expiredCount = await expireOverdueCalledTokens(queue._id);
  const freshQueue = expiredCount > 0 ? (await Queue.findById(queue._id).lean()) || queue : queue;

  const [activeTokens, recentClosed] = await Promise.all([
    Token.find({
      queueId: queue._id,
      status: { $in: ['SERVING', 'CALLED', 'WAITING'] },
    })
      .sort({ tokenNumber: 1 })
      .select('-publicSecret')
      .lean(),
    Token.find({
      queueId: queue._id,
      status: { $in: ['COMPLETED', 'EXPIRED', 'CANCELLED'] },
    })
      .sort({ closedAt: -1, tokenNumber: -1 })
      .limit(15)
      .select('-publicSecret')
      .lean(),
  ]);

  return {
    queue: serializeQueue(freshQueue),
    activeTokens: activeTokens.map(serializeOwnerToken),
    recentClosed: recentClosed.map(serializeOwnerToken),
  };
}

interface AnalyticsFacetResult {
  statusCounts: Array<{ _id: TokenStatus; count: number }>;
  recentCompletedWait: Array<{ avgWaitMs: number; sampleSize: number }>;
  hourlyVolume: Array<{ hour: string; count: number }>;
}

export async function getQueueAnalytics(ownerId: string, slug: string) {
  const normalizedSlug = slug.trim().toLowerCase();
  const queue = await Queue.findOne({ slug: normalizedSlug });
  if (!queue) {
    throw new AppError(404, 'Queue not found', 'QUEUE_NOT_FOUND');
  }
  if (queue.ownerId.toString() !== ownerId) {
    throw new AppError(
      403,
      'You do not have permission to view analytics for this queue',
      'FORBIDDEN'
    );
  }

  await expireOverdueCalledTokens(queue._id);

  const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [agg] = await Token.aggregate<AnalyticsFacetResult>([
    { $match: { queueId: queue._id } },
    {
      $facet: {
        statusCounts: [
          {
            $group: {
              _id: '$status',
              count: { $sum: 1 },
            },
          },
        ],
        recentCompletedWait: [
          { $match: { status: 'COMPLETED' } },
          { $sort: { completedAt: -1, tokenNumber: -1 } },
          { $limit: 10 },
          {
            $project: {
              waitMs: {
                $max: [
                  0,
                  {
                    $subtract: [
                      { $ifNull: ['$servedAt', { $ifNull: ['$calledAt', '$completedAt'] }] },
                      '$issuedAt',
                    ],
                  },
                ],
              },
            },
          },
          {
            $group: {
              _id: null,
              avgWaitMs: { $avg: '$waitMs' },
              sampleSize: { $sum: 1 },
            },
          },
        ],
        hourlyVolume: [
          { $match: { issuedAt: { $gte: last24h } } },
          {
            $group: {
              _id: {
                $dateToString: { format: '%Y-%m-%d %H:00', date: '$issuedAt' },
              },
              count: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
          {
            $project: {
              _id: 0,
              hour: '$_id',
              count: 1,
            },
          },
        ],
      },
    },
  ]);

  const counts = Object.fromEntries(
    (agg?.statusCounts ?? []).map((entry) => [entry._id, entry.count])
  ) as Partial<Record<TokenStatus, number>>;

  const totalServed = counts.COMPLETED ?? 0;
  const totalExpired = counts.EXPIRED ?? 0;
  const totalCancelled = counts.CANCELLED ?? 0;
  const activeWaiting = counts.WAITING ?? 0;
  const calledCount = counts.CALLED ?? 0;
  const servingCount = counts.SERVING ?? 0;
  const totalTokensIssued =
    totalServed + totalExpired + totalCancelled + activeWaiting + calledCount + servingCount;

  const outcomeDenominator = totalServed + totalExpired;
  const noShowRatePercent =
    outcomeDenominator > 0 ? Math.round((totalExpired / outcomeDenominator) * 1000) / 10 : 0;

  const avgWaitMs = agg?.recentCompletedWait?.[0]?.avgWaitMs ?? 0;
  const rollingAvgWaitMinutes = avgWaitMs > 0 ? Math.round((avgWaitMs / 60000) * 10) / 10 : 0;

  return {
    analytics: {
      queueSlug: queue.slug,
      rollingAvgWaitMinutes,
      totalServed,
      totalExpired,
      totalCancelled,
      activeWaiting,
      calledCount,
      servingCount,
      totalTokensIssued,
      noShowRatePercent,
      hourlyVolume: agg?.hourlyVolume ?? [],
    },
  };
}
