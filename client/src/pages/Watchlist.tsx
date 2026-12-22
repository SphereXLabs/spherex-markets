import { FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Star, Trash2 } from 'lucide-react';
import { api, WatchlistItem } from '../api';
import { formatPrice, usePolling } from '../hooks';
import AssetFields from '../components/AssetFields';
import { ChangeBadge, ErrorBox, Loading } from '../components/UI';
import { tr } from '../lib/i18n';

const EMPTY = { name: '', type: 'stock' as WatchlistItem['type'], symbol: '' };

export default function Watchlist() {
  const { data: items, loading, error, refresh } = usePolling(() => api.watchlist.prices(), 60000);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    setFormError(null);
    try { await action(); await refresh(); return true; } catch (e) {
      setFormError(e instanceof Error ? e.message : 'Kaydedilemedi');
      return false;
    }
  };

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    const symbol = form.symbol.trim();
    if (await run(() => api.watchlist.add({ ...form, symbol, name: form.name.trim() || symbol }))) {
      setForm(EMPTY);
      setShowForm(false);
    }
  };

  if (loading && !items) return <Loading text={tr('İzleme listesi yükleniyor...')} />;
  if (error && !items) return <ErrorBox message={error} onRetry={refresh} />;

  return (
    <div className="space-y-6 animate-slide-up">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-white flex items-center gap-2">
          <Star className="w-6 h-6 text-yellow-400" />
          {tr('İzleme Listesi')}
        </h2>
        <button onClick={() => setShowForm(!showForm)} className="btn"><Plus className="w-4 h-4" />{' '}{tr('Ekle')}</button>
      </div>

      {showForm && (
        <form onSubmit={handleAdd} className="card p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <AssetFields type={form.type} symbol={form.symbol} types={['stock', 'crypto', 'metal', 'forex']}
            onChange={(next) => setForm({ ...form, ...next })} />
          <input placeholder={tr('Ad (isteğe bağlı)')} maxLength={60} value={form.name} className="field"
            onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <button className="btn">{tr('Kaydet')}</button>
        </form>
      )}
      {formError && <p role="alert" className="text-sm text-red-400">{formError}</p>}

      <div className="card divide-y divide-surface-border">
        {!items?.length ? (
          <div className="p-8 text-center text-gray-500">{tr('Liste boş. Favori varlıklarınızı ekleyin.')}</div>
        ) : items.map((item) => (
          <div key={item.id} className="flex items-center gap-2 sm:gap-4 py-3">
            <Link to={`/detay/${item.type}/${encodeURIComponent(item.symbol)}`} className="flex-1 min-w-0 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-white truncate">{item.name}</div>
                <div className="text-xs text-gray-500 font-mono">{item.symbol}</div>
              </div>
              <div className="text-right">
                <div className="text-sm font-mono text-white">{formatPrice(item.price, item.currency)}</div>
                <ChangeBadge value={item.change} />
              </div>
            </Link>
            <button aria-label={`${tr('Sil')}: ${item.name}`} onClick={() => run(() => api.watchlist.remove(item.id))} className="p-2 text-gray-500 hover:text-red-400"><Trash2 className="w-4 h-4" /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
