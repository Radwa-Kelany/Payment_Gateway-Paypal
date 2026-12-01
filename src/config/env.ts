import 'dotenv/config';

function requireEnv(key: string): string {
  const value = process.env[key];
  if (!value) throw new Error(`Missing env var: ${key}`);
  return value;
}

export const env = {
  port: Number(process.env.PORT) || 3000,
  paypal: {
    mode: (process.env.PAYPAL_MODE as 'sandbox' | 'live') || 'sandbox',
    clientId: requireEnv('PAYPAL_CLIENT_ID'),
    clientSecret: requireEnv('PAYPAL_CLIENT_SECRET'),
    baseUrl: requireEnv('PAYPAL_BASE_URL'),
    webhookId: requireEnv('PAYPAL_WEBHOOK_ID'),

  },
  adminToken: requireEnv('ADMIN_TOKEN'),
  databaseUrl: requireEnv('DATABASE_URL'),
  autoVoidExpiring: process.env.AUTO_VOID_EXPIRING === 'true',
} as const;

