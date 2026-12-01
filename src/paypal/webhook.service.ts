import type { IncomingHttpHeaders } from 'http';
import { paypalRequest } from './client';
import { env } from '../config/env';

export interface WebhookEvent {
  id: string;
  event_type: string;
  resource: any; // shape depends on event_type
}

function header(headers: IncomingHttpHeaders, name: string): string {
  const v = headers[name];
  return (Array.isArray(v) ? v[0] : v) ?? '';
}

export async function verifyWebhook(
  headers: IncomingHttpHeaders,
  event: WebhookEvent
): Promise<boolean> {
  const result = await paypalRequest<{ verification_status: 'SUCCESS' | 'FAILURE' }>(
    'POST',
    '/v1/notifications/verify-webhook-signature',
    {
      auth_algo: header(headers, 'paypal-auth-algo'),
      cert_url: header(headers, 'paypal-cert-url'),
      transmission_id: header(headers, 'paypal-transmission-id'),
      transmission_sig: header(headers, 'paypal-transmission-sig'),
      transmission_time: header(headers, 'paypal-transmission-time'),
      webhook_id: env.paypal.webhookId,
      webhook_event: event,
    }
  );

  return result.verification_status === 'SUCCESS';
}