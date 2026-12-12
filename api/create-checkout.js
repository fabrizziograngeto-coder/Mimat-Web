module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const accessToken = process.env.MP_ACCESS_TOKEN;
  if (!accessToken) {
    return res.status(500).json({ error: 'Falta configurar MP_ACCESS_TOKEN en las variables de entorno de Vercel.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const items = Array.isArray(body.items) ? body.items : [];
    const shippingCost = Math.max(0, Math.round(Number(body.shippingCost) || 0));
    const promoDiscount = Math.max(0, Math.round(Number(body.promoDiscount) || 0));
    const shippingLabel = String(body.shippingLabel || 'Envío').slice(0, 120);
    const cp = String(body.cp || '').replace(/\D/g, '').slice(0, 4);
    const clubId = String(body.clubId || '').trim().slice(0, 80);

    if (items.length === 0) {
      return res.status(400).json({ error: 'El carrito está vacío.' });
    }

    const mpItems = items.map((it, idx) => ({
      id: String(it.id || `item-${idx + 1}`).slice(0, 64),
      title: String(it.nombre || 'Producto MimaT').slice(0, 250),
      quantity: Math.max(1, Math.round(Number(it.cantidad) || 1)),
      unit_price: Math.max(1, Math.round(Number(it.unitPriceCuotas) || 0)),
      currency_id: 'ARS'
    }));

    if (promoDiscount > 0 && mpItems.length > 0) {
      let remaining = promoDiscount;
      for (let i = 0; i < mpItems.length && remaining > 0; i++) {
        const lineTotal = mpItems[i].unit_price * mpItems[i].quantity;
        if (lineTotal > remaining) {
          const newLineTotal = lineTotal - remaining;
          mpItems[i].unit_price = Math.max(1, Math.round(newLineTotal / mpItems[i].quantity));
          remaining = 0;
        }
      }
    }

    if (shippingCost > 0) {
      mpItems.push({
        id: 'envio-mimat',
        title: cp ? `Envío (${shippingLabel} · CP ${cp})` : `Envío (${shippingLabel})`,
        quantity: 1,
        unit_price: shippingCost,
        currency_id: 'ARS'
      });
    }

    const origin = req.headers.origin || `https://${req.headers.host || 'mimattuctienda.vercel.app'}`;
    const externalReference = `MIMAT-${Date.now()}`;

    const preferencePayload = {
      items: mpItems,
      external_reference: externalReference,
      statement_descriptor: 'MIMAT TUCUMAN',
      payment_methods: {
        excluded_payment_types: [
          { id: 'debit_card' },
          { id: 'prepaid_card' },
          { id: 'ticket' }
        ],
        installments: 3,
        default_installments: 3
      },
      back_urls: {
        success: `${origin}/?mp_status=approved&ref=${encodeURIComponent(externalReference)}`,
        pending: `${origin}/?mp_status=pending&ref=${encodeURIComponent(externalReference)}`,
        failure: `${origin}/?mp_status=failure&ref=${encodeURIComponent(externalReference)}`
      },
      auto_return: 'approved',
      notification_url: `${origin}/api/mp-webhook`,
      metadata: {
        club_id: clubId || null,
        shipping_label: shippingLabel,
        cp: cp || null
      }
    };

    const mpResp = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`
      },
      body: JSON.stringify(preferencePayload)
    });

    const data = await mpResp.json();
    if (!mpResp.ok) {
      return res.status(mpResp.status).json({
        error: data.message || 'No se pudo crear la preferencia de Mercado Pago.',
        details: data
      });
    }

    return res.status(200).json({
      id: data.id,
      init_point: data.init_point,
      sandbox_init_point: data.sandbox_init_point,
      external_reference: externalReference
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Error interno al crear el pago.' });
  }
};
