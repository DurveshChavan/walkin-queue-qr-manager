import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { z } from 'zod';
import { describe, it, expect } from 'vitest';

process.env.NODE_ENV = 'test';
process.env.MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/walkin_queue_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_at_least_16_chars';
process.env.CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

const { app } = await import('../src/app.js');
const { AppError, errorHandler } = await import('../src/middleware/errorHandler.js');

describe('Server foundation', () => {
  it('GET /api/health returns 200 with status, dbState, and uptimeSeconds', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(typeof res.body.dbState).toBe('string');
    expect(typeof res.body.uptimeSeconds).toBe('number');
  });

  it('rejects disallowed CORS origins and literal null origin with 403', async () => {
    const evilRes = await request(app)
      .get('/api/health')
      .set('Origin', 'https://evil.example.com');

    expect(evilRes.status).toBe(403);
    expect(evilRes.body).toEqual({
      error: {
        code: 'CORS_FORBIDDEN',
        message: 'Origin not allowed by CORS',
      },
    });

    const nullOriginRes = await request(app).get('/api/health').set('Origin', 'null');
    expect(nullOriginRes.status).toBe(403);
    expect(nullOriginRes.body.error.code).toBe('CORS_FORBIDDEN');
  });

  it('returns uniform 404 JSON for unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.message).toContain('/api/does-not-exist');
  });

  describe('errorHandler mappings', () => {
    const testApp = express();
    testApp.use(express.json());

    testApp.get('/zod', () => {
      z.object({ count: z.number().int() }).parse({ count: 'abc' });
    });

    testApp.get('/cast', () => {
      throw new mongoose.Error.CastError('ObjectId', 'bad-id', 'queueId');
    });

    testApp.get('/mongoose-validation', () => {
      const err = new mongoose.Error.ValidationError();
      err.addError(
        'name',
        new mongoose.Error.ValidatorError({ message: 'Queue name is required', path: 'name' })
      );
      throw err;
    });

    testApp.get('/duplicate', () => {
      const err = new Error('E11000 duplicate key error') as Error & {
        code?: number;
        keyValue?: Record<string, string>;
      };
      err.code = 11000;
      err.keyValue = { slug: 'front-desk' };
      throw err;
    });

    testApp.get('/app-error', () => {
      throw new AppError(409, 'Queue is full', 'QUEUE_FULL');
    });

    testApp.use(errorHandler);

    it('maps ZodError to 400', async () => {
      const res = await request(testApp).get('/zod');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.message).toContain('count');
    });

    it('maps Mongoose CastError to 400', async () => {
      const res = await request(testApp).get('/cast');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('INVALID_ID');
    });

    it('maps Mongoose ValidationError to 400', async () => {
      const res = await request(testApp).get('/mongoose-validation');
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(res.body.error.message).toContain('Queue name is required');
    });

    it('maps duplicate key 11000 to 409', async () => {
      const res = await request(testApp).get('/duplicate');
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('DUPLICATE_KEY');
      expect(res.body.error.message).toContain('slug');
    });

    it('maps custom AppError to its statusCode and message', async () => {
      const res = await request(testApp).get('/app-error');
      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        error: {
          code: 'QUEUE_FULL',
          message: 'Queue is full',
        },
      });
    });
  });
});
