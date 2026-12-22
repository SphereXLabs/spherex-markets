/**
 * Türkiye macro indicators.
 * Live annual figures come from the World Bank. The monthly TÜİK/TCMB figures
 * below were typed in by hand in mid-2025 and are always flagged `archived`.
 */
const WORLD_BANK = [
  { code: 'FP.CPI.TOTL.ZG', id: 'inflation', name: 'Tüketici Enflasyonu (Yıllık Ort.)', unit: '%', scale: 1 },
  { code: 'NY.GDP.MKTP.KD.ZG', id: 'gdp-growth', name: 'GSYİH Büyümesi (Yıllık)', unit: '%', scale: 1 },
  { code: 'SL.UEM.TOTL.ZS', id: 'unemployment', name: 'İşsizlik Oranı', unit: '%', scale: 1 },
  { code: 'BN.CAB.XOKA.CD', id: 'current-account', name: 'Cari Denge', unit: 'Milyar $', scale: 1e9 },
  { code: 'FI.RES.TOTL.CD', id: 'fx-reserves', name: 'Toplam Rezervler', unit: 'Milyar $', scale: 1e9 },
];

const ARCHIVE = [
  { id: 'cpi-monthly', name: 'TÜFE Enflasyon (Yıllık)', value: 44.38, unit: '%', change: -2.1, period: 'May 2025', source: 'TÜİK' },
  { id: 'ppi', name: 'ÜFE Enflasyon (Yıllık)', value: 28.52, unit: '%', change: -1.5, period: 'May 2025', source: 'TÜİK' },
  { id: 'policy-rate', name: 'TCMB Politika Faizi', value: 46.0, unit: '%', change: 0, period: 'Haz 2025', source: 'TCMB' },
  { id: 'consumer-confidence', name: 'Tüketici Güven Endeksi', value: 78.4, unit: 'Puan', change: 2.1, period: 'Haz 2025', source: 'TÜİK' },
].map((m) => ({ ...m, archived: true }));

const round = (n) => Math.round(n * 100) / 100;

async function liveIndicators(fetchJSON) {
  const rows = await Promise.allSettled(WORLD_BANK.map(async ({ code, scale, ...meta }) => {
    const [, series] = await fetchJSON(`https://api.worldbank.org/v2/country/TUR/indicator/${code}?format=json&per_page=10`);
    const [latest, previous] = (series || []).filter((p) => p.value != null);
    if (!latest) throw new Error(`${code}: veri yok`);
    return {
      ...meta,
      value: round(latest.value / scale),
      change: previous ? round((latest.value - previous.value) / scale) : null,
      period: latest.date,
      source: 'Dünya Bankası',
    };
  }));
  return rows.filter((r) => r.status === 'fulfilled').map((r) => r.value);
}

export function analyzeMacro(indicators) {
  const get = (id) => indicators.find((m) => m.id === id);
  const inflation = get('inflation');
  const gdp = get('gdp-growth');
  const ca = get('current-account');
  if (!inflation && !gdp && !ca) {
    return { score: null, outlook: 'Veri yok', summary: 'Güncel makro veriye şu an ulaşılamıyor.', risks: [] };
  }
  let score = 50;
  if (gdp?.value > 3) score += 10;
  if (inflation?.change < 0) score += 15;
  if (inflation?.value > 40) score -= 10;
  if (ca?.value < -20) score -= 10;
  const risks = [];
  if (inflation?.value > 20) risks.push('Yüksek enflasyon baskısı');
  if (ca?.value < -15) risks.push('Cari açık riski');
  if (gdp && gdp.value < 2) risks.push('Zayıf büyüme');
  return {
    score,
    outlook: score > 60 ? 'İyileşme eğiliminde' : score < 40 ? 'Baskı altında' : 'Karışık',
    summary: `Türkiye makro skoru: ${score}/100 (yıllık Dünya Bankası verileri).`,
    risks,
  };
}

export async function getTurkeyMacro(fetchJSON) {
  const live = await liveIndicators(fetchJSON);
  return { indicators: [...live, ...ARCHIVE], analysis: analyzeMacro(live) };
}
