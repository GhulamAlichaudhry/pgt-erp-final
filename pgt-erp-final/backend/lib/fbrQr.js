import QRCode from 'qrcode';

/**
 * QR content is the FBR invoice number exactly.
 * Version 2 (25×25) is used when the number fits. A typical 22-character
 * IRN does not fit in version 2 alphanumeric, so the smallest version that
 * holds the number is used and the print size stays 1.0 × 1.0 inch.
 */
export async function invoiceQrDataUrl(invoiceNumber) {
  const text = String(invoiceNumber || '').trim();
  if (!text) return null;
  const options = { errorCorrectionLevel: 'L', margin: 2, width: 280 };
  try {
    return await QRCode.toDataURL(text, { ...options, version: 2 });
  } catch {
    return QRCode.toDataURL(text, options);
  }
}
