import { paypalRequest } from './client';
import type { ReauthorizeResponse } from '../types/paypal.types';

export async function reauthorizeAuthorization(input: {
  authorizationId: string;
  amount: string;
  currency: string;
  requestId: string; // same attempt = same key, so a retry can't double-process
}): Promise<ReauthorizeResponse> {
  return paypalRequest<ReauthorizeResponse>(
    'POST',
    `/v2/payments/authorizations/${input.authorizationId}/reauthorize`,
    { amount: { value: input.amount, currency_code: input.currency } },
    { 'PayPal-Request-Id': input.requestId, Prefer: 'return=representation' }
  );
}