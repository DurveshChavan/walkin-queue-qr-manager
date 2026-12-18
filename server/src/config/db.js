import mongoose from 'mongoose';
import { env } from './env.js';

let cached = globalThis.__mongooseCache;
if (!cached) {
  cached = globalThis.__mongooseCache = { conn: null, promise: null, listenersBound: false };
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
    cached.conn = cached.conn || mongoose;
    return cached.conn;
  }

  // If a prior connection dropped or is disconnecting, discard the stale cached promise.
  if (cached.conn || readyState === 3) {
    cached.conn = null;
    cached.promise = null;
  }

  if (!cached.promise) {
    cached.promise = mongoose
      .connect(env.MONGO_URI, {
        maxPoolSize: 5,
        serverSelectionTimeoutMS: 5000,
        bufferCommands: false,
      })
      .then((mongooseInstance) => {
        cached.conn = mongooseInstance;
        return mongooseInstance;
      })
      .catch((error) => {
        cached.promise = null;
        cached.conn = null;
        throw error;
      });
  }

  cached.conn = await cached.promise;
  return cached.conn;
}
