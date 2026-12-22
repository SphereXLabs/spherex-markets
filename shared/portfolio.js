/** Portfolio maths used by the API and by the browser-only build. */

export const nativeCurrency = (item) => (
  item.type === 'stock' && item.symbol.endsWith('.IS') ? 'TRY' : 'USD'
);

/** Converts through USD; null when either rate is unknown. */
export function convert(amount, from, to, rates) {
  if (amount == null) return null;
  if (from === to) return amount;
  if (!rates?.[from] || !rates?.[to]) return null;
  return (amount / rates[from]) * rates[to];
}

/**
 * Values each holding in its own currency and totals them in TRY and USD.
 * Holdings without a price or a rate are listed but left out of the totals.
 */
export function valuePortfolio(items, prices, rates) {
  const total = { TRY: 0, USD: 0 };
  const cost = { TRY: 0, USD: 0 };
  let unpriced = 0;
  const rows = items.map((item, i) => {
    const { price, currency } = prices[i];
    const value = price == null ? null : price * item.amount;
    const paid = item.buyPrice * item.amount;
    const inTry = convert(value, currency, 'TRY', rates);
    const inUsd = convert(value, currency, 'USD', rates);
    if (inTry == null || inUsd == null) unpriced += 1;
    else {
      total.TRY += inTry;
      total.USD += inUsd;
      cost.TRY += convert(paid, currency, 'TRY', rates);
      cost.USD += convert(paid, currency, 'USD', rates);
    }
    const profit = value == null ? null : value - paid;
    return {
      ...item, currency, currentPrice: price, value, profit,
      profitPercent: profit == null || !paid ? null : (profit / paid) * 100,
    };
  });
  return { total, cost, unpriced, items: rows };
}

const costInUsd = (item, rates) => convert(item.buyPrice * item.amount, nativeCurrency(item), 'USD', rates);

export function analyzeRisk(items, rates) {
  const sums = { crypto: 0, stock: 0, metal: 0 };
  for (const item of items) sums[item.type] += costInUsd(item, rates) ?? 0;
  const total = sums.crypto + sums.stock + sums.metal;
  if (!total) return { score: 0, profile: 'Boş', advice: '', breakdown: { cryptoPct: 0, stockPct: 0, metalPct: 0 } };
  const pct = (n) => (n / total) * 100;
  const breakdown = { cryptoPct: pct(sums.crypto), stockPct: pct(sums.stock), metalPct: pct(sums.metal) };
  const raw = 30 + breakdown.cryptoPct * 0.4 + breakdown.stockPct * 0.15 - breakdown.metalPct * 0.2;
  const score = Math.max(0, Math.min(100, Math.round(raw)));
  const [profile, advice] = score > 60
    ? ['Agresif', 'Yüksek risk: portföyün büyük kısmı oynak varlıklarda.']
    : score > 40
      ? ['Dengeli', 'Orta düzeyde risk.']
      : ['Güvenli', 'Düşük risk profili.'];
  return { score, profile, advice, breakdown };
}

/** All amounts in TRY. A USD/TRY move also moves the TRY value of USD assets. */
export function runScenario(items, scenarios, rates) {
  const factor = (pct) => 1 + pct / 100;
  let currentTotal = 0;
  let scenarioTotal = 0;
  const rows = items.map((item) => {
    const currency = nativeCurrency(item);
    const currentValue = convert(item.buyPrice * item.amount, currency, 'TRY', rates) ?? 0;
    let m = currency === 'USD' ? factor(scenarios.usdChange) : 1;
    if (item.type === 'crypto') m *= factor(scenarios.cryptoChange);
    else if (item.type === 'metal') m *= factor(scenarios.goldChange);
    else if (currency === 'TRY') m *= factor(scenarios.bistChange);
    const scenarioValue = currentValue * m;
    currentTotal += currentValue;
    scenarioTotal += scenarioValue;
    return { ...item, currentValue, scenarioValue, changePercent: (m - 1) * 100 };
  });
  return {
    currentTotal, scenarioTotal,
    totalChangePercent: currentTotal ? ((scenarioTotal - currentTotal) / currentTotal) * 100 : 0,
    items: rows, scenarios,
  };
}
