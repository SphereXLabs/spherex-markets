import { Calendar, AlertCircle } from 'lucide-react';
import { api } from '../api';
import { usePolling } from '../hooks';
import { locale, tr } from '../lib/i18n';
import { Loading, ErrorBox } from '../components/UI';

const IMPACT_COLORS = {
  high: 'bg-red-500/20 text-red-400 border-red-500/30',
  medium: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
  low: 'bg-gray-500/20 text-gray-400 border-gray-500/30',
};

const IMPACT_LABELS = { high: tr('Yüksek'), medium: 'Orta', low: tr('Düşük') };

export default function CalendarPage() {
  const { data, loading, error, refresh } = usePolling(() => api.calendar(), 3600000);

  if (loading && !data) return <Loading text={tr('Ekonomik takvim yükleniyor...')} />;
  if (error && !data) return <ErrorBox message={error} onRetry={refresh} />;

  const grouped = (data || []).reduce<Record<string, typeof data>>((acc, ev) => {
    const d = new Date(ev.date).toLocaleDateString('sv'); // local YYYY-MM-DD
    if (!acc[d]) acc[d] = [];
    acc[d]!.push(ev);
    return acc;
  }, {});

  return (
    <div className="space-y-6 animate-slide-up">
      <h2 className="text-xl font-bold text-white flex items-center gap-2">
        <Calendar className="w-6 h-6 text-spherex-400" />
        {tr('Ekonomik Takvim')}
      </h2>
      <p className="text-xs text-gray-500">
        {tr('Küresel olaylar Forex Factory takviminden gelir ve bu haftayı kapsar. "Tahmini tarih" işaretli Türkiye verileri olağan yayın gününe göre hesaplanır; kesin tarih için TÜİK ve TCMB takvimlerine bakın.')}
      </p>
      {!data?.length && <div className="card p-8 text-center text-gray-500">{tr('Yaklaşan olay yok.')}</div>}

      {Object.entries(grouped).map(([date, events]) => (
        <section key={date}>
          <h3 className="text-sm font-semibold text-spherex-300 mb-3">{new Date(`${date}T12:00`).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
          <div className="space-y-2">
            {events?.map((ev) => (
              <div key={ev.id} className="card flex items-start gap-4 p-4">
                <div className="text-xs font-mono text-gray-500 w-12">{ev.estimated ? '—' : new Date(ev.date).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}</div>
                <div className="flex-1">
                  <div className="text-sm font-medium text-white">{tr(ev.title)}</div>
                  {(ev.forecast || ev.previous) && (
                    <div className="text-xs text-gray-500 mt-1">
                      {ev.forecast && <span>{tr('Beklenti:')}{' '}{ev.forecast}</span>} {ev.previous && <span>{tr('Önceki:')}{' '}{ev.previous}</span>}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2 mt-2">
                    {ev.estimated && <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/10 text-amber-400">{tr('Tahmini tarih')}</span>}
                    <span className="text-[10px] px-2 py-0.5 rounded bg-surface text-gray-400">{ev.country}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-surface text-gray-400">{tr(ev.category)}</span>
                  </div>
                </div>
                <span className={`text-[10px] font-bold uppercase px-2 py-1 rounded border ${IMPACT_COLORS[ev.impact]}`}>
                  {ev.impact === 'high' ? <AlertCircle className="w-3 h-3 inline mr-1" /> : null}
                  {IMPACT_LABELS[ev.impact]}
                </span>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
