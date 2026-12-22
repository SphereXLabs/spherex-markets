// Analizde kullanılan veri kaynakları
export const CROWD_PLATFORMS = [
  { id: 'coingecko', name: 'CoinGecko', type: 'crypto', desc: 'Kripto arama ve hacim verileri' },
  { id: 'feargreed', name: 'Fear & Greed Index', type: 'crypto', desc: 'Kripto piyasa duygu endeksi' },
  { id: 'yahoo', name: 'Yahoo Finance', type: 'stocks', desc: 'Global hisse fiyat ve hacmi' },
  { id: 'momentum', name: 'Momentum taraması', type: 'multi', desc: 'Günlük %2 üzeri hareketler' },
  { id: 'bist', name: 'BIST', type: 'bist', desc: 'BIST fiyat ve hacmi' },
  { id: 'metals', name: 'Emtia', type: 'commodity', desc: 'Metal vadeli işlem fiyatları' },
];

export function fearGreedToScore(value) {
  // 0=Extreme Fear, 100=Extreme Greed → -100 to +100
  return Math.round((value - 50) * 2);
}

export function fearGreedLabel(value) {
  if (value <= 20) return 'Aşırı Korku';
  if (value <= 40) return 'Korku';
  if (value <= 60) return 'Nötr';
  if (value <= 80) return 'Açgözlülük';
  return 'Aşırı Açgözlülük';
}

export function volumeSurgeScore(volume, avgVolume) {
  if (!avgVolume || !volume) return 0;
  const ratio = volume / avgVolume;
  if (ratio > 3) return 60;
  if (ratio > 2) return 40;
  if (ratio > 1.5) return 20;
  if (ratio < 0.5) return -20;
  return 0;
}
