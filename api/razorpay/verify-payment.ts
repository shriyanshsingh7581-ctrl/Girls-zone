import crypto from 'node:crypto';

const PAYMENT_ID_PATTERN = /^pay_[A-Za-z0-9]+$/;
const ORDER_ID_PATTERN = /^order_[A-Za-z0-9]+$/;
const SIGNATURE_HEX_PATTERN = /^[a-f0-9]{64}$/i;

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ verified: false, error: 'Method not allowed' });
    return;
  }

  try {
    const keyId = (process.env.RAZORPAY_KEY_ID || 'rzp_live_ThTjqAzOXvwuwl').trim();
    const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const razorpay_order_id = String(body.razorpay_order_id || '').trim();
    const razorpay_payment_id = String(body.razorpay_payment_id || '').trim();
    const razorpay_signature = String(body.razorpay_signature || '').trim();

    if (!PAYMENT_ID_PATTERN.test(razorpay_payment_id)) {
      res.status(400).json({ verified: false, error: 'Invalid or missing Razorpay payment ID.' });
      return;
    }

    if (keySecret) {
      if (razorpay_order_id || razorpay_signature) {
        if (!ORDER_ID_PATTERN.test(razorpay_order_id) || !SIGNATURE_HEX_PATTERN.test(razorpay_signature)) {
          res.status(400).json({ verified: false, error: 'Invalid Razorpay order ID or signature format.' });
          return;
        }

        const expectedSignature = crypto
          .createHmac('sha256', keySecret)
          .update(`${razorpay_order_id}|${razorpay_payment_id}`)
          .digest('hex');

        const a = Buffer.from(expectedSignature, 'hex');
        const b = Buffer.from(razorpay_signature.toLowerCase(), 'hex');
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
          res.status(400).json({ verified: false, error: 'Invalid Razorpay signature.' });
          return;
        }

        res.status(200).json({
          verified: true,
          signatureVerified: true,
          paymentId: razorpay_payment_id,
          orderId: razorpay_order_id,
          signature: razorpay_signature,
        });
        return;
      }

      // Direct checkout fallback verification via Razorpay Payments API
      const basicAuth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const paymentRes = await fetch(
        `https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpay_payment_id)}`,
        {
          method: 'GET',
          headers: { Authorization: `Basic ${basicAuth}` },
        }
      );
      const paymentData: any = await paymentRes.json().catch(() => null);
      if (
        !paymentRes.ok ||
        !paymentData ||
        !['captured', 'authorized'].includes(String(paymentData.status || ''))
      ) {
        res.status(400).json({ verified: false, error: 'Razorpay payment could not be confirmed.' });
        return;
      }

      res.status(200).json({
        verified: true,
        signatureVerified: true,
        paymentId: razorpay_payment_id,
        orderId: razorpay_order_id,
        signature: razorpay_signature,
      });
      return;
    }

    if (razorpay_order_id && razorpay_signature) {
      res.status(503).json({
        verified: false,
        error: 'RAZORPAY_KEY_SECRET is not configured on the server.',
      });
      return;
    }

    res.status(200).json({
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
      error: err?.message || 'Verification failed.',
    });
  }
}
