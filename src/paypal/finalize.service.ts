import axios from 'axios';
import { paymentRepo } from '../db/payment.repo';
import { captureOrder } from '../paypal/capture.service';
import { authorizeOrder } from '../paypal/authorize.service';
import { paypalRequest } from '../paypal/client';
import type { CaptureOrderResponse, AuthorizeOrderResponse } from '../types/paypal.types';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Someone else holds the lock: wait until they finish (max ~8s), then return the row
async function waitForSettled(orderId: string) {
  for (let i = 0; i < 16; i++) {
    const p = await paymentRepo.findByOrderId(orderId);
    if (p && p.status !== 'PROCESSING') return p;
    await sleep(500);
  }
  return paymentRepo.findByOrderId(orderId);
}

// PayPal says it was already captured/authorized: copy the real state into our DB
async function syncFromPayPal(orderId: string) {
  const order = await paypalRequest<CaptureOrderResponse & AuthorizeOrderResponse>(
    'GET',
    `/v2/checkout/orders/${orderId}`
  );
  const payments = order.purchase_units?.[0]?.payments;
  const cap = payments?.captures?.[0];
  const auth = payments?.authorizations?.[0];

  if (cap?.status === 'COMPLETED') {
    await paymentRepo.transition(orderId, ['CREATED', 'PROCESSING'], 'CAPTURED', { captureId: cap.id });
  } else if (auth) {
    await paymentRepo.transition(orderId, ['CREATED', 'PROCESSING'], 'AUTHORIZED', { authorizationId: auth.id });
  } else {
    await paymentRepo.transition(orderId, ['PROCESSING'], 'CREATED');
  }
}

export async function finalizeOrder(orderId: string) {
  const payment = await paymentRepo.findByOrderId(orderId);
  if (!payment) return null;

  // Only one caller wins this update. Everyone else waits for the winner.
  const won = await paymentRepo.transition(orderId, ['CREATED'], 'PROCESSING');
  if (!won) return waitForSettled(orderId);

  try {
    if (payment.mode === 'auto') {
      const result = await captureOrder(orderId);
      const cap = result.purchase_units?.[0]?.payments?.captures?.[0];

      if (cap?.status === 'COMPLETED') {
        await paymentRepo.transition(orderId, ['PROCESSING'], 'CAPTURED', { captureId: cap.id });
      } else {
        // PENDING: release the lock, the PAYMENT.CAPTURE.COMPLETED webhook finishes it
        await paymentRepo.transition(orderId, ['PROCESSING'], 'CREATED');
      }
    } else {
      const result = await authorizeOrder(orderId);
      const auth = result.purchase_units?.[0]?.payments?.authorizations?.[0];
      if (!auth) throw new Error('No authorization returned by PayPal');

      await paymentRepo.transition(orderId, ['PROCESSING'], 'AUTHORIZED', {
        authorizationId: auth.id,
        authorizationExpiresAt: auth.expiration_time ? new Date(auth.expiration_time) : null,
      });
    }
  } catch (err) {
    const issue = axios.isAxiosError(err) ? err.response?.data?.details?.[0]?.issue : undefined;

    if (issue === 'ORDER_ALREADY_CAPTURED' || issue === 'ORDER_ALREADY_AUTHORIZED') {
      await syncFromPayPal(orderId); // done elsewhere, just record it
    } else {
      // release the lock so a retry (webhook, sweeper, buyer) can try again
      await paymentRepo.transition(orderId, ['PROCESSING'], 'CREATED');
      throw err;
    }
  }

  return paymentRepo.findByOrderId(orderId);
}