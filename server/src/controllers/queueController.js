import * as queueService from '../services/queueService.js';
import * as tokenService from '../services/tokenService.js';

export async function createQueue(req, res) {
  const result = await queueService.createQueue(req.user.id, req.validated.body);
  res.status(201).json(result);
}

export async function listQueues(req, res) {
  const result = await queueService.listOwnerQueues(req.user.id);
  res.status(200).json(result);
}

export async function getPublicQueue(req, res) {
  const result = await queueService.getPublicQueue(req.validated.params.slug);
  res.status(200).json(result);
}

export async function updateQueue(req, res) {
  const result = await queueService.updateQueue(
    req.user.id,
    req.validated.params.slug,
    req.validated.body
  );
  res.status(200).json(result);
}

export async function listQueueTokens(req, res) {
  const result = await queueService.getOwnerQueueTokens(req.user.id, req.validated.params.slug);
  res.status(200).json(result);
}

export async function callNext(req, res) {
  const result = await tokenService.callNextToken(req.user.id, req.validated.params.slug);
  res.status(200).json(result);
}

export async function getAnalytics(req, res) {
  const result = await queueService.getQueueAnalytics(req.user.id, req.validated.params.slug);
  res.status(200).json(result);
}

export async function simulate(req, res) {
  const count = req.validated?.body?.count ?? 5;
  const result = await tokenService.simulateWalkIns(req.user.id, req.validated.params.slug, count);
  res.status(201).json(result);
}
