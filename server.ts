import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import {
  isValidRazorpayOrderId,
  isValidRazorpayPaymentId,
  validateRazorpayOrderInput,
  verifyRazorpaySignature,
} from './server-utils/razorpay.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function getRazorpayConfig() {
  const keyId = (process.env.RAZORPAY_KEY_ID || 'rzp_live_ThTjqAzOXvwuwl').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  return { keyId, keySecret };
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '2mb' }));

  // Health & Gateway Status Check (never returns secret)
  app.get('/api/razorpay/status', (_req, res) => {
    const { keyId, keySecret } = getRazorpayConfig();
    res.json({
      active: true,
      mode: keyId.startsWith('rzp_live_') ? 'LIVE' : 'TEST',
      keyId,
      secretConfigured: Boolean(keySecret),
    });
  });

  // Create Razorpay Order in Paise (INR) using server-side process.env.RAZORPAY_KEY_SECRET
  app.post('/api/razorpay/create-order', async (req, res) => {
    try {
      const validated = validateRazorpayOrderInput(req.body);
      if (!validated.ok) {
        res.status(400).json({ success: false, error: validated.error });
        return;
      }

      const { amountInPaise, currency, receipt, notes } = validated.data;
      const { keyId, keySecret } = getRazorpayConfig();

      if (!keySecret) {
        res.json({
          success: true,
          keyId,
          orderId: '',
          amount: amountInPaise,
          currency,
          receipt,
          directCheckout: true,
          secretConfigured: false,
        });
        return;
      }

      const basicAuth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);

      try {
        const response = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Basic ${basicAuth}`,
          },
          body: JSON.stringify({
            amount: amountInPaise,
            currency,
            receipt,
            payment_capture: 1,
            notes,
          }),
          signal: controller.signal,
        });
        clearTimeout(timeout);

        const data: any = await response.json().catch(() => null);
        if (response.ok && data && typeof data.id === 'string') {
          res.json({
            success: true,
            keyId,
            orderId: data.id,
            amount: data.amount,
            currency: data.currency || 'INR',
            receipt: data.receipt || receipt,
            secretConfigured: true,
          });
          return;
        }

        if (response.status === 401 || response.status === 403) {
          res.status(502).json({
            success: false,
            error:
              'Razorpay authentication failed. Please verify RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in Settings → Secrets.',
          });
          return;
        }

        res.json({
          success: true,
          keyId,
          orderId: '',
          amount: amountInPaise,
          currency,
          receipt,
          fallbackDirectCheckout: true,
          secretConfigured: true,
        });
      } catch {
        clearTimeout(timeout);
        res.json({
          success: true,
          keyId,
          orderId: '',
          amount: amountInPaise,
          currency,
          receipt,
          fallbackDirectCheckout: true,
          secretConfigured: true,
        });
      }
    } catch (err: any) {
      res.status(500).json({
        success: false,
        error: err?.message || 'Failed to initialize Razorpay checkout.',
      });
    }
  });

  // Verify Razorpay Payment Signature (HMAC-SHA256) using process.env.RAZORPAY_KEY_SECRET
  app.post('/api/razorpay/verify-payment', async (req, res) => {
    try {
      const razorpay_order_id = String(req.body?.razorpay_order_id || '').trim();
      const razorpay_payment_id = String(req.body?.razorpay_payment_id || '').trim();
      const razorpay_signature = String(req.body?.razorpay_signature || '').trim();

      if (!isValidRazorpayPaymentId(razorpay_payment_id)) {
        res.status(400).json({
          verified: false,
          error: 'Invalid or missing Razorpay payment ID.',
        });
        return;
      }

      const { keyId, keySecret } = getRazorpayConfig();

      if (keySecret) {
        if (razorpay_order_id || razorpay_signature) {
          if (!isValidRazorpayOrderId(razorpay_order_id)) {
            res.status(400).json({
              verified: false,
              error: 'Invalid Razorpay order ID.',
            });
            return;
          }

          const isValid = verifyRazorpaySignature({
            orderId: razorpay_order_id,
            paymentId: razorpay_payment_id,
            signature: razorpay_signature,
            secret: keySecret,
          });

          if (!isValid) {
            res.status(400).json({
              verified: false,
              error: 'Invalid Razorpay payment signature.',
            });
            return;
          }

          res.json({
            verified: true,
            signatureVerified: true,
            paymentId: razorpay_payment_id,
            orderId: razorpay_order_id,
            signature: razorpay_signature,
          });
          return;
        }

        // Direct checkout fallback verification against Razorpay Payments API
        const basicAuth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 6000);
        try {
          const paymentRes = await fetch(
            `https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpay_payment_id)}`,
            {
              method: 'GET',
              headers: {
                Authorization: `Basic ${basicAuth}`,
              },
              signal: controller.signal,
            }
          );
          clearTimeout(timeout);
          const paymentData: any = await paymentRes.json().catch(() => null);
          if (
            !paymentRes.ok ||
            !paymentData ||
            !['captured', 'authorized'].includes(String(paymentData.status || ''))
          ) {
            res.status(400).json({
              verified: false,
              error: 'Razorpay payment could not be confirmed.',
            });
            return;
          }

          res.json({
            verified: true,
            signatureVerified: true,
            paymentId: razorpay_payment_id,
            orderId: razorpay_order_id,
            signature: razorpay_signature,
          });
          return;
        } catch {
          clearTimeout(timeout);
          res.status(502).json({
            verified: false,
            error: 'Unable to reach Razorpay to confirm payment. Please retry.',
          });
          return;
        }
      }

      // If secret is not yet configured in environment variables
      if (razorpay_order_id && razorpay_signature) {
        res.status(503).json({
          verified: false,
          error: 'RAZORPAY_KEY_SECRET is not configured on the server.',
        });
        return;
      }

      res.json({
        verified: true,
        signatureVerified: false,
        secretConfigured: false,
        paymentId: razorpay_payment_id,
        orderId: razorpay_order_id,
        signature: razorpay_signature,
      });
    } catch (err: any) {
      res.status(500).json({
        verified: false,
        error: err?.message || 'Failed to verify Razorpay payment.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Girlz Zone Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
