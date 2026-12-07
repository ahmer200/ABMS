import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';

const PORT = Number(process.env.PORT) || 3000;
const PRO_OWNER_EMAIL = 'ahmer.iqbal.khan@gmail.com';
const PRO_OWNER_MOBILE = '+923320001602';

// Salted scrypt verifier for the Pro owner passcode (used only when PRO_OWNER_PASSWORD env var is unset)
const PRO_OWNER_SALT = 'd7bb165a07e4c929ec18e31b1f676ab0';
const PRO_OWNER_SCRYPT_HASH =
  'be7c20f9eef1ff60d2421adecb683f2d508f601f4431ad47e2129d0fd070146f577a130142dd2042163e2e432fb43f589f813ea650ae6c716731d714cd0c551e';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

interface RateEntry {
  count: number;
  resetAt: number;
}

const attemptBuckets = new Map<string, RateEntry>();
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 10;

function normalizePakistanMobile(raw: string): string {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('920') && digits.length >= 13) {
    return `+92${digits.slice(3, 13)}`;
  }
  if (digits.startsWith('0092') && digits.length >= 14) {
    return `+${digits.slice(2, 14)}`;
  }
  if (digits.startsWith('92') && digits.length >= 12) {
    return `+${digits.slice(0, 12)}`;
  }
  if (digits.startsWith('0') && digits.length >= 11) {
    return `+92${digits.slice(1, 11)}`;
  }
  if (digits.startsWith('3') && digits.length >= 10) {
    return `+92${digits.slice(0, 10)}`;
  }
  return trimmed.startsWith('+') ? `+${digits}` : `+92${digits}`;
}

function getClientKey(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const first = Array.isArray(forwarded) ? forwarded[0] : typeof forwarded === 'string' ? forwarded.split(',')[0] : '';
  return (first || req.ip || 'unknown').trim();
}

function isRateLimited(clientKey: string): boolean {
  const now = Date.now();
  const entry = attemptBuckets.get(clientKey);
  if (!entry) return false;
  if (now > entry.resetAt) {
    attemptBuckets.delete(clientKey);
    return false;
  }
  return entry.count >= MAX_FAILED_ATTEMPTS;
}

function recordFailedAttempt(clientKey: string): void {
  const now = Date.now();
  const entry = attemptBuckets.get(clientKey);
  if (!entry || now > entry.resetAt) {
    attemptBuckets.set(clientKey, { count: 1, resetAt: now + RATE_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearAttempts(clientKey: string): void {
  attemptBuckets.delete(clientKey);
}

function verifyOwnerPassword(candidate: string): boolean {
  const envPass = process.env.PRO_OWNER_PASSWORD;
  if (typeof envPass === 'string' && envPass.length > 0) {
    const a = crypto.createHash('sha256').update(candidate).digest();
    const b = crypto.createHash('sha256').update(envPass).digest();
    return crypto.timingSafeEqual(a, b);
  }
  const derived = crypto.scryptSync(candidate, PRO_OWNER_SALT, 64);
  const expected = Buffer.from(PRO_OWNER_SCRYPT_HASH, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

interface ProTokenPayload {
  sub: string;
  email: string;
  mobile: string;
  scope: string;
  iat: number;
  exp: number;
}

function signProToken(): { token: string; expiresAt: number } {
  const iat = Date.now();
  const exp = iat + SESSION_TTL_MS;
  const payload: ProTokenPayload = {
    sub: 'owner_ahmer_iqbal',
    email: PRO_OWNER_EMAIL,
    mobile: PRO_OWNER_MOBILE,
    scope: 'pro_owner',
    iat,
    exp,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encodedPayload).digest('base64url');
  return { token: `${encodedPayload}.${sig}`, expiresAt: exp };
}

function verifyProToken(token: string): ProTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encodedPayload, sig] = parts;
  if (!encodedPayload || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encodedPayload).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as ProTokenPayload;
    if (
      parsed.scope !== 'pro_owner' ||
      parsed.email !== PRO_OWNER_EMAIL ||
      parsed.mobile !== PRO_OWNER_MOBILE ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.post('/api/auth/pro-unlock', (req: Request, res: Response) => {
    const clientKey = getClientKey(req);
    if (isRateLimited(clientKey)) {
      res.status(429).json({
        ok: false,
        error: 'Too many failed unlock attempts. Please wait 15 minutes and try again.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ ok: false, error: 'Invalid request body.' });
      return;
    }

    const channel = typeof body.channel === 'string' ? body.channel : '';
    const emailRaw = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const mobileRaw = typeof body.mobile === 'string' ? normalizePakistanMobile(body.mobile) : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!password || password.length > 256) {
      res.status(400).json({ ok: false, error: 'Password is required.' });
      return;
    }

    const validIdentity =
      (channel === 'email' && emailRaw === PRO_OWNER_EMAIL) ||
      (channel === 'mobile' && mobileRaw === PRO_OWNER_MOBILE) ||
      (channel === 'both' && emailRaw === PRO_OWNER_EMAIL && mobileRaw === PRO_OWNER_MOBILE);

    if (!validIdentity) {
      res.status(403).json({
        ok: false,
        error: 'Pro version is exclusively licensed for ahmer.iqbal.khan@gmail.com (+923320001602).',
      });
      return;
    }

    if (!verifyOwnerPassword(password)) {
      recordFailedAttempt(clientKey);
      res.status(401).json({
        ok: false,
        error: 'Invalid password for Pro owner account.',
      });
      return;
    }

    clearAttempts(clientKey);
    const { token, expiresAt } = signProToken();
    res.json({
      ok: true,
      token,
      expiresAt,
      owner: {
        email: PRO_OWNER_EMAIL,
        mobile: PRO_OWNER_MOBILE,
        role: 'super_admin',
      },
    });
  });

  app.get('/api/auth/pro-session', (req: Request, res: Response) => {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ ok: false, isPro: false, error: 'Missing Pro session token.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    const payload = verifyProToken(token);
    if (!payload) {
      res.status(401).json({ ok: false, isPro: false, error: 'Invalid or expired Pro session.' });
      return;
    }
    res.json({
      ok: true,
      isPro: true,
      isSuperAdmin: true,
      owner: {
        email: payload.email,
        mobile: payload.mobile,
      },
      expiresAt: payload.exp,
    });
  });

  app.get('/version.json', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
      const distVersionFile = path.resolve(import.meta.dirname, 'dist', 'version.json');
      if (process.env.NODE_ENV === 'production' && fs.existsSync(distVersionFile)) {
        res.send(fs.readFileSync(distVersionFile, 'utf8'));
        return;
      }
      const appVersionFile = path.resolve(import.meta.dirname, 'app-version.json');
      let major = 1;
      let minor = 0;
      let buildNumber = 1;
      let updatedAt = new Date().toISOString();
      if (fs.existsSync(appVersionFile)) {
        const parsed = JSON.parse(fs.readFileSync(appVersionFile, 'utf8')) as {
          major?: number;
          minor?: number;
          buildNumber?: number;
          updatedAt?: string;
        };
        major = Number(parsed.major) || 1;
        minor = Number(parsed.minor) || 0;
        buildNumber = Number(parsed.buildNumber) || 1;
        if (parsed.updatedAt) updatedAt = parsed.updatedAt;
      }
      res.json({
        app: 'abms-aqsa',
        name: 'Aqsa Business Management System',
        shortName: 'ABMS',
        version: `${major}.${minor}`,
        buildNumber,
        builtAt: updatedAt,
        developer: 'Ahmer Iqbal',
      });
    } catch {
      res.status(500).json({ error: 'Unable to read version manifest' });
    }
  });

  const cleanupDevSwScript = [
    'self.addEventListener("install", function () { self.skipWaiting(); });',
    'self.addEventListener("activate", function (event) {',
    '  event.waitUntil(self.registration.unregister());',
    '});',
  ].join('\n');

  app.get('/dev-sw.js', (_req: Request, res: Response) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.status(200).send(cleanupDevSwScript);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req: Request, res: Response, next) => {
      try {
        const transformed = await vite.transformRequest('/@vite/client');
        if (!transformed?.code) {
          next();
          return;
        }
        const patchedCode = transformed.code
          .replace('transport.connect(createHMRHandler(handleMessage));', '/* HMR WebSocket disabled */')
          .replace('setupForwardConsoleHandler(transport, forwardConsole);', '/* console forwarding disabled */');
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.status(200).send(patchedCode);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(import.meta.dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ABMS server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
