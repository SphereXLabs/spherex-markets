import { useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import { api, NewsItem } from '../api';
import { usePolling, formatPrice, formatChange, formatNumber, formatVolume, formatDate } from '../hooks';
import PriceChart from '../components/PriceChart';
import { ChangeBadge, StatCard, Loading, ErrorBox } from '../components/UI';
import NewsModal from '../components/NewsModal';
import { tr } from '../lib/i18n';

export default function Detail() {
  const { type, id } = useParams<{ type: string; id: string }>();

  const stock = usePolling(
    () => api.stocks.detail(id!),
    60000,
    type === 'stock'
  );
  const crypto = usePolling(
    () => api.crypto.detail(id!),
    60000,
    type === 'crypto'
  );
  const onchain = usePolling(
    () => api.crypto.onchain(id!),
    120000,
    type === 'crypto'
  );
  const forexParts = type === 'forex' ? id!.split('-') : [];
  const forex = usePolling(
    () => api.forex.history(forexParts[0], forexParts[1]),
    300000,
    type === 'forex'
  );
  const metal = usePolling(
    () => api.metals.detail(id!),
    60000,
    type === 'metal'
  );

  const main = { stock, crypto, forex, metal }[type as 'stock' | 'crypto' | 'forex' | 'metal'];
  const CURRENCY_WORDS: Record<string, string> = { USD: 'dolar', EUR: 'euro', GBP: 'sterlin', JPY: 'yen', TRY: 'lira' };
  // Stock names carry suffixes ("(C)", "A.Ş.") that headlines leave out.
  const topic = type === 'forex' ? CURRENCY_WORDS[forexParts[0]] || forexParts[0]
    : (stock.data || crypto.data || metal.data)?.name.replace(/\(.*?\)/g, '').trim() || '';
  const newsQuery = usePolling(
    () => api.news({ q: topic, region: type === 'crypto' || (type === 'stock' && !id!.endsWith('.IS')) ? 'all' : 'tr' }),
    300000,
    !!topic,
    topic
  );

  if (main?.loading && !main.data) return <Loading text={tr('Detay verileri yükleniyor...')} />;

  // ─── Stock Detail ───
  if (type === 'stock' && stock.data) {
    const s = stock.data;
    const isBist = s.market === 'BIST' || s.symbol.includes('.IS');
    const isBank = s.sector === 'banka';
    const chartColor = (s.changePercent ?? 0) >= 0 ? '#34d399' : '#f87171';
    return (
      <DetailLayout
        backTo={isBank ? '/bankalar' : isBist ? '/bist' : '/borsa'}
        backLabel={isBank ? tr('Türk Bankaları') : isBist ? 'BIST' : 'Global Borsa'}
        title={s.name}
        subtitle={[s.symbol.replace('.IS', ''), s.market, tr(s.type || '')].filter(Boolean).join(' · ')}
        price={formatPrice(s.price, s.currency)}
        change={s.changePercent}
        chart={<PriceChart data={s.history} color={chartColor} height={350} currency={s.currency} />}
        stats={[
          { label: tr('Günlük Hacim'), value: formatVolume(s.volume) },
          { label: tr('Piyasa Değeri'), value: formatVolume(s.marketCap) },
          { label: tr('52H En Yüksek'), value: formatPrice(s.high52, s.currency) },
          { label: tr('52H En Düşük'), value: formatPrice(s.low52, s.currency) },
          ...(s.pe ? [{ label: tr('F/K Oranı'), value: s.pe.toFixed(2) }] : []),
        ]}
        news={newsQuery.data || []}
        newsLoading={newsQuery.loading}
      />
    );
  }

  // ─── Crypto Detail ───
  if (type === 'crypto' && crypto.data) {
    const c = crypto.data;
    const chartColor = (c.change24h ?? 0) >= 0 ? '#fbbf24' : '#f87171';
    return (
      <DetailLayout
        backTo="/kripto"
        backLabel={tr('Kripto')}
        title={c.name}
        subtitle={c.symbol.toUpperCase()}
        image={c.image}
        price={formatPrice(c.price)}
        change={c.change24h}
        chart={<PriceChart data={c.history} color={chartColor} height={350} />}
        stats={[
          { label: tr('Piyasa Değeri'), value: formatVolume(c.marketCap) },
          { label: tr('24s Hacim'), value: formatVolume(c.volume) },
          { label: 'ATH', value: formatPrice(c.ath) },
          { label: 'ATL', value: formatPrice(c.atl) },
          { label: tr('7G Değişim'), value: formatChange(c.change7d) },
        ]}
        extra={onchain.data && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <StatCard label={tr('Hacim / Piyasa Değeri')} value={formatChange(onchain.data.volumeToMcap).replace('+', '')} />
            <StatCard label={tr('Dolaşımdaki Arz')} value={formatNumber(onchain.data.circulatingSupply, 0)} />
            <StatCard label={tr('Azami Arz')} value={formatNumber(onchain.data.maxSupply, 0)} />
            <StatCard label={tr('CoinGecko Olumlu Oy')} value={onchain.data.sentiment == null ? '—' : `%${onchain.data.sentiment.toFixed(0)}`} />
          </div>
        )}
        description={c.description}
        news={newsQuery.data || []}
        newsLoading={newsQuery.loading}
      />
    );
  }

  // ─── Metal Detail ───
  if (type === 'metal' && metal.data) {
    const m = metal.data;
    const chartColor = (m.changePercent ?? 0) >= 0 ? '#fbbf24' : '#f87171';
    return (
      <DetailLayout
        backTo="/metaller"
        backLabel={tr('Değerli Metaller')}
        title={`${m.icon} ${tr(m.name)}`}
        subtitle={`${m.nameEn} · ${tr(m.unit)} · ${encodeURIComponent(m.symbol)}`}
        price={formatPrice(m.price, 'USD', 2)}
        change={m.changePercent}
        chart={<PriceChart data={m.history} color={chartColor} height={350} currency="USD" />}
        stats={[
          { label: tr('Birim'), value: tr(m.unit) },
          ...(m.pricePerGramUsd ? [{ label: tr('Gram (USD)'), value: formatPrice(m.pricePerGramUsd) }] : []),
          ...(m.pricePerGramTry ? [{ label: tr('Gram (TL)'), value: formatPrice(m.pricePerGramTry, 'TRY') }] : []),
          ...(m.pricePerOunceTry ? [{ label: tr('Ons (TL)'), value: formatPrice(m.pricePerOunceTry, 'TRY') }] : []),
          { label: tr('Gün İçi Yüksek'), value: formatPrice(m.high) },
          { label: tr('Gün İçi Düşük'), value: formatPrice(m.low) },
          { label: tr('52H En Yüksek'), value: formatPrice(m.high52) },
          { label: tr('52H En Düşük'), value: formatPrice(m.low52) },
          { label: tr('Hacim'), value: formatVolume(m.volume) },
        ]}
        description={tr(m.description)}
        news={newsQuery.data || []}
        newsLoading={newsQuery.loading}
      />
    );
  }

  // ─── Forex Detail ───
  if (type === 'forex' && forex.data) {
    const f = forex.data;
    return (
      <DetailLayout
        backTo="/doviz"
        backLabel={tr('Döviz')}
        title={`${f.base}/${f.quote}`}
        subtitle={tr('Avrupa Merkez Bankası günlük referans kuru')}
        price={f.history.length ? formatNumber(f.history[f.history.length - 1].price, 4, 2) : '—'}
        chart={<PriceChart data={f.history} color="#34d399" height={350} currency={f.quote} />}
        stats={[
          { label: tr('Çift'), value: `${f.base}/${f.quote}` },
          { label: tr('Veri Noktası'), value: String(f.history.length) },
        ]}
        news={newsQuery.data || []}
        newsLoading={newsQuery.loading}
      />
    );
  }

  if (main?.error) return <ErrorBox message={main.error} onRetry={main.refresh} />;

  return <ErrorBox message={tr('Varlık bulunamadı.')} />;
}

