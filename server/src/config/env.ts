import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const serverEnvPath = path.resolve(__dirname, '../../.env');

dotenv.config({ path: serverEnvPath });

const originListSchema = z
  .string()
  .trim()
  .min(1, 'CLIENT_ORIGIN is required')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  )
  .refine((origins) => origins.length > 0, {
    message: 'CLIENT_ORIGIN must contain at least one origin',
  })
  .refine(
    (origins) =>
      origins.every((origin) => {
        if (origin.includes('*') || origin === 'null') return false;
        try {
          const parsed = new URL(origin);
          const isHttp = parsed.protocol === 'http:' || parsed.protocol === 'https:';
          const hasNoCredentials = !parsed.username && !parsed.password;
          const isBareOrigin = parsed.pathname === '/' && !parsed.search && !parsed.hash;
          return isHttp && hasNoCredentials && isBareOrigin;
        } catch {
          return false;
        }
      }),
    {
      message:
        'CLIENT_ORIGIN entries must be valid http(s) origins without wildcards, paths, or credentials',
    }
  )
  .transform((origins) => [...new Set(origins.map((origin) => new URL(origin).origin))]);

export type NodeEnv = 'development' | 'test' | 'production';

export const envSchema = z.object({
  NODE_ENV: z.preprocess(
    (val) => (typeof val === 'string' ? val.trim() : val),
    z.enum(['development', 'test', 'production']).default('development')
  ),
  PORT: z.coerce.number().int().positive('PORT must be a positive integer').default(5000),
  MONGO_URI: z
    .string()
    .trim()
    .min(1, 'MONGO_URI is required')
    .refine(
      (uri) => uri.startsWith('mongodb://') || uri.startsWith('mongodb+srv://'),
      'MONGO_URI must start with mongodb:// or mongodb+srv://'
    ),
  JWT_SECRET: z.string().trim().min(16, 'JWT_SECRET must be at least 16 characters long'),
  CLIENT_ORIGIN: originListSchema,
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
    .join('\n');
  console.error(`Invalid server environment configuration:\n${details}`);
  process.exit(1);
}

export interface ServerEnv {
  readonly NODE_ENV: NodeEnv;
  readonly PORT: number;
  readonly MONGO_URI: string;
  readonly JWT_SECRET: string;
  readonly CLIENT_ORIGIN: string;
  readonly CLIENT_ORIGINS: readonly string[];
}

export const env: ServerEnv = Object.freeze({
  NODE_ENV: parsed.data.NODE_ENV,
  PORT: parsed.data.PORT,
  MONGO_URI: parsed.data.MONGO_URI,
  JWT_SECRET: parsed.data.JWT_SECRET,
  CLIENT_ORIGIN: parsed.data.CLIENT_ORIGIN.join(','),
  CLIENT_ORIGINS: parsed.data.CLIENT_ORIGIN,
});
