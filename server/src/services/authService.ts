import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { FilterQuery, Model } from 'mongoose';
import User, { type IUser } from '../models/User.js';
import Queue, { type IQueue } from '../models/Queue.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import type { LoginInput, RegisterInput } from '../schemas/authSchemas.js';

const DEMO_USER_EMAIL = 'demo@walkinqueue.dev';
const DEMO_USER_NAME = 'Demo Organizer';
const DEMO_QUEUE_SLUG = 'city-clinic-morning-opd';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
}

export interface AuthResponse {
  token: string;
  user: PublicUser;
}

export interface DemoAuthResponse extends AuthResponse {
  queue: {
    id: string;
    name: string;
    slug: string;
    locationLabel: string;
  };
}

function signToken(user: Pick<IUser, '_id' | 'email' | 'name'>): string {
  return jwt.sign(
    {
      sub: user._id.toString(),
      email: user.email,
      name: user.name,
    },
    env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function toPublicUser(user: Pick<IUser, '_id' | 'name' | 'email'>): PublicUser {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
  };
}

async function upsertOnInsert<T>(
  model: Model<T>,
  filter: FilterQuery<T>,
  buildInsertDoc: () => Promise<Partial<T>> | Partial<T>
): Promise<T> {
  const existing = await model.findOne(filter);
  if (existing) {
    return existing;
  }

  const insertDoc = await buildInsertDoc();
  try {
    const upserted = await model.findOneAndUpdate(
      filter,
      { $setOnInsert: insertDoc } as never,
      { upsert: true, new: true }
    );
    if (upserted) return upserted;
  } catch (err: unknown) {
    if ((err as { code?: number })?.code === 11000) {
      const doc = await model.findOne(filter);
      if (doc) return doc;
    }
    throw err;
  }

  const fallback = await model.findOne(filter);
  if (!fallback) {
    throw new AppError(500, 'Failed to initialize record', 'INTERNAL_SERVER_ERROR');
  }
  return fallback;
}

export async function register({ name, email, password }: RegisterInput): Promise<AuthResponse> {
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    throw new AppError(409, 'Email is already registered', 'EMAIL_IN_USE');
  }

  const passwordHash = await bcrypt.hash(password, 10);

  let user: IUser;
  try {
    user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
    });
  } catch (err: unknown) {
    if ((err as { code?: number })?.code === 11000) {
      throw new AppError(409, 'Email is already registered', 'EMAIL_IN_USE');
    }
    throw err;
  }

  return {
    token: signToken(user),
    user: toPublicUser(user),
  };
}

export async function login({ email, password }: LoginInput): Promise<AuthResponse> {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail });
  if (!user) {
    throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  }

  return {
    token: signToken(user),
    user: toPublicUser(user),
  };
}

export async function demoLogin(): Promise<DemoAuthResponse> {
  const demoUser = await upsertOnInsert<IUser>(User, { email: DEMO_USER_EMAIL }, async () => ({
    name: DEMO_USER_NAME,
    email: DEMO_USER_EMAIL,
    passwordHash: await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10),
  }));

  const queue = await upsertOnInsert<IQueue>(Queue, { slug: DEMO_QUEUE_SLUG }, () => ({
    ownerId: demoUser._id,
    name: 'City Clinic — Morning OPD',
    slug: DEMO_QUEUE_SLUG,
    locationLabel: 'Building A, Ground Floor',
    isOpen: true,
    maxCapacity: 50,
    graceMinutes: 5,
  }));

  return {
    token: signToken(demoUser),
    user: toPublicUser(demoUser),
    queue: {
      id: queue._id.toString(),
      name: queue.name,
      slug: queue.slug,
      locationLabel: queue.locationLabel,
    },
  };
}
