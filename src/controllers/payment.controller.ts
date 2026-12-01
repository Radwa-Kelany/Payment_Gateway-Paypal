import type { Request, Response } from 'express';
import type { PaymentMode } from '@prisma/client';
import { createOrder } from '../paypal/orders.service';
import { captureOrder } from '../paypal/capture.service';
import { authorizeOrder } from '../paypal/authorize.service';
import { captureAuthorization, voidAuthorization } from '../paypal/manualCapture.service';
import { refundCapture } from '../paypal/refunds.service';
import { catalog } from '../store/catalog';
import { paymentRepo } from '../db/payment.repo';
import { HttpError } from '../middleware/errorHandler';

import { finalizeOrder } from '../paypal/finalize.service';
// ---------- helpers ----------
async function getRecord(orderId: string, mode?: PaymentMode) {
  const record = await paymentRepo.findByOrderId(orderId);
  if (!record) throw new HttpError(404, 'Order not found');
  if (mode && record.mode !== mode) throw new HttpError(400, `This is not a ${mode} order`);
  return record;
}

async function create(req: Request, res: Response, mode: PaymentMode) {
  const productId = req.body?.productId as string | undefined;
  const product = productId ? catalog[productId] : undefined;
  if (!productId || !product) throw new HttpError(400, 'Unknown productId');

  const order = await createOrder({
    intent: mode === 'auto' ? 'CAPTURE' : 'AUTHORIZE',
    amount: product.amount,
    currency: product.currency,
    referenceId: `${mode.toUpperCase()}-${Date.now()}`,
    description: product.name,
  });

  await paymentRepo.create({
    paypalOrderId: order.id,
    mode,
    productId,
    amount: product.amount,
    currency: product.currency,
  });

  return res.status(201).json({ id: order.id });
}

// ---------- AUTOMATIC ----------
export const createAuto = (req: Request, res: Response) => create(req, res, 'auto');

export async function captureAuto(req: Request, res: Response) {
  const record = await getRecord(req.params.orderId as string, 'auto');
  const done = await finalizeOrder(record.paypalOrderId);

  if (done?.status === 'CAPTURED') {
    return res.json({ status: 'CAPTURED', captureId: done.captureId });
  }
  return res.status(202).json({ status: done?.status ?? 'UNKNOWN' }); // webhook will finish it
}

// ---------- MANUAL ----------
export const createManual = (req: Request, res: Response) => create(req, res, 'manual');
export async function authorizeManual(req: Request, res: Response) {
  const record = await getRecord(req.params.orderId as string, 'manual');
  const done = await finalizeOrder(record.paypalOrderId);

  if (done?.status === 'AUTHORIZED') {
    return res.json({ status: 'AUTHORIZED', authorizationId: done.authorizationId });
  }
  return res.status(202).json({ status: done?.status ?? 'UNKNOWN' });
}

export async function captureManual(req: Request, res: Response) {
  const record = await getRecord(req.params.orderId as string, 'manual');
  if (record.status !== 'AUTHORIZED' || !record.authorizationId) {
    throw new HttpError(409, `Cannot capture, status is ${record.status}`);
  }

  const result = await captureAuthorization({
    authorizationId: record.authorizationId,
    amount: req.body?.amount as string | undefined, // optional partial capture
    currency: record.currency,
    finalCapture: true,
  });

  if (result.status === 'COMPLETED') {
    await paymentRepo.transition(record.paypalOrderId, ['AUTHORIZED'], 'CAPTURED', {
      captureId: result.id,
    });
  }
  return res.json({ status: result.status, captureId: result.id });
}

export async function voidManual(req: Request, res: Response) {
  const record = await getRecord(req.params.orderId as string, 'manual');
  if (record.status !== 'AUTHORIZED' || !record.authorizationId) {
    throw new HttpError(409, `Cannot void, status is ${record.status}`);
  }

  await voidAuthorization(record.authorizationId);
  await paymentRepo.transition(record.paypalOrderId, ['AUTHORIZED'], 'VOIDED');
  return res.json({ status: 'VOIDED' });
}

// ---------- REFUND (both modes) ----------
export async function refund(req: Request, res: Response) {
  const record = await getRecord(req.params.orderId as string);
  if (record.status !== 'CAPTURED' || !record.captureId) {
    throw new HttpError(409, `Cannot refund, status is ${record.status}`);
  }

  const amount = req.body?.amount as string | undefined;
  const result = await refundCapture({
    captureId: record.captureId,
    amount,
    currency: record.currency,
    note: req.body?.note as string | undefined,
  });

  if (!amount) {
    await paymentRepo.transition(record.paypalOrderId, ['CAPTURED'], 'REFUNDED', {
      refundId: result.id,
    });
  } else {
    await paymentRepo.update(record.paypalOrderId, { refundId: result.id }); // partial: stays CAPTURED
  }
  return res.json({ status: result.status, refundId: result.id });
}

// ---------- admin reads ----------
export async function listPayments(_req: Request, res: Response) {
  return res.json(await paymentRepo.list());
}

export async function getPayment(req: Request, res: Response) {
  return res.json(await getRecord(req.params.orderId as string));
}