import { paypalRequest } from './client';
import { newRequestId } from '../utils/idempotency';
import type { CreateOrderInput, OrderResponse } from '../types/paypal.types';

export async function createOrder(input: CreateOrderInput): Promise<OrderResponse> {
const body = {
  intent: input.intent,
  purchase_units: [
    {
      reference_id: input.referenceId,
      description: input.description,
      amount: { currency_code: input.currency, value: input.amount },
    },
  ],
};

  return paypalRequest<OrderResponse>('POST', '/v2/checkout/orders', body, {
    'PayPal-Request-Id': newRequestId(),
      Prefer: 'return=representation',
  });
}

export async function getOrder(orderId: string): Promise<OrderResponse> {
  return paypalRequest<OrderResponse>('GET', `/v2/checkout/orders/${orderId}`);
}