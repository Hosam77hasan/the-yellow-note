import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import { createRequire } from 'module';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import type { PushSubscription } from 'web-push';

const require = createRequire(import.meta.url);
const webpush = require('web-push') as typeof import('web-push');

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const VAPID_FILE = path.resolve(__dirname, '.vapid-keys.json');
const SUBS_FILE = path.resolve(__dirname, '.push-subscriptions.json');

// Expected SHA-256 digest when ADMIN_PANEL_PASSCODE env override is not set
const DEFAULT_PASSCODE_SHA256 =
  '12597c37edc073c0a37fa61fb03bfd3b830ed1e9264714b942b8263a481c827c';

const adminSessions = new Map<string, number>();

function verifyPasscode(candidate: string): boolean {
  if (typeof candidate !== 'string' || !candidate.trim()) return false;
  const clean = candidate.trim();
  const envPass = process.env.ADMIN_PANEL_PASSCODE;
  if (envPass && envPass.trim()) {
    const a = Buffer.from(clean);
    const b = Buffer.from(envPass.trim());
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  const digest = crypto.createHash('sha256').update(clean).digest('hex');
  return crypto.timingSafeEqual(
    Buffer.from(digest),
    Buffer.from(DEFAULT_PASSCODE_SHA256)
  );
}

function issueAdminSessionToken(): string {
  const token = crypto.randomBytes(32).toString('hex');
  adminSessions.set(token, Date.now() + 1000 * 60 * 60 * 12);
  return token;
}

function isValidAdminSession(req: express.Request): boolean {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return false;
  const token = authHeader.slice(7).trim();
  const expiry = adminSessions.get(token);
  if (!expiry) return false;
  if (Date.now() > expiry) {
    adminSessions.delete(token);
    return false;
  }
  return true;
}

function initVapid(): { publicKey: string; privateKey: string } {
  const envPub = process.env.VAPID_PUBLIC_KEY?.trim();
  const envPriv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:elhosam77@gmail.com';

  if (envPub && envPriv) {
    webpush.setVapidDetails(subject, envPub, envPriv);
    return { publicKey: envPub, privateKey: envPriv };
  }

  try {
    if (fs.existsSync(VAPID_FILE)) {
      const saved = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf8')) as {
        publicKey?: string;
        privateKey?: string;
      };
      if (saved.publicKey && saved.privateKey) {
        webpush.setVapidDetails(subject, saved.publicKey, saved.privateKey);
        return { publicKey: saved.publicKey, privateKey: saved.privateKey };
      }
    }
  } catch {
    // Regenerate below
  }

  const generated = webpush.generateVAPIDKeys();
  try {
    fs.writeFileSync(VAPID_FILE, JSON.stringify(generated, null, 2));
  } catch {
    // Non-fatal in read-only FS
  }
  webpush.setVapidDetails(subject, generated.publicKey, generated.privateKey);
  return generated;
}

interface StoredSubscriptions {
  admins: PushSubscription[];
  customers: Record<string, PushSubscription[]>;
}

function readStoredSubscriptions(): StoredSubscriptions {
  try {
    if (fs.existsSync(SUBS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SUBS_FILE, 'utf8')) as Partial<StoredSubscriptions>;
      return {
        admins: Array.isArray(parsed.admins) ? parsed.admins : [],
        customers: parsed.customers && typeof parsed.customers === 'object' ? parsed.customers : {},
      };
    }
  } catch {
    // Ignore parse error
  }
  return { admins: [], customers: {} };
}

function writeStoredSubscriptions(data: StoredSubscriptions): void {
  try {
    fs.writeFileSync(SUBS_FILE, JSON.stringify(data, null, 2));
  } catch {
    // Non-fatal in read-only FS
  }
}

function isValidPushSub(sub: unknown): sub is PushSubscription {
  if (!sub || typeof sub !== 'object') return false;
  const s = sub as PushSubscription;
  if (typeof s.endpoint !== 'string' || !s.endpoint.startsWith('https://')) return false;
  if (!s.keys || typeof s.keys.p256dh !== 'string' || typeof s.keys.auth !== 'string') return false;
  return true;
}

