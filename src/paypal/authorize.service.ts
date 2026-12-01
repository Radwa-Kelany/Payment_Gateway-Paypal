import { paypalRequest } from './client';
import { newRequestId } from '../utils/idempotency';
import type { AuthorizeOrderResponse } from '../types/paypal.types';

export async function authorizeOrder(orderId: string): Promise<AuthorizeOrderResponse> {
  return paypalRequest<AuthorizeOrderResponse>(
    'POST',
    `/v2/checkout/orders/${orderId}/authorize`,
    undefined,
    {
      'PayPal-Request-Id': `authorize-${orderId}`,   // was newRequestId()
      Prefer: 'return=representation',
    }
  );
}