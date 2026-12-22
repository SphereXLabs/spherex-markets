import { FormEvent, useState } from 'react';
import { User } from 'lucide-react';
import { api } from '../api';
import { usePolling } from '../hooks';
import { ErrorBox, Loading } from '../components/UI';
import { tr } from '../lib/i18n';

export default function Account() {
  const { data, loading, error, refresh } = usePolling(() => api.auth.me(), 600000);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (loading && !data) return <Loading />;
  if (error && !data) return <ErrorBox message={error} onRetry={refresh} />;

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setProblem(null);
    try {
      await action();
      setPassword('');
      await refresh();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : tr('İşlem başarısız'));
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(() => api.auth[mode](username, password));
  };

  const passwordField = (autoComplete: string) => (
    <input type="password" required minLength={10} maxLength={200} placeholder={tr('Parola (en az 10 karakter)')} autoComplete={autoComplete}
      value={password} onChange={(e) => setPassword(e.target.value)} className="field w-full" />
  );

  return (
    <div className="max-w-md space-y-4 animate-slide-up">
      <h2 className="text-xl font-bold text-white flex items-center gap-2"><User className="w-6 h-6 text-spherex-400" />{' '}{tr('Hesap')}</h2>
      {data?.username ? (
        <>
          <div className="card space-y-3">
            <p className="text-sm text-gray-300">{tr('Giriş yapıldı:')}{' '}<strong className="text-white">{data.username}</strong></p>
            <p className="text-xs text-gray-500">{tr('Portföyünüz, alarmlarınız ve izleme listeniz bu hesapta saklanıyor.')}</p>
            <button disabled={busy} onClick={() => run(api.auth.logout)} className="btn">{tr('Çıkış yap')}</button>
          </div>
          <form className="card border-red-500/30 space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => api.auth.remove(password)); }}>
            <h3 className="text-sm font-semibold text-red-400">{tr('Hesabı sil')}</h3>
            <p className="text-xs text-gray-500">{tr('Hesap ve tüm kayıtları kalıcı olarak silinir. Onaylamak için parolanızı girin.')}</p>
            {passwordField('current-password')}
            <button disabled={busy} className="px-4 py-2 text-sm rounded-lg border border-red-500/40 text-red-400 hover:bg-red-500/10">{tr('Hesabı kalıcı olarak sil')}</button>
          </form>
        </>
      ) : (
        <form onSubmit={submit} className="card space-y-3">
          <p className="text-xs text-gray-500">
            {tr('Hesap isteğe bağlıdır. Hesapsız kullanımda verileriniz yalnızca bu tarayıcıya bağlıdır; hesapla başka cihazlardan da erişirsiniz. Giriş yapınca bu tarayıcıdaki kayıtlar hesabınıza eklenir.')}
          </p>
          <div className="flex gap-2">
            {(['login', 'register'] as const).map((m) => (
              <button key={m} type="button" aria-pressed={mode === m} onClick={() => { setMode(m); setProblem(null); }}
                className={`px-3 py-1.5 rounded-md text-sm ${mode === m ? 'bg-spherex-700 text-white' : 'text-gray-400'}`}>
                {m === 'login' ? tr('Giriş yap') : tr('Hesap oluştur')}
              </button>
            ))}
          </div>
          <input required minLength={3} maxLength={32} placeholder={tr('Kullanıcı adı')} autoComplete="username" value={username}
            onChange={(e) => setUsername(e.target.value)} className="field w-full" />
          {passwordField(mode === 'login' ? 'current-password' : 'new-password')}
          {mode === 'register' && <p className="text-xs text-amber-400">{tr('Parola sıfırlama yoktur; parolanızı güvenli bir yerde saklayın.')}</p>}
          <button disabled={busy} className="btn">{mode === 'login' ? tr('Giriş yap') : tr('Hesap oluştur')}</button>
        </form>
      )}
      {problem && <p role="alert" className="text-sm text-red-400">{problem}</p>}
    </div>
  );
}
