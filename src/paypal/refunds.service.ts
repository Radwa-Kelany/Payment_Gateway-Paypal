import { paypalRequest } from './client';
import { newRequestId } from '../utils/idempotency';
import type { RefundInput, RefundResponse } from '../types/paypal.types';

export async function refundCapture(input: RefundInput): Promise<RefundResponse> {
  const body: Record<string, unknown> = {};

  if (input.amount) {
    body.amount = { value: input.amount, currency_code: input.currency ?? 'USD' };
  }
  if (input.note) {
    body.note_to_payer = input.note;
  }

  return paypalRequest<RefundResponse>(
    'POST',
    `/v2/payments/captures/${input.captureId}/refund`,
    body,
    {
      'PayPal-Request-Id': newRequestId(),
      Prefer: 'return=representation',
    }
  );
}