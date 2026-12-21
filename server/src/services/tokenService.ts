import crypto from 'node:crypto';
import type { Types } from 'mongoose';
import Queue from '../models/Queue.js';
import Token, { type IToken, type TokenStatus } from '../models/Token.js';
import { AppError } from '../utils/AppError.js';
import type { AuthUser } from '../types/express.js';
import type { JoinQueueInput, UpdateTokenStatusInput } from '../schemas/queueSchemas.js';

export const DEMO_USER_EMAIL = 'demo@walkinqueue.dev';

export const ALLOWED_TRANSITIONS: Readonly<Record<TokenStatus, readonly TokenStatus[]>> =
  Object.freeze({
    WAITING: ['CALLED', 'CANCELLED'],
    CALLED: ['SERVING', 'EXPIRED'],
    SERVING: ['COMPLETED'],
    COMPLETED: [],
    EXPIRED: [],
    CANCELLED: [],
  });

interface SimulatedVisitor {
  readonly visitorName: string;
  readonly visitorNote: string;
}

const SIMULATED_VISITORS: readonly SimulatedVisitor[] = [
  { visitorName: 'Aarav Patel', visitorNote: 'General consultation' },
  { visitorName: 'Diya Sharma', visitorNote: 'Follow-up visit' },
  { visitorName: 'Rohan Verma', visitorNote: 'Lab report review' },
  { visitorName: 'Meera Nair', visitorNote: 'Prescription renewal' },
  { visitorName: 'Kabir Mehta', visitorNote: 'New walk-in registration' },
  { visitorName: 'Ananya Iyer', visitorNote: 'Certificate verification' },
  { visitorName: 'Vikram Joshi', visitorNote: 'Routine check-up' },
  { visitorName: 'Priya Desai', visitorNote: 'Quick document sign-off' },
];

export interface SerializedToken {
  id: string;
  queueId: string;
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
  publicSecret?: string;
}

