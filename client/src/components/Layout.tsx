import { ReactNode, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, TrendingUp, Bitcoin, DollarSign, BarChart3, Briefcase, Newspaper, Search, RefreshCw, Activity,
  Landmark, Building2, Gem, Brain, Bell, Star, GitCompare, Grid3x3, Calendar, PiggyBank, Wrench, Sun, Moon, Globe,
  Menu, X, User,
} from 'lucide-react';
import { api, SearchResult } from '../api';
import { formatNumber, formatPrice, refreshAll, timeAgo, useLiveData } from '../hooks';
import { isAnythingStale, subscribeFreshness } from '../lib/freshness';
import { getLang, setLang, tr } from '../lib/i18n';
import { BROWSER_MODE } from '../lib/mode';
import { applyTheme, getTheme } from '../lib/theme';
import AlertWatcher from './AlertWatcher';

const NAV_MAIN = [
  { to: '/', icon: LayoutDashboard, label: tr('Genel Bakış') },
  { to: '/bist', icon: Building2, label: tr('BIST (Türkiye)') },
  { to: '/bankalar', icon: Landmark, label: tr('Türk Bankaları') },
  { to: '/borsa', icon: TrendingUp, label: tr('Global Borsa') },
  { to: '/kripto', icon: Bitcoin, label: tr('Kripto') },
  { to: '/doviz', icon: DollarSign, label: tr('Döviz') },
  { to: '/metaller', icon: Gem, label: tr('Değerli Metaller') },
  { to: '/analiz', icon: Brain, label: tr('Yatırım Analizi') },
  { to: '/ekonomi', icon: BarChart3, label: tr('Ekonomik Göstergeler') },
  { to: '/portfoy', icon: Briefcase, label: tr('Portföy') },
  { to: '/haberler', icon: Newspaper, label: tr('Haberler') },
];

const NAV_TOOLS = [
  { to: '/alarmlar', icon: Bell, label: tr('Fiyat Alarmları') },
  { to: '/izleme', icon: Star, label: tr('İzleme Listesi') },
  { to: '/karsilastir', icon: GitCompare, label: tr('Karşılaştırma') },
  { to: '/heatmap', icon: Grid3x3, label: tr('BIST Isı Haritası') },
  { to: '/takvim', icon: Calendar, label: tr('Ekonomik Takvim') },
  { to: '/tefas', icon: PiggyBank, label: tr('TEFAS Fonları') },
  { to: '/araclar', icon: Wrench, label: tr('Araçlar') },
  ...(BROWSER_MODE ? [] : [{ to: '/hesap', icon: User, label: tr('Hesap') }]),
];

const RESULT_STYLES = {
  crypto: [tr('KRİPTO'), 'bg-amber-500/20 text-amber-400'],
  metal: ['METAL', 'bg-yellow-500/20 text-yellow-400'],
  stock: ['BORSA', 'bg-blue-500/20 text-blue-400'],
} as Record<string, string[]>;

