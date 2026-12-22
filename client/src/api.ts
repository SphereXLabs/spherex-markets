import { BROWSER_MODE } from './lib/mode';
import { tr } from './lib/i18n';
import { reportServed } from './lib/freshness';

// Analysis can legitimately take a while on a cold cache.
const TIMEOUT_MS = 45_000;

async function request<T>(method: 'GET' | 'POST' | 'DELETE', endpoint: string, body?: unknown): Promise<T> {
  if (BROWSER_MODE) {
    const { resolve } = await import('./browser/resolve');
    return resolve(method, endpoint, body) as Promise<T>;
  }
  let res: Response;
  try {
    res = await fetch(`/api${endpoint}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    throw new Error(e instanceof DOMException && e.name === 'TimeoutError'
      ? tr('Sunucu zamanında yanıt vermedi')
      : tr('Sunucuya bağlanılamadı'));
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || data === null) {
    throw new Error(data?.error ? tr(data.error) : `${tr('Sunucu hatası')} (${res.status})`);
  }
  if (method === 'GET') reportServed(endpoint, res.headers.get('X-SphereX-Data') === 'stale');
  return data as T;
}

const get = <T>(endpoint: string) => request<T>('GET', endpoint);
const post = <T>(endpoint: string, body?: unknown) => request<T>('POST', endpoint, body);
const del = <T>(endpoint: string) => request<T>('DELETE', endpoint);
const e = encodeURIComponent;

const query = (params: Record<string, string | number | undefined>) => {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') qs.set(k, String(v));
  const s = qs.toString();
  return s ? `?${s}` : '';
};

export interface Account { username: string | null }

export const api = {
  auth: {
    me: () => get<Account>('/auth/me'),
    login: (username: string, password: string) => post<Account>('/auth/login', { username, password }),
    register: (username: string, password: string) => post<Account>('/auth/register', { username, password }),
    logout: () => post<Account>('/auth/logout'),
    remove: (password: string) => post<Account>('/auth/delete', { password }),
  },
  crypto: {
    markets: () => get<CryptoMarket[]>('/crypto/markets'),
    detail: (id: string) => get<CryptoDetail>(`/crypto/${e(id)}`),
    global: () => get<CryptoGlobal>('/crypto/global'),
    onchain: (id: string) => get<OnchainData>(`/crypto/onchain/${e(id)}`),
  },
  stocks: {
    list: (market?: 'BIST' | 'global') => get<Stock[]>(`/stocks${query({ market })}`),
    detail: (symbol: string) => get<StockDetail>(`/stocks/${e(symbol)}`),
  },
  bist: (sector?: string) => get<BistData>(`/bist${query({ sector })}`),
  bistAll: (page = 1, limit = 50, sector?: string) => get<BistAllData>(`/bist/all${query({ page, limit, sector })}`),
  heatmap: () => get<HeatmapData>('/bist/heatmap'),
  banks: () => get<BanksData>('/banks'),
  forex: {
    rates: () => get<ForexRate[]>('/forex'),
    history: (base: string, quote: string) => get<ForexHistory>(`/forex/${e(base)}/${e(quote)}/history`),
  },
  metals: {
    list: (category?: string) => get<MetalsData>(`/metals${query({ category })}`),
    detail: (id: string) => get<MetalDetail>(`/metals/${e(id)}`),
  },
  analysis: () => get<AnalysisData>('/analysis'),
  divergence: () => get<DivergenceData>('/divergence'),
  report: { daily: () => get<DailyReport>('/report/daily') },
  signals: {
    history: () => get<SignalSnapshot[]>('/signals/history'),
    snapshot: () => post<SignalSnapshot>('/signals/snapshot'),
  },
  alerts: {
    list: () => get<Alert[]>('/alerts'),
    create: (data: Pick<Alert, 'name' | 'type' | 'symbol' | 'condition' | 'target'>) => post<Alert>('/alerts', data),
    remove: (id: string) => del<{ ok: boolean }>(`/alerts/${e(id)}`),
    check: () => post<AlertCheckResult>('/alerts/check'),
  },
  watchlist: {
    add: (data: Pick<WatchlistItem, 'name' | 'type' | 'symbol'>) => post<WatchlistItem[]>('/watchlist', data),
    remove: (id: string) => del<WatchlistItem[]>(`/watchlist/${e(id)}`),
    prices: () => get<WatchlistPrice[]>('/watchlist/prices'),
  },
  portfolio: {
    get: () => get<Portfolio>('/portfolio'),
    save: (items: PortfolioItem[]) => post<Portfolio>('/portfolio', { items }),
    value: () => get<PortfolioValue>('/portfolio/value'),
  },
  risk: { analyze: (items: PortfolioItem[]) => post<RiskResult>('/risk/analyze', { items }) },
  scenario: (data: ScenarioRequest) => post<ScenarioResult>('/scenario', data),
  calendar: () => get<CalendarEvent[]>('/calendar'),
  tefas: () => get<TefasFund[]>('/tefas'),
  macroTurkey: () => get<MacroTurkeyData>('/macro/turkey'),
  economic: () => get<EconomicIndicator[]>('/economic'),
  compare: (assets: string[]) => get<CompareAsset[]>(`/compare${query({ assets: assets.join(',') })}`),
  news: (opts: { q?: string; region?: 'all' | 'tr' | 'global' } = {}) => get<NewsItem[]>(`/news${query(opts)}`),
  search: (q: string) => get<SearchResult[]>(`/search${query({ q })}`),
};

export interface CryptoMarket {
  id: string;
  symbol: string;
  name: string;
  image: string;
  current_price: number;
  market_cap: number | null;
  total_volume: number | null;
  price_change_percentage_24h: number | null;
  price_change_percentage_7d_in_currency?: number;
  sparkline_in_7d?: { price: number[] };
}

export interface CryptoDetail {
  id: string;
  name: string;
  symbol: string;
  image: string;
  description: string;
  marketCap: number | null;
  volume: number | null;
  price: number | null;
  change24h: number | null;
  change7d: number | null;
  ath: number | null;
  atl: number | null;
  history: { time: number; price: number }[];
}

export interface CryptoGlobal {
  total_market_cap: { usd: number };
  total_volume: { usd: number };
  market_cap_percentage: { btc: number; eth: number };
  market_cap_change_percentage_24h_usd?: number;
}

export interface Stock {
  symbol: string;
  name: string;
  market: string;
  sector?: string | null;
  type?: string | null;
  price: number | null;
  change: number | null;
  changePercent: number | null;
  volume: number | null;
  marketCap: number | null;
  currency: string;
  high: number | null;
  low: number | null;
}

export interface BistIndex {
  symbol: string;
  name: string;
  description: string;
  price: number | null;
  change: number | null;
  changePercent: number | null;
  currency: string;
}

export interface BistSector {
  id: string;
  label: string;
  count: number;
}

export interface BistData {
  indices: BistIndex[];
  stocks: Stock[];
  sectors: BistSector[];
  totalStocks: number;
}

export interface BankStock extends Stock {
  bankType: string;
}

export interface BanksData {
  banks: BankStock[];
  bankIndex: BistIndex | null;
  totalBanks: number;
}

export interface StockDetail extends Stock {
  high52: number | null;
  low52: number | null;
  pe: number | null;
  sector?: string | null;
  type?: string | null;
  history: { time: number; price: number; volume: number }[];
}

export interface ForexRate {
  base: string;
  quote: string;
  name: string;
  rate: number | null;
  date: string | null;
}

export interface ForexHistory {
  base: string;
  quote: string;
  history: { time: number; price: number }[];
}

export interface Metal {
  id: string;
  symbol: string;
  name: string;
  nameEn: string;
  category: 'precious' | 'industrial';
  unit: string;
  icon: string;
  description: string;
  price: number | null;
  change: number | null;
  changePercent: number | null;
  high: number | null;
  low: number | null;
  volume: number | null;
  currency: string;
  pricePerGramUsd?: number;
  pricePerGramTry?: number;
  pricePerOunceTry?: number;
}

export interface MetalDetail extends Metal {
  history: { time: number; price: number; volume: number }[];
  high52: number | null;
  low52: number | null;
  previousClose: number | null;
}

export interface MetalCategory {
  id: string;
  label: string;
  icon: string;
  count: number;
}

export interface MetalsData {
  metals: Metal[];
  categories: MetalCategory[];
  usdTry: number | null;
  totalMetals: number;
}

export interface EconomicIndicator {
  id: string;
  name: string;
  type: string;
  price: number | null;
  change: number | null;
  changePercent: number | null;
  currency: string;
}

export interface NewsItem {
  id?: string;
  title: string;
  description: string;
  url: string;
  source: string;
  date: string | null;
  image?: string | null;
  category?: string;
  region?: 'tr' | 'global';
}

export interface SearchResult {
  type: 'stock' | 'crypto' | 'metal';
  id: string;
  name: string;
  symbol: string;
  market?: string;
}

export interface PortfolioItem {
  type: 'stock' | 'crypto' | 'metal';
  symbol: string;
  name: string;
  amount: number;
  buyPrice: number;
}

export interface Portfolio {
  items: PortfolioItem[];
}

export type DisplayCurrency = 'TRY' | 'USD';

export interface PortfolioValue {
  total: Record<DisplayCurrency, number>;
  cost: Record<DisplayCurrency, number>;
  /** Holdings left out of the totals because no price was available. */
  unpriced: number;
  /** currentPrice, value and profit are in the holding's own currency. */
  items: (PortfolioItem & {
    currency: string;
    currentPrice: number | null;
    value: number | null;
    profit: number | null;
    profitPercent: number | null;
  })[];
}

export interface AnalysisRecommendation {
  id: string;
  name: string;
  type: string;
  symbol: string;
  sector: string;
  price: number;
  change24h: number;
  action: string;
  actionColor: string;
  priority: number;
  score: number;
  confidence: number;
  timeframe: string;
  factors: {
    momentum: number;
    sentiment: number;
    macro: number;
    geo: number;
    expert: number;
    crowd: number;
    change24h: number;
    newsCount: number;
    crowdDivergence?: string | null;
  };
  reasons: string[];
  detailLink: string;
}

export interface CrowdIntelligence {
  crowdConsensus: number;
  crowdLabel: string;
  fearGreed: {
    value: number | null;
    label: string;
    score: number;
    trend: number;
    history: { date: string; value: number }[];
  };
  trendingCoins: { rank: number; id: string; name: string; symbol: string; score: number; platform: string }[];
  volumeLeaders: { id: string; name: string; symbol: string; change24h: number; volume: number; signal: string; platform: string }[];
  topGainers: { name: string; symbol: string; change: number; platform: string }[];
  topLosers: { name: string; symbol: string; change: number; platform: string }[];
  bistCrowd: { symbol: string; name: string; sector: string; change24h: number; crowdScore: number; signal: string; platform: string }[];
  globalStockCrowd: { symbol: string; name: string; change24h: number; crowdScore: number; signal: string; platform: string }[];
  metalsCrowd: { id: string; name: string; change24h: number; crowdScore: number; signal: string; platform: string }[];
  platformSignals: { id: string; name: string; type: string; desc: string; score: number; signal: string; activity: string }[];
  divergences: { type: string; title: string; desc: string; severity: string }[];
  stats: { platformsScanned: number; cryptoAssetsTracked: number; bistStocksTracked: number; globalStocksTracked: number; metalsTracked: number; trendingCount: number };
  cryptoGlobal: { marketCapChange24h: number; btcDominance: number; totalVolume: number };
}

export interface AnalysisData {
  generatedAt: string;
  disclaimer: string;
  summary: {
    marketMood: string;
    marketMoodScore: number;
    crowdConsensus?: number;
    crowdLabel?: string;
    fearGreedValue?: number | null;
    fearGreedLabel?: string;
    geoRiskIndex: number;
    geoRiskLevel: string;
    vix: number | null;
    vixLabel: string;
    strongBuys: number;
    strongSells: number;
    bestOpportunity: string;
  };
  indices: {
    globalSentiment: number;
    geoRisk: number;
    economicHealth: number;
    politicalStability: number;
    crowdConsensus?: number;
    fearGreed?: number | null;
    shortTermOutlook: string;
  };
  politicalMilitary: {
    stabilityScore: number;
    stabilityLabel: string;
    militaryTension: number;
    politicalRisk: number;
    themes: Record<string, number>;
    analysis: string;
    recentEvents: { title: string; source: string; date: string }[];
  };
  economicHealth: {
    score: number;
    label: string;
    outlook: string;
    factors: { name: string; value: number | null; impact: string }[];
  };
  crowdIntelligence?: CrowdIntelligence;
  expertSignals: { title: string; source: string; sentiment: number; weight: number; date: string }[];
  geoEvents: { title: string; source: string; date: string; risk: number }[];
  recommendations: AnalysisRecommendation[];
  topBuys: AnalysisRecommendation[];
  topSells: AnalysisRecommendation[];
  macro: Record<string, number | null>;
}

export interface Alert {
  id: string;
  name: string;
  type: 'stock' | 'crypto' | 'forex' | 'metal';
  symbol: string;
  condition: 'above' | 'below';
  target: number;
  triggered: boolean;
  triggeredAt?: string;
  triggeredPrice?: number;
  createdAt: string;
}

export interface AlertCheckResult {
  triggered: Alert[];
  checked: number;
}

export interface WatchlistItem {
  id: string;
  name: string;
  type: 'stock' | 'crypto' | 'metal' | 'forex';
  symbol: string;
  addedAt: string;
}

export interface WatchlistPrice extends WatchlistItem {
  price: number | null;
  change: number | null;
  currency: string;
}

export interface CalendarEvent {
  id: string;
  date: string;
  title: string;
  country: string;
  impact: 'high' | 'medium' | 'low';
  category: string;
  source: string;
  /** The usual publication day, not a confirmed date. */
  estimated?: boolean;
  forecast?: string | null;
  previous?: string | null;
}

export interface SignalSnapshot {
  id: string;
  date: string;
  recommendations: { id: string; name: string; action: string; score: number; price: number; change24h: number }[];
  crowdConsensus: number;
  marketMood: string;
}

export interface DivergenceItem {
  name: string;
  expertSentiment: number;
  crowdScore: number;
  priceChange: number;
  detailLink: string;
  signal: string;
  severity: string;
}

export interface DivergenceData {
  divergences: DivergenceItem[];
  global: { type: string; title: string; desc: string; severity: string }[];
  updatedAt: string;
}

export interface RiskResult {
  score: number;
  profile: string;
  advice: string;
  breakdown: { cryptoPct: number; stockPct: number; metalPct: number };
}

export interface ScenarioRequest {
  items: PortfolioItem[];
  scenarios: { usdChange?: number; bistChange?: number; goldChange?: number; cryptoChange?: number };
}

export interface ScenarioResult {
  currentTotal: number;
  scenarioTotal: number;
  totalChangePercent: number;
  items: (PortfolioItem & { currentValue: number; scenarioValue: number; changePercent: number })[];
  scenarios: { usdChange: number; bistChange: number; goldChange: number; cryptoChange: number };
}

export interface BistAllData {
  stocks: Stock[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface HeatmapSector {
  id: string;
  label: string;
  stocks: Stock[];
  avgChange: number;
  count: number;
}

export interface HeatmapData {
  sectors: Record<string, HeatmapSector>;
  stocks: Stock[];
  totalCount: number;
}

export interface TefasFund {
  code: string;
  name: string;
  type: string;
  return1m: number | null;
  return3m: number | null;
  return1y: number | null;
}

export interface OnchainData {
  id: string;
  name: string;
  marketCap: number | null;
  volume24h: number | null;
  volumeToMcap: number | null;
  circulatingSupply: number | null;
  maxSupply: number | null;
  sentiment: number | null;
}

export interface MacroIndicator {
  id: string;
  name: string;
  value: number;
  unit: string;
  change: number | null;
  period: string;
  source: string;
  /** Typed in by hand, no longer updated. */
  archived?: boolean;
}

export interface MacroTurkeyData {
  indicators: MacroIndicator[];
  analysis: { score: number | null; summary: string; risks: string[]; outlook: string };
}

export interface CompareAsset {
  id: string;
  type: string;
  name: string;
  price: number | null;
  change24h: number | null;
  currency: string;
  history: { time: number; price: number }[];
}

export interface DailyReport {
  generatedAt: string;
  title: string;
  analysis: AnalysisData['summary'] | null;
  topBuys: AnalysisRecommendation[];
  macro: { summary: string; risks: string[]; outlook: string };
  upcomingEvents: CalendarEvent[];
}

export interface LiveStreamData {
  time: string;
  btc: { price: number | null; change: number | null };
  usdTry: number | null;
  bist100: { price: number | null; change: number | null };
  gold: { price: number | null; change: number | null };
  sourcesOk: number;
  sourcesTotal: number;
}
