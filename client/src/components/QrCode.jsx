import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/**
 * QR code rendered to a data URL. `value` is the encoded string (e.g. a
 * verification URL). Uses the `qrcode` package (no canvas dependency).
 */
export function QrCode({ value, size = 120, margin = 1 }) {
  const [src, setSrc] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!value) return;
    QRCode.toDataURL(value, { width: size, margin, color: { dark: '#0b131d', light: '#ffffff' } })
      .then(setSrc)
      .catch((e) => setErr(e.message));
  }, [value, size, margin]);

  if (err) return <span className="text-xs text-alert-700">QR error</span>;
  if (!src) return <div style={{ width: size, height: size }} className="animate-pulse rounded bg-base-100" />;
  return <img src={src} alt="QR code" width={size} height={size} className="rounded" />;
}