import axios, { AxiosError, Method } from 'axios';
import { env } from '../config/env';

interface TokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number; // seconds
}

let cachedToken: string | null = null;
let tokenExpiresAt = 0;

export async function getAccessToken(): Promise<string> {
  // reuse the cached token if still valid (60s safety margin)
  if (cachedToken && Date.now() < tokenExpiresAt - 60_000) {
    return cachedToken;
  }

  const { data } = await axios.post<TokenResponse>(
    `${env.paypal.baseUrl}/v1/oauth2/token`,
    'grant_type=client_credentials',
    {
      auth: {
        username: env.paypal.clientId,
        password: env.paypal.clientSecret,
      },
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    }
  );

  cachedToken = data.access_token;
  tokenExpiresAt = Date.now() + data.expires_in * 1000;
  return cachedToken;
}

// Generic typed helper for all later calls
export async function paypalRequest<TResponse, TBody = unknown>(
  method: Method,
  url: string,
  body?: TBody,
  extraHeaders: Record<string, string> = {}
): Promise<TResponse> {
  const token = await getAccessToken();

  const { data } = await axios.request<TResponse>({
    method,
    url: `${env.paypal.baseUrl}${url}`,
    data: body,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
  });

  return data;
}

// Pull a readable message out of PayPal errors
export function formatPayPalError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const e = err as AxiosError<any>;
    return JSON.stringify(e.response?.data ?? e.message, null, 2);
  }
  return err instanceof Error ? err.message : String(err);
}



