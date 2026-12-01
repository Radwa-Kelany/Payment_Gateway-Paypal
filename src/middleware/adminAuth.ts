import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';

const sha = (s: string) => crypto.createHash('sha256').update(s).digest();

export function adminAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.header('x-admin-token') ?? '';
  // hash both sides so the buffers have equal length, then compare in constant time
  if (!crypto.timingSafeEqual(sha(token), sha(env.adminToken))) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}