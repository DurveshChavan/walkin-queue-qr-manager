import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { AppError, errorHandler } from './middleware/errorHandler.js';

const MONGO_READY_STATES = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

const app = express();

app.set('trust proxy', 1);
app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || env.CLIENT_ORIGINS.includes(origin)) {
        return callback(null, true);
      }
      return callback(new AppError(403, 'Origin not allowed by CORS', 'CORS_FORBIDDEN'));
    },
    credentials: true,
  })
);
app.use(express.json());

app.get('/api/health', async (_req, res) => {
  if (env.NODE_ENV !== 'test') {
    try {
      await connectDB();
    } catch {
      // Keep health endpoint resilient when the database is temporarily unreachable.
    }
  }

  const readyState = mongoose.connection.readyState;
  res.status(200).json({
    status: 'ok',
    dbState: MONGO_READY_STATES[readyState] ?? 'unknown',
    uptimeSeconds: Math.floor(process.uptime()),
  });
});

app.use(async (_req, _res, next) => {
  if (env.NODE_ENV !== 'test') {
    await connectDB();
  }
  next();
});

app.use((req, _res, next) => {
  next(new AppError(404, `Route not found: ${req.method} ${req.originalUrl}`, 'NOT_FOUND'));
});

app.use(errorHandler);

export { app };
export default app;
