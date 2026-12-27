export type UpiAppId = 'generic' | 'gpay' | 'phonepe' | 'amazonpay' | 'paytm';

export function buildUpiParams(vpa: string, payee: string, amount: number, note: string, tr?: string): URLSearchParams {
  const params = new URLSearchParams({
    pa: vpa.trim(),
    pn: payee.trim() || 'SHREEJI',
    am: amount.toFixed(2),
    cu: 'INR',
    tn: note.trim() || 'Order payment',
  });
  if (tr?.trim()) {
    params.set('tr', tr.trim());
  }
  return params;
}

export function buildUpiIntentLink(vpa: string, payee: string, amount: number, note: string, tr?: string): string {
  const params = buildUpiParams(vpa, payee, amount, note, tr);
  return `upi://pay?${params.toString()}`;
}

export function buildUpiAppLink(
  app: UpiAppId,
  vpa: string,
  payee: string,
  amount: number,
  note: string,
  tr?: string
): string {
  const query = buildUpiParams(vpa, payee, amount, note, tr).toString();
  switch (app) {
    case 'gpay':
      return `tez://upi/pay?${query}`;
    case 'phonepe':
      return `phonepe://pay?${query}`;
    case 'amazonpay':
      return `amazonpay://pay?${query}`;
    case 'paytm':
      return `paytmmp://pay?${query}`;
    case 'generic':
    default:
      return `upi://pay?${query}`;
  }
}
