import crypto from 'node:crypto';
import Queue from '../models/Queue.js';
import Token from '../models/Token.js';
import { AppError } from '../utils/AppError.js';
import { expireOverdueCalledTokens } from './tokenService.js';

function slugify(value) {
  return value
    .toString()
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function serializeQueue(queue) {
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

function serializeOwnerToken(token) {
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

function summarizeTokenBrief(token) {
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

async function computeRollingAvgWaitMinutes(queueId) {
  const result = await Token.aggregate([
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

export async function createQueue(ownerId, { name, locationLabel = '', slug, maxCapacity, graceMinutes = 5 }) {
  const hasExplicitSlug = Boolean(slug);
  let targetSlug = hasExplicitSlug ? slugify(slug) : slugify(name);

  if (!targetSlug) {
    targetSlug = `queue-${crypto.randomBytes(3).toString('hex')}`;
  }

  if (hasExplicitSlug) {
    const existing = await Queue.findOne({ slug: targetSlug }).select('_id').lean();
    if (existing) {
      throw new AppError(409, `A queue with slug "${targetSlug}" already exists`, 'SLUG_IN_USE');
    }
  } else {
    const existing = await Queue.findOne({ slug: targetSlug }).select('_id').lean();
    if (existing) {
      targetSlug = `${targetSlug}-${crypto.randomBytes(2).toString('hex')}`;
    }
  }

  let queue;
  try {
    queue = await Queue.create({
      ownerId,
      name: name.trim(),
      locationLabel: locationLabel.trim(),
      slug: targetSlug,
      maxCapacity,
      graceMinutes,
    });
  } catch (err) {
    if (err?.code === 11000) {
      throw new AppError(409, `A queue with slug "${targetSlug}" already exists`, 'SLUG_IN_USE');
    }
    throw err;
  }

  return { queue: serializeQueue(queue) };
}

export async function listOwnerQueues(ownerId) {
  const queues = await Queue.find({ ownerId }).sort({ createdAt: -1 });
  const enriched = [];

  for (const queue of queues) {
    await expireOverdueCalledTokens(queue._id);
    const freshQueue = (await Queue.findById(queue._id)) || queue;
    const [waitingCount, calledToken, servingToken] = await Promise.all([
      Token.countDocuments({ queueId: queue._id, status: 'WAITING' }),
      Token.findOne({ queueId: queue._id, status: 'CALLED' }).sort({ tokenNumber: 1 }).lean(),
      Token.findOne({ queueId: queue._id, status: 'SERVING' }).sort({ tokenNumber: 1 }).lean(),
    ]);

    enriched.push({
      ...serializeQueue(freshQueue),
      waitingCount,
      calledToken: summarizeTokenBrief(calledToken),
      servingToken: summarizeTokenBrief(servingToken),
    });
  }

  return { queues: enriched };
}

export async function updateQueue(ownerId, slug, updates) {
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

export async function getPublicQueue(slug) {
  const normalizedSlug = slug.trim().toLowerCase();
  const queue = await Queue.findOne({ slug: normalizedSlug });
  if (!queue) {
    throw new AppError(404, 'Queue not found', 'QUEUE_NOT_FOUND');
  }

  await expireOverdueCalledTokens(queue._id);
  const freshQueue = (await Queue.findById(queue._id)) || queue;

  const [waitingCount, calledToken, servingToken, rollingAvgWaitMinutes] = await Promise.all([
    Token.countDocuments({ queueId: freshQueue._id, status: 'WAITING' }),
    Token.findOne({ queueId: freshQueue._id, status: 'CALLED' }).sort({ tokenNumber: 1 }).lean(),
    Token.findOne({ queueId: freshQueue._id, status: 'SERVING' }).sort({ tokenNumber: 1 }).lean(),
    computeRollingAvgWaitMinutes(freshQueue._id),
  ]);

  // Estimate wait for a newly arriving visitor: if no history exists yet, fall back to graceMinutes baseline.
  const perVisitorEstimate = rollingAvgWaitMinutes > 0 ? rollingAvgWaitMinutes : freshQueue.graceMinutes;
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

export async function getOwnerQueueTokens(ownerId, slug) {
  const normalizedSlug = slug.trim().toLowerCase();
  const queue = await Queue.findOne({ slug: normalizedSlug });
  if (!queue) {
    throw new AppError(404, 'Queue not found', 'QUEUE_NOT_FOUND');
  }
  if (queue.ownerId.toString() !== ownerId) {
    throw new AppError(403, 'You do not have permission to view tokens for this queue', 'FORBIDDEN');
  }

  await expireOverdueCalledTokens(queue._id);
  const freshQueue = (await Queue.findById(queue._id)) || queue;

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

export async function getQueueAnalytics(ownerId, slug) {
  const normalizedSlug = slug.trim().toLowerCase();
  const queue = await Queue.findOne({ slug: normalizedSlug });
  if (!queue) {
    throw new AppError(404, 'Queue not found', 'QUEUE_NOT_FOUND');
  }
  if (queue.ownerId.toString() !== ownerId) {
    throw new AppError(403, 'You do not have permission to view analytics for this queue', 'FORBIDDEN');
  }

  await expireOverdueCalledTokens(queue._id);

  const last24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const [agg] = await Token.aggregate([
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

  const counts = Object.fromEntries((agg?.statusCounts ?? []).map((entry) => [entry._id, entry.count]));
  const totalServed = counts.COMPLETED ?? 0;
  const totalExpired = counts.EXPIRED ?? 0;
  const totalCancelled = counts.CANCELLED ?? 0;
  const activeWaiting = counts.WAITING ?? 0;
  const calledCount = counts.CALLED ?? 0;
  const servingCount = counts.SERVING ?? 0;
  const totalTokensIssued = totalServed + totalExpired + totalCancelled + activeWaiting + calledCount + servingCount;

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
