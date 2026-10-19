/**
 * FBR digital invoicing adapter.
 * A local draft is stored always. A number is stored only when FBR returns one.
 */
export function buildFbrPayload({
  sellerNtn,
  buyerNtn,
  buyerName,
  invoiceDate,
  localNumber,
  items,
}) {
  return {
    invoiceType: 'Sale Invoice',
    invoiceDate,
    sellerNTNCNIC: sellerNtn || '',
    buyerNTNCNIC: buyerNtn || '',
    buyerBusinessName: buyerName || '',
    invoiceRefNo: localNumber,
    items: (items || []).map((it) => ({
      productDescription: it.description,
      quantity: 1,
      uoM: 'Trip',
      valueSalesExcludingST: it.exclusive,
      salesTaxApplicable: it.gst,
      totalValues: it.total,
    })),
  };
}

export async function submitToFbr(payload, { fetchImpl = fetch, env = process.env } = {}) {
  const url = env.FBR_API_URL;
  const token = env.FBR_TOKEN;
  if (!url || !token) {
    return {
      status: 'draft',
      fbrInvoiceNo: null,
      qrPayload: null,
      error: 'FBR is not configured. Set FBR_API_URL and FBR_TOKEN before registering invoices.',
    };
  }
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      status: 'failed',
      fbrInvoiceNo: null,
      qrPayload: null,
      error: body.error || body.message || `FBR returned HTTP ${res.status}`,
    };
  }
  const fbrInvoiceNo = body.invoiceNumber || body.InvoiceNumber || body.data?.invoiceNumber || null;
  if (!fbrInvoiceNo) {
    return {
      status: 'failed',
      fbrInvoiceNo: null,
      qrPayload: null,
      error: 'FBR accepted the call but did not return an invoice number.',
    };
  }
  return {
    status: 'registered',
    fbrInvoiceNo,
    qrPayload: body.qrCode || body.QRCode || null,
    error: null,
  };
}
