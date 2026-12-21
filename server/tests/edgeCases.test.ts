import express from 'express';
import mongoose, { type Mongoose } from 'mongoose';
import request from 'supertest';
import { describe, it, expect, vi, afterEach } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/walkin_queue_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_at_least_16_chars';
process.env.CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

const { envSchema } = await import('../src/config/env.js');
const { connectDB } = await import('../src/config/db.js');
const { errorHandler } = await import('../src/middleware/errorHandler.js');

describe('Phase 1 edge cases', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    process.env.NODE_ENV = 'test';
    if (globalThis.__mongooseCache) {
      globalThis.__mongooseCache.conn = null;
      globalThis.__mongooseCache.promise = null;
      globalThis.__mongooseCache.lastFailureAt = 0;
    }
  });

  describe('envSchema validation', () => {
    const baseEnv = {
      NODE_ENV: 'development',
      PORT: '5000',
      MONGO_URI: 'mongodb://127.0.0.1:27017/walkin_queue',
      JWT_SECRET: 'test_jwt_secret_at_least_16_chars',
      CLIENT_ORIGIN: 'http://localhost:5173',
    };

    it('rejects wildcard subdomain origins and literal null origin', () => {
      expect(
        envSchema.safeParse({
          ...baseEnv,
          CLIENT_ORIGIN: 'https://*.example.com',
        }).success
      ).toBe(false);

      expect(
        envSchema.safeParse({
          ...baseEnv,
          CLIENT_ORIGIN: 'null',
        }).success
      ).toBe(false);
    });

    it('rejects origins with embedded credentials or non-root paths', () => {
      expect(
        envSchema.safeParse({
          ...baseEnv,
          CLIENT_ORIGIN: 'https://user:pass@example.com',
        }).success
      ).toBe(false);

      expect(
        envSchema.safeParse({
          ...baseEnv,
          CLIENT_ORIGIN: 'https://example.com/subpath',
        }).success
      ).toBe(false);
    });

    it('normalizes trailing slashes, deduplicates CLIENT_ORIGIN, and trims NODE_ENV', () => {
      const result = envSchema.safeParse({
        ...baseEnv,
        NODE_ENV: 'production\r\n',
        CLIENT_ORIGIN: 'https://app.example.com/, https://app.example.com',
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.NODE_ENV).toBe('production');
        expect(result.data.CLIENT_ORIGIN).toEqual(['https://app.example.com']);
      }
    });

    it('rejects non-mongodb MONGO_URI and whitespace-only JWT_SECRET', () => {
      expect(
        envSchema.safeParse({
          ...baseEnv,
          MONGO_URI: 'https://example.com/db',
        }).success
      ).toBe(false);

      expect(
        envSchema.safeParse({
          ...baseEnv,
          JWT_SECRET: '                ',
        }).success
      ).toBe(false);
    });
  });

  describe('connectDB caching and reconnect behavior', () => {
    it('shares an in-flight connection promise across concurrent callers', async () => {
      let resolveConnect!: (value: Mongoose) => void;
      const connectSpy = vi.spyOn(mongoose, 'connect').mockImplementation(
        () =>
          new Promise<Mongoose>((resolve) => {
            resolveConnect = resolve;
          })
      );

      const first = connectDB();
      const second = connectDB();
      expect(connectSpy).toHaveBeenCalledTimes(1);

      resolveConnect(mongoose);
      const [connA, connB] = await Promise.all([first, second]);
      expect(connA).toBe(mongoose);
      expect(connB).toBe(mongoose);
    });

    it('fails fast during cooldown after failure and retries once cooldown elapses', async () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));

      const connectSpy = vi
        .spyOn(mongoose, 'connect')
        .mockRejectedValueOnce(new Error('Connection refused'))
        .mockResolvedValueOnce(mongoose);

      await expect(connectDB()).rejects.toThrow('Connection refused');
      expect(connectSpy).toHaveBeenCalledTimes(1);

      await expect(connectDB()).rejects.toMatchObject({
        statusCode: 503,
        code: 'SERVICE_UNAVAILABLE',
      });
      expect(connectSpy).toHaveBeenCalledTimes(1);

      vi.advanceTimersByTime(5001);
      await expect(connectDB()).resolves.toBe(mongoose);
      expect(connectSpy).toHaveBeenCalledTimes(2);
    });

    it('reconnects instead of returning stale promise when connection drops after initial connect', async () => {
      const connectSpy = vi.spyOn(mongoose, 'connect').mockResolvedValue(mongoose);

      await connectDB();
      expect(connectSpy).toHaveBeenCalledTimes(1);

      await connectDB();
      expect(connectSpy).toHaveBeenCalledTimes(2);
    });
  });

  describe('errorHandler edge cases', () => {
    const testApp = express();
    testApp.use(express.json({ limit: '1kb' }));

    testApp.post('/json', (req, res) => {
      res.json({ ok: true, body: req.body });
    });

    testApp.get('/unhandled-500', () => {
      throw new Error('Sensitive database password leak');
    });

    testApp.get('/unhandled-400', () => {
      const err = new Error('Internal parser detail') as Error & { status?: number };
      err.status = 400;
      throw err;
    });

    testApp.get('/db-down', () => {
      const err = new Error('connect ECONNREFUSED 127.0.0.1:27017');
      err.name = 'MongoServerSelectionError';
      throw err;
    });

    testApp.get('/cast-object', () => {
      throw new mongoose.Error.CastError('ObjectId', { $gt: '' }, 'queueId');
    });

    testApp.get('/duplicate-cause', () => {
      const err = new Error('Write failed') as Error & {
        cause?: { code: number; keyValue: Record<string, string> };
      };
      err.cause = { code: 11000, keyValue: { code: 'A-101' } };
      throw err;
    });

    testApp.use(errorHandler);

    it('masks unhandled 500 and 4xx error messages in production', async () => {
      process.env.NODE_ENV = 'production';

      const res500 = await request(testApp).get('/unhandled-500');
      expect(res500.status).toBe(500);
      expect(res500.body).toEqual({
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Internal server error',
        },
      });

      const res400 = await request(testApp).get('/unhandled-400');
      expect(res400.status).toBe(400);
      expect(res400.body).toEqual({
        error: {
          code: 'BAD_REQUEST',
          message: 'Request could not be processed',
        },
      });

      process.env.NODE_ENV = 'production\r\n';
      const res500Trim = await request(testApp).get('/unhandled-500');
      expect(res500Trim.status).toBe(500);
      expect(res500Trim.body).toEqual({
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'Internal server error',
        },
      });
    });

    it('maps malformed JSON to 400 INVALID_JSON and oversized body to 413 PAYLOAD_TOO_LARGE', async () => {
      const badJsonRes = await request(testApp)
        .post('/json')
        .set('Content-Type', 'application/json')
        .send('{"broken":');
      expect(badJsonRes.status).toBe(400);
      expect(badJsonRes.body.error.code).toBe('INVALID_JSON');

      const largeRes = await request(testApp)
        .post('/json')
        .send({ data: 'x'.repeat(2048) });
      expect(largeRes.status).toBe(413);
      expect(largeRes.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    });

    it('maps MongoServerSelectionError to 503 SERVICE_UNAVAILABLE without leaking URI/host', async () => {
      const res = await request(testApp).get('/db-down');
      expect(res.status).toBe(503);
      expect(res.body).toEqual({
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'Database service temporarily unavailable',
        },
      });
    });

    it('sanitizes object CastError values and handles nested cause 11000 duplicate keys', async () => {
      const castRes = await request(testApp).get('/cast-object');
      expect(castRes.status).toBe(400);
      expect(castRes.body.error.message).toBe('Invalid queueId: [invalid]');

      const dupRes = await request(testApp).get('/duplicate-cause');
      expect(dupRes.status).toBe(409);
      expect(dupRes.body).toEqual({
        error: {
          code: 'DUPLICATE_KEY',
          message: 'Duplicate value for code',
        },
      });
    });
  });

  describe('non-test health endpoint resilience when DB is unreachable', () => {
    it('returns 200 on /api/health, 503 on /api/health/ready, and fails fast in production', async () => {
      vi.resetModules();
      process.env.NODE_ENV = 'production';

      const dbErr = new Error('connect ECONNREFUSED');
      dbErr.name = 'MongoServerSelectionError';
      const connectSpy = vi.spyOn(mongoose, 'connect').mockRejectedValue(dbErr);

      const { app: prodApp } = await import('../src/app.js');

      const healthRes = await request(prodApp).get('/api/health');
      expect(healthRes.status).toBe(200);
      expect(healthRes.body.status).toBe('ok');
      expect(healthRes.body.ready).toBe(false);
      expect(healthRes.body.dbState).toBe('disconnected');

      const readyRes = await request(prodApp).get('/api/health/ready');
      expect(readyRes.status).toBe(503);
      expect(readyRes.body.status).toBe('not_ready');
      expect(readyRes.body.dbState).toBe('disconnected');

      const otherRes = await request(prodApp).get('/api/anything-else');
      expect(otherRes.status).toBe(503);
      expect(otherRes.body.error.code).toBe('SERVICE_UNAVAILABLE');

      expect(connectSpy).toHaveBeenCalledTimes(1);
    });
  });
});
