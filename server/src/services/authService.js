import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Queue from '../models/Queue.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const DEMO_USER_EMAIL = 'demo@walkinqueue.dev';
const DEMO_USER_NAME = 'Demo Organizer';
const DEMO_QUEUE_SLUG = 'city-clinic-morning-opd';

function signToken(user) {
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

function toPublicUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
  };
}

async function upsertOnInsert(Model, filter, buildInsertDoc) {
  const existing = await Model.findOne(filter);
  if (existing) {
    return existing;
  }

  const insertDoc = await buildInsertDoc();
  try {
    return await Model.findOneAndUpdate(
      filter,
      { $setOnInsert: insertDoc },
      { upsert: true, new: true }
    );
  } catch (err) {
    if (err?.code === 11000) {
      const doc = await Model.findOne(filter);
      if (doc) return doc;
    }
    throw err;
  }
}

export async function register({ name, email, password }) {
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    throw new AppError(409, 'Email is already registered', 'EMAIL_IN_USE');
  }

  const passwordHash = await bcrypt.hash(password, 10);

  let user;
  try {
    user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
    });
  } catch (err) {
    if (err?.code === 11000) {
      throw new AppError(409, 'Email is already registered', 'EMAIL_IN_USE');
    }
    throw err;
  }

  return {
    token: signToken(user),
    user: toPublicUser(user),
  };
}

export async function login({ email, password }) {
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

export async function demoLogin() {
  const demoUser = await upsertOnInsert(User, { email: DEMO_USER_EMAIL }, async () => ({
    name: DEMO_USER_NAME,
    email: DEMO_USER_EMAIL,
    passwordHash: await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10),
  }));

  const queue = await upsertOnInsert(Queue, { slug: DEMO_QUEUE_SLUG }, () => ({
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
