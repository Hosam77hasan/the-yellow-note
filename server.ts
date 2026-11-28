import crypto from 'crypto';
import fs from 'fs';
import { createRequire } from 'module';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import type { PushSubscription } from 'web-push';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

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
      await webpush.sendNotification(sub, body);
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

interface CandidateProduct {
  id: string;
  name: string;
  categoryName: string;
  unit: string;
  referenceImages: string[];
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

async function startServer() {
  const app = express();
  const vapid = initVapid();
  app.use(express.json({ limit: '20mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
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

  // Register device PushSubscription for customer or admin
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
      if (!store.admins.some((s) => s.endpoint === subscription.endpoint)) {
        store.admins.push(subscription);
        writeStoredSubscriptions(store);
      }
      res.json({ ok: true, role: 'admin' });
      return;
    }

    if (
      role === 'customer' &&
      typeof clientKey === 'string' &&
      /^[a-zA-Z0-9_-]{24,64}$/.test(clientKey)
    ) {
      const list = store.customers[clientKey] || [];
      if (!list.some((s) => s.endpoint === subscription.endpoint)) {
        store.customers[clientKey] = [...list, subscription].slice(-5);
        writeStoredSubscriptions(store);
      }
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
        title: 'طلب اشتراك جديد - الكراسة الصفرا',
        body: `${String(tradeName || 'تاجر').slice(0, 60)} (${String(customerPhone || '').slice(0, 20)}) · ${String(planLabel || '')} (${Number(amount) || 0} ج.م)`,
        tag: 'korassa-admin-sub',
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

      let title = 'تحديث اشتراك الكراسة الصفرا';
      let body = String(adminNote || 'تم تحديث حالة اشتراكك.');
      if (status === 'active') {
        title = 'تم تفعيل اشتراكك في الكراسة الصفرا ✅';
        body = `الاشتراك ساري من ${startDate} حتى ${endDate}`;
      } else if (status === 'canceled') {
        title = 'تم إلغاء الاشتراك - الكراسة الصفرا';
        body = String(adminNote || 'تم إيقاف الاشتراك من لوحة الإدارة.');
      } else if (status === 'rejected') {
        title = 'تعذر قبول إيصال الدفع';
        body = String(adminNote || 'يرجى مراجعة صورة الدفع وإعادة الإرسال.');
      }

      const { sent, remaining } = await sendPushBatch(subs, {
        title,
        body,
        tag: `korassa-cust-${clientKey.slice(0, 12)}`,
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

  app.post('/api/match-product', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        res.status(503).json({
          error: 'GEMINI_API_KEY is not configured on the server.',
          fallbackRecommended: true,
        });
        return;
      }

      const { capturedImage, candidates } = req.body as {
        capturedImage?: string;
        candidates?: CandidateProduct[];
      };

      if (!capturedImage || !Array.isArray(candidates) || candidates.length === 0) {
        res.status(400).json({ error: 'capturedImage and candidates are required.' });
        return;
      }

      const parsedCapture = parseDataUrl(capturedImage);
      if (!parsedCapture) {
        res.status(400).json({ error: 'Invalid capturedImage data URL.' });
        return;
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
        {
          text:
            'أنت نظام مطابقة بصرية للمنتجات الغذائية والتجارية في تطبيق توزيع ميداني (الكراسة الصفرا).\n' +
            'الصورة الأولى هي الصورة الملتقطة الآن أمام العميل.\n' +
            'بعدها ستجد قائمة منتجات مرشحة مع صورها المرجعية المخزنة (من زوايا وإضاءات مختلفة).\n' +
            'المطلوب: قارن الصورة الملتقطة مع الصور المرجعية لكل منتج.\n' +
            '- إذا كانت الصورة الملتقطة تطابق بوضوح أحد المنتجات (نفس العبوة أو الشكل أو النوع)، أرجع matched=true و productId المطابق.\n' +
            '- إذا لم تتطابق بوضوح مع أي منتج، أرجع matched=false و productId=null.\n\n' +
            'الصورة الملتقطة الآن:',
        },
        { inlineData: parsedCapture },
      ];

      const limitedCandidates = candidates.slice(0, 6);
      for (const candidate of limitedCandidates) {
        parts.push({
          text: `\nالمنتج المرشح: id="${candidate.id}" | الاسم="${candidate.name}" | القسم="${candidate.categoryName}"`,
        });
        const refs = (candidate.referenceImages || []).slice(0, 2);
        for (const ref of refs) {
          const parsedRef = parseDataUrl(ref);
          if (parsedRef) {
            parts.push({ inlineData: parsedRef });
          }
        }
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: { parts },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              matched: {
                type: Type.BOOLEAN,
                description: 'True only if the captured image clearly matches one of the candidate products.',
              },
              productId: {
                type: Type.STRING,
                nullable: true,
                description: 'The matching candidate product id, or null if not matched.',
              },
              confidence: {
                type: Type.NUMBER,
                description: 'Confidence score from 0 to 1.',
              },
              reason: {
                type: Type.STRING,
                description: 'Short Arabic explanation of the visual match or mismatch.',
              },
            },
            required: ['matched', 'confidence', 'reason'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      res.json({
        matched: Boolean(parsed.matched && parsed.productId),
        productId: parsed.matched ? parsed.productId : null,
        confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 0,
        reason: typeof parsed.reason === 'string' ? parsed.reason : '',
        source: 'gemini',
      });
    } catch (error) {
      console.error('Product matching error:', error);
      res.status(502).json({
        error: error instanceof Error ? error.message : 'Failed to match product image',
        fallbackRecommended: true,
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Al-Korassa Al-Safra server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
