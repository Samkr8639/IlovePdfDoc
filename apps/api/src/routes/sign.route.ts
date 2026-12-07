import { Router, Request, Response, NextFunction } from 'express';
import path from 'path';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { ApiErrorResponse, SIGN_ERROR_CODES, SIGN_PDF_LIMITS } from '@paperflow/contracts';
import { env, isSignRequestsEnabled } from '../config/env';
import { AppError } from '../middleware/errorHandler';
import { constantTimeEqualHex, generateToken256 } from '../services/sign/crypto';
import {
  InMemoryDocumentStorage,
  InMemoryEmailService,
  InMemoryScheduler,
  InMemorySigningRequestRepository
} from '../services/sign/in-memory';
import {
  DiskDocumentStorage,
  DiskSigningRequestRepository,
  OutboxEmailService
} from '../services/sign/disk-store';
import { SignWorkflowService } from '../services/sign/sign-workflow.service';
import { sanitiseHeaderValue } from '../services/sign/email-templates';
import { signPdfWithPkcs12OpenSsl } from '../services/sign/certificate-sign';

const storeDir = env.SIGN_STORE_DIR || path.resolve(env.TEMP_UPLOAD_DIR, 'sign-store');
const isTestEnv = process.env.NODE_ENV === 'test';

// InMemory stores keep Jest tests fast & isolated; Disk stores persist multi-signer requests across server restarts.
export const signRepo = new InMemorySigningRequestRepository();
export const signStorage = new InMemoryDocumentStorage();
export const signEmail = new InMemoryEmailService();
export const signScheduler = new InMemoryScheduler();

const activeRepo = isTestEnv ? signRepo : new DiskSigningRequestRepository(storeDir);
const activeStorage = isTestEnv ? signStorage : new DiskDocumentStorage(storeDir);
const activeEmail = isTestEnv ? signEmail : new OutboxEmailService(storeDir);

export const signWorkflow = new SignWorkflowService(activeRepo, activeStorage, activeEmail, signScheduler);
if (!isTestEnv) {
  signWorkflow.startLifecycleMaintenance();
}

const certUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024,
    files: 2
  }
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: SIGN_PDF_LIMITS.serverMaxFileSizeBytes,
    files: 1
  }
});

function rateLimitJson(code: string, message: string) {
  return (_req: Request, res: Response): void => {
    const body: ApiErrorResponse = {
      success: false,
      error: { code, message },
      meta: { timestamp: new Date().toISOString() }
    };
    res.status(429).json(body);
  };
}

export const signOtpRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: (req) => (req.headers['x-test-rate-limit'] ? 2 : 10),
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => process.env.NODE_ENV === 'test' && !req.headers['x-test-rate-limit'],
  handler: rateLimitJson(SIGN_ERROR_CODES.RATE_LIMITED.code, 'Too many OTP requests. Try again later.')
});

export const signCreateRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: (req) => (req.headers['x-test-rate-limit'] ? 2 : 20),
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => process.env.NODE_ENV === 'test' && !req.headers['x-test-rate-limit'],
  handler: rateLimitJson(SIGN_ERROR_CODES.RATE_LIMITED.code, 'Too many signature requests created. Wait before retrying.')
});

export const signTokenRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: (req) => (req.headers['x-test-rate-limit'] ? 3 : 60),
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => process.env.NODE_ENV === 'test' && !req.headers['x-test-rate-limit'],
  handler: rateLimitJson(SIGN_ERROR_CODES.RATE_LIMITED.code, 'Too many requests to signing link.')
});

function parseCookies(header?: string): Map<string, string> {
  const out = new Map<string, string>();
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (!k) continue;
    try {
      out.set(k, decodeURIComponent(v));
    } catch {
      out.set(k, v);
    }
  }
  return out;
}

/**
 * Kills all Phase 2 endpoints unless SIGN_REQUESTS_ENABLED=true.
 */
