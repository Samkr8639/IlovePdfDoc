import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';

export function hasValidPremiumOcrToken(req: Request): boolean {
  const configuredToken = (process.env.PREMIUM_OCR_TOKEN || '').trim();
  if (configuredToken.length < 16) {
    return false;
  }

  const headerToken = typeof req.headers['x-premium-token'] === 'string'
    ? req.headers['x-premium-token'].trim()
    : '';
  const authHeader = typeof req.headers['authorization'] === 'string'
    ? req.headers['authorization'].trim()
    : '';
  const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const presented = headerToken || bearerToken;
  if (!presented) {
    return false;
  }

  const expectedDigest = crypto.createHash('sha256').update(configuredToken, 'utf8').digest();
  const actualDigest = crypto.createHash('sha256').update(presented, 'utf8').digest();
  return crypto.timingSafeEqual(expectedDigest, actualDigest);
}

/**
 * Middleware that gates OCR conversion requests behind a premium requirement
 * and environment flag (OCR_ENABLED, default false in production).
 */
export function requirePremiumForOcr(req: Request, _res: Response, next: NextFunction): void {
  const mode = req.body?.mode;
  if (mode === 'ocr') {
    const ocrEnabledEnv = process.env.OCR_ENABLED === 'true';
    const hasPremiumAuth = hasValidPremiumOcrToken(req);

    if (process.env.NODE_ENV === 'production' && !ocrEnabledEnv && !hasPremiumAuth) {
      throw new AppError(
        403,
        'PREMIUM_REQUIRED',
        'OCR conversion is a Premium feature. Please upgrade to a Premium account or use standard No-OCR conversion mode.'
      );
    }

    if (process.env.OCR_ENABLED === 'false' && !hasPremiumAuth) {
      throw new AppError(
        403,
        'PREMIUM_REQUIRED',
        'OCR conversion is a Premium feature. Please upgrade to a Premium account or use standard No-OCR conversion mode.'
      );
    }
  }

  next();
}
