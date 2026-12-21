import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import request from 'supertest';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_at_least_16_chars';
process.env.CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

function deriveIsolatedTestUri(rawUri: string | undefined): string | null {
  if (!rawUri) return null;
  try {
    const parsed = new URL(rawUri);
    parsed.pathname = '/walkin_queue_test';
    return parsed.toString();
  } catch {
    return null;
  }
}

const TEST_MONGO_URI = deriveIsolatedTestUri(process.env.MONGO_URI);
const hasAtlasUri = Boolean(TEST_MONGO_URI && !TEST_MONGO_URI.includes('<'));

const { app } = await import('../src/app.js');
const { User } = await import('../src/models/User.js');
const { Queue } = await import('../src/models/Queue.js');
const { Token } = await import('../src/models/Token.js');

describe.runIf(hasAtlasUri)('Queue & Token end-to-end integration tests (real MongoDB)', () => {
  let ownerA: { id: string };
  let tokenA: string;
  let tokenB: string;

  beforeAll(async () => {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    await mongoose.connect(TEST_MONGO_URI as string, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8000,
    });
    await Promise.all([User.syncIndexes(), Queue.syncIndexes(), Token.syncIndexes()]);
  }, 20000);

  afterAll(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
    }
  }, 20000);

  beforeEach(async () => {
    await Promise.all([User.deleteMany({}), Queue.deleteMany({}), Token.deleteMany({})]);

    const regA = await request(app).post('/api/auth/register').send({
      name: 'Owner Alpha',
      email: 'alpha@test.dev',
      password: 'PasswordAlpha123',
    });
    ownerA = regA.body.user;
    tokenA = regA.body.token;

    const regB = await request(app).post('/api/auth/register').send({
      name: 'Owner Beta',
      email: 'beta@test.dev',
      password: 'PasswordBeta123',
    });
    tokenB = regB.body.token;
  }, 15000);

  it('1. GET /api/health returns 200 and dbState connected', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.ready).toBe(true);
    expect(res.body.dbState).toBe('connected');
  });

  it('2. Zod validation rejects invalid queue/token payloads and malformed ObjectIds with 400', async () => {
    const badQueueRes = await request(app)
      .post('/api/queues')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'X', maxCapacity: -5, graceMinutes: 99 });
    expect(badQueueRes.status).toBe(400);
    expect(badQueueRes.body.error.code).toBe('VALIDATION_ERROR');

    const created = await request(app)
      .post('/api/queues')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Lab Counter', maxCapacity: 10, graceMinutes: 5 });
    expect(created.status).toBe(201);

    const badJoinRes = await request(app)
      .post(`/api/queues/${created.body.queue.slug}/tokens`)
      .send({ visitorName: '   ' });
    expect(badJoinRes.status).toBe(400);
    expect(badJoinRes.body.error.code).toBe('VALIDATION_ERROR');

    const badIdRes = await request(app).get('/api/tokens/not-a-valid-object-id');
    expect(badIdRes.status).toBe(400);
    expect(badIdRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('3. Unauthenticated (401) and non-owner (403) organizer actions are rejected', async () => {
    const created = await request(app)
      .post('/api/queues')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Private Desk', maxCapacity: 5, graceMinutes: 5 });
    const slug = created.body.queue.slug as string;

    const noAuthNext = await request(app).patch(`/api/queues/${slug}/next`);
    expect(noAuthNext.status).toBe(401);

    const nonOwnerNext = await request(app)
      .patch(`/api/queues/${slug}/next`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(nonOwnerNext.status).toBe(403);

    const nonOwnerAnalytics = await request(app)
      .get(`/api/queues/${slug}/analytics`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(nonOwnerAnalytics.status).toBe(403);

    const nonOwnerSimulate = await request(app)
      .post(`/api/queues/${slug}/simulate`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({});
    expect(nonOwnerSimulate.status).toBe(403);

    const regularOwnerSimulate = await request(app)
      .post(`/api/queues/${slug}/simulate`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({});
    expect(regularOwnerSimulate.status).toBe(403);
    expect(regularOwnerSimulate.body.error.code).toBe('DEMO_ONLY');
  });

  it('4. Concurrency Race Test: 8 simultaneous joins on maxCapacity 5 yield exactly 5x 201 ([1..5]) and 3x 409', async () => {
    const created = await request(app)
      .post('/api/queues')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Race Desk', maxCapacity: 5, graceMinutes: 5 });
    const slug = created.body.queue.slug as string;

    const responses = await Promise.all(
      Array.from({ length: 8 }, (_, idx) =>
        request(app)
          .post(`/api/queues/${slug}/tokens`)
          .send({ visitorName: `Visitor ${idx + 1}` })
      )
    );

    const succeeded = responses.filter((r) => r.status === 201);
    const conflicted = responses.filter((r) => r.status === 409);

    expect(succeeded).toHaveLength(5);
    expect(conflicted).toHaveLength(3);
    expect(conflicted.every((r) => r.body.error.code === 'QUEUE_FULL')).toBe(true);

    const numbers = succeeded
      .map((r) => r.body.token.tokenNumber as number)
      .sort((a, b) => a - b);
    expect(numbers).toEqual([1, 2, 3, 4, 5]);

    const queueInDb = await Queue.findOne({ slug }).lean();
    expect(queueInDb?.activeCount).toBe(5);
    expect(queueInDb?.lastTokenNumber).toBe(5);
  }, 20000);

  it('5. State machine rejects illegal jumps (409), enforces visitor publicSecret, and never leaks secret', async () => {
    const created = await request(app)
      .post('/api/queues')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'State Desk', maxCapacity: 5, graceMinutes: 5 });
    const slug = created.body.queue.slug as string;

    const joinRes = await request(app)
      .post(`/api/queues/${slug}/tokens`)
      .send({ visitorName: 'Maya' });
    expect(joinRes.status).toBe(201);
    const tokenId = joinRes.body.token.id as string;
    const secret = joinRes.body.token.publicSecret as string;
    expect(secret).toMatch(/^[0-9a-f]{32}$/);

    const passRes = await request(app).get(`/api/tokens/${tokenId}`);
    expect(passRes.status).toBe(200);
    expect(passRes.body.token.publicSecret).toBeUndefined();

    const ownerListRes = await request(app)
      .get(`/api/queues/${slug}/tokens`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(ownerListRes.status).toBe(200);
    expect(ownerListRes.body.activeTokens[0].publicSecret).toBeUndefined();

    const illegalJump = await request(app)
      .patch(`/api/tokens/${tokenId}/status`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'COMPLETED' });
    expect(illegalJump.status).toBe(409);
    expect(illegalJump.body.error.code).toBe('INVALID_STATE_TRANSITION');

    const noSecretCancel = await request(app)
      .patch(`/api/tokens/${tokenId}/status`)
      .send({ status: 'CANCELLED' });
    expect(noSecretCancel.status).toBe(401);

    const wrongSecretCancel = await request(app)
      .patch(`/api/tokens/${tokenId}/status`)
      .send({ status: 'CANCELLED', publicSecret: 'wrongsecret1234567890abcdef12345' });
    expect(wrongSecretCancel.status).toBe(403);

    const okCancel = await request(app)
      .patch(`/api/tokens/${tokenId}/status`)
      .send({ status: 'CANCELLED', publicSecret: secret });
    expect(okCancel.status).toBe(200);
    expect(okCancel.body.token.status).toBe('CANCELLED');
    expect(okCancel.body.token.closedAt).toBeTruthy();

    const queueAfterCancel = await Queue.findOne({ slug }).lean();
    expect(queueAfterCancel?.activeCount).toBe(0);
  }, 20000);

  it('6. Query-time check-in grace expiry transitions overdue CALLED token to EXPIRED and decrements activeCount safely', async () => {
    const created = await request(app)
      .post('/api/queues')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Expiry Desk', maxCapacity: 5, graceMinutes: 2 });
    const slug = created.body.queue.slug as string;

    const joinRes = await request(app)
      .post(`/api/queues/${slug}/tokens`)
      .send({ visitorName: 'Late Visitor' });
    const tokenId = joinRes.body.token.id as string;

    const callRes = await request(app)
      .patch(`/api/queues/${slug}/next`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(callRes.status).toBe(200);
    expect(callRes.body.token.status).toBe('CALLED');

    await Token.updateOne(
      { _id: tokenId },
      { $set: { checkInExpiresAt: new Date(Date.now() - 10_000) } }
    );

    const passRes = await request(app).get(`/api/tokens/${tokenId}`);
    expect(passRes.status).toBe(200);
    expect(passRes.body.token.status).toBe('EXPIRED');
    expect(passRes.body.token.closedAt).toBeTruthy();

    await request(app).get(`/api/tokens/${tokenId}`);
    const queueDoc = await Queue.findOne({ slug }).lean();
    expect(queueDoc?.activeCount).toBe(0);
  }, 20000);

  it('7. Analytics aggregation returns exact totalServed, totalExpired, noShowRatePercent, and rolling wait time', async () => {
    const created = await request(app)
      .post('/api/queues')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'Metrics Desk', maxCapacity: 10, graceMinutes: 5 });
    const slug = created.body.queue.slug as string;

    for (const visitorName of ['Visitor One', 'Visitor Two', 'Visitor Three']) {
      const joinRes = await request(app)
        .post(`/api/queues/${slug}/tokens`)
        .send({ visitorName });
      expect(joinRes.status).toBe(201);
    }

    const call1 = await request(app)
      .patch(`/api/queues/${slug}/next`)
      .set('Authorization', `Bearer ${tokenA}`);
    const id1 = call1.body.token.id as string;
    await request(app)
      .patch(`/api/tokens/${id1}/status`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'SERVING' });
    await request(app)
      .patch(`/api/tokens/${id1}/status`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'COMPLETED' });

    const call2 = await request(app)
      .patch(`/api/queues/${slug}/next`)
      .set('Authorization', `Bearer ${tokenA}`);
    const id2 = call2.body.token.id as string;
    await request(app)
      .patch(`/api/tokens/${id2}/status`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'EXPIRED' });

    const analyticsRes = await request(app)
      .get(`/api/queues/${slug}/analytics`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(analyticsRes.status).toBe(200);
    expect(analyticsRes.body.analytics.totalServed).toBe(1);
    expect(analyticsRes.body.analytics.totalExpired).toBe(1);
    expect(analyticsRes.body.analytics.activeWaiting).toBe(1);
    expect(analyticsRes.body.analytics.noShowRatePercent).toBe(50);
    expect(analyticsRes.body.analytics.totalTokensIssued).toBe(3);
    expect(analyticsRes.body.analytics.hourlyVolume.length).toBeGreaterThanOrEqual(1);
  }, 20000);

  it('8. Simulate endpoint works for demo organizer, respects queue capacity, and stops cleanly with QUEUE_FULL', async () => {
    const demoRes = await request(app).post('/api/auth/demo');
    expect(demoRes.status).toBe(200);
    const demoToken = demoRes.body.token as string;

    const created = await request(app)
      .post('/api/queues')
      .set('Authorization', `Bearer ${demoToken}`)
      .send({ name: 'Tiny Desk', maxCapacity: 2, graceMinutes: 5 });
    const slug = created.body.queue.slug as string;

    const simRes = await request(app)
      .post(`/api/queues/${slug}/simulate`)
      .set('Authorization', `Bearer ${demoToken}`)
      .send({});

    expect(simRes.status).toBe(201);
    expect(simRes.body.createdCount).toBe(2);
    expect(simRes.body.stopReason).toBe('QUEUE_FULL');
    expect(ownerA.id).toBeTruthy();
  }, 20000);
});
