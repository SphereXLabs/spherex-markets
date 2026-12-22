import { FormEvent, useEffect, useState } from 'react';
import { Bell, CheckCircle, Plus, Trash2 } from 'lucide-react';
import { api, Alert } from '../api';
import { formatPrice, usePolling } from '../hooks';
import { alertCurrency, ALERTS_CHANGED } from '../lib/alerts';
import AssetFields from '../components/AssetFields';
import { ErrorBox, Loading } from '../components/UI';
import { tr } from '../lib/i18n';

const EMPTY = { name: '', type: 'stock' as Alert['type'], symbol: '', condition: 'above' as Alert['condition'], target: '' };
const permission = () => ('Notification' in window ? Notification.permission : 'denied');

export default function Alerts() {
  const { data: alerts, loading, error, refresh } = usePolling(() => api.alerts.list(), 60000);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [formError, setFormError] = useState<string | null>(null);
  const [notify, setNotify] = useState(permission);

  useEffect(() => {
    window.addEventListener(ALERTS_CHANGED, refresh);
    return () => window.removeEventListener(ALERTS_CHANGED, refresh);
  }, [refresh]);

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
    const ok = await run(() => api.alerts.create({ ...form, symbol, name: form.name.trim() || symbol, target: Number(form.target) }));
    if (ok) { setForm(EMPTY); setShowForm(false); }
  };

  if (loading && !alerts) return <Loading text={tr('Alarmlar yükleniyor...')} />;
  if (error && !alerts) return <ErrorBox message={error} onRetry={refresh} />;

  return (
    <div className="space-y-6 animate-slide-up">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-white flex items-center gap-2">
          <Bell className="w-6 h-6 text-amber-400" />
          {tr('Fiyat Alarmları')}
        </h2>
        <div className="flex gap-2">
          {notify === 'default' && (
            <button className="icon-btn text-sm px-3" onClick={() => Notification.requestPermission().then(setNotify)}>{tr('Bildirimlere izin ver')}</button>
          )}
          <button onClick={() => setShowForm(!showForm)} className="btn"><Plus className="w-4 h-4" />{' '}{tr('Yeni Alarm')}</button>
        </div>
      </div>
      <p className="text-xs text-gray-500">{tr('Alarmlar yalnızca uygulama açıkken dakikada bir kontrol edilir ve bir kez tetiklenir.')}</p>

      {showForm && (
        <form onSubmit={handleAdd} className="card p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <AssetFields type={form.type} symbol={form.symbol} types={['stock', 'crypto', 'forex', 'metal']}
              onChange={(next) => setForm({ ...form, ...next })} />
            <select aria-label={tr('Koşul')} value={form.condition} className="field"
              onChange={(e) => setForm({ ...form, condition: e.target.value as Alert['condition'] })}>
              <option value="above">{tr('Üzerine çıkınca')}</option>
              <option value="below">{tr('Altına düşünce')}</option>
            </select>
            <input type="number" required min="0" step="any" placeholder={tr('Hedef fiyat')} value={form.target} className="field"
              onChange={(e) => setForm({ ...form, target: e.target.value })} />
            <input placeholder={tr('Alarm adı (isteğe bağlı)')} maxLength={60} value={form.name} className="field"
              onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <button className="btn">{tr('Kaydet')}</button>
        </form>
      )}
      {formError && <p role="alert" className="text-sm text-red-400">{formError}</p>}

      <div className="space-y-2">
        {!alerts?.length ? (
          <div className="card p-8 text-center text-gray-500">{tr('Henüz alarm yok. Yukarıdan ekleyin.')}</div>
        ) : alerts.map((a) => (
          <div key={a.id} className={`card flex items-center gap-4 p-4 ${a.triggered ? 'border-emerald-500/40 bg-emerald-500/5' : ''}`}>
            {a.triggered ? <CheckCircle className="w-5 h-5 text-emerald-400" /> : <Bell className="w-5 h-5 text-gray-500" />}
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-white truncate">{a.name}</div>
              <div className="text-xs text-gray-500">{a.symbol} · {a.condition === 'above' ? '≥' : '≤'} {formatPrice(a.target, alertCurrency(a))}</div>
              {a.triggered && <div className="text-xs text-emerald-400 mt-1">{tr('Tetiklendi:')}{' '}{formatPrice(a.triggeredPrice, alertCurrency(a))}</div>}
            </div>
            <button aria-label={`${tr('Sil')}: ${a.name}`} onClick={() => run(() => api.alerts.remove(a.id))} className="p-2 text-gray-500 hover:text-red-400"><Trash2 className="w-4 h-4" /></button>
          </div>
        ))}
      </div>
    </div>
  );
}
