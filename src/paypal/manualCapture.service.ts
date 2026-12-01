import { paypalRequest } from './client';
import { newRequestId } from '../utils/idempotency';
import type {
  AuthorizationDetails,
  CaptureAuthorizationInput,
  CaptureAuthorizationResponse,
} from '../types/paypal.types';

// Capture money from an existing authorization (full or partial)
export async function captureAuthorization(
  input: CaptureAuthorizationInput
): Promise<CaptureAuthorizationResponse> {
  const body: Record<string, unknown> = {};

  if (input.amount) {
    body.amount = {
      value: input.amount,
      currency_code: input.currency ?? 'USD',
    };
  }
  if (input.finalCapture !== undefined) {
    body.final_capture = input.finalCapture;
  }

  return paypalRequest<CaptureAuthorizationResponse>(
    'POST',
    `/v2/payments/authorizations/${input.authorizationId}/capture`,
    body,
    {
      'PayPal-Request-Id': newRequestId(),
      Prefer: 'return=representation',
    }
  );
}

// Cancel the hold, the buyer is not charged
export async function voidAuthorization(authorizationId: string): Promise<AuthorizationDetails> {
  return paypalRequest<AuthorizationDetails>(
    'POST',
    `/v2/payments/authorizations/${authorizationId}/void`,
    undefined,
    { Prefer: 'return=representation' }
  );
}

// Check the current state of an authorization
export async function getAuthorization(authorizationId: string): Promise<AuthorizationDetails> {
  return paypalRequest<AuthorizationDetails>(
    'GET',
    `/v2/payments/authorizations/${authorizationId}`
  );
}