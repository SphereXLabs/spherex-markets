import { lazy, Suspense } from 'react';
import { Link, Route, Routes, useLocation } from 'react-router-dom';
import ErrorBoundary from './components/ErrorBoundary';
import Layout from './components/Layout';
import { Loading } from './components/UI';
import { tr } from './lib/i18n';

const Account = lazy(() => import('./pages/Account'));
const Alerts = lazy(() => import('./pages/Alerts'));
const Analysis = lazy(() => import('./pages/Analysis'));
const Banks = lazy(() => import('./pages/Banks'));
const Bist = lazy(() => import('./pages/Bist'));
const Calendar = lazy(() => import('./pages/Calendar'));
const Compare = lazy(() => import('./pages/Compare'));
const Crypto = lazy(() => import('./pages/Crypto'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Detail = lazy(() => import('./pages/Detail'));
const Economic = lazy(() => import('./pages/Economic'));
const Forex = lazy(() => import('./pages/Forex'));
const Heatmap = lazy(() => import('./pages/Heatmap'));
const Metals = lazy(() => import('./pages/Metals'));
const News = lazy(() => import('./pages/News'));
const Portfolio = lazy(() => import('./pages/Portfolio'));
const Stocks = lazy(() => import('./pages/Stocks'));
const Tefas = lazy(() => import('./pages/Tefas'));
const Tools = lazy(() => import('./pages/Tools'));
const Watchlist = lazy(() => import('./pages/Watchlist'));

function NotFound() {
  return (
    <div className="card text-center py-12">
      <p className="text-gray-400 text-sm mb-3">{tr('Sayfa bulunamadı.')}</p>
      <Link to="/" className="text-sm text-spherex-400 underline">{tr('Ana sayfaya dön')}</Link>
    </div>
  );
}

export default function App() {
  const { pathname } = useLocation();
  return (
    <Layout>
      {/* The key resets the boundary, and page state, on navigation. */}
      <ErrorBoundary key={pathname}>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/borsa" element={<Stocks />} />
            <Route path="/bist" element={<Bist />} />
            <Route path="/bankalar" element={<Banks />} />
            <Route path="/kripto" element={<Crypto />} />
            <Route path="/doviz" element={<Forex />} />
            <Route path="/metaller" element={<Metals />} />
            <Route path="/ekonomi" element={<Economic />} />
            <Route path="/portfoy" element={<Portfolio />} />
            <Route path="/haberler" element={<News />} />
            <Route path="/analiz" element={<Analysis />} />
            <Route path="/alarmlar" element={<Alerts />} />
            <Route path="/izleme" element={<Watchlist />} />
            <Route path="/karsilastir" element={<Compare />} />
            <Route path="/heatmap" element={<Heatmap />} />
            <Route path="/takvim" element={<Calendar />} />
            <Route path="/tefas" element={<Tefas />} />
            <Route path="/araclar" element={<Tools />} />
            <Route path="/hesap" element={<Account />} />
            <Route path="/detay/:type/:id" element={<Detail />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </ErrorBoundary>
    </Layout>
  );
}
