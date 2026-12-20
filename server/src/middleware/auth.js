import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

export function requireAuth(req, _res, next) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string') {
    throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
  }

  const match = /^Bearer\s+(\S+)$/.exec(authHeader.trim());
  if (!match) {
    throw new AppError(401, 'Authentication required', 'UNAUTHORIZED');
  }

  let payload;
  try {
    payload = jwt.verify(match[1], env.JWT_SECRET);
  } catch {
    throw new AppError(401, 'Invalid or expired token', 'UNAUTHORIZED');
  }

  if (
    !payload ||
    typeof payload !== 'object' ||
    typeof payload.sub !== 'string' ||
    !payload.sub ||
    typeof payload.email !== 'string' ||
    !payload.email ||
    typeof payload.name !== 'string' ||
    !payload.name
  ) {
    throw new AppError(401, 'Invalid or expired token', 'UNAUTHORIZED');
  }

  req.user = {
    id: payload.sub,
    email: payload.email,
    name: payload.name,
  };

  next();
}

export const auth = requireAuth;

export function optionalAuth(req, _res, next) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !authHeader.trim()) {
    req.user = null;
    return next();
  }

  return requireAuth(req, _res, next);
}
