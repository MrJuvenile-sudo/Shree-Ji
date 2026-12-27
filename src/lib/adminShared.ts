export function friendlyError(error?: { message?: string } | null): string {
  if (error?.message) return error.message;
  return 'That action could not be completed. Please refresh and change something and try again.';
}

export function formatMoney(value: number): string {
  return `₹${value.toLocaleString('en-IN')}`;
}
