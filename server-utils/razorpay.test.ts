import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  isValidRazorpayOrderId,
  isValidRazorpayPaymentId,
  validateRazorpayOrderInput,
  verifyRazorpaySignature,
} from './razorpay';

test('validateRazorpayOrderInput accepts valid INR order payloads and sanitizes fields', () => {
  const result = validateRazorpayOrderInput({
    amount: 499.5,
    currency: 'inr',
    receipt: 'gz_order-101!@#',
    notes: {
      store: 'Girlz Zone',
      customer_phone: '9876543210',
    },
  });

  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.data.amountInPaise, 49950);
    assert.equal(result.data.currency, 'INR');
    assert.equal(result.data.receipt, 'gz_order-101');
    assert.equal(result.data.notes.store, 'Girlz Zone');
  }
});

test('validateRazorpayOrderInput rejects invalid amounts and unsupported currencies', () => {
  assert.equal(validateRazorpayOrderInput({ amount: 0 }).ok, false);
  assert.equal(validateRazorpayOrderInput({ amount: -100 }).ok, false);
  assert.equal(validateRazorpayOrderInput({ amount: 1000000 }).ok, false);
  assert.equal(validateRazorpayOrderInput({ amount: 100, currency: 'USD' }).ok, false);
});

test('verifyRazorpaySignature validates authentic HMAC-SHA256 signatures and rejects tampered ones', () => {
  const testSecret = 'test_secret_not_real_12345';
  const orderId = 'order_ABC123xyz';
  const paymentId = 'pay_XYZ987abc';
  const validSig = crypto
    .createHmac('sha256', testSecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  assert.equal(isValidRazorpayOrderId(orderId), true);
  assert.equal(isValidRazorpayPaymentId(paymentId), true);
  assert.equal(isValidRazorpayPaymentId('../payments'), false);

  assert.equal(
    verifyRazorpaySignature({
      orderId,
      paymentId,
      signature: validSig,
      secret: testSecret,
    }),
    true
  );

  // Tampered signature
  const tamperedSig = validSig.slice(0, -2) + (validSig.endsWith('00') ? 'ff' : '00');
  assert.equal(
    verifyRazorpaySignature({
      orderId,
      paymentId,
      signature: tamperedSig,
      secret: testSecret,
    }),
    false
  );

  // Missing secret
  assert.equal(
    verifyRazorpaySignature({
      orderId,
      paymentId,
      signature: validSig,
      secret: '',
    }),
    false
  );
});
