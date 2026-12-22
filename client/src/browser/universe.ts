/** Names only: the browser build has no built-in prices. */
const s = (symbol: string, name: string, market: string, sector: string | null = null, type: string | null = null) => (
  { symbol, name, market, sector, type }
);

export const GLOBAL_STOCKS = [
  s('AAPL', 'Apple', 'NASDAQ'), s('MSFT', 'Microsoft', 'NASDAQ'), s('GOOGL', 'Alphabet', 'NASDAQ'), s('AMZN', 'Amazon', 'NASDAQ'),
  s('NVDA', 'NVIDIA', 'NASDAQ'), s('TSLA', 'Tesla', 'NASDAQ'), s('META', 'Meta', 'NASDAQ'), s('JPM', 'JPMorgan', 'NYSE'),
];

export const BIST_STOCKS = [
  s('THYAO.IS', 'Türk Hava Yolları', 'BIST', 'havacilik', 'Havayolu'),
  s('GARAN.IS', 'Garanti BBVA', 'BIST', 'banka', 'Özel Banka'),
  s('AKBNK.IS', 'Akbank', 'BIST', 'banka', 'Özel Banka'),
  s('ISCTR.IS', 'İş Bankası (C)', 'BIST', 'banka', 'Özel Banka'),
  s('YKBNK.IS', 'Yapı Kredi', 'BIST', 'banka', 'Özel Banka'),
  s('ASELS.IS', 'Aselsan', 'BIST', 'savunma', 'Savunma'),
  s('EREGL.IS', 'Ereğli Demir Çelik', 'BIST', 'sanayi', 'Demir Çelik'),
  s('SISE.IS', 'Şişecam', 'BIST', 'sanayi', 'Cam'),
  s('BIMAS.IS', 'BİM', 'BIST', 'perakende', 'Perakende'),
  s('TUPRS.IS', 'Tüpraş', 'BIST', 'enerji', 'Petrol Rafineri'),
  s('KCHOL.IS', 'Koç Holding', 'BIST', 'holding', 'Holding'),
  s('TCELL.IS', 'Turkcell', 'BIST', 'teknoloji', 'Telekomünikasyon'),
];

export const INDICES = [
  { symbol: 'XU100.IS', name: 'BIST 100', description: 'En büyük 100 şirket' },
  { symbol: 'XU030.IS', name: 'BIST 30', description: 'En büyük 30 şirket' },
  { symbol: 'XBANK.IS', name: 'BIST Banka', description: 'Bankacılık sektör endeksi' },
];

const LABELS: Record<string, string> = {
  banka: 'Bankacılık', holding: 'Holding', enerji: 'Enerji', sanayi: 'Sanayi', havacilik: 'Havacılık',
  savunma: 'Savunma', teknoloji: 'Teknoloji', perakende: 'Perakende',
};
export const SECTORS = Object.entries(LABELS).map(([id, label]) => ({
  id, label, count: BIST_STOCKS.filter((x) => x.sector === id).length,
}));

export const ECONOMIC = [
  { id: '^GSPC', name: 'S&P 500', type: 'index' }, { id: '^DJI', name: 'Dow Jones', type: 'index' },
  { id: '^IXIC', name: 'NASDAQ', type: 'index' }, { id: 'XU100.IS', name: 'BIST 100', type: 'index' },
  { id: 'XBANK.IS', name: 'BIST Banka', type: 'index' }, { id: '^VIX', name: 'VIX (Korku Endeksi)', type: 'volatility' },
  { id: 'CL=F', name: 'Ham Petrol (WTI)', type: 'commodity' }, { id: 'BZ=F', name: 'Brent Petrol', type: 'commodity' },
  { id: '^TNX', name: 'ABD 10Y Tahvil Faizi', type: 'bond' }, { id: 'BTC-USD', name: 'Bitcoin', type: 'crypto' },
];
