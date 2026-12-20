import mongoose from 'mongoose';
import { env } from './env.js';
import { AppError } from '../utils/AppError.js';

const SERVER_SELECTION_TIMEOUT_MS = 3000;
const DB_RETRY_COOLDOWN_MS = 5000;

let cached = globalThis.__mongooseCache;
if (!cached) {
  cached = globalThis.__mongooseCache = {
    conn: null,
    promise: null,
    listenersBound: false,
    lastFailureAt: 0,
  };
}

function ensureDisconnectListeners() {
  if (cached.listenersBound) {
    return;
  }
  cached.listenersBound = true;

  mongoose.connection.on('disconnected', () => {
    if (cached.conn) {
      cached.conn = null;
      cached.promise = null;
    }
  });
}

export async function connectDB() {
  ensureDisconnectListeners();

  const { readyState } = mongoose.connection;

  if (readyState === 1) {
    cached.lastFailureAt = 0;
    cached.conn = cached.conn || mongoose;
    return cached.conn;
  }

  // If a prior connection dropped or is disconnecting, discard the stale cached promise.
  if (cached.conn || readyState === 3) {
    cached.conn = null;
    cached.promise = null;
  }

  if (!cached.promise && cached.lastFailureAt) {
    const elapsedMs = Date.now() - cached.lastFailureAt;
    if (elapsedMs < DB_RETRY_COOLDOWN_MS) {
      throw new AppError(503, 'Database service temporarily unavailable', 'SERVICE_UNAVAILABLE');
    }
  }

  if (!cached.promise) {
    cached.promise = mongoose
      .connect(env.MONGO_URI, {
        maxPoolSize: 5,
        serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS,
        bufferCommands: false,
      })
      .then((mongooseInstance) => {
        cached.lastFailureAt = 0;
        cached.conn = mongooseInstance;
        return mongooseInstance;
      })
      .catch((error) => {
        cached.lastFailureAt = Date.now();
        cached.promise = null;
        cached.conn = null;
        throw error;
      });
  }

  cached.conn = await cached.promise;
  return cached.conn;
}
