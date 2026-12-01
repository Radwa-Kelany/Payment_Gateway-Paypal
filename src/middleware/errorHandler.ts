import axios from 'axios';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// Lets controllers be async without try/catch everywhere
export const asyncHandler =
  (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res).catch(next);
  };

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message });
  }

  if (axios.isAxiosError(err)) {
    const data = err.response?.data;
    const issue = data?.details?.[0]?.issue as string | undefined;
    console.error('PayPal error:', JSON.stringify(data, null, 2));

    // Buyer's payment method was refused: send them back to approval on the SAME order
    if (issue === 'INSTRUMENT_DECLINED') {
      const retryUrl = data?.links?.find((l: { rel: string }) => l.rel === 'redirect')?.href;
      return res.status(422).json({ error: 'INSTRUMENT_DECLINED', retryUrl });
    }

    return res.status(err.response?.status ?? 502).json({
      error: 'PayPal request failed',
      issue,
      debugId: data?.debug_id,
    });
  }

  console.error(err);
  return res.status(500).json({ error: 'Internal server error' });
}