import path from 'path';
import express from 'express';
import { paymentRouter } from './routes/payment.routes';
import { adminRouter } from './routes/admin.routes';
import { webhookRouter } from './routes/webhook.routes';
import { errorHandler } from './middleware/errorHandler';
import { env } from './config/env';

export const app = express();

app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

app.get('/health', (_req, res) => res.json({ ok: true }));
app.get('/api/config', (_req, res) =>
  res.json({ clientId: env.paypal.clientId, currency: 'USD' })
);
app.use('/api/payments', paymentRouter);
app.use('/api/admin', adminRouter);
app.use('/api/webhooks', webhookRouter);
app.use(errorHandler); // must be last