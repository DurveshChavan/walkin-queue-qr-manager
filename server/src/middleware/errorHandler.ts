import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../utils/AppError.js';

export { AppError };

interface MongoLikeError extends Error {
  code?: number;
  status?: number;
  statusCode?: number;
  type?: string;
  path?: string;
  value?: unknown;
  keyValue?: Record<string, unknown>;
  errors?: Record<string, { message?: string } | undefined>;
  cause?: { code?: number; keyValue?: Record<string, unknown> };
}

function formatZodMessage(error: ZodError): string {
  if (!error.issues?.length) {
    return 'Request validation failed';
  }
  return error.issues
    .map((issue) => {
      const path = issue.path?.length ? `${issue.path.join('.')}: ` : '';
      return `${path}${issue.message}`;
    })
    .join('; ');
}

function formatMongooseValidationMessage(error: MongoLikeError): string {
  const messages = Object.values(error.errors || {})
    .map((entry) => entry?.message)
    .filter((msg): msg is string => Boolean(msg));
  return messages.length ? messages.join('; ') : error.message || 'Validation failed';
}

function formatDuplicateKeyMessage(error: MongoLikeError): string {
  const keyValue = error.keyValue || error.cause?.keyValue;
  if (keyValue && typeof keyValue === 'object') {
    const fields = Object.keys(keyValue);
    if (fields.length) {
      return `Duplicate value for ${fields.join(', ')}`;
    }
  }
  return 'Resource already exists';
}

export const errorHandler: ErrorRequestHandler = (err: MongoLikeError, _req, res, _next) => {
  if (err instanceof ZodError || err?.name === 'ZodError') {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: formatZodMessage(err as unknown as ZodError),
      },
    });
    return;
  }

  if (err?.name === 'CastError') {
    const rawValue = err.value;
    const safeValue =
      rawValue !== null && typeof rawValue === 'object' ? '[invalid]' : String(rawValue);
    res.status(400).json({
      error: {
        code: 'INVALID_ID',
        message: `Invalid ${err.path || 'identifier'}: ${safeValue}`,
      },
    });
    return;
  }

  if (err?.name === 'ValidationError') {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: formatMongooseValidationMessage(err),
      },
    });
    return;
  }

  if (err?.code === 11000 || err?.cause?.code === 11000) {
    res.status(409).json({
      error: {
        code: 'DUPLICATE_KEY',
        message: formatDuplicateKeyMessage(err),
      },
    });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
      },
    });
    return;
  }

  if (err instanceof SyntaxError && (err.status === 400 || err.statusCode === 400) && 'body' in err) {
    res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body',
      },
    });
    return;
  }

  if (err?.type === 'entity.too.large') {
    res.status(413).json({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload is too large',
      },
    });
    return;
  }

  if (
    err?.name === 'MongoServerSelectionError' ||
    err?.name === 'MongooseServerSelectionError' ||
    err?.name === 'MongoNetworkError'
  ) {
    res.status(503).json({
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'Database service temporarily unavailable',
      },
    });
    return;
  }

  const rawStatus = err?.statusCode ?? err?.status;
  const statusCode =
    typeof rawStatus === 'number' && Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus < 600
      ? rawStatus
      : 500;

  const nodeEnv = process.env.NODE_ENV?.trim();
  const isProd = nodeEnv === 'production';

  if (statusCode >= 500 && nodeEnv !== 'test') {
    console.error('[errorHandler]', err);
  }

  if (statusCode < 500) {
    res.status(statusCode).json({
      error: {
        code: 'BAD_REQUEST',
        message: isProd ? 'Request could not be processed' : err?.message || 'Bad request',
      },
    });
    return;
  }

  res.status(statusCode).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: isProd ? 'Internal server error' : err?.message || 'Internal server error',
    },
  });
};
