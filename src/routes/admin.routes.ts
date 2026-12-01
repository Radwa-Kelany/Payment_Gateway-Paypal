import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { adminAuth } from '../middleware/adminAuth';
import * as c from '../controllers/payment.controller';

export const adminRouter = Router();

adminRouter.use(adminAuth); // everything below needs the token

adminRouter.get('/payments', asyncHandler(c.listPayments));
adminRouter.get('/payments/:orderId', asyncHandler(c.getPayment));
adminRouter.post('/payments/:orderId/capture', asyncHandler(c.captureManual));
adminRouter.post('/payments/:orderId/void', asyncHandler(c.voidManual));
adminRouter.post('/payments/:orderId/refund', asyncHandler(c.refund));