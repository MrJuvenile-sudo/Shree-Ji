import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Smartphone } from 'lucide-react';
import { buildUpiIntentLink } from '@/lib/upi';

interface UpiQrProps {
  vpa: string;
  payee: string;
  amount: number;
  note: string;
}

export function UpiQrCard({
  vpa,
  payee,
  amount,
  note,
}: UpiQrProps) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setDataUrl(null);
    setFailed(false);
    if (!vpa || amount <= 0) {
      setFailed(true);
      return;
    }
    QRCode.toDataURL(buildUpiIntentLink(vpa, payee, amount, note), {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 480,
      color: { dark: '#17264B', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [vpa, payee, amount, note]);

  if (!vpa) return null;

  return (
    <div className="flex flex-col items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      {dataUrl && (
        <div className="rounded-lg border border-slate-200 bg-white p-2">
          <img
            src={dataUrl}
            alt={`UPI QR code to pay ${amount} rupees to ${payee}`}
            className="h-44 w-44"
            width={176}
            height={176}
          />
        </div>
      )}
      {!dataUrl && !failed && (
        <div className="flex h-44 w-44 items-center justify-center" aria-hidden="true">
          <div className="h-44 w-44 animate-pulse rounded-lg bg-slate-100" />
        </div>
      )}
      {failed && (
        <div
          className="flex h-44 w-44 flex-col items-center justify-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-center"
          role="status"
        >
          <Smartphone className="h-6 w-6 text-rose-500" aria-hidden="true" />
          <p className="text-xs text-rose-600">
            The QR code could not be shown. Use a UPI app option below instead.
          </p>
        </div>
      )}
      <p className="text-center text-xs text-slate-600">
        Scan with any UPI app to pay{' '}
        <span className="font-bold text-slate-900">₹{amount.toLocaleString('en-IN')}</span> to{' '}
        <span className="font-semibold text-slate-800">{payee || vpa}</span>
      </p>
      <p className="text-center text-[0.68rem] text-slate-400">
        Dynamic QR generated on your device · Exact amount pre-locked
      </p>
    </div>
  );
}
