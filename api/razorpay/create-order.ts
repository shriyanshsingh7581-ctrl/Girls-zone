export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.status(405).json({ success: false, error: 'Method not allowed' });
    return;
  }

  try {
    const keyId = (process.env.RAZORPAY_KEY_ID || 'rzp_live_ThTjqAzOXvwuwl').trim();
    const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const rawAmount = Number(body.amount);
    if (!Number.isFinite(rawAmount) || rawAmount < 1 || rawAmount > 500000) {
      res.status(400).json({
        success: false,
        error: 'Order amount must be a valid number between ₹1 and ₹5,00,000.',
      });
      return;
    }

    const amountInPaise = Math.max(100, Math.round(rawAmount * 100));
    const currency = typeof body.currency === 'string' ? body.currency.trim().toUpperCase() : 'INR';
    if (currency !== 'INR') {
      res.status(400).json({ success: false, error: 'Only INR currency is supported.' });
      return;
    }

    const rawReceipt = typeof body.receipt === 'string' ? body.receipt.trim() : '';
    const receipt = rawReceipt.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || `gz_rcpt_${Date.now()}`;

    const notes: Record<string, string> = {};
    if (body.notes && typeof body.notes === 'object' && !Array.isArray(body.notes)) {
      for (const [k, v] of Object.entries(body.notes).slice(0, 10)) {
        const cleanKey = String(k).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
        if (cleanKey) notes[cleanKey] = String(v ?? '').slice(0, 250);
      }
    }

    if (!keySecret) {
      res.status(200).json({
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
    });

    const data: any = await response.json().catch(() => null);
    if (response.ok && data && typeof data.id === 'string') {
      res.status(200).json({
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
        error: 'Razorpay authentication failed. Please verify RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.',
      });
      return;
    }

    res.status(200).json({
      success: true,
      keyId,
      orderId: '',
      amount: amountInPaise,
      currency,
      receipt,
      fallbackDirectCheckout: true,
      secretConfigured: true,
    });
  } catch (err: any) {
    res.status(500).json({
      success: false,
      error: err?.message || 'Failed to initialize Razorpay checkout.',
    });
  }
}
