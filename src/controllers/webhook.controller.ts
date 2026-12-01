import type { Request, Response } from 'express';
import axios from 'axios';
import { Prisma } from '@prisma/client';
import { verifyWebhook, type WebhookEvent } from '../paypal/webhook.service';
import { finalizeOrder } from '../paypal/finalize.service';
import { paymentRepo } from '../db/payment.repo';
import { prisma } from '../db/prisma';

// Find our payment from whatever ids the event carries
async function findPayment(resource: any) {
  const related = resource?.supplementary_data?.related_ids;

  if (related?.order_id) {
    const p = await paymentRepo.findByOrderId(related.order_id);
    if (p) return p;
  }
  if (related?.authorization_id) {
    const p = await paymentRepo.findByAuthorizationId(related.authorization_id);
    if (p) return p;
  }
  return resource?.id ? paymentRepo.findByCaptureId(resource.id) : null;
}

async function handleEvent(event: WebhookEvent) {
  const resource = event.resource;

  switch (event.event_type) {
    // Safety net: buyer approved but the browser never called our server
    case 'CHECKOUT.ORDER.APPROVED': {
      const p = await paymentRepo.findByOrderId(resource?.id);
      if (!p) break; // not one of our orders

      try {
        await finalizeOrder(p.paypalOrderId);
      } catch (err) {
        // retrying a declined card is pointless, so don't ask PayPal to resend
        if (
          axios.isAxiosError(err) &&
          err.response?.data?.details?.[0]?.issue === 'INSTRUMENT_DECLINED'
        ) {
          console.warn('Declined while finalizing from webhook:', p.paypalOrderId);
          break;
        }
        throw err; // anything else: 500, so PayPal retries
      }
      break;
    }

    case 'PAYMENT.AUTHORIZATION.CREATED': {
      const p = await findPayment(resource);
      if (p) {
        await paymentRepo.transition(p.paypalOrderId, ['CREATED', 'PROCESSING'], 'AUTHORIZED', {
          authorizationId: resource.id,
          authorizationExpiresAt: resource.expiration_time ? new Date(resource.expiration_time) : null,
        });
      }
      break;
    }

    case 'PAYMENT.AUTHORIZATION.VOIDED': {
      const p = await findPayment(resource);
      if (p) {
        await paymentRepo.transition(
          p.paypalOrderId,
          ['CREATED', 'PROCESSING', 'AUTHORIZED'],
          'VOIDED'
        );
      }
      break;
    }

    case 'PAYMENT.CAPTURE.COMPLETED': {
      const p = await findPayment(resource);
      if (p) {
        // REFUNDED/VOIDED are not in `from`, so a late event can't undo them
        await paymentRepo.transition(
          p.paypalOrderId,
          ['CREATED', 'PROCESSING', 'AUTHORIZED'],
          'CAPTURED',
          { captureId: resource.id }
        );
      }
      break;
    }

    case 'PAYMENT.CAPTURE.DENIED': {
      const p = await findPayment(resource);
      if (p) {
        await paymentRepo.transition(
          p.paypalOrderId,
          ['CREATED', 'PROCESSING', 'AUTHORIZED'],
          'DENIED'
        );
      }
      break;
    }

    case 'PAYMENT.CAPTURE.REFUNDED': {
      // the refund resource links back to its capture
      const upHref = resource?.links?.find((l: any) => l.rel === 'up')?.href as string | undefined;
      const captureId = upHref?.split('/').pop();
      const p = captureId ? await paymentRepo.findByCaptureId(captureId) : null;

      // full refund only; partial refund totals are not tracked yet
      if (p && resource?.amount?.value === p.amount) {
        await paymentRepo.transition(p.paypalOrderId, ['CAPTURED'], 'REFUNDED', {
          refundId: resource.id,
        });
      }
      break;
    }

    default:
      console.log('Event logged only:', event.event_type);
  }
}

export async function paypalWebhook(req: Request, res: Response) {
  const event = req.body as WebhookEvent;

  const valid = await verifyWebhook(req.headers, event);
  if (!valid) {
    console.warn('Webhook rejected: invalid signature');
    return res.status(400).json({ error: 'Invalid signature' });
  }

  // Record the event id first. A duplicate hits the unique key and is skipped.
  try {
    await prisma.webhookEvent.create({
      data: { eventId: event.id, type: event.event_type },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return res.sendStatus(200); // already handled
    }
    throw err;
  }

  console.log(`Webhook: ${event.event_type} (${event.id})`);

  try {
    await handleEvent(event);
  } catch (err) {
    // un-record it so PayPal's retry is processed instead of skipped
    await prisma.webhookEvent.delete({ where: { eventId: event.id } }).catch(() => undefined);
    throw err; // errorHandler returns 500, PayPal retries
  }

  return res.sendStatus(200);
}