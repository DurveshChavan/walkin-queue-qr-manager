import type { RequestHandler } from 'express';
import type { ZodTypeAny } from 'zod';

interface ValidationSchemas {
  body?: ZodTypeAny;
  params?: ZodTypeAny;
  query?: ZodTypeAny;
}

export function validate({ body, params, query }: ValidationSchemas = {}): RequestHandler {
  return (req, _res, next) => {
    const validated = { ...(req.validated || {}) };
    if (body) validated.body = body.parse(req.body ?? {});
    if (params) validated.params = params.parse(req.params);
    if (query) validated.query = query.parse(req.query);
    req.validated = validated;
    next();
  };
}
