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
    <div className="flex flex-col items-center gap-3 border border-gold-400/40 bg-ivory-100 p-4">
      {dataUrl && (
        <img
          src={dataUrl}
          alt={`UPI QR code to pay ${amount} rupees to ${payee}`}
          className="h-44 w-44"
          width={176}
          height={176}
        />
      )}
      {!dataUrl && !failed && (
        <div className="flex h-44 w-44 items-center justify-center" aria-hidden="true">
          <div className="h-44 w-44 animate-pulse bg-ivory-300" />
        </div>
      )}
      {failed && (
        <div
          className="flex h-44 w-44 flex-col items-center justify-center gap-2 border border-rust-200 bg-rust-50 p-3 text-center"
          role="status"
        >
          <Smartphone className="h-6 w-6 text-rust-400" aria-hidden="true" />
          <p className="text-xs text-rust-500">
            The QR code could not be shown. Use the pay button below instead.
          </p>
        </div>
      )}
      <p className="text-center text-xs text-indigo-500">
        Scan with any UPI app — GPay, PhonePe, Paytm — to pay{' '}
        <span className="font-medium">₹{amount.toLocaleString('en-IN')}</span> to{' '}
        <span className="font-medium">{payee || vpa}</span>
      </p>
      <p className="text-center text-[0.68rem] text-indigo-400">
        Your UPI ID and payment details stay between you and the store — the code is created on your
        device.
      </p>
    </div>
  );
}
