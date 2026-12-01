import { Router } from 'express';
import { asyncHandler } from '../middleware/errorHandler';
import { paypalWebhook } from '../controllers/webhook.controller';

export const webhookRouter = Router();

webhookRouter.post('/paypal', asyncHandler(paypalWebhook));