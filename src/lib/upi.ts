export type UpiAppId = 'gpay' | 'phonepe' | 'paytm' | 'amazonpay' | 'generic';

export function buildUpiUri(vpa: string, payee: string, amount: number, tr: string, tn?: string): string {
  const params = new URLSearchParams({
    pa: vpa.trim(),
    pn: payee.trim() || 'SHREEJI',
    am: String(Math.round(amount)),
    cu: 'INR',
    tr: tr.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 35) || `SHJ${Date.now()}`,
  });
  if (tn?.trim()) params.set('tn', tn.trim().slice(0, 50));
  return `upi://pay?${params.toString()}`;
}

export function buildUpiAppLink(
  app: UpiAppId,
  vpa: string,
  payee: string,
  amount: number,
  tr: string,
  orderNumber: string
): string {
  const generic = buildUpiUri(vpa, payee, amount, tr, `Order ${orderNumber}`);
  const query = generic.replace(/^upi:\/\/pay\?/, '');
  switch (app) {
    case 'gpay':
      return `tez://upi/pay?${query}`;
    case 'phonepe':
      return `phonepe://pay?${query}`;
    case 'amazonpay':
      return `amazonpay://pay?${query}`;
    case 'paytm':
      return `paytmmp://pay?${query}`;
    default:
      return generic;
  }
}