function safeSecretEqual(provided: unknown, expected: unknown): boolean {
  if (typeof provided !== 'string' || typeof expected !== 'string') {
    return false;
  }
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function serializeToken(token: IToken, { includeSecret = false } = {}): SerializedToken {
  const data: SerializedToken = {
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

  if (includeSecret) {
    data.publicSecret = token.publicSecret;
  }

  return data;
}

export async function decrementActiveCount(queueId: Types.ObjectId, amount = 1): Promise<void> {
  const updated = await Queue.findOneAndUpdate(
    { _id: queueId, activeCount: { $gte: amount } },
    { $inc: { activeCount: -amount } },
    { new: true }
  );

  if (!updated) {
    await Queue.updateOne(
      { _id: queueId, activeCount: { $lt: amount } },
      { $set: { activeCount: 0 } }
    );
  }
}

export async function expireOverdueCalledTokens(
  queueId: Types.ObjectId,
  now: Date = new Date()
): Promise<number> {
  const overdueTokens = await Token.find({
    queueId,
    status: 'CALLED',
    checkInExpiresAt: { $ne: null, $lte: now },
  })
    .select('_id')
    .lean();

  let expiredCount = 0;

  for (const candidate of overdueTokens) {
    const expired = await Token.findOneAndUpdate(
      {
        _id: candidate._id,
        status: 'CALLED',
        checkInExpiresAt: { $ne: null, $lte: now },
      },
      {
        $set: {
          status: 'EXPIRED',
          closedAt: now,
        },
      },
      { new: true }
    );

    if (expired) {
      await decrementActiveCount(queueId, 1);
      expiredCount += 1;
    }
  }

  return expiredCount;
}

export async function issueToken(slug: string, { visitorName, visitorNote = '' }: JoinQueueInput) {
  const normalizedSlug = slug.trim().toLowerCase();

  const updatedQueue = await Queue.findOneAndUpdate(
    {
      slug: normalizedSlug,
      isOpen: true,
      $expr: { $lt: ['$activeCount', '$maxCapacity'] },
    },
    {
      $inc: { lastTokenNumber: 1, activeCount: 1 },
    },
    { new: true }
  );

  if (!updatedQueue) {
    const existing = await Queue.findOne({ slug: normalizedSlug })
      .select('isOpen activeCount maxCapacity')
      .lean();
    if (!existing) {
      throw new AppError(404, 'Queue not found', 'QUEUE_NOT_FOUND');
    }
    if (!existing.isOpen) {
      throw new AppError(
        409,
        'This queue is currently closed and not accepting new tokens',
        'QUEUE_CLOSED'
      );
    }
    throw new AppError(409, 'This queue has reached its maximum capacity', 'QUEUE_FULL');
  }

  const now = new Date();
  const publicSecret = crypto.randomBytes(16).toString('hex');

  let token: IToken;
  try {
    token = await Token.create({
      queueId: updatedQueue._id,
      tokenNumber: updatedQueue.lastTokenNumber,
      visitorName: visitorName.trim(),
      visitorNote: visitorNote.trim(),
      status: 'WAITING',
      issuedAt: now,
      publicSecret,
    });
  } catch (err) {
    await decrementActiveCount(updatedQueue._id, 1);
    throw err;
  }

  const positionAhead = await Token.countDocuments({
    queueId: updatedQueue._id,
    status: 'WAITING',
    tokenNumber: { $lt: token.tokenNumber },
  });

  return {
    token: serializeToken(token, { includeSecret: true }),
    positionAhead,
    queue: {
      id: updatedQueue._id.toString(),
      name: updatedQueue.name,
      slug: updatedQueue.slug,
      locationLabel: updatedQueue.locationLabel || '',
      graceMinutes: updatedQueue.graceMinutes,
    },
  };
}

export async function getTokenPass(tokenId: string) {
  const now = new Date();
  let token = await Token.findById(tokenId);
  if (!token) {
    throw new AppError(404, 'Token not found', 'TOKEN_NOT_FOUND');
  }

  if (token.status === 'CALLED' && token.checkInExpiresAt && token.checkInExpiresAt <= now) {
    const expired = await Token.findOneAndUpdate(
      {
        _id: token._id,
        status: 'CALLED',
        checkInExpiresAt: { $ne: null, $lte: now },
      },
      {
        $set: {
          status: 'EXPIRED',
          closedAt: now,
        },
      },
      { new: true }
    );

    if (expired) {
      await decrementActiveCount(token.queueId, 1);
      token = expired;
    } else {
      token = (await Token.findById(tokenId)) || token;
    }
  }

  const queue = await Queue.findById(token.queueId)
    .select('name slug locationLabel isOpen graceMinutes')
    .lean();

  if (!queue) {
    throw new AppError(404, 'Queue not found for this token', 'QUEUE_NOT_FOUND');
  }

  let positionAhead = 0;
  if (token.status === 'WAITING') {
    positionAhead = await Token.countDocuments({
      queueId: token.queueId,
      status: 'WAITING',
      tokenNumber: { $lt: token.tokenNumber },
    });
  }

  const remainingSeconds =
    token.status === 'CALLED' && token.checkInExpiresAt
      ? Math.max(0, Math.ceil((new Date(token.checkInExpiresAt).getTime() - now.getTime()) / 1000))
      : null;

  return {
    token: serializeToken(token, { includeSecret: false }),
    positionAhead,
    remainingSeconds,
    queue: {
      id: queue._id.toString(),
      name: queue.name,
      slug: queue.slug,
      locationLabel: queue.locationLabel || '',
      isOpen: queue.isOpen,
      graceMinutes: queue.graceMinutes,
    },
  };
}

export async function callNextToken(ownerId: string, slug: string) {
  const normalizedSlug = slug.trim().toLowerCase();
  const queue = await Queue.findOne({ slug: normalizedSlug });
  if (!queue) {
    throw new AppError(404, 'Queue not found', 'QUEUE_NOT_FOUND');
  }
  if (queue.ownerId.toString() !== ownerId) {
    throw new AppError(403, 'You do not have permission to manage this queue', 'FORBIDDEN');
  }

  const now = new Date();
  const expiredPreviousCount = await expireOverdueCalledTokens(queue._id, now);
  const checkInExpiresAt = new Date(now.getTime() + queue.graceMinutes * 60000);

  const nextToken = await Token.findOneAndUpdate(
    { queueId: queue._id, status: 'WAITING' },
    {
      $set: {
        status: 'CALLED',
        calledAt: now,
        checkInExpiresAt,
      },
    },
    {
      sort: { tokenNumber: 1 },
      new: true,
    }
  );

  if (!nextToken) {
    throw new AppError(409, 'No waiting visitors in this queue', 'NO_WAITING_TOKENS');
  }

  return {
    token: serializeToken(nextToken, { includeSecret: false }),
    expiredPreviousCount,
    remainingSeconds: Math.max(0, Math.ceil((checkInExpiresAt.getTime() - now.getTime()) / 1000)),
  };
}

export async function transitionTokenStatus(
  tokenId: string,
  { status: targetStatus, publicSecret }: UpdateTokenStatusInput,
  user: AuthUser | null | undefined
) {
  const now = new Date();
  const token = await Token.findById(tokenId);
  if (!token) {
    throw new AppError(404, 'Token not found', 'TOKEN_NOT_FOUND');
  }

  const queue = await Queue.findById(token.queueId).select('ownerId').lean();
  if (!queue) {
    throw new AppError(404, 'Queue not found', 'QUEUE_NOT_FOUND');
  }

  const isOwner = Boolean(user && queue.ownerId.toString() === user.id);

  if (targetStatus === 'CANCELLED') {
    const hasSecret = typeof publicSecret === 'string' && publicSecret.length > 0;
    const secretMatches = hasSecret && safeSecretEqual(publicSecret, token.publicSecret);

    if (!isOwner && !secretMatches) {
      if (!user && !hasSecret) {
        throw new AppError(
          401,
          'Owner authentication or matching publicSecret is required to cancel',
          'UNAUTHORIZED'
        );
      }
      throw new AppError(403, 'Not authorized to cancel this token', 'FORBIDDEN');
    }
  } else {
    if (!user) {
      throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
    }
    if (!isOwner) {
      throw new AppError(
        403,
        'You do not have permission to modify tokens in this queue',
        'FORBIDDEN'
      );
    }
  }

  if (
    token.status === 'CALLED' &&
    token.checkInExpiresAt &&
    token.checkInExpiresAt <= now &&
    targetStatus === 'SERVING'
  ) {
    const expired = await Token.findOneAndUpdate(
      {
        _id: token._id,
        status: 'CALLED',
        checkInExpiresAt: { $ne: null, $lte: now },
      },
      {
        $set: { status: 'EXPIRED', closedAt: now },
      },
      { new: true }
    );
    if (expired) {
      await decrementActiveCount(token.queueId, 1);
    }
    throw new AppError(409, 'Check-in window has expired for this token', 'CHECK_IN_EXPIRED');
  }

  const allowedNext = ALLOWED_TRANSITIONS[token.status] ?? [];
  if (!allowedNext.includes(targetStatus)) {
    throw new AppError(
      409,
      `Illegal token transition: ${token.status} -> ${targetStatus}`,
      'INVALID_STATE_TRANSITION'
    );
  }

  const updateSet: Partial<IToken> = { status: targetStatus };
  let isTerminal = false;

  if (targetStatus === 'CALLED') {
    const queueDoc = await Queue.findById(token.queueId).select('graceMinutes').lean();
    const graceMinutes = queueDoc?.graceMinutes ?? 5;
    updateSet.calledAt = now;
    updateSet.checkInExpiresAt = new Date(now.getTime() + graceMinutes * 60000);
  } else if (targetStatus === 'SERVING') {
    updateSet.servedAt = now;
  } else if (targetStatus === 'COMPLETED') {
    updateSet.completedAt = now;
    updateSet.closedAt = now;
    isTerminal = true;
  } else if (targetStatus === 'EXPIRED' || targetStatus === 'CANCELLED') {
    updateSet.closedAt = now;
    isTerminal = true;
  }

  const updatedToken = await Token.findOneAndUpdate(
    { _id: token._id, status: token.status },
    { $set: updateSet },
    { new: true }
  );

  if (!updatedToken) {
    throw new AppError(
      409,
      'Token state changed concurrently. Please refresh and retry.',
      'STATE_CONFLICT'
    );
  }

  if (isTerminal) {
    await decrementActiveCount(token.queueId, 1);
  }

  return {
    token: serializeToken(updatedToken, { includeSecret: false }),
  };
}

export async function simulateWalkIns(user: AuthUser, slug: string, count = 5) {
  if (user.email.trim().toLowerCase() !== DEMO_USER_EMAIL) {
    throw new AppError(
      403,
      'Walk-in simulation is only available in the Demo Organizer workspace',
      'DEMO_ONLY'
    );
  }

  const normalizedSlug = slug.trim().toLowerCase();
  const queue = await Queue.findOne({ slug: normalizedSlug })
    .select('ownerId lastTokenNumber isOpen')
    .lean();
  if (!queue) {
    throw new AppError(404, 'Queue not found', 'QUEUE_NOT_FOUND');
  }
  if (queue.ownerId.toString() !== user.id) {
    throw new AppError(403, 'You do not have permission to manage this queue', 'FORBIDDEN');
  }

  const safeCount = Math.min(Math.max(1, count), 5);
  const startIdx = queue.lastTokenNumber % SIMULATED_VISITORS.length;
  const created: SerializedToken[] = [];
  let stopReason: string | null = null;

  for (let i = 0; i < safeCount; i += 1) {
    const template = SIMULATED_VISITORS[(startIdx + i) % SIMULATED_VISITORS.length];
    try {
      const issued = await issueToken(normalizedSlug, template);
      created.push(issued.token);
    } catch (err: unknown) {
      if (err instanceof AppError && err.statusCode === 409) {
        if (created.length === 0) {
          throw err;
        }
        stopReason = err.code;
        break;
      }
      throw err;
    }
  }

  return {
    created,
    createdCount: created.length,
    requestedCount: safeCount,
    stopReason,
  };
}
