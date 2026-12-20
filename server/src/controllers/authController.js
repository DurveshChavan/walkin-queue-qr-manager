import * as authService from '../services/authService.js';

export async function register(req, res) {
  const payload = req.validated?.body ?? req.body;
  const result = await authService.register(payload);
  res.status(201).json(result);
}

export async function login(req, res) {
  const payload = req.validated?.body ?? req.body;
  const result = await authService.login(payload);
  res.status(200).json(result);
}

export async function demo(_req, res) {
  const result = await authService.demoLogin();
  res.status(200).json(result);
}

export default {
  register,
  login,
  demo,
};
