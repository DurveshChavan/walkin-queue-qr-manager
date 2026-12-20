import * as tokenService from '../services/tokenService.js';

export async function createToken(req, res) {
  const result = await tokenService.issueToken(req.validated.params.slug, req.validated.body);
  res.status(201).json(result);
}

export async function getToken(req, res) {
  const result = await tokenService.getTokenPass(req.validated.params.id);
  res.status(200).json(result);
}

export async function updateTokenStatus(req, res) {
  const result = await tokenService.transitionTokenStatus(
    req.validated.params.id,
    req.validated.body,
    req.user
  );
  res.status(200).json(result);
}
