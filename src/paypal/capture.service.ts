import { paypalRequest } from './client';
import { newRequestId } from '../utils/idempotency';
import type { CaptureOrderResponse } from '../types/paypal.types';

export async function captureOrder(orderId: string): Promise<CaptureOrderResponse> {
  return paypalRequest<CaptureOrderResponse>(
    'POST',
    `/v2/checkout/orders/${orderId}/capture`,
    undefined,
    {
      'PayPal-Request-Id': `capture-${orderId}`,   // was newRequestId()
      Prefer: 'return=representation',
    }
  );
}