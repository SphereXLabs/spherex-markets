import { FormEvent, useState } from 'react';
import { GitCompare } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { api } from '../api';
import { formatPrice, usePolling } from '../hooks';
import { alignByDay, assetKey } from '../lib/compare';
import { ChangeBadge, ErrorBox, Loading } from '../components/UI';
import { tr } from '../lib/i18n';

const PRESETS = [
  ['crypto:bitcoin', 'metal:gold'],
  ['stock:GARAN.IS', 'stock:AKBNK.IS'],
  ['crypto:ethereum', 'crypto:bitcoin'],
  ['stock:AAPL', 'stock:MSFT'],
];

const COLORS = ['#5c7cfa', '#34d399', '#f59e0b', '#f87171'];

export default function Compare() {
  const [assets, setAssets] = useState(['crypto:bitcoin', 'metal:gold']);
  const [input, setInput] = useState('');
  const { data, loading, error, refresh } = usePolling(() => api.compare(assets), 300000, assets.length >= 2, assets.join(','));

  const addAsset = (e: FormEvent) => {
    e.preventDefault();
    const next = input.trim();
    if (!next || assets.length >= 4 || assets.includes(next)) return;
    setAssets([...assets, next]);
    setInput('');
  };

  return (
    <div className="space-y-6 animate-slide-up">
      <h2 className="text-xl font-bold text-white flex items-center gap-2">
        <GitCompare className="w-6 h-6 text-spherex-400" />
        {tr('Varlık Karşılaştırma')}
      </h2>

      <div className="card p-4 space-y-3">
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button key={p.join(',')} onClick={() => setAssets(p)}
              className="px-3 py-1.5 text-xs rounded-lg bg-surface border border-surface-border text-gray-400 hover:text-white">
              {p.map((a) => a.split(':')[1]).join(' vs ')}
            </button>
          ))}
        </div>
        <form onSubmit={addAsset} className="flex gap-2">
          <input placeholder={tr('tür:kimlik (ör: crypto:bitcoin, stock:GARAN, metal:gold)')} value={input}
            onChange={(e) => setInput(e.target.value)}
            className="field flex-1 min-w-0" />
          <button className="btn" disabled={assets.length >= 4}>{tr('Ekle')}</button>
        </form>
        <div className="flex flex-wrap gap-2">
          {assets.map((a, i) => (
            <span key={a} className="text-xs px-2 py-1 rounded bg-spherex-700/30 text-spherex-300 font-mono">
              {a} <button aria-label={`${tr('Çıkar')}: ${a}`} onClick={() => setAssets(assets.filter((_, j) => j !== i))} className="ml-1 text-gray-500">×</button>
            </span>
          ))}
        </div>
      </div>

      {loading && <Loading text={tr('Grafikler yükleniyor...')} />}
      {error && <ErrorBox message={error} onRetry={refresh} />}
      {assets.length < 2 && <p className="text-sm text-gray-500">{tr('Karşılaştırmak için en az 2 varlık seçin.')}</p>}

      {data && !loading && !error && assets.length >= 2 && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {data.map((d, i) => (
              <div key={assetKey(d)} className="card p-4" style={{ borderColor: COLORS[i] + '40' }}>
                <div className="text-sm text-gray-400">{tr(d.name)}</div>
                <div className="text-lg font-mono font-bold text-white">{formatPrice(d.price, d.currency)}</div>
                <ChangeBadge value={d.change24h} /> <span className="text-[10px] text-gray-500">24s</span>
              </div>
            ))}
          </div>
          <div className="card p-4">
            <h3 className="text-sm font-semibold text-white mb-4">{tr('90 Günlük Performans (%)')}</h3>
            <ResponsiveContainer width="100%" height={320}>
              <LineChart data={alignByDay(data)}>
                <XAxis dataKey="day" tick={{ fill: '#9ca3af', fontSize: 11 }} minTickGap={40} />
                <YAxis tick={{ fill: '#9ca3af', fontSize: 11 }} />
                <Tooltip contentStyle={{ background: '#1a1d27', border: '1px solid #2a2f45' }} formatter={(v: number) => `${v.toFixed(2)}%`} />
                <Legend />
                {data.map((d, i) => (
                  <Line key={assetKey(d)} type="monotone" dataKey={assetKey(d)} name={tr(d.name)} connectNulls stroke={COLORS[i]} dot={false} strokeWidth={2} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </div>
  );
}
