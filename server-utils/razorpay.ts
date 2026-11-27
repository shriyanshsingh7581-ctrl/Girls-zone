import crypto from 'node:crypto';

const PAYMENT_ID_PATTERN = /^pay_[A-Za-z0-9]+$/;
const ORDER_ID_PATTERN = /^order_[A-Za-z0-9]+$/;
const SIGNATURE_HEX_PATTERN = /^[a-f0-9]{64}$/i;

export interface SanitizedOrderInput {
  amountInPaise: number;
  currency: 'INR';
  receipt: string;
  notes: Record<string, string>;
}

export function validateRazorpayOrderInput(body: Record<string, unknown> | null | undefined):
  | { ok: true; data: SanitizedOrderInput }
  | { ok: false; error: string } {
  const rawAmount = Number(body?.amount);
  if (!Number.isFinite(rawAmount) || rawAmount < 1 || rawAmount > 500000) {
    return {
      ok: false,
      error: 'Order amount must be a valid number between ₹1 and ₹5,00,000.',
    };
  }

  const currency = typeof body?.currency === 'string' ? body.currency.trim().toUpperCase() : 'INR';
  if (currency !== 'INR') {
    return {
      ok: false,
      error: 'Only INR currency is supported.',
    };
  }

  const rawReceipt = typeof body?.receipt === 'string' ? body.receipt.trim() : '';
  const safeReceipt = rawReceipt.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || `gz_rcpt_${Date.now()}`;

  const notes: Record<string, string> = {};
  if (body?.notes && typeof body.notes === 'object' && !Array.isArray(body.notes)) {
    const entries = Object.entries(body.notes as Record<string, unknown>).slice(0, 10);
    for (const [k, v] of entries) {
      const cleanKey = String(k).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
      if (!cleanKey) continue;
      notes[cleanKey] = String(v ?? '').slice(0, 250);
    }
  }

  return {
    ok: true,
    data: {
      amountInPaise: Math.max(100, Math.round(rawAmount * 100)),
      currency: 'INR',
      receipt: safeReceipt,
      notes,
    },
  };
}

export function isValidRazorpayPaymentId(paymentId: string): boolean {
  return PAYMENT_ID_PATTERN.test(paymentId);
}

export function isValidRazorpayOrderId(orderId: string): boolean {
  return ORDER_ID_PATTERN.test(orderId);
}

export function verifyRazorpaySignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  secret: string;
}): boolean {
  const { orderId, paymentId, signature, secret } = params;
  if (
    !secret ||
    !ORDER_ID_PATTERN.test(orderId) ||
    !PAYMENT_ID_PATTERN.test(paymentId) ||
    !SIGNATURE_HEX_PATTERN.test(signature)
  ) {
    return false;
  }

  const expectedSignature = crypto
    .createHmac('sha256', secret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const a = Buffer.from(expectedSignature, 'hex');
  const b = Buffer.from(signature.toLowerCase(), 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
