import type { Alert } from '../api';

export const ALERTS_CHANGED = 'spherex:alerts';

export const alertCurrency = ({ type, symbol }: Pick<Alert, 'type' | 'symbol'>) => {
  if (type === 'forex') return symbol.split('-')[1] || 'USD';
  return type === 'stock' && symbol.endsWith('.IS') ? 'TRY' : 'USD';
};
