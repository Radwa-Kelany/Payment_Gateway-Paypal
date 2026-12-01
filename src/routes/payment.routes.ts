import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import * as c from '../controllers/payment.controller';

export const paymentRouter = Router();

// automatic
paymentRouter.post('/auto/create', asyncHandler(c.createAuto));
paymentRouter.post('/auto/:orderId/capture', asyncHandler(c.captureAuto));

// manual (buyer side only)
paymentRouter.post('/manual/create', asyncHandler(c.createManual));
paymentRouter.post('/manual/:orderId/authorize', asyncHandler(c.authorizeManual));