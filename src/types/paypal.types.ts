export interface Money {
  currency_code: string;
  value: string;
  currency: string;        // "10.00", PayPal uses strings for amounts
}

// types for create order

export type Intent = 'CAPTURE' | 'AUTHORIZE';

export type OrderStatus =
  | 'CREATED'
  | 'SAVED'
  | 'APPROVED'
  | 'VOIDED'
  | 'COMPLETED'
  | 'PAYER_ACTION_REQUIRED';

export interface PayPalLink {
  href: string;
  rel: string;
  method: string;
}

export interface OrderResponse {
  id: string;
  status: OrderStatus;
  intent?: Intent;
  links: PayPalLink[];
}

export interface CreateOrderInput {
  intent: Intent;
  amount: string;      // string like "10.00", PayPal requires a string
  currency: string;    // "USD"
  referenceId: string; // YOUR internal order id
  description?: string;
}


// types for authorized order 

export type AuthorizationStatus =
  | 'CREATED'
  | 'CAPTURED'
  | 'DENIED'
  | 'PARTIALLY_CAPTURED'
  | 'VOIDED'
  | 'PENDING';

export interface AuthorizationDetails {
  id: string; // the authorizationId, store this in your DB
  status: AuthorizationStatus;
  amount: Money;
  expiration_time?: string;
}

export interface AuthorizeOrderResponse {
  id: string;
  status: OrderStatus;
  purchase_units?: Array<{
    reference_id?: string;
    payments?: {
      authorizations?: AuthorizationDetails[];
    };
  }>;
}


// types for both manual and automatic capture order

export interface CaptureDetails {
  id: string;             // the captureId, needed for refunds
  status: 'COMPLETED' | 'PENDING' | 'DECLINED' | 'REFUNDED' | 'PARTIALLY_REFUNDED' | 'FAILED';
  amount: Money;
}

// types for both manual capture order
export interface CaptureAuthorizationResponse {
  id: string; // the captureId, store this for refunds
  status: CaptureDetails['status'];
  amount?: Money;
  final_capture?: boolean;
}

export interface CaptureAuthorizationInput {
  authorizationId: string;
  amount?: string;       // omit to capture the full remaining amount
  currency?: string;     // required if amount is set
  finalCapture?: boolean; // true = release any remaining hold after this capture
}

// types for both automatic capture order
export interface CaptureOrderResponse {
  id: string;
  status: OrderStatus;
  purchase_units?: Array<{
    reference_id?: string;
    payments?: {
      captures?: CaptureDetails[];
    };
  }>;
}

// types for refunds

export interface RefundInput {
  captureId: string;
  amount?: string;   // omit = full refund, set = partial refund
  currency?: string;
  note?: string;     // reason shown to the buyer
}

export interface RefundResponse {
  id: string; // refund id
  status: 'COMPLETED' | 'PENDING' | 'FAILED' | 'CANCELLED';
  amount?: Money;
}

// types for reauthorized order
export interface ReauthorizeResponse {
  id: string;
  status: AuthorizationStatus;
  amount?: Money;
  expiration_time?: string;
}