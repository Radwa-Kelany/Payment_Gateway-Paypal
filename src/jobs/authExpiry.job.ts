import { prisma } from '../db/prisma';
import { env } from '../config/env';
import { paymentRepo } from '../db/payment.repo';
import { reauthorizeAuthorization } from '../paypal/reauthorize.service';
import { voidAuthorization } from '../paypal/manualCapture.service';

const DAY = 86_400_000;
const WINDOW_DAYS = 3;   // act this many days before expiry
const MAX_REAUTH = 1;    // reauthorize at most once per payment

export async function checkAuthorizationExpiry() {
  const now = Date.now();

  // 1) already past expiry: capture is impossible now, so mark it
  const expired = await prisma.payment.updateMany({
    where: { status: 'AUTHORIZED', authorizationExpiresAt: { lt: new Date(now) } },
    data: { status: 'EXPIRED' },
  });
  if (expired.count) console.warn(`Marked ${expired.count} authorization(s) as EXPIRED`);

  // 2) expiring soon
  const expiring = await prisma.payment.findMany({
    where: {
      status: 'AUTHORIZED',
      authorizationExpiresAt: { gte: new Date(now), lt: new Date(now + WINDOW_DAYS * DAY) },
    },
    take: 50,
  });

  for (const p of expiring) {
    if (!p.authorizationId) continue;

    try {
      if (p.reauthorizedCount < MAX_REAUTH) {
        // Atomic claim: only one process gets to try this attempt
        const claim = await prisma.payment.updateMany({
          where: { id: p.id, status: 'AUTHORIZED', reauthorizedCount: p.reauthorizedCount },
          data: { reauthorizedCount: { increment: 1 } },
        });
        if (claim.count !== 1) continue;

        try {
          const r = await reauthorizeAuthorization({
            authorizationId: p.authorizationId,
            amount: p.amount,
            currency: p.currency,
            requestId: `reauth-${p.paypalOrderId}-${p.reauthorizedCount + 1}`,
          });
          await prisma.payment.update({
            where: { id: p.id },
            data: {
              authorizationId: r.id, // store what PayPal returns, it may be a new id
              authorizationExpiresAt: r.expiration_time ? new Date(r.expiration_time) : undefined,
            },
          });
          console.log('Reauthorized', p.paypalOrderId);
          continue;
        } catch (err) {
          // count stays incremented, so the next run takes the void/warn path below
          console.error('Reauthorize failed for', p.paypalOrderId, err instanceof Error ? err.message : err);
          continue;
        }
      }

      // cannot reauthorize (already did, or it failed)
      if (env.autoVoidExpiring) {
        await voidAuthorization(p.authorizationId);
        await paymentRepo.transition(p.paypalOrderId, ['AUTHORIZED'], 'VOIDED');
        console.warn('Auto-voided expiring authorization', p.paypalOrderId);
      } else {
        console.warn(
          `ACTION NEEDED: ${p.paypalOrderId} expires ${p.authorizationExpiresAt?.toISOString()}. Capture or void it in the admin panel.`
        );
      }
    } catch (err) {
      console.error('Expiry check failed for', p.paypalOrderId, err instanceof Error ? err.message : err);
    }
  }
}