export function validate({ body, params, query } = {}) {
  return (req, _res, next) => {
    const validated = { ...(req.validated || {}) };
    if (body) validated.body = body.parse(req.body ?? {});
    if (params) validated.params = params.parse(req.params);
    if (query) validated.query = query.parse(req.query);
    req.validated = validated;
    next();
  };
}
