module.exports = async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const accessToken = process.env.MP_ACCESS_TOKEN;
  if (!accessToken) {
    return res.status(500).json({ error: 'MP_ACCESS_TOKEN not configured' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
    const topic = req.query.topic || req.query.type || body.type || body.topic || '';
    const resourceId = req.query['data.id'] || req.query.id || (body.data && body.data.id) || '';

    if (!resourceId) {
      return res.status(200).json({ received: true, ignored: true });
    }

    if (topic === 'payment' || topic === 'payment.updated' || topic === 'payment.created') {
      const pResp = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(resourceId)}`, {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      if (pResp.ok) {
        const payment = await pResp.json();
        console.log('[MP Webhook][Payment]', {
          id: payment.id,
          status: payment.status,
          status_detail: payment.status_detail,
          external_reference: payment.external_reference,
          transaction_amount: payment.transaction_amount,
          installments: payment.installments
        });
      }
    } else if (topic === 'merchant_order') {
      const mResp = await fetch(`https://api.mercadopago.com/merchant_orders/${encodeURIComponent(resourceId)}`, {
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });
      if (mResp.ok) {
        const order = await mResp.json();
        console.log('[MP Webhook][MerchantOrder]', {
          id: order.id,
          order_status: order.order_status,
          external_reference: order.external_reference,
          total_amount: order.total_amount,
          paid_amount: order.paid_amount
        });
      }
    }

    return res.status(200).json({ received: true });
  } catch (err) {
    console.error('[MP Webhook Error]', err);
    return res.status(200).json({ received: true, warning: err.message });
  }
};
