import { FBR_DI_LOGO_DATA_URL } from './fbrLogo.js';

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

/** Logo, 1.0 inch QR, and the FBR invoice number. Printed only after FBR accepts the invoice. */
export function fbrComplianceHtml(invoices) {
  const rows = (invoices || []).filter((row) => row?.fbrInvoiceNo);
  if (!rows.length) {
    return `<div style="margin-top:14px;background:#FFFBEB;border:1px solid #FDE68A;border-radius:8px;padding:10px 14px;font-size:11px;color:#92400E">
      This document has no FBR invoice number yet. The Digital Invoicing logo and QR code are printed only after FBR accepts the invoice.
    </div>`;
  }
  const cards = rows.map((row) => {
    const qr = String(row.qrDataUrl || '').startsWith('data:image/')
      ? `<img alt="FBR invoice QR" src="${row.qrDataUrl}" style="width:1in;height:1in;display:block"/>`
      : `<div style="width:1in;height:1in;border:1px solid #CBD5E1;font-size:9px;display:flex;align-items:center;text-align:center;padding:4px">QR unavailable. Use the invoice number below.</div>`;
    return `<div style="display:flex;gap:12px;align-items:center;padding:8px 0;border-top:1px solid #DBEAFE">
      <img alt="FBR Digital Invoicing System" src="${FBR_DI_LOGO_DATA_URL}" style="width:0.95in;height:0.95in;object-fit:contain"/>
      ${qr}
      <div>
        <div style="font-size:9px;font-weight:800;letter-spacing:.4px;color:#1D4ED8;text-transform:uppercase">FBR Digital Invoicing</div>
        <div style="font-size:12px;font-weight:800;color:#1B2A4A;margin-top:3px">FBR Invoice No. ${esc(row.fbrInvoiceNo)}</div>
        <div style="font-size:10px;color:#64748B;margin-top:2px">Local no. ${esc(row.localNumber || '—')}${row.fbrDated ? ` · FBR dated ${esc(row.fbrDated)}` : ''}</div>
      </div>
    </div>`;
  }).join('');
  return `<div style="margin-top:14px;background:#F8FAFC;border:1.5px solid #BFDBFE;border-radius:8px;padding:8px 14px 10px">
    <div style="font-size:10px;font-weight:800;color:#1B2A4A;margin-bottom:4px">FBR digital invoice verification</div>
    ${cards}
  </div>`;
}
