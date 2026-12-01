import { prisma } from '../db/prisma';
import { paypalRequest } from '../paypal/client';
import { finalizeOrder } from '../paypal/finalize.service';
import type { OrderResponse } from '../types/paypal.types';

export async function reconcile() {
  const now = Date.now();

  // 1) crashed mid-call: release stale locks, the next pass retries them safely
  await prisma.payment.updateMany({
    where: { status: 'PROCESSING', updatedAt: { lt: new Date(now - 2 * 60_000) } },
    data: { status: 'CREATED' },
  });

  // 2) orders older than 5 min (last 24h) still CREATED: finish them if PayPal says APPROVED
  const stale = await prisma.payment.findMany({
    where: {
      status: 'CREATED',
      createdAt: { lt: new Date(now - 5 * 60_000), gt: new Date(now - 24 * 3600_000) },
    },
    take: 50,
  });

  for (const p of stale) {
    try {
      const order = await paypalRequest<OrderResponse>('GET', `/v2/checkout/orders/${p.paypalOrderId}`);
      if (order.status === 'APPROVED') await finalizeOrder(p.paypalOrderId);
    } catch (err) {
      console.error('Reconcile failed for', p.paypalOrderId, err instanceof Error ? err.message : err);
    }
  }
}