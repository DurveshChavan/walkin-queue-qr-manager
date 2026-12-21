import type { RequestHandler } from 'express';
import * as queueService from '../services/queueService.js';
import * as tokenService from '../services/tokenService.js';
import type {
  CreateQueueInput,
  SimulateWalkInsInput,
  SlugParam,
  UpdateQueueInput,
} from '../schemas/queueSchemas.js';

export const createQueue: RequestHandler = async (req, res) => {
  const result = await queueService.createQueue(
    req.user!.id,
    req.validated!.body as CreateQueueInput
  );
  res.status(201).json(result);
};

export const listQueues: RequestHandler = async (req, res) => {
  const result = await queueService.listOwnerQueues(req.user!.id);
  res.status(200).json(result);
};

export const getPublicQueue: RequestHandler = async (req, res) => {
  const { slug } = req.validated!.params as SlugParam;
  const result = await queueService.getPublicQueue(slug);
  res.status(200).json(result);
};

export const updateQueue: RequestHandler = async (req, res) => {
  const { slug } = req.validated!.params as SlugParam;
  const result = await queueService.updateQueue(
    req.user!.id,
    slug,
    req.validated!.body as UpdateQueueInput
  );
  res.status(200).json(result);
};

export const listQueueTokens: RequestHandler = async (req, res) => {
  const { slug } = req.validated!.params as SlugParam;
  const result = await queueService.getOwnerQueueTokens(req.user!.id, slug);
  res.status(200).json(result);
};

export const callNext: RequestHandler = async (req, res) => {
  const { slug } = req.validated!.params as SlugParam;
  const result = await tokenService.callNextToken(req.user!.id, slug);
  res.status(200).json(result);
};

export const getAnalytics: RequestHandler = async (req, res) => {
  const { slug } = req.validated!.params as SlugParam;
  const result = await queueService.getQueueAnalytics(req.user!.id, slug);
  res.status(200).json(result);
};

export const simulate: RequestHandler = async (req, res) => {
  const { slug } = req.validated!.params as SlugParam;
  const body = req.validated?.body as SimulateWalkInsInput | undefined;
  const result = await tokenService.simulateWalkIns(req.user!, slug, body?.count ?? 5);
  res.status(201).json(result);
};