function requireSignRequestsEnabled(_req: Request, _res: Response, next: NextFunction): void {
  if (!isSignRequestsEnabled()) {
    next(new AppError(503, 'FEATURE_DISABLED', 'Multi-party signature requests are currently disabled.'));
    return;
  }
  next();
}

/**
 * Double-submit CSRF guard: enforced whenever `pt_csrf` cookie or Origin browser header is present.
 * Browser clients obtain the token from GET /api/v1/sign/csrf first.
 */
function csrfProtection(req: Request, _res: Response, next: NextFunction): void {
  const cookies = parseCookies(req.headers.cookie);
  const cookieToken = cookies.get('pt_csrf');
  const headerToken = typeof req.headers['x-csrf-token'] === 'string' ? req.headers['x-csrf-token'] : '';

  if (cookieToken || req.headers.origin) {
    const aHex = Buffer.from(cookieToken || '').toString('hex');
    const bHex = Buffer.from(headerToken || '').toString('hex');
    if (!aHex || !constantTimeEqualHex(aHex, bHex)) {
      next(new AppError(403, 'CSRF_INVALID', 'Invalid or missing CSRF verification token.'));
      return;
    }
  }
  next();
}

function getClientMeta(req: Request) {
  return {
    ip: req.ip || req.socket?.remoteAddress || 'unknown',
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'].slice(0, 200) : 'unknown'
  };
}

function getSenderToken(req: Request): string {
  const header = req.headers['x-sender-token'] || req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (typeof header === 'string' && header.trim()) return header.trim();
  return '';
}

function getSenderOtpToken(req: Request): string {
  const headerToken = req.headers['x-sender-otp-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  const cookieToken = parseCookies(req.headers.cookie).get('pt_sender_otp');
  if (cookieToken && cookieToken.trim()) {
    return cookieToken.trim();
  }
  if (typeof req.body?.verificationToken === 'string' && req.body.verificationToken.trim()) {
    return req.body.verificationToken.trim();
  }
  return '';
}

function getSignerOtpToken(req: Request): string {
  const headerToken = req.headers['x-signer-otp-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  const cookieToken = parseCookies(req.headers.cookie).get('pt_signer_otp');
  return cookieToken ? cookieToken.trim() : '';
}

export const signRouter = Router();

/**
 * Ephemeral zero-retention PKCS#12 (.p12 / .pfx) OpenSSL fallback endpoint for legacy 3DES/RC2 certificates
 * unsupported natively in browser WebCrypto. Zero key material, passwords, or PDF bytes are stored or logged.
 */
signRouter.post(
  '/certificate-sign',
  signCreateRateLimiter,
  csrfProtection,
  certUpload.fields([
    { name: 'pdf', maxCount: 1 },
    { name: 'certificate', maxCount: 1 }
  ]),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const files = req.files as Record<string, Express.Multer.File[]> | undefined;
      const pdfFile = files?.['pdf']?.[0];
      const certFile = files?.['certificate']?.[0];
      if (!pdfFile || !certFile) {
        throw new AppError(400, 'INVALID_OPTIONS', 'Both PDF document and .p12/.pfx certificate file are required.');
      }
      const passphrase = typeof req.body?.password === 'string' ? req.body.password : '';
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.slice(0, 200) : undefined;
      const location = typeof req.body?.location === 'string' ? req.body.location.slice(0, 120) : undefined;

      const result = await signPdfWithPkcs12OpenSsl(pdfFile.buffer, certFile.buffer, passphrase, { reason, location });
      const cleanName = (pdfFile.originalname || 'document.pdf')
        .replace(/\.pdf$/i, '')
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') || 'document';

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${cleanName}-digitally-signed.pdf"`);
      res.setHeader('X-Signer-CN', sanitiseHeaderValue(result.signerCommonName, 200) || 'Certificate Holder');
      res.setHeader('X-Signer-Issuer', sanitiseHeaderValue(result.issuerCommonName, 200) || 'Certificate Issuer');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'no-store');
      res.send(result.signedPdfBytes);
    } catch (err) {
      next(err);
    }
  }
);

