import { Router } from 'express';
import { optionalAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { tokenIdParamSchema, updateTokenStatusSchema } from '../schemas/queueSchemas.js';
import * as tokenController from '../controllers/tokenController.js';

const router = Router();

router.get('/:id', validate({ params: tokenIdParamSchema }), tokenController.getToken);
router.patch(
  '/:id/status',
  optionalAuth,
  validate({ params: tokenIdParamSchema, body: updateTokenStatusSchema }),
  tokenController.updateTokenStatus
);

export const tokenRoutes = router;
export default router;