async function sendPushBatch(
  subs: PushSubscription[],
  payload: Record<string, unknown>
): Promise<{ sent: number; remaining: PushSubscription[] }> {
  let sent = 0;
  const remaining: PushSubscription[] = [];
  const body = JSON.stringify(payload);

  for (const sub of subs) {
    try {
      await webpush.sendNotification(sub, body, {
        TTL: 60 * 60 * 24,
        urgency: 'high',
      });
      sent += 1;
      remaining.push(sub);
    } catch (err: unknown) {
      const statusCode = (err as { statusCode?: number })?.statusCode;
      if (statusCode !== 404 && statusCode !== 410) {
        remaining.push(sub);
      }
    }
  }
  return { sent, remaining };
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', true);
  const vapid = initVapid();
  app.use(express.json({ limit: '20mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  // External License Server Proxy (Cash Dash <-> Railway + Telegram Bot)
  const LICENSE_SERVER_BASE = 'https://raseed-production-62fdff19.up.railway.app';
  const LICENSE_APP_ID = 'cashdash';
  const DEVICE_ID_REGEX = /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
  const ORDER_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
  const PLAN_AMOUNTS: Record<string, number> = {
    '1m': 50,
    '3m': 150,
    '6m': 300,
    '12m': 600,
  };
  const PAYMENT_METHOD_LABELS: Record<string, string> = {
    vodafone_cash: 'فودافون كاش',
    instapay: 'إنستا باي',
  };

  app.use('/api/license', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.post('/api/license/subscription-request', async (req, res) => {
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const device = typeof body.device === 'string' ? body.device.trim().toUpperCase() : '';
      const merchantName =
        typeof body.merchantName === 'string' ? body.merchantName.trim().slice(0, 120) : '';
      const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 30) : '';
      const plan = typeof body.plan === 'string' ? body.plan.trim() : '';
      const methodRaw = typeof body.method === 'string' ? body.method.trim() : 'vodafone_cash';
      const method = PAYMENT_METHOD_LABELS[methodRaw] ? methodRaw : 'vodafone_cash';
      const receiptDataUrl =
        typeof body.receiptDataUrl === 'string'
          ? body.receiptDataUrl.trim().replace(/\s+/g, '')
          : '';

      if (!DEVICE_ID_REGEX.test(device)) {
        res.status(400).json({ ok: false, error: 'معرّف الجهاز غير صالح.' });
        return;
      }
      if (!merchantName) {
        res.status(400).json({ ok: false, error: 'اسم التاجر أو المحل مطلوب.' });
        return;
      }
      if (phone.length < 8) {
        res.status(400).json({ ok: false, error: 'رقم الهاتف مطلوب بشكل صحيح.' });
        return;
      }
      if (!Object.prototype.hasOwnProperty.call(PLAN_AMOUNTS, plan)) {
        res.status(400).json({ ok: false, error: 'الباقة المختارة غير مدعومة.' });
        return;
      }
      if (
        !/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(receiptDataUrl) ||
        receiptDataUrl.length > 2_500_000
      ) {
        res.status(400).json({
          ok: false,
          error: 'يرجى رفع صورة إيصال صالحة (PNG أو JPG أو WEBP).',
        });
        return;
      }

      const amount = PLAN_AMOUNTS[plan];
      const payload = {
        device,
        merchantName,
        phone,
        plan,
        currency: 'EGP',
        method,
        methodLabel: PAYMENT_METHOD_LABELS[method],
        amount,
        amountLabel: `${amount} ج.م`,
        receiptDataUrl,
      };

      const upstream = await fetch(
        `${LICENSE_SERVER_BASE}/api/apps/${LICENSE_APP_ID}/subscription-request`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(35_000),
        }
      );

      const text = await upstream.text();
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { ok: false, error: 'استجابة غير صالحة من خادم التراخيص.' };
      }
      res.status(upstream.status).json(parsed);
    } catch {
      res.status(502).json({
        ok: false,
        error: 'تعذر الاتصال بخادم التراخيص، يرجى المحاولة مرة أخرى.',
      });
    }
  });

  app.post('/api/license/check', async (req, res) => {
    try {
      const device =
        typeof req.body?.device === 'string' ? req.body.device.trim().toUpperCase() : '';
      if (!DEVICE_ID_REGEX.test(device)) {
        res.status(400).json({ ok: false, error: 'معرّف الجهاز غير صالح.' });
        return;
      }

      const upstream = await fetch(
        `${LICENSE_SERVER_BASE}/api/apps/${LICENSE_APP_ID}/check`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ device }),
          signal: AbortSignal.timeout(20_000),
        }
      );

      const text = await upstream.text();
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { ok: false, error: 'استجابة غير صالحة من خادم التراخيص.' };
      }
      res.status(upstream.status).json(parsed);
    } catch {
      res.status(502).json({
        ok: false,
        error: 'تعذر التحقق من حالة الترخيص حالياً.',
      });
    }
  });

  app.get('/api/license/status/:orderId', async (req, res) => {
    try {
      const orderId = typeof req.params.orderId === 'string' ? req.params.orderId.trim() : '';
      if (!ORDER_ID_REGEX.test(orderId)) {
        res.status(400).json({ ok: false, error: 'رقم الطلب غير صالح.' });
        return;
      }

      const upstream = await fetch(
        `${LICENSE_SERVER_BASE}/api/apps/${LICENSE_APP_ID}/status/${encodeURIComponent(orderId)}`,
        {
          method: 'GET',
          signal: AbortSignal.timeout(20_000),
        }
      );

      const text = await upstream.text();
      let parsed: unknown = null;
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = { ok: false, error: 'استجابة غير صالحة من خادم التراخيص.' };
      }
      res.status(upstream.status).json(parsed);
    } catch {
      res.status(502).json({
        ok: false,
        error: 'تعذر التحقق من حالة الطلب حالياً.',
      });
    }
  });

  // Admin passcode verification (returns in-memory Bearer session token)
  app.post('/api/admin/verify-passcode', (req, res) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    if (!verifyPasscode(passcode)) {
      res.status(401).json({ ok: false, error: 'كلمة المرور غير صحيحة.' });
      return;
    }
    const token = issueAdminSessionToken();
    res.json({ ok: true, token });
  });

  // Web Push public key
  app.get('/api/push/public-key', (_req, res) => {
    res.json({ supported: true, publicKey: vapid.publicKey });
  });

  // Register or refresh device PushSubscription for customer or admin
  app.post('/api/push/subscribe', (req, res) => {
    const { role, clientKey, subscription } = req.body || {};
    if (!isValidPushSub(subscription)) {
      res.status(400).json({ ok: false, error: 'بيانات اشتراك الإشعارات غير صالحة.' });
      return;
    }

    const store = readStoredSubscriptions();

    if (role === 'admin') {
      if (!isValidAdminSession(req)) {
        res.status(401).json({ ok: false, error: 'يتطلب التحقق من كلمة مرور الإدارة.' });
        return;
      }
      store.admins = [
        ...store.admins.filter((s) => s.endpoint !== subscription.endpoint),
        subscription,
      ].slice(-10);
      writeStoredSubscriptions(store);
      res.json({ ok: true, role: 'admin', total: store.admins.length });
      return;
    }

    if (
      role === 'customer' &&
      typeof clientKey === 'string' &&
      /^[a-zA-Z0-9_-]{24,64}$/.test(clientKey)
    ) {
      const list = store.customers[clientKey] || [];
      store.customers[clientKey] = [
        ...list.filter((s) => s.endpoint !== subscription.endpoint),
        subscription,
      ].slice(-5);
      writeStoredSubscriptions(store);
      res.json({ ok: true, role: 'customer' });
      return;
    }

    res.status(400).json({ ok: false, error: 'نوع الاشتراك غير مدعوم.' });
  });

  // Notify admin devices when a customer uploads a new subscription payment receipt
  app.post('/api/push/notify-admin', async (req, res) => {
    try {
      const { tradeName, customerPhone, planLabel, amount } = req.body || {};
      const store = readStoredSubscriptions();
      if (store.admins.length === 0) {
        res.json({ ok: true, sent: 0 });
        return;
      }
      const { sent, remaining } = await sendPushBatch(store.admins, {
        title: 'طلب اشتراك جديد - Cash Dash',
        body: `${String(tradeName || 'تاجر').slice(0, 60)} (${String(customerPhone || '').slice(0, 20)}) · ${String(planLabel || '')} (${Number(amount) || 0} ج.م)`,
        tag: 'cashdash-admin-sub',
        url: './',
      });
      if (remaining.length !== store.admins.length) {
        store.admins = remaining;
        writeStoredSubscriptions(store);
      }
      res.json({ ok: true, sent });
    } catch {
      res.json({ ok: false, sent: 0 });
    }
  });

  // Notify customer device when Admin activates, rejects, or cancels their subscription
  app.post('/api/push/notify-customer', async (req, res) => {
    if (!isValidAdminSession(req)) {
      res.status(401).json({ ok: false, error: 'Unauthorized' });
      return;
    }
    try {
      const { clientKey, status, startDate, endDate, adminNote } = req.body || {};
      if (typeof clientKey !== 'string' || !/^[a-zA-Z0-9_-]{24,64}$/.test(clientKey)) {
        res.status(400).json({ ok: false });
        return;
      }
      const store = readStoredSubscriptions();
      const subs = store.customers[clientKey] || [];
      if (subs.length === 0) {
        res.json({ ok: true, sent: 0 });
        return;
      }

      let title = 'تحديث اشتراك Cash Dash';
      let body = String(adminNote || 'تم تحديث حالة اشتراكك.');
      if (status === 'active') {
        title = 'تم تفعيل اشتراكك في Cash Dash ✅';
        body = `الاشتراك ساري من ${startDate} حتى ${endDate}`;
      } else if (status === 'canceled') {
        title = 'تم إلغاء الاشتراك - Cash Dash';
        body = String(adminNote || 'تم إيقاف الاشتراك من لوحة الإدارة.');
      } else if (status === 'rejected') {
        title = 'تعذر قبول إيصال الدفع';
        body = String(adminNote || 'يرجى مراجعة صورة الدفع وإعادة الإرسال.');
      }

      const { sent, remaining } = await sendPushBatch(subs, {
        title,
        body,
        tag: `cashdash-cust-${clientKey.slice(0, 12)}`,
        url: './',
      });
      if (remaining.length !== subs.length) {
        store.customers[clientKey] = remaining;
        writeStoredSubscriptions(store);
      }
      res.json({ ok: true, sent });
    } catch {
      res.json({ ok: false, sent: 0 });
    }
  });

  const escapeHtml = (val: string): string =>
    val
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');

  const safeQueryStr = (v: unknown, maxLen = 120): string =>
    typeof v === 'string' ? v.trim().slice(0, maxLen) : '';

  app.get('/api/rep-manifest.json', (req, res) => {
    const mk = safeQueryStr(req.query.mk, 64);
    const rid = safeQueryStr(req.query.rid, 128);
    const rn = safeQueryStr(req.query.rn, 80);
    const tn = safeQueryStr(req.query.tn, 80);

    const repTitle = rn ? `Cash Dash · ${rn}` : 'Cash Dash · مندوب مبيعات';
    const shortName = rn ? rn.slice(0, 12) : 'Cash Dash';
    const qs = new URLSearchParams({ rep: '1', pwa: 'rep' });
    if (mk) qs.set('mk', mk);
    if (rid) qs.set('rid', rid);
    if (rn) qs.set('rn', rn);
    if (tn) qs.set('tn', tn);

    const startUrl = `/rep?${qs.toString()}`;
    const manifestId = `/rep?rid=${encodeURIComponent(rid || 'rep')}`;

    res
      .status(200)
      .set({
        'Content-Type': 'application/manifest+json; charset=utf-8',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
      })
      .json({
        id: manifestId,
        name: repTitle,
        short_name: shortName,
        description: tn
          ? `تطبيق مناديب مبيعات ${tn} — إصدار الفواتير عبر Cash Dash`
          : 'تطبيق مناديب المبيعات لإصدار الفواتير — Cash Dash',
        theme_color: '#FFFFFF',
        background_color: '#FFFFFF',
        display: 'standalone',
        display_override: ['standalone', 'fullscreen'],
        orientation: 'portrait',
        start_url: startUrl,
        scope: '/rep',
        dir: 'rtl',
        lang: 'ar',
        icons: [
          {
            src: '/rep-emblem-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/rep-emblem-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/rep-emblem-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      });
  });

  const DEFAULT_PUBLIC_ORIGIN =
    'https://ais-pre-4dgxkjwinn57xker4l4ht4-227194756454.europe-west2.run.app';

  const injectSocialMetaUrls = (html: string, req: express.Request): string => {
    const host = (req.get('host') || '').trim();
    const isLocal = !host || /^(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(host);
    const protoHeader = (req.headers['x-forwarded-proto'] as string) || '';
    const proto = protoHeader.split(',')[0]?.trim() || req.protocol || 'https';
    const currentOrigin = isLocal ? '' : `${proto}://${host}`;

    let out = isLocal
      ? html
      : html.replace(
          /https:\/\/ais-pre-4dgxkjwinn57xker4l4ht4-227194756454\.europe-west2\.run\.app/g,
          currentOrigin || DEFAULT_PUBLIC_ORIGIN
        );

    const isRepRequest = req.path === '/rep' || req.path === '/rep/' || req.query.rep === '1';
    if (isRepRequest) {
      const mk = safeQueryStr(req.query.mk, 64);
      const rid = safeQueryStr(req.query.rid, 128);
      const rn = safeQueryStr(req.query.rn, 80);
      const tn = safeQueryStr(req.query.tn, 80);

      const repTitle = escapeHtml(rn ? `Cash Dash · ${rn}` : 'Cash Dash · مندوب مبيعات');
      const repDesc = escapeHtml(
        tn
          ? `بوابة المندوب ${rn || ''} لمبيعات ${tn} — إصدار الفواتير الفوري عبر Cash Dash.`
          : `بوابة مندوب المبيعات ${rn || ''} — إصدار الفواتير الفوري عبر Cash Dash.`
      );
      const qs = new URLSearchParams();
      if (mk) qs.set('mk', mk);
      if (rid) qs.set('rid', rid);
      if (rn) qs.set('rn', rn);
      if (tn) qs.set('tn', tn);
      const repManifestHref = `/api/rep-manifest.json?${qs.toString()}`;

      out = out
        .replace(/<title>[\s\S]*?<\/title>/i, `<title>${repTitle}</title>`)
        .replace(
          /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
          `<meta name="description" content="${repDesc}" />`
        )
        .replace(
          /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
          `<meta property="og:title" content="${repTitle}" />`
        )
        .replace(
          /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
          `<meta property="og:description" content="${repDesc}" />`
        )
        .replace(
          /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
          `<meta name="twitter:title" content="${repTitle}" />`
        )
        .replace(
          /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
          `<meta name="twitter:description" content="${repDesc}" />`
        )
        .replace(
          /<meta\s+name="apple-mobile-web-app-title"\s+content="[^"]*"\s*\/?>/i,
          `<meta name="apple-mobile-web-app-title" content="${repTitle}" />`
        )
        .replace(
          /<meta\s+name="theme-color"\s+content="[^"]*"\s*\/?>/i,
          `<meta name="theme-color" content="#FFFFFF" />`
        )
        .replace(/cd-share-card\.jpg/g, 'rep-share-card.jpg')
        .replace(/\.\/cd-emblem-apple\.png/g, './rep-emblem-apple.png')
        .replace(/\.\/cd-emblem-192\.png/g, './rep-emblem-192.png');

      if (/<link[^>]+rel=["']manifest["'][^>]*>/i.test(out)) {
        out = out.replace(
          /<link[^>]+rel=["']manifest["'][^>]*>/i,
          `<link rel="manifest" href="${escapeHtml(repManifestHref)}" />`
        );
      } else {
        out = out.replace(
          /<\/head>/i,
          `  <link rel="manifest" href="${escapeHtml(repManifestHref)}" />\n  </head>`
        );
      }
    }

    return out;
  };

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: hmrDisabled ? false : { server: httpServer },
        hmr: hmrDisabled ? false : { server: httpServer },
      },
      appType: 'spa',
    });

    app.get(['/', '/index.html', '/rep', '/rep/'], async (req, res, next) => {
      if (
        req.path === '/rep/' ||
        ((req.path === '/' || req.path === '/index.html') && req.query.rep === '1')
      ) {
        const qsIdx = req.originalUrl.indexOf('?');
        const querySuffix = qsIdx >= 0 ? req.originalUrl.slice(qsIdx) : '';
        return res.redirect(302, `/rep${querySuffix}`);
      }
      try {
        const rawHtml = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(injectSocialMetaUrls(transformed, req));
      } catch (err) {
        next(err);
      }
    });

    if (hmrDisabled) {
      app.get('/@vite/client', async (_req, res, next) => {
        try {
          const result = await vite.transformRequest('/@vite/client');
          if (!result) return next();
          const patchedCode = result.code.replace(
            /let wsTransport = createWebSocketModuleRunnerTransport\([\s\S]*?\}\);/,
            'let wsTransport = { connect: async () => {}, disconnect: async () => {}, send: () => {} };'
          );
          res
            .status(200)
            .set({ 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-cache' })
            .end(patchedCode);
        } catch (err) {
          next(err);
        }
      });
    }

    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath, { index: false }));
    app.get('*', (req, res) => {
      if (
        req.path === '/rep/' ||
        ((req.path === '/' || req.path === '/index.html') && req.query.rep === '1')
      ) {
        const qsIdx = req.originalUrl.indexOf('?');
        const querySuffix = qsIdx >= 0 ? req.originalUrl.slice(qsIdx) : '';
        return res.redirect(302, `/rep${querySuffix}`);
      }
      const indexPath = path.join(distPath, 'index.html');
      try {
        const html = fs.readFileSync(indexPath, 'utf8');
        res.type('html').send(injectSocialMetaUrls(html, req));
      } catch {
        res.sendFile(indexPath);
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Cash Dash server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
