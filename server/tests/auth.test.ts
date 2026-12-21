import express from 'express';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, it, expect, vi, afterEach } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/walkin_queue_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_at_least_16_chars';
process.env.CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

const { app } = await import('../src/app.js');
const { env } = await import('../src/config/env.js');
const { errorHandler } = await import('../src/middleware/errorHandler.js');
const { requireAuth } = await import('../src/middleware/auth.js');
const { User } = await import('../src/models/User.js');
const { Queue } = await import('../src/models/Queue.js');
const { Token, TOKEN_STATUSES } = await import('../src/models/Token.js');

describe('Models and Auth module', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Mongoose models & indexes', () => {
    it('configures User schema and strips passwordHash on toJSON', () => {
      const user = new User({
        name: '  Alice Organizer ',
        email: '  ALICE@Example.COM ',
        passwordHash: 'hashed_secret_value',
      });

      expect(user.name).toBe('Alice Organizer');
      expect(user.email).toBe('alice@example.com');
      const json = user.toJSON() as Record<string, unknown>;
      expect(json.passwordHash).toBeUndefined();
      expect(json.__v).toBeUndefined();
      expect(json.email).toBe('alice@example.com');
    });

    it('enforces Queue defaults and capacity/grace bounds', async () => {
      const ownerId = new mongoose.Types.ObjectId();
      const queue = new Queue({
        ownerId,
        name: '  Front Desk  ',
        slug: 'Front-Desk',
        maxCapacity: 25,
      });

      expect(queue.isOpen).toBe(true);
      expect(queue.graceMinutes).toBe(5);
      expect(queue.lastTokenNumber).toBe(0);
      expect(queue.activeCount).toBe(0);
      expect(queue.slug).toBe('front-desk');
      await expect(queue.validate()).resolves.toBeUndefined();

      const badQueue = new Queue({
        ownerId,
        name: 'Too Big',
        slug: 'too-big',
        maxCapacity: 501,
        graceMinutes: 61,
      });
      await expect(badQueue.validate()).rejects.toThrow();
    });

    it('configures Token BSON Dates, 32-char hex publicSecret, 6 statuses, and required indexes', () => {
      expect(TOKEN_STATUSES).toEqual([
        'WAITING',
        'CALLED',
        'SERVING',
        'COMPLETED',
        'EXPIRED',
        'CANCELLED',
      ]);

      const token = new Token({
        queueId: new mongoose.Types.ObjectId(),
        tokenNumber: 1,
        visitorName: 'Bob Walkin',
      });

      expect(token.status).toBe('WAITING');
      expect(token.issuedAt).toBeInstanceOf(Date);
      expect(token.publicSecret).toMatch(/^[0-9a-f]{32}$/);

      const indexes = Token.schema.indexes();
      expect(indexes).toEqual(
        expect.arrayContaining([
          [{ queueId: 1, tokenNumber: 1 }, expect.objectContaining({ unique: true })],
          [{ queueId: 1, status: 1, tokenNumber: 1 }, expect.any(Object)],
          [{ closedAt: 1 }, expect.objectContaining({ expireAfterSeconds: 604800 })],
        ])
      );
    });
  });

  describe('requireAuth middleware', () => {
    const protectedApp = express();
    protectedApp.get('/protected', requireAuth, (req, res) => {
      res.status(200).json({ user: req.user });
    });
    protectedApp.use(errorHandler);

    it('rejects missing or invalid Bearer tokens with 401', async () => {
      const missingRes = await request(protectedApp).get('/protected');
      expect(missingRes.status).toBe(401);
      expect(missingRes.body.error.code).toBe('UNAUTHORIZED');

      const badSchemeRes = await request(protectedApp)
        .get('/protected')
        .set('Authorization', 'Basic abc123');
      expect(badSchemeRes.status).toBe(401);

      const badJwtRes = await request(protectedApp)
        .get('/protected')
        .set('Authorization', 'Bearer not.a.valid.jwt');
      expect(badJwtRes.status).toBe(401);
    });

    it('attaches req.user = { id, email, name } for valid Bearer JWT', async () => {
      const token = jwt.sign(
        { sub: '507f1f77bcf86cd799439011', email: 'org@example.com', name: 'Organizer' },
        env.JWT_SECRET,
        { expiresIn: '1h' }
      );

      const res = await request(protectedApp)
        .get('/protected')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        user: {
          id: '507f1f77bcf86cd799439011',
          email: 'org@example.com',
          name: 'Organizer',
        },
      });
    });
  });

  describe('Auth endpoints (/api/auth/*)', () => {
    it('POST /api/auth/register validates input, hashes password, and returns 201 + JWT', async () => {
      const badRes = await request(app).post('/api/auth/register').send({
        name: 'A',
        email: 'not-an-email',
        password: 'short',
      });
      expect(badRes.status).toBe(400);
      expect(badRes.body.error.code).toBe('VALIDATION_ERROR');

      const userId = new mongoose.Types.ObjectId();
      vi.spyOn(User, 'findOne').mockResolvedValue(null);
      const createSpy = vi.spyOn(User, 'create').mockImplementation((async (doc: {
        name: string;
        email: string;
        passwordHash: string;
      }) => ({
        _id: userId,
        name: doc.name,
        email: doc.email,
        passwordHash: doc.passwordHash,
      })) as never);

      const res = await request(app).post('/api/auth/register').send({
        name: 'Jane Doe',
        email: 'JANE@Example.com',
        password: 'SuperSecretPassword123',
      });

      expect(res.status).toBe(201);
      expect(res.body.user).toEqual({
        id: userId.toString(),
        name: 'Jane Doe',
        email: 'jane@example.com',
      });
      expect(typeof res.body.token).toBe('string');

      const createdArg = createSpy.mock.calls[0][0] as unknown as { passwordHash: string };
      expect(createdArg.passwordHash).not.toBe('SuperSecretPassword123');
      expect(await bcrypt.compare('SuperSecretPassword123', createdArg.passwordHash)).toBe(true);

      const decoded = jwt.verify(res.body.token, env.JWT_SECRET) as jwt.JwtPayload;
      expect(decoded.sub).toBe(userId.toString());
      expect(decoded.email).toBe('jane@example.com');
    });

    it('POST /api/auth/register returns 409 when email already exists', async () => {
      vi.spyOn(User, 'findOne').mockResolvedValue({
        _id: new mongoose.Types.ObjectId(),
        email: 'jane@example.com',
      } as never);

      const res = await request(app).post('/api/auth/register').send({
        name: 'Jane Doe',
        email: 'jane@example.com',
        password: 'SuperSecretPassword123',
      });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('EMAIL_IN_USE');
    });

    it('POST /api/auth/login verifies password and rejects invalid credentials with 401', async () => {
      const userId = new mongoose.Types.ObjectId();
      const passwordHash = await bcrypt.hash('CorrectPassword123', 10);

      vi.spyOn(User, 'findOne').mockResolvedValue({
        _id: userId,
        name: 'Jane Doe',
        email: 'jane@example.com',
        passwordHash,
      } as never);

      const wrongRes = await request(app).post('/api/auth/login').send({
        email: 'jane@example.com',
        password: 'WrongPassword123',
      });
      expect(wrongRes.status).toBe(401);
      expect(wrongRes.body.error.code).toBe('INVALID_CREDENTIALS');

      const okRes = await request(app).post('/api/auth/login').send({
        email: 'JANE@Example.com',
        password: 'CorrectPassword123',
      });
      expect(okRes.status).toBe(200);
      expect(okRes.body.user).toEqual({
        id: userId.toString(),
        name: 'Jane Doe',
        email: 'jane@example.com',
      });
      expect((jwt.verify(okRes.body.token, env.JWT_SECRET) as jwt.JwtPayload).sub).toBe(
        userId.toString()
      );
    });

    it('POST /api/auth/demo idempotently ensures demo organizer + City Clinic — Morning OPD queue and returns JWT', async () => {
      const demoUserId = new mongoose.Types.ObjectId();
      const demoQueueId = new mongoose.Types.ObjectId();
      let storedUser: Record<string, unknown> | null = null;
      let storedQueue: Record<string, unknown> | null = null;

      vi.spyOn(User, 'findOne').mockImplementation((async () => storedUser) as never);
      vi.spyOn(User, 'findOneAndUpdate').mockImplementation((async (
        _filter: unknown,
        update: { $setOnInsert: Record<string, unknown> }
      ) => {
        if (!storedUser) {
          storedUser = {
            _id: demoUserId,
            ...update.$setOnInsert,
          };
        }
        return storedUser;
      }) as never);

      vi.spyOn(Queue, 'findOne').mockImplementation((async () => storedQueue) as never);
      vi.spyOn(Queue, 'findOneAndUpdate').mockImplementation((async (
        _filter: unknown,
        update: { $setOnInsert: Record<string, unknown> }
      ) => {
        if (!storedQueue) {
          storedQueue = {
            _id: demoQueueId,
            ...update.$setOnInsert,
          };
        }
        return storedQueue;
      }) as never);

      const firstRes = await request(app).post('/api/auth/demo');
      expect(firstRes.status).toBe(200);
      expect(firstRes.body.user).toEqual({
        id: demoUserId.toString(),
        name: 'Demo Organizer',
        email: 'demo@walkinqueue.dev',
      });
      expect(firstRes.body.queue).toEqual({
        id: demoQueueId.toString(),
        name: 'City Clinic — Morning OPD',
        slug: 'city-clinic-morning-opd',
        locationLabel: 'Building A, Ground Floor',
      });
      expect((jwt.verify(firstRes.body.token, env.JWT_SECRET) as jwt.JwtPayload).sub).toBe(
        demoUserId.toString()
      );

      const secondRes = await request(app).post('/api/auth/demo');
      expect(secondRes.status).toBe(200);
      expect(secondRes.body.user.id).toBe(demoUserId.toString());
      expect(secondRes.body.queue.id).toBe(demoQueueId.toString());
    });
  });
});
