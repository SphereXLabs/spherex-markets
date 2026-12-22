import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, X } from 'lucide-react';
import { api, Alert } from '../api';
import { formatPrice } from '../hooks';
import { alertCurrency, ALERTS_CHANGED } from '../lib/alerts';
import { tr } from '../lib/i18n';

/** Checks price alerts on every page while the app is open. */
export default function AlertWatcher() {
  const [fired, setFired] = useState<Alert[]>([]);

  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const { triggered } = await api.alerts.check();
        if (!triggered.length) return;
        window.dispatchEvent(new Event(ALERTS_CHANGED));
        if (!cancelled) setFired((prev) => [...prev, ...triggered]);
        if ('Notification' in window && Notification.permission === 'granted') {
          for (const a of triggered) {
            const body = `${a.symbol}: ${formatPrice(a.triggeredPrice, alertCurrency(a))}`;
            // Android Chrome only allows notifications from the service worker.
            const sw = await navigator.serviceWorker?.getRegistration();
            if (sw) await sw.showNotification(`SphereX: ${a.name}`, { body });
            else new Notification(`SphereX: ${a.name}`, { body });
          }
        }
      } catch { /* checked again in a minute */ }
    };
    check();
    const timer = setInterval(check, 60000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  if (!fired.length) return null;
  return (
    <div role="status" className="fixed bottom-4 right-4 left-4 sm:left-auto z-50 space-y-2 sm:w-80">
      {fired.slice(-3).map((a) => (
        <div key={a.id} className="card border-emerald-500/40 shadow-xl flex items-center gap-3">
          <Bell className="w-5 h-5 text-emerald-400 shrink-0" />
          <Link to="/alarmlar" className="flex-1 min-w-0">
            <div className="text-sm text-white truncate">{a.name}</div>
            <div className="text-xs text-gray-400">{a.symbol} · {formatPrice(a.triggeredPrice, alertCurrency(a))}</div>
          </Link>
          <button aria-label={tr('Kapat')} onClick={() => setFired((prev) => prev.filter((x) => x.id !== a.id))} className="text-gray-500 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
