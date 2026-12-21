import express, { type Express } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import mongoose from 'mongoose';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { AppError, errorHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/authRoutes.js';
import queueRoutes from './routes/queueRoutes.js';
import tokenRoutes from './routes/tokenRoutes.js';

const MONGO_READY_STATES: Readonly<Record<number, string>> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

const app: Express = express();

app.set('trust proxy', 1);
app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      if (origin === 'null') {
        callback(new AppError(403, 'Origin not allowed by CORS', 'CORS_FORBIDDEN'));
        return;
      }
      if (!origin || env.CLIENT_ORIGINS.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new AppError(403, 'Origin not allowed by CORS', 'CORS_FORBIDDEN'));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', async (_req, res) => {
  if (env.NODE_ENV !== 'test') {
    try {
      await connectDB();
    } catch {
      // Keep liveness endpoint resilient when the database is temporarily unreachable.
    }
  }

  const readyState = mongoose.connection.readyState;
  res.status(200).json({
    status: 'ok',
    ready: readyState === 1,
    dbState: MONGO_READY_STATES[readyState] ?? 'unknown',
    uptimeSeconds: Math.floor(process.uptime()),
  });
});

app.get('/api/health/ready', async (_req, res) => {
  if (env.NODE_ENV !== 'test') {
    try {
      await connectDB();
    } catch {
      // Fall through to report 503 not_ready when MongoDB cannot be reached.
    }
  }

  const readyState = mongoose.connection.readyState;
  const isReady = readyState === 1;

  res.status(isReady ? 200 : 503).json({
    status: isReady ? 'ready' : 'not_ready',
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

app.use('/api/auth', authRoutes);
app.use('/api/queues', queueRoutes);
app.use('/api/tokens', tokenRoutes);

app.use((req, _res, next) => {
  next(new AppError(404, `Route not found: ${req.method} ${req.originalUrl}`, 'NOT_FOUND'));
});

app.use(errorHandler);

export { app };
export default app;
