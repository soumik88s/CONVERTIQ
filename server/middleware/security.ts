import type { NextFunction, Request, Response } from 'express';
import { getServerConfig } from '../config/env.ts';

export function isApprovedOrigin(
  origin: string,
  req: Request,
  allowedOrigins: Set<string>
): boolean {
  if (allowedOrigins.has(origin)) {
    return true;
  }

  // Allow same-origin requests behind Cloud Run / reverse proxies
  const forwardedHost = req.header('x-forwarded-host')?.split(',')[0]?.trim();
  const host = forwardedHost || req.header('host')?.split(',')[0]?.trim();
  if (host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        return true;
      }
    } catch {
      return false;
    }
  }

  return false;
}

export function securityHeadersMiddleware(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
}

export function apiCorsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const origin = req.header('origin');
  if (!origin) {
    next();
    return;
  }

  const { allowedOrigins } = getServerConfig();
  if (!isApprovedOrigin(origin, req, allowedOrigins)) {
    res.status(403).json({
      error: 'Origin not permitted by server CORS policy.',
      code: 'CORS_FORBIDDEN',
    });
    return;
  }

  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Requested-With, Authorization');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  next();
}

export function verifyCookieCsrfMiddleware(req: Request, res: Response, next: NextFunction): void {
  const origin = req.header('origin');
  const requestedWith = req.header('x-requested-with');
  const { allowedOrigins } = getServerConfig();

  if (origin && !isApprovedOrigin(origin, req, allowedOrigins)) {
    res.status(403).json({
      error: 'Request origin is not authorized.',
      code: 'CSRF_ORIGIN_FORBIDDEN',
    });
    return;
  }

  // Require either a verified matching Origin OR explicit custom X-Requested-With header
  if (!origin && requestedWith !== 'CONVERTIQ-Auth') {
    res.status(403).json({
      error: 'Missing CSRF protection header or trusted origin.',
      code: 'CSRF_HEADER_REQUIRED',
    });
    return;
  }

  next();
}
