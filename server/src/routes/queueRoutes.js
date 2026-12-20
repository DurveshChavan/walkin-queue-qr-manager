import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { tokenCreationLimiter } from '../middleware/rateLimiter.js';
import { validate } from '../middleware/validate.js';
import {
  createQueueSchema,
  joinQueueSchema,
  simulateWalkInsSchema,
  slugParamSchema,
  updateQueueSchema,
} from '../schemas/queueSchemas.js';
import * as queueController from '../controllers/queueController.js';
import * as tokenController from '../controllers/tokenController.js';

const router = Router();

router.post('/', requireAuth, validate({ body: createQueueSchema }), queueController.createQueue);
router.get('/', requireAuth, queueController.listQueues);

router.get('/:slug', validate({ params: slugParamSchema }), queueController.getPublicQueue);
router.patch(
  '/:slug',
  requireAuth,
  validate({ params: slugParamSchema, body: updateQueueSchema }),
  queueController.updateQueue
);

router.get(
  '/:slug/tokens',
  requireAuth,
  validate({ params: slugParamSchema }),
  queueController.listQueueTokens
);
router.post(
  '/:slug/tokens',
  tokenCreationLimiter,
  validate({ params: slugParamSchema, body: joinQueueSchema }),
  tokenController.createToken
);

router.patch(
  '/:slug/next',
  requireAuth,
  validate({ params: slugParamSchema }),
  queueController.callNext
);

router.get(
  '/:slug/analytics',
  requireAuth,
  validate({ params: slugParamSchema }),
  queueController.getAnalytics
);

router.post(
  '/:slug/simulate',
  requireAuth,
  validate({ params: slugParamSchema, body: simulateWalkInsSchema }),
  queueController.simulate
);

export const queueRoutes = router;
export default router;