export default function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { data: live, connected } = useLiveData();
  const stale = useSyncExternalStore(subscribeFreshness, isAnythingStale);
  const [theme, setTheme] = useState(getTheme);
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [showResults, setShowResults] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setMenuOpen(false); window.scrollTo(0, 0); }, [pathname]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!searchRef.current?.contains(e.target as Node)) setShowResults(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setMenuOpen(false); setShowResults(false); }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    const q = search.trim();
    if (q.length < 2) { setResults([]); return; }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const found = await api.search(q).catch(() => []);
      if (cancelled) return;
      setResults(found);
      setShowResults(true);
    }, 300);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [search]);

  const handleSelect = (r: SearchResult) => {
    navigate(`/detay/${r.type}/${encodeURIComponent(r.id)}`);
    setSearch('');
    setShowResults(false);
  };

  const status = !connected
    ? { label: tr('Bağlantı yok'), dot: 'bg-red-500', badge: 'text-red-300 bg-red-500/10 border-red-500/20' }
    : stale || (live && live.sourcesOk < live.sourcesTotal)
      ? { label: tr('Kısmen güncel'), dot: 'bg-amber-400', badge: 'text-amber-300 bg-amber-500/10 border-amber-500/20' }
      : { label: tr('Güncel'), dot: 'bg-emerald-400', badge: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20' };

  const pageLabel = [...NAV_MAIN, ...NAV_TOOLS].find((n) => n.to === pathname)?.label ?? 'Detay';

  const navLink = ({ to, icon: Icon, label }: (typeof NAV_MAIN)[number]) => (
    <Link key={to} to={to} aria-current={pathname === to ? 'page' : undefined} className={pathname === to ? 'nav-link-active' : 'nav-link'}>
      <Icon className="w-4 h-4" />
      {label}
    </Link>
  );

  return (
    <div className="min-h-screen flex">
      {menuOpen && <div className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={() => setMenuOpen(false)} />}
      <aside
        id="menu"
        className={`w-64 bg-surface-card border-r border-surface-border flex flex-col fixed h-full z-40 transition-transform lg:translate-x-0 lg:visible ${
          menuOpen ? 'translate-x-0' : '-translate-x-full invisible'
        }`}
      >
        <div className="p-5 border-b border-surface-border flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-spherex-500 to-spherex-800 flex items-center justify-center">
            <Activity className="w-5 h-5" color="#fff" />
          </div>
          <div className="flex-1">
            <h1 className="text-sm font-bold text-white leading-tight">SphereX Markets</h1>
            <p className="text-[10px] text-gray-500 leading-tight">SphereX Labs</p>
          </div>
          <button aria-label={tr('Menüyü kapat')} onClick={() => setMenuOpen(false)} className="lg:hidden p-2 text-gray-400"><X className="w-5 h-5" /></button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_MAIN.map(navLink)}
          <div className="pt-3 pb-1 px-3 text-[10px] uppercase tracking-wider text-gray-600">{tr('Araçlar ve Raporlar')}</div>
          {NAV_TOOLS.map(navLink)}
        </nav>

        <div className="p-4 border-t border-surface-border space-y-2">
          <div className="flex items-center gap-2 text-xs text-gray-500">
            <span className={`w-2 h-2 rounded-full ${status.dot}`} />
            <span>{status.label}{live && <span className="text-gray-600"> · {timeAgo(new Date(live.time))}</span>}</span>
          </div>
          {live && (
            <div className="text-[10px] text-gray-500 space-y-0.5 font-mono">
              <div>BTC {formatPrice(live.btc.price)}</div>
              <div>USD/TRY {formatNumber(live.usdTry, 2)}</div>
              <div>XU100 {formatNumber(live.bist100.price, 2)}</div>
              <div>XAU {formatPrice(live.gold.price)}</div>
            </div>
          )}
        </div>
      </aside>

      <div className="flex-1 min-w-0 lg:ml-64">
        <header className="sticky top-0 z-20 bg-surface/80 backdrop-blur-md border-b border-surface-border px-3 sm:px-6 py-3">
          <div className="flex items-center gap-2 sm:gap-4">
            <button aria-label={tr('Menüyü aç')} aria-expanded={menuOpen} aria-controls="menu" onClick={() => setMenuOpen(true)} className="icon-btn lg:hidden">
              <Menu className="w-4 h-4" />
            </button>
            <h2 className="text-lg font-semibold text-white hidden md:block">{pageLabel}</h2>

            <div ref={searchRef} className="relative flex-1 min-w-0 max-w-md md:ml-auto">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
              <input
                type="search"
                aria-label={tr('Ara')}
                placeholder={tr('Hisse, banka, kripto, metal ara...')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onFocus={() => results.length && setShowResults(true)}
                className="w-full bg-surface-card border border-surface-border rounded-lg pl-10 pr-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-spherex-600"
              />
              {showResults && search.trim().length >= 2 && (
                <div className="absolute top-full mt-1 w-full max-h-[70vh] overflow-y-auto bg-surface-card border border-surface-border rounded-lg shadow-xl animate-slide-up">
                  {results.length === 0 && <div className="px-4 py-3 text-sm text-gray-500">{tr('Sonuç yok')}</div>}
                  {results.map((r) => {
                    const [label, style] = r.market === 'BIST' ? ['BIST', 'bg-red-500/20 text-red-400'] : RESULT_STYLES[r.type];
                    return (
                      <button key={`${r.type}-${r.id}`} onClick={() => handleSelect(r)}
                        className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-surface-hover text-left transition-colors">
                        <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${style}`}>{label}</span>
                        <span className="text-sm text-white font-medium truncate">{tr(r.name)}</span>
                        <span className="text-xs text-gray-500 ml-auto font-mono">{r.symbol}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <span className={`hidden sm:inline-flex items-center px-2.5 py-1 rounded-md text-[10px] font-medium border whitespace-nowrap ${status.badge}`}
              title={tr('Veriler kaynaklarına göre gecikmeli olabilir')}>
              {status.label}{live && ` ${live.sourcesOk}/${live.sourcesTotal}`}
            </span>
            <button
              onClick={() => { setLang(getLang() === 'tr' ? 'en' : 'tr'); window.location.reload(); }}
              className="icon-btn text-xs font-semibold" aria-label={getLang() === 'tr' ? 'Switch to English' : 'Türkçeye geç'}
            >
              <Globe className="w-4 h-4 hidden sm:block" />{getLang() === 'tr' ? 'EN' : 'TR'}
            </button>
            <button
              onClick={() => { const next = theme === 'dark' ? 'light' : 'dark'; applyTheme(next); setTheme(next); }}
              className="icon-btn" aria-label={tr('Temayı değiştir')}
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button onClick={refreshAll} className="icon-btn" aria-label={tr('Yenile')} title={tr('Verileri yenile')}>
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="p-3 sm:p-6">
          {BROWSER_MODE && (
            <p className="mb-4 text-xs text-amber-300/90 bg-amber-500/5 border border-amber-500/20 rounded-lg px-3 py-2">
              {tr('Sunucusuz sürüm: hisse fiyatları ve haberler herkese açık aracı servisler üzerinden gelir, gecikebilir veya eksik olabilir. Yatırım analizi, TEFAS ve raporlar yalnızca sunucu kurulumunda çalışır.')}
            </p>
          )}
          {children}
        </main>
      </div>
      <AlertWatcher />
    </div>
  );
}