interface DetailLayoutProps {
  backTo: string;
  backLabel: string;
  title: string;
  subtitle: string;
  image?: string;
  price: string;
  change?: number | null;
  chart: React.ReactNode;
  stats: { label: string; value: string }[];
  description?: string;
  news: NewsItem[];
  newsLoading?: boolean;
  extra?: React.ReactNode;
}

function DetailLayout({
  backTo, backLabel, title, subtitle, image, price, change, chart, stats, description, news, newsLoading, extra,
}: DetailLayoutProps) {
  const [selectedNews, setSelectedNews] = useState<NewsItem | null>(null);

  return (
    <div className="space-y-6 animate-slide-up">
      <Link to={backTo} className="inline-flex items-center gap-2 text-sm text-gray-400 hover:text-white transition-colors">
        <ArrowLeft className="w-4 h-4" /> {backLabel}
      </Link>

      {/* Header */}
      <div className="flex flex-wrap items-center gap-4">
        {image && <img src={image} alt={title} className="w-12 h-12 rounded-full" />}
        <div>
          <h2 className="text-2xl font-bold text-white">{title}</h2>
          <p className="text-sm text-gray-500">{subtitle}</p>
        </div>
        <div className="ml-auto text-right">
          <div className="text-2xl sm:text-3xl font-mono font-bold text-white">{price}</div>
          {change != null && <ChangeBadge value={change} size="md" />}
        </div>
      </div>

      {/* Chart */}
      <div className="card p-4">
        <h3 className="text-xs text-gray-500 uppercase tracking-wider mb-3">{tr('90 Günlük Fiyat Grafiği')}</h3>
        {chart}
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
        {stats.map((s) => (
          <StatCard key={s.label} label={s.label} value={s.value} />
        ))}
      </div>

      {extra}

      {/* Description */}
      {description && (
        <div className="card">
          <h3 className="text-xs text-gray-500 uppercase tracking-wider mb-2">{tr('Hakkında')}</h3>
          <p className="text-sm text-gray-400 leading-relaxed">{description}</p>
        </div>
      )}

      {/* News */}
      <section>
        <h3 className="text-sm font-semibold text-white mb-3">{tr('İlgili Haberler')}</h3>
        {newsLoading ? (
          <Loading text={tr('Haberler yükleniyor...')} />
        ) : news.length === 0 ? (
          <div className="card text-center py-8 text-gray-500 text-sm">{tr('Bu varlık için haber bulunamadı.')}</div>
        ) : (
          <div className="space-y-2">
            {news.map((n, i) => (
              <button
                key={i}
                onClick={() => setSelectedNews(n)}
                className="card-hover flex items-start gap-3 p-4 w-full text-left"
              >
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    {n.source && (
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-spherex-700/30 text-spherex-300">
                        {n.source}
                      </span>
                    )}
                    {n.date && <span className="text-[10px] text-gray-500">{formatDate(n.date)}</span>}
                  </div>
                  <div className="text-sm text-white font-medium">{n.title}</div>
                  {n.description && <p className="text-xs text-gray-500 mt-1 line-clamp-2">{n.description}</p>}
                </div>
                <ExternalLink className="w-4 h-4 text-gray-500 flex-shrink-0" />
              </button>
            ))}
          </div>
        )}
      </section>

      <NewsModal news={selectedNews} onClose={() => setSelectedNews(null)} />
    </div>
  );
}
