import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Trash2 } from 'lucide-react';
import { api, DisplayCurrency, PortfolioItem } from '../api';
import { formatNumber, formatPrice } from '../hooks';
import { toItem, usePortfolioValue } from '../lib/portfolio';
import AssetFields from '../components/AssetFields';
import { ChangeBadge, ErrorBox, Loading } from '../components/UI';
import { tr } from '../lib/i18n';

const EMPTY = { type: 'stock' as PortfolioItem['type'], symbol: '', name: '', amount: '', buyPrice: '' };

export default function Portfolio() {
  const { data: value, loading, error, refresh } = usePortfolioValue();
  const [currency, setCurrency] = useState<DisplayCurrency>('TRY');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  if (loading && !value) return <Loading text={tr('Portföy değerleri hesaplanıyor...')} />;
  if (error && !value) return <ErrorBox message={error} onRetry={refresh} />;

  const rows = value?.items ?? [];

  const save = async (items: PortfolioItem[]) => {
    setSaving(true);
    setSaveError(null);
    try {
      await api.portfolio.save(items);
      await refresh();
      return true;
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Kaydedilemedi');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    const item: PortfolioItem = {
      type: form.type, symbol: form.symbol.trim(), name: form.name.trim() || form.symbol.trim(),
      amount: Number(form.amount), buyPrice: Number(form.buyPrice),
    };
    if (await save([...rows.map(toItem), item])) {
      setForm(EMPTY);
      setShowAdd(false);
    }
  };

  const total = value?.total[currency] ?? 0;
  const cost = value?.cost[currency] ?? 0;
  const profit = total - cost;
  const priced = rows.length > (value?.unpriced ?? 0);

  return (
    <div className="space-y-6 animate-slide-up">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card p-5">
          <div className="text-xs text-gray-500 uppercase mb-1">{tr('Toplam Değer')}</div>
          <div className="text-2xl font-mono font-bold text-white">{priced ? formatPrice(total, currency, 2) : '—'}</div>
        </div>
        <div className="card p-5">
          <div className="text-xs text-gray-500 uppercase mb-1">{tr('Toplam Kar/Zarar')}</div>
          <div className={`text-2xl font-mono font-bold ${profit >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
            {priced ? `${profit >= 0 ? '+' : ''}${formatPrice(profit, currency, 2)}` : '—'}
          </div>
          {cost > 0 && <ChangeBadge value={(profit / cost) * 100} />}
        </div>
        <div className="card p-5">
          <div className="text-xs text-gray-500 uppercase mb-1">{tr('Varlık Sayısı')}</div>
          <div className="text-2xl font-mono font-bold text-white">{rows.length}</div>
        </div>
      </div>

      {!!value?.unpriced && (
        <p className="text-xs text-amber-400">{tr('Fiyatı veya kuru alınamayan varlıklar toplama dahil değil:')}{' '}{value.unpriced}</p>
      )}
      <p className="text-xs text-gray-500">{tr('Alış tutarları güncel kurla çevrilir; kur farkından doğan kar/zarar ayrıca hesaplanmaz.')}</p>

      <div className="flex flex-wrap justify-between items-center gap-3">
        <h3 className="text-sm font-semibold text-white">{tr('Portföy Varlıkları')}</h3>
        <div className="flex gap-2">
          <div className="flex bg-surface-card border border-surface-border rounded-lg p-1" role="group" aria-label={tr('Para birimi')}>
            {(['TRY', 'USD'] as const).map((c) => (
              <button key={c} aria-pressed={currency === c} onClick={() => setCurrency(c)}
                className={`px-3 rounded-md text-sm ${currency === c ? 'bg-spherex-700 text-white' : 'text-gray-400'}`}>
                {c === 'TRY' ? '₺' : '$'}
              </button>
            ))}
          </div>
          <button onClick={() => setShowAdd(!showAdd)} className="btn"><Plus className="w-4 h-4" />{' '}{tr('Varlık Ekle')}</button>
        </div>
      </div>

      {showAdd && (
        <form onSubmit={handleAdd} className="card p-4 space-y-3 animate-slide-up">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <AssetFields type={form.type} symbol={form.symbol} types={['stock', 'crypto', 'metal']}
              onChange={(next) => setForm({ ...form, ...next } as typeof EMPTY)} />
            <input placeholder={tr('İsim (isteğe bağlı)')} maxLength={60} value={form.name} className="field"
              onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input type="number" required min="0" step="any" placeholder={form.type === 'metal' ? 'Miktar (ons/kontrat birimi)' : 'Miktar'}
              value={form.amount} className="field" onChange={(e) => setForm({ ...form, amount: e.target.value })} />
            <input type="number" required min="0" step="any" placeholder={tr('Alış fiyatı (birim)')} value={form.buyPrice} className="field"
              onChange={(e) => setForm({ ...form, buyPrice: e.target.value })} />
          </div>
          <p className="text-xs text-gray-500">{tr('Alış fiyatını varlığın kendi para biriminde girin: BIST hisseleri ₺, diğerleri $.')}</p>
          <button disabled={saving} className="btn">{tr('Ekle')}</button>
        </form>
      )}
      {saveError && <p role="alert" className="text-sm text-red-400">{saveError}</p>}

      {rows.length === 0 ? (
        <div className="card text-center py-12">
          <p className="text-gray-500 text-sm">{tr('Portföyünüz boş. Varlık ekleyerek takip etmeye başlayın.')}</p>
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map((item, idx) => (
            <div key={`${item.symbol}-${idx}`} className="card flex items-center gap-3 sm:gap-4 py-3 px-4">
              <div className="flex-1 min-w-0">
                <Link to={`/detay/${item.type}/${encodeURIComponent(item.symbol)}`} className="text-sm font-medium text-white hover:text-spherex-300 transition-colors">
                  {item.name}
                </Link>
                <div className="text-xs text-gray-500 font-mono">
                  {formatNumber(item.amount, 8)} × {formatPrice(item.currentPrice, item.currency)} = {formatPrice(item.value, item.currency)}
                </div>
              </div>
              <div className="text-right">
                <div className={`text-sm font-mono font-medium ${(item.profit ?? 0) >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                  {(item.profit ?? 0) > 0 ? '+' : ''}{formatPrice(item.profit, item.currency)}
                </div>
                <ChangeBadge value={item.profitPercent} />
              </div>
              <button aria-label={`${tr('Sil')}: ${item.name}`} disabled={saving} onClick={() => save(rows.filter((_, i) => i !== idx).map(toItem))}
                className="p-2 text-gray-500 hover:text-red-400 transition-colors">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
