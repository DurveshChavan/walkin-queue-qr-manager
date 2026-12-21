const RAW_API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000';
export const API_BASE_URL = RAW_API_URL.trim().replace(/\/+$/, '');

const TOKEN_STORAGE_KEY = 'wq_auth_token';
const USER_STORAGE_KEY = 'wq_auth_user';

export function getAuthToken() {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function getStoredUser() {
  try {
    const raw = window.localStorage.getItem(USER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveAuthSession({ token, user }) {
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
}

export function clearAuthSession() {
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    window.localStorage.removeItem(USER_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export function saveVisitorSecret(tokenId, secret) {
  try {
    window.sessionStorage.setItem(`wq_token_secret:${tokenId}`, secret);
  } catch {
    // Ignore storage errors.
  }
}

export function getVisitorSecret(tokenId) {
  try {
    return window.sessionStorage.getItem(`wq_token_secret:${tokenId}`);
  } catch {
    return null;
  }
}

export function removeVisitorSecret(tokenId) {
  try {
    window.sessionStorage.removeItem(`wq_token_secret:${tokenId}`);
  } catch {
    // Ignore storage errors.
  }
}

export function saveActivePassForQueue(slug, passInfo) {
  if (!slug || !passInfo?.tokenId) return;
  try {
    window.localStorage.setItem(`wq_active_pass:${slug}`, JSON.stringify(passInfo));
  } catch {
    // Ignore storage errors.
  }
}

export function getActivePassForQueue(slug) {
  if (!slug) return null;
  try {
    const raw = window.localStorage.getItem(`wq_active_pass:${slug}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearActivePassForQueue(slug) {
  if (!slug) return;
  try {
    window.localStorage.removeItem(`wq_active_pass:${slug}`);
  } catch {
    // Ignore storage errors.
  }
}

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest(path, { method = 'GET', body, auth = true } = {}) {
  const headers = {
    Accept: 'application/json',
  };

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (auth) {
    const token = getAuthToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Unable to reach the server. Please check your connection.');
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const code = data?.error?.code || 'REQUEST_FAILED';
    const message = data?.error?.message || `Request failed with status ${response.status}`;
    throw new ApiError(response.status, code, message);
  }

  return data;
}

export const healthApi = {
  check: () => apiRequest('/api/health', { auth: false }),
};

export const authApi = {
  register: (payload) => apiRequest('/api/auth/register', { method: 'POST', body: payload, auth: false }),
  login: (payload) => apiRequest('/api/auth/login', { method: 'POST', body: payload, auth: false }),
  demo: () => apiRequest('/api/auth/demo', { method: 'POST', auth: false }),
};

export const queueApi = {
  listMine: () => apiRequest('/api/queues'),
  create: (payload) => apiRequest('/api/queues', { method: 'POST', body: payload }),
  update: (slug, payload) => apiRequest(`/api/queues/${encodeURIComponent(slug)}`, { method: 'PATCH', body: payload }),
  getPublic: (slug) => apiRequest(`/api/queues/${encodeURIComponent(slug)}`, { auth: false }),
  listTokens: (slug) => apiRequest(`/api/queues/${encodeURIComponent(slug)}/tokens`),
  join: (slug, payload) =>
    apiRequest(`/api/queues/${encodeURIComponent(slug)}/tokens`, {
      method: 'POST',
      body: payload,
      auth: false,
    }),
  callNext: (slug) => apiRequest(`/api/queues/${encodeURIComponent(slug)}/next`, { method: 'PATCH' }),
  analytics: (slug) => apiRequest(`/api/queues/${encodeURIComponent(slug)}/analytics`),
  simulate: (slug, count = 5) =>
    apiRequest(`/api/queues/${encodeURIComponent(slug)}/simulate`, {
      method: 'POST',
      body: { count },
    }),
};

export const tokenApi = {
  getPass: (tokenId) => apiRequest(`/api/tokens/${encodeURIComponent(tokenId)}`, { auth: false }),
  updateStatus: (tokenId, status, { publicSecret, auth = true } = {}) =>
    apiRequest(`/api/tokens/${encodeURIComponent(tokenId)}/status`, {
      method: 'PATCH',
      body: publicSecret ? { status, publicSecret } : { status },
      auth,
    }),
};
