import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

interface TokenPayload {
  sub?: unknown;
  email?: unknown;
  name?: unknown;
}

export const requireAuth: RequestHandler = (req, _res, next) => {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string') {
    throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
  }

  const match = /^Bearer\s+(\S+)$/.exec(authHeader.trim());
  if (!match) {
    throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
  }

  let payload: string | jwt.JwtPayload;
  try {
    payload = jwt.verify(match[1], env.JWT_SECRET);
  } catch {
    throw new AppError(401, 'Invalid or expired token', 'UNAUTHORIZED');
  }

  const claims = typeof payload === 'object' && payload !== null ? (payload as TokenPayload) : null;
  if (
    !claims ||
    typeof claims.sub !== 'string' ||
    !claims.sub ||
    typeof claims.email !== 'string' ||
    !claims.email ||
    typeof claims.name !== 'string' ||
    !claims.name
  ) {
    throw new AppError(401, 'Invalid or expired token', 'UNAUTHORIZED');
  }

  req.user = {
    id: claims.sub,
    email: claims.email,
    name: claims.name,
  };

  next();
};

export const auth = requireAuth;

export const optionalAuth: RequestHandler = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !authHeader.trim()) {
    req.user = null;
    next();
    return;
  }

  requireAuth(req, res, next);
};
