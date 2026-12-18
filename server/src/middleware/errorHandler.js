import { ZodError } from 'zod';
import { AppError } from '../utils/AppError.js';

export { AppError };

function formatZodMessage(error) {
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

function formatMongooseValidationMessage(error) {
  const messages = Object.values(error.errors || {})
    .map((entry) => entry?.message)
    .filter(Boolean);
  return messages.length ? messages.join('; ') : error.message || 'Validation failed';
}

function formatDuplicateKeyMessage(error) {
  const keyValue = error.keyValue || error.cause?.keyValue;
  if (keyValue && typeof keyValue === 'object') {
    const fields = Object.keys(keyValue);
    if (fields.length) {
      return `Duplicate value for ${fields.join(', ')}`;
    }
  }
  return 'Resource already exists';
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError || err?.name === 'ZodError') {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: formatZodMessage(err),
      },
    });
  }

  if (err?.name === 'CastError') {
    return res.status(400).json({
      error: {
        code: 'INVALID_ID',
        message: `Invalid ${err.path || 'identifier'}: ${err.value}`,
      },
    });
  }

  if (err?.name === 'ValidationError') {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: formatMongooseValidationMessage(err),
      },
    });
  }

  if (err?.code === 11000 || err?.cause?.code === 11000) {
    return res.status(409).json({
      error: {
        code: 'DUPLICATE_KEY',
        message: formatDuplicateKeyMessage(err),
      },
    });
  }

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
      },
    });
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request body',
      },
    });
  }

  const statusCode =
    Number.isInteger(err?.statusCode) && err.statusCode >= 400 && err.statusCode < 600
      ? err.statusCode
      : 500;

  const isProd = process.env.NODE_ENV === 'production';

  return res.status(statusCode).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: isProd ? 'Internal server error' : err?.message || 'Internal server error',
    },
  });
}
