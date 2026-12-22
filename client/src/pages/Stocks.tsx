import { useState } from 'react';
import { api } from '../api';
import { byNumberDesc, usePolling, formatVolume } from '../hooks';
import { AssetRow, Loading, ErrorBox } from '../components/UI';
import { tr } from '../lib/i18n';

type Filter = 'all' | 'NASDAQ' | 'NYSE';

export default function Stocks() {
  const { data, loading, error, refresh } = usePolling(() => api.stocks.list('global'), 60000);
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState<'name' | 'price' | 'change'>('change');

  if (loading && !data) return <Loading text={tr('Global borsa verileri yükleniyor...')} />;
  if (error && !data) return <ErrorBox message={error} onRetry={refresh} />;

  let stocks = data || [];
  if (filter !== 'all') stocks = stocks.filter((s) => s.market === filter);

  stocks = [...stocks].sort((a, b) => {
    if (sort === 'name') return a.name.localeCompare(b.name);
    if (sort === 'price') return byNumberDesc(a.price, b.price);
    return byNumberDesc(a.changePercent, b.changePercent);
  });

  const markets: Filter[] = ['all', 'NASDAQ', 'NYSE'];

  return (
    <div className="space-y-4 animate-slide-up">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1 bg-surface-card border border-surface-border rounded-lg p-1">
          {markets.map((m) => (
            <button
              key={m}
              onClick={() => setFilter(m)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                filter === m
                  ? 'bg-spherex-700 text-white'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              {m === 'all' ? tr('Tümü') : m}
            </button>
          ))}
        </div>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}
          className="bg-surface-card border border-surface-border rounded-lg px-3 py-1.5 text-xs text-gray-300 focus:outline-none focus:border-spherex-600"
        >
          <option value="change">{tr('Değişime göre')}</option>
          <option value="price">{tr('Fiyata göre')}</option>
          <option value="name">{tr('İsme göre')}</option>
        </select>

        <span className="text-xs text-gray-500 ml-auto">{stocks.length}{' '}{tr('hisse')}</span>
      </div>

      {/* Table header */}
      <div className="hidden md:grid grid-cols-[1fr_100px_100px_100px_100px] gap-4 px-4 text-[10px] uppercase tracking-wider text-gray-500 font-medium">
        <span>{tr('Hisse')}</span>
        <span className="text-right">{tr('Fiyat')}</span>
        <span className="text-right">{tr('Değişim')}</span>
        <span className="text-right">{tr('Hacim')}</span>
        <span className="text-right">{tr('Piyasa Değeri')}</span>
      </div>

      <div className="space-y-1">
        {stocks.map((s) => (
          <AssetRow
            key={s.symbol}
            type="stock"
            id={s.symbol}
            name={s.name}
            symbol={`${s.symbol} · ${s.market}`}
            price={s.price}
            change={s.changePercent}
            currency={s.currency}
            extra={
              <div className="hidden md:flex items-center gap-8 text-xs text-gray-500 font-mono">
                <span className="w-20 text-right">{formatVolume(s.volume)}</span>
                <span className="w-20 text-right">{formatVolume(s.marketCap)}</span>
              </div>
            }
          />
        ))}
      </div>
    </div>
  );
}