signRouter.use(requireSignRequestsEnabled);

/** Issue CSRF double-submit token cookie + JSON copy. */
signRouter.get('/csrf', (_req: Request, res: Response) => {
  const csrfToken = generateToken256();
  res.cookie('pt_csrf', csrfToken, {
    httpOnly: false,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/'
  });
  res.json({
    success: true,
    data: { csrfToken },
    meta: { timestamp: new Date().toISOString() }
  });
});

/** Sender email OTP start & verify. */
signRouter.post('/sender/verify-start', signOtpRateLimiter, csrfProtection, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await signWorkflow.startSenderOtp(req.body?.email);
    res.json({ success: true, data: result, meta: { timestamp: new Date().toISOString() } });
  } catch (err) {
    next(err);
  }
});

signRouter.post('/sender/verify-confirm', signOtpRateLimiter, csrfProtection, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const result = await signWorkflow.verifySenderOtp(req.body?.email, req.body?.code);
    res.cookie('pt_sender_otp', result.verificationToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 15 * 60 * 1000,
      path: '/'
    });
    res.json({ success: true, data: result, meta: { timestamp: new Date().toISOString() } });
  } catch (err) {
    next(err);
  }
});

/** Create & dispatch signature request (multipart `file` + JSON `payload`). */
signRouter.post(
  '/requests',
  signCreateRateLimiter,
  csrfProtection,
  upload.single('file'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.file) {
        throw new AppError(SIGN_ERROR_CODES.INVALID_OPTIONS.status, SIGN_ERROR_CODES.INVALID_OPTIONS.code, 'PDF file upload is required.');
      }

      let rawPayload = req.body?.payload;
      if (typeof rawPayload === 'string') {
        try {
          rawPayload = JSON.parse(rawPayload);
        } catch {
          throw new AppError(SIGN_ERROR_CODES.INVALID_OPTIONS.status, SIGN_ERROR_CODES.INVALID_OPTIONS.code, 'Malformed JSON payload.');
        }
      }

      const requireOtp = req.headers['x-require-sender-otp'] === 'true' || process.env.SIGN_REQUIRE_SENDER_OTP === 'true';
      const senderOtpToken = getSenderOtpToken(req);
      const result = await signWorkflow.createAndSendRequest(
        req.file.buffer,
        req.file.originalname,
        rawPayload,
        getClientMeta(req),
        { requireVerifiedSenderOtp: requireOtp, senderOtpToken }
      );

      res.status(201).json({
        success: true,
        data: result,
        meta: { timestamp: new Date().toISOString() }
      });
    } catch (err) {
      next(err);
    }
  }
);

/** Sender status, resend/change email, cancel, final PDF, Certificate, GDPR export/delete. */
signRouter.get('/requests/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await signWorkflow.getRequestStatus(String(req.params.id), getSenderToken(req));
    res.json({ success: true, data, meta: { timestamp: new Date().toISOString() } });
  } catch (err) {
    next(err);
  }
});

signRouter.post('/requests/:id/resend', csrfProtection, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await signWorkflow.resendSigner(
      String(req.params.id),
      getSenderToken(req),
      String(req.body?.signerId || ''),
      req.body?.newEmail
    );
    res.json({ success: true, data, meta: { timestamp: new Date().toISOString() } });
  } catch (err) {
    next(err);
  }
});

signRouter.delete('/requests/:id', csrfProtection, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await signWorkflow.cancelRequest(String(req.params.id), getSenderToken(req), getClientMeta(req));
    res.json({ success: true, data, meta: { timestamp: new Date().toISOString() } });
  } catch (err) {
    next(err);
  }
});

signRouter.get('/requests/:id/final', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const file = await signWorkflow.downloadFinalPdf(String(req.params.id), getSenderToken(req));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename.replace(/"/g, '')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.send(file.bytes);
  } catch (err) {
    next(err);
  }
});

