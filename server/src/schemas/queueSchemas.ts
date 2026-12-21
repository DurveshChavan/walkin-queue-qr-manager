import { z } from 'zod';

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, 'Slug must be at least 2 characters')
  .max(80, 'Slug must be at most 80 characters')
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Slug may only contain lowercase letters, numbers, and single hyphens'
  );

export const slugParamSchema = z.object({
  slug: slugSchema,
});

export const tokenIdParamSchema = z.object({
  id: z.string().trim().regex(/^[0-9a-fA-F]{24}$/, 'Invalid token ID'),
});

export const createQueueSchema = z.object({
  name: z.string().trim().min(2, 'Queue name must be at least 2 characters').max(100),
  locationLabel: z.string().trim().max(120).optional().default(''),
  slug: slugSchema.optional(),
  maxCapacity: z.coerce
    .number()
    .int()
    .min(1, 'Capacity must be at least 1')
    .max(500, 'Capacity cannot exceed 500'),
  graceMinutes: z.coerce
    .number()
    .int()
    .min(1, 'Grace period must be at least 1 minute')
    .max(60, 'Grace period cannot exceed 60 minutes')
    .default(5),
});

export const updateQueueSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    locationLabel: z.string().trim().max(120).optional(),
    isOpen: z.boolean().optional(),
    maxCapacity: z.coerce.number().int().min(1).max(500).optional(),
    graceMinutes: z.coerce.number().int().min(1).max(60).optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update the queue',
  });

export const joinQueueSchema = z.object({
  visitorName: z.string().trim().min(1, 'Visitor name is required').max(80),
  visitorNote: z.string().trim().max(200).optional().default(''),
});

export const updateTokenStatusSchema = z.object({
  status: z.enum(['CALLED', 'SERVING', 'COMPLETED', 'EXPIRED', 'CANCELLED']),
  publicSecret: z.string().trim().min(1).max(128).optional(),
});

export const simulateWalkInsSchema = z.object({
  count: z.coerce.number().int().min(1).max(5).optional().default(5),
});

export type SlugParam = z.infer<typeof slugParamSchema>;
export type TokenIdParam = z.infer<typeof tokenIdParamSchema>;
export type CreateQueueInput = z.infer<typeof createQueueSchema>;
export type UpdateQueueInput = z.infer<typeof updateQueueSchema>;
export type JoinQueueInput = z.infer<typeof joinQueueSchema>;
export type UpdateTokenStatusInput = z.infer<typeof updateTokenStatusSchema>;
export type SimulateWalkInsInput = z.infer<typeof simulateWalkInsSchema>;
