export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

export interface ValidatedData {
  body?: unknown;
  params?: unknown;
  query?: unknown;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser | null;
      validated?: ValidatedData;
    }
  }
}

export {};
