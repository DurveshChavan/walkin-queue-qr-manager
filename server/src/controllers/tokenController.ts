import type { RequestHandler } from 'express';
import * as tokenService from '../services/tokenService.js';
import type {
  JoinQueueInput,
  SlugParam,
  TokenIdParam,
  UpdateTokenStatusInput,
} from '../schemas/queueSchemas.js';

export const createToken: RequestHandler = async (req, res) => {
  const { slug } = req.validated!.params as SlugParam;
  const result = await tokenService.issueToken(slug, req.validated!.body as JoinQueueInput);
  res.status(201).json(result);
};

export const getToken: RequestHandler = async (req, res) => {
  const { id } = req.validated!.params as TokenIdParam;
  const result = await tokenService.getTokenPass(id);
  res.status(200).json(result);
};

export const updateTokenStatus: RequestHandler = async (req, res) => {
  const { id } = req.validated!.params as TokenIdParam;
  const result = await tokenService.transitionTokenStatus(
    id,
    req.validated!.body as UpdateTokenStatusInput,
    req.user
  );
  res.status(200).json(result);
};
