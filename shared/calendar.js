/**
 * Economic calendar.
 * Global events come from the public weekly Forex Factory export. TÜİK releases
 * are not in that feed; their usual publication days are added and flagged
 * `estimated` so the UI never presents them as confirmed dates.
 */
const FEED = 'https://nfs.faireconomy.media/ff_calendar_thisweek.json';

const COUNTRY = { USD: 'ABD', EUR: 'AB', GBP: 'İngiltere', JPY: 'Japonya', CNY: 'Çin', CHF: 'İsviçre', CAD: 'Kanada', AUD: 'Avustralya', NZD: 'Yeni Zelanda', TRY: 'TR', All: 'Global' };
const IMPACT = { High: 'high', Medium: 'medium', Low: 'low' };

/** Weekend releases move to the next Monday. */
function businessDay(year, month, day) {
  const d = new Date(Date.UTC(year, month, day, 7)); // 10:00 Türkiye
  const weekday = d.getUTCDay();
  if (weekday === 6) d.setUTCDate(d.getUTCDate() + 2);
  if (weekday === 0) d.setUTCDate(d.getUTCDate() + 1);
  return d;
}

export function estimatedTurkishReleases(now = new Date()) {
  const horizon = now.getTime() + 45 * 86_400_000;
  const out = [];
  for (let offset = 0; offset < 3; offset++) {
    const y = now.getUTCFullYear();
    const m = now.getUTCMonth() + offset;
    for (const [day, title, category] of [
      [3, 'TÜİK Tüketici Fiyat Endeksi (TÜFE)', 'inflation'],
      [10, 'TÜİK İşgücü İstatistikleri', 'employment'],
    ]) {
      const date = businessDay(y, m, day);
      if (date.getTime() >= now.getTime() && date.getTime() <= horizon) {
        out.push({
          id: `tr-${category}-${date.toISOString().slice(0, 10)}`,
          date: date.toISOString(), title, country: 'TR', impact: 'high', category, estimated: true, source: 'TÜİK',
        });
      }
    }
  }
  return out;
}

export async function getCalendar(fetchJSON, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  let global = [];
  try {
    global = (await fetchJSON(FEED))
      .filter((e) => IMPACT[e.impact] && !Number.isNaN(Date.parse(e.date)))
      .map((e, i) => ({
        id: `ff-${i}-${e.date}`,
        date: new Date(e.date).toISOString(),
        title: String(e.title),
        country: COUNTRY[e.country] || String(e.country),
        impact: IMPACT[e.impact],
        category: 'macro',
        forecast: e.forecast || null,
        previous: e.previous || null,
        source: 'Forex Factory',
      }))
      .filter((e) => e.date.slice(0, 10) >= today);
  } catch { /* only the estimated releases remain */ }
  return [...global, ...estimatedTurkishReleases(now)].sort((a, b) => a.date.localeCompare(b.date));
}
