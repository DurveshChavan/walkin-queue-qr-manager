import type { RequestHandler } from 'express';
import * as authService from '../services/authService.js';
import type { LoginInput, RegisterInput } from '../schemas/authSchemas.js';

export const register: RequestHandler = async (req, res) => {
  const payload = (req.validated?.body ?? req.body) as RegisterInput;
  const result = await authService.register(payload);
  res.status(201).json(result);
};

export const login: RequestHandler = async (req, res) => {
  const payload = (req.validated?.body ?? req.body) as LoginInput;
  const result = await authService.login(payload);
  res.status(200).json(result);
};

export const demo: RequestHandler = async (_req, res) => {
  const result = await authService.demoLogin();
  res.status(200).json(result);
};

export default {
  register,
  login,
  demo,
};
