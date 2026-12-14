export function toPiastres(value: string | number): number {
  if (!/^\d+(\.\d{1,2})?$/.test(String(value)))
    throw new Error('Enter an EGP amount with at most two decimal places');
  const [whole, decimal = ''] = String(value).split('.');
  const amount = Number(whole) * 100 + Number(decimal.padEnd(2, '0'));
  if (!Number.isSafeInteger(amount) || amount > 2000000000) throw new Error('Amount is too large');
  return amount;
}