signRouter.get('/requests/:id/certificate', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const cert = await signWorkflow.downloadCertificatePdf(String(req.params.id), getSenderToken(req));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${cert.filename.replace(/"/g, '')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.send(Buffer.from(cert.bytes));
  } catch (err) {
    next(err);
  }
});

signRouter.post('/gdpr/export', csrfProtection, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const senderToken = getSenderToken(req);
    const requestId = typeof req.body?.requestId === 'string' ? req.body.requestId.trim() : '';
    if (requestId && senderToken) {
      const item = await signWorkflow.exportSingleRequestData(requestId, senderToken);
      res.json({ success: true, data: { items: [item] }, meta: { timestamp: new Date().toISOString() } });
      return;
    }

    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      throw new AppError(SIGN_ERROR_CODES.INVALID_EMAIL.status, SIGN_ERROR_CODES.INVALID_EMAIL.code, 'Email is required.');
    }

    const otpToken = getSenderOtpToken(req);
    const verified = await signWorkflow.verifyAndConsumeSenderOtpProof(email, otpToken, true);
    if (!verified) {
      throw new AppError(
        SIGN_ERROR_CODES.OTP_INVALID.status,
        SIGN_ERROR_CODES.OTP_INVALID.code,
        'Verify your email via OTP or provide a valid sender access token before exporting personal data.'
      );
    }

    const items = await signWorkflow.exportSenderData(email);
    res.json({ success: true, data: { items }, meta: { timestamp: new Date().toISOString() } });
  } catch (err) {
    next(err);
  }
});

signRouter.delete('/gdpr/requests/:id', csrfProtection, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await signWorkflow.hardDeleteRequest(String(req.params.id), getSenderToken(req));
    res.json({ success: true, data, meta: { timestamp: new Date().toISOString() } });
  } catch (err) {
    next(err);
  }
});

/** Signer session, OTP challenge & actions (token in URL path, brute-force rate limited). */
signRouter.post('/t/:token/otp/start', signOtpRateLimiter, csrfProtection, async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    const data = await signWorkflow.startSignerOtp(String(req.params.token));
    res.json({ success: true, data, meta: { timestamp: new Date().toISOString() } });
  } catch (err) {
    next(err);
  }
});

signRouter.post('/t/:token/otp/verify', signOtpRateLimiter, csrfProtection, async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    const data = await signWorkflow.verifySignerOtp(String(req.params.token), req.body?.code);
    res.cookie('pt_signer_otp', data.signerOtpToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 4 * 60 * 60 * 1000,
      path: '/'
    });
    res.json({ success: true, data, meta: { timestamp: new Date().toISOString() } });
  } catch (err) {
    next(err);
  }
});

signRouter.get('/t/:token', signTokenRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    const data = await signWorkflow.getSignerSession(String(req.params.token), getClientMeta(req), getSignerOtpToken(req));
    res.json({ success: true, data, meta: { timestamp: new Date().toISOString() } });
  } catch (err) {
    next(err);
  }
});

signRouter.get('/t/:token/document', signTokenRateLimiter, async (req: Request, res: Response, next: NextFunction) => {
  try {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    const doc = await signWorkflow.getSignerPdfBytes(String(req.params.token), getClientMeta(req), getSignerOtpToken(req));
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${doc.filename.replace(/"/g, '')}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(doc.bytes);
  } catch (err) {
    next(err);
  }
});

signRouter.post('/t/:token/complete', signTokenRateLimiter, csrfProtection, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await signWorkflow.completeSigner(String(req.params.token), req.body, getClientMeta(req), getSignerOtpToken(req));
    res.json({ success: true, data, meta: { timestamp: new Date().toISOString() } });
  } catch (err) {
    next(err);
  }
});

signRouter.post('/t/:token/decline', signTokenRateLimiter, csrfProtection, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const data = await signWorkflow.declineSigner(
      String(req.params.token),
      req.body?.reason,
      getClientMeta(req),
      getSignerOtpToken(req)
    );
    res.json({ success: true, data, meta: { timestamp: new Date().toISOString() } });
  } catch (err) {
    next(err);
  }
});
