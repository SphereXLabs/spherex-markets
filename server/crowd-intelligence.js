import {
  CROWD_PLATFORMS,
  fearGreedToScore, fearGreedLabel, volumeSurgeScore,
} from './data/crowd-sources.js';

/** Price move amplified by unusual volume (against the 3-month average, when known). */
function crowdScoreOf(quote, changeWeight, volumeWeight) {
  const change = quote?.regularMarketChangePercent ?? 0;
  const surge = volumeSurgeScore(quote?.regularMarketVolume, quote?.averageDailyVolume3Month);
  return Math.round(change * changeWeight + surge * volumeWeight * Math.sign(change));
}

export async function gatherCrowdIntelligence(deps) {
  const { fetchJSON, tryQuotes, cryptoGlobal: loadCryptoGlobal, COINGECKO, BIST_STOCKS, ALL_METALS } = deps;

  const results = await Promise.allSettled([
    fetchJSON('https://api.alternative.me/fng/?limit=14'),
    fetchJSON(`${COINGECKO}/search/trending`),
    fetchJSON(`${COINGECKO}/coins/markets?vs_currency=usd&order=volume_desc&per_page=30&sparkline=false&price_change_percentage=1h,24h,7d`),
    loadCryptoGlobal(),
  ]);

  const fearGreed = results[0].status === 'fulfilled' ? results[0].value : null;
  const trending = results[1].status === 'fulfilled' ? results[1].value : null;
  const cryptoVolume = results[2].status === 'fulfilled' ? results[2].value : [];
  const cryptoGlobal = results[3].status === 'fulfilled' ? results[3].value : null;

  const fgCurrent = fearGreed?.data?.[0];
  const fgValue = fgCurrent ? parseInt(fgCurrent.value, 10) : null;
  const fgHistory = fearGreed?.data || [];
  const fgScore = fgValue == null ? 0 : fearGreedToScore(fgValue);
  const fgTrend = fgHistory.length >= 2
    ? parseInt(fgHistory[0].value) - parseInt(fgHistory[fgHistory.length - 1].value)
    : 0;

  // Trending coins - global trader interest
  const trendingCoins = (trending?.coins || []).map((c, i) => ({
    rank: i + 1,
    id: c.item?.id || c.id,
    name: c.item?.name || c.name,
    symbol: (c.item?.symbol || c.symbol || '').toUpperCase(),
    marketCapRank: c.item?.market_cap_rank,
    score: c.item?.score || (15 - i),
    platform: 'CoinGecko',
  }));

  // Crypto volume leaders - retail flow
  const volumeLeaders = (cryptoVolume || []).slice(0, 15).map((c) => ({
    id: c.id,
    name: c.name,
    symbol: c.symbol?.toUpperCase(),
    price: c.current_price,
    change24h: c.price_change_percentage_24h,
    change7d: c.price_change_percentage_7d_in_currency,
    volume: c.total_volume,
    volumeToMcap: c.market_cap ? (c.total_volume / c.market_cap * 100).toFixed(1) : 0,
    platform: 'CoinGecko',
    signal: c.price_change_percentage_24h > 5 ? 'YÜKSELİŞ' : c.price_change_percentage_24h < -5 ? 'DÜŞÜŞ' : 'NÖTR',
  }));

  const topOf = (dir) => [...(cryptoVolume || [])]
    .filter((c) => Number.isFinite(c.price_change_percentage_24h) && c.price_change_percentage_24h * dir > 0)
    .sort((a, b) => dir * (b.price_change_percentage_24h - a.price_change_percentage_24h))
    .slice(0, 8)
    .map((c) => ({ name: c.name, symbol: c.symbol, change: c.price_change_percentage_24h, platform: 'CoinGecko' }));

  const bistStocks = BIST_STOCKS.slice(0, 25);
  // Assets scored individually by the analysis engine must always be covered.
  for (const symbol of ['THYAO.IS', 'ASELS.IS', 'TUPRS.IS', 'GARAN.IS', 'AKBNK.IS']) {
    if (!bistStocks.some((s) => s.symbol === symbol)) {
      bistStocks.push(BIST_STOCKS.find((s) => s.symbol === symbol));
    }
  }
  const globalSymbols = ['AAPL', 'NVDA', 'TSLA', 'MSFT', 'AMZN', 'META', 'GOOGL', 'AMD', 'COIN', 'MSTR'];
  const [bistQuotes, globalQuotes, metalQuotes, [sp500Q, oilQ]] = await Promise.all([
    tryQuotes(bistStocks.map((s) => s.symbol)),
    tryQuotes(globalSymbols),
    tryQuotes(ALL_METALS.map((m) => m.symbol)),
    tryQuotes(['^GSPC', 'CL=F']),
  ]);

  const bistCrowd = bistStocks.flatMap((s, i) => {
    const q = bistQuotes[i];
    if (!q) return [];
    const crowdScore = crowdScoreOf(q, 2, 0.5);
    return [{
      symbol: s.symbol, name: s.name, sector: s.sector,
      price: q.regularMarketPrice,
      change24h: q.regularMarketChangePercent ?? 0,
      volume: q.regularMarketVolume ?? null,
      crowdScore,
      signal: crowdScore > 10 ? 'GÜÇLÜ YÜKSELİŞ' : crowdScore < -10 ? 'GÜÇLÜ DÜŞÜŞ' : 'NÖTR',
      platform: 'BIST',
    }];
  }).sort((a, b) => b.crowdScore - a.crowdScore);

  const globalStockCrowd = globalSymbols.flatMap((symbol, i) => {
    const q = globalQuotes[i];
    if (!q) return [];
    const crowdScore = crowdScoreOf(q, 2.5, 0.4);
    return [{
      symbol, name: q.shortName || symbol,
      price: q.regularMarketPrice,
      change24h: q.regularMarketChangePercent ?? 0,
      volume: q.regularMarketVolume ?? null,
      crowdScore,
      signal: crowdScore > 10 ? 'GÜÇLÜ YÜKSELİŞ' : crowdScore < -10 ? 'GÜÇLÜ DÜŞÜŞ' : 'NÖTR',
      platform: 'Yahoo Finance',
    }];
  }).sort((a, b) => b.crowdScore - a.crowdScore);

  const metalsCrowd = ALL_METALS.flatMap((m, i) => {
    const q = metalQuotes[i];
    if (!q) return [];
    const change = q.regularMarketChangePercent ?? 0;
    return [{
      id: m.id, name: m.name, symbol: m.symbol,
      price: q.regularMarketPrice,
      change24h: change,
      crowdScore: Math.round(change * 3),
      signal: change > 1 ? 'YÜKSELİŞ' : change < -1 ? 'DÜŞÜŞ' : 'NÖTR',
      platform: 'COMEX/NYMEX',
    }];
  });

  // Per-asset crowd scores for analysis engine
  const assetCrowdScores = {};

  // Map trending to assets
  trendingCoins.forEach((t) => {
    if (t.id === 'bitcoin' || t.symbol === 'BTC') assetCrowdScores.bitcoin = (assetCrowdScores.bitcoin || 0) + 30;
    if (t.id === 'ethereum' || t.symbol === 'ETH') assetCrowdScores.ethereum = (assetCrowdScores.ethereum || 0) + 30;
  });

  volumeLeaders.forEach((v) => {
    if (v.id === 'bitcoin') assetCrowdScores.bitcoin = (assetCrowdScores.bitcoin || 0) + (v.change24h > 0 ? 25 : -15);
    if (v.id === 'ethereum') assetCrowdScores.ethereum = (assetCrowdScores.ethereum || 0) + (v.change24h > 0 ? 20 : -12);
  });

  // Fear & Greed affects crypto and risk assets
  assetCrowdScores.bitcoin = (assetCrowdScores.bitcoin || 0) + fgScore * 0.4;
  assetCrowdScores.ethereum = (assetCrowdScores.ethereum || 0) + fgScore * 0.35;

  // Gold inverse to greed in extreme cases
  assetCrowdScores.gold = fgScore < -30 ? 40 : fgScore > 50 ? -20 : 0;
  metalsCrowd.forEach((m) => {
    if (m.id === 'gold') assetCrowdScores.gold = (assetCrowdScores.gold || 0) + m.crowdScore;
    if (m.id === 'silver') assetCrowdScores.silver = m.crowdScore;
  });

  bistCrowd.forEach((b) => {
    assetCrowdScores[b.symbol.replace('.IS', '').toLowerCase()] = b.crowdScore;
  });

  const bistAvg = bistCrowd.length
    ? bistCrowd.reduce((s, b) => s + b.crowdScore, 0) / bistCrowd.length
    : 0;
  assetCrowdScores.bist100 = Math.round(bistAvg);
  assetCrowdScores['bist-bank'] = Math.round(
    bistCrowd.filter((b) => b.sector === 'banka').reduce((s, b) => s + b.crowdScore, 0) /
    (bistCrowd.filter((b) => b.sector === 'banka').length || 1)
  );

  globalStockCrowd.forEach((g) => {
    const sym = g.symbol.toLowerCase();
    if (sym === 'nvda') assetCrowdScores.nvda = g.crowdScore;
    if (sym === 'aapl') assetCrowdScores.aapl = g.crowdScore;
  });

  assetCrowdScores.sp500 = Math.round((sp500Q?.regularMarketChangePercent ?? 0) * 3);
  assetCrowdScores.oil = Math.round((oilQ?.regularMarketChangePercent ?? 0) * 3);
  assetCrowdScores['usd-try'] = Math.round(fgScore * -0.2);

  // Global crowd consensus index
  const crowdConsensus = Math.round(
    fgScore * 0.25 +
    (cryptoGlobal?.market_cap_change_percentage_24h_usd ?? 0) * 2 +
    bistAvg * 0.2 +
    (globalStockCrowd.reduce((sum, g) => sum + g.crowdScore, 0) / (globalStockCrowd.length || 1)) * 0.2
  );

  // Platform-level signals
  const platformSignals = CROWD_PLATFORMS.map((p) => {
    let signal = 'NÖTR', score = 0, activity = 'Normal';
    switch (p.id) {
      case 'coingecko':
        score = Math.round((trendingCoins.length * 5) + (volumeLeaders.filter((v) => v.change24h > 0).length * 8));
        signal = score > 40 ? 'YOĞUN AKTİVİTE' : score < 15 ? 'DÜŞÜK AKTİVİTE' : 'NORMAL';
        activity = `${trendingCoins.length} trend, ${volumeLeaders.length} hacim lideri`;
        break;
      case 'feargreed':
        score = fgScore;
        signal = fgValue == null ? 'VERİ YOK' : fearGreedLabel(fgValue);
        activity = `Endeks: ${fgCurrent?.value || '—'}/100 (${fgTrend >= 0 ? '↑' : '↓'}${Math.abs(fgTrend)})`;
        break;
      case 'yahoo':
        score = Math.round(globalStockCrowd.reduce((s, g) => s + g.crowdScore, 0) / (globalStockCrowd.length || 1));
        signal = score > 20 ? 'YÜKSELİŞ AĞIRLIKLI' : score < -20 ? 'DÜŞÜŞ AĞIRLIKLI' : 'DENGELİ';
        activity = `${globalStockCrowd.filter((g) => g.crowdScore > 0).length}/${globalStockCrowd.length} pozitif`;
        break;
      case 'momentum':
        score = Math.round([...globalStockCrowd, ...bistCrowd].filter((x) => Math.abs(x.change24h) > 2).length * 10);
        signal = score > 50 ? 'YÜKSEK MOMENTUM' : 'SINIRLI';
        activity = `${[...globalStockCrowd, ...bistCrowd].filter((x) => Math.abs(x.change24h) > 2).length} güçlü hareket`;
        break;
      case 'bist':
        score = Math.round(bistAvg);
        signal = score > 5 ? 'YÜKSELİŞ' : score < -5 ? 'DÜŞÜŞ' : 'KARARSIZ';
        activity = `${bistCrowd.filter((b) => b.crowdScore > 0).length} yükselen / ${bistCrowd.length} hisse`;
        break;
      case 'metals':
        score = Math.round(metalsCrowd.reduce((s, m) => s + m.crowdScore, 0) / (metalsCrowd.length || 1));
        signal = score > 10 ? 'GÜVENLİ LİMAN' : score < -10 ? 'RİSK İŞLEMİ' : 'NÖTR';
        activity = `${metalsCrowd.filter((m) => m.change24h > 0).length} yükselen / ${metalsCrowd.length} metal`;
        break;
    }
    return { ...p, score, signal, activity };
  });

  // Retail vs institutional divergence
  const divergences = [];
  if (fgScore > 30 && cryptoGlobal?.market_cap_change_percentage_24h_usd < -2) {
    divergences.push({
      type: 'UYARI',
      title: 'Kripto: Açgözlülük vs Düşen Piyasa',
      desc: 'Yatırımcılar iyimser ama piyasa değeri düşüyor — düzeltme riski',
      severity: 'high',
    });
  }
  if (fgScore < -30) {
    divergences.push({
      type: 'BİLGİ',
      title: 'Kripto: Aşırı Korku',
      desc: 'Aşırı korku dönemlerini alım fırsatı sayan yatırımcılar var; garanti değildir',
      severity: 'medium',
    });
  }
  if (bistAvg > 20 && fgScore < 0) {
    divergences.push({
      type: 'DİKKAT',
      title: 'BIST vs Global Korku',
      desc: 'BIST yükselirken küresel korku endeksi yüksek — ayrışma var',
      severity: 'medium',
    });
  }

  return {
    crowdConsensus: Math.max(-100, Math.min(100, crowdConsensus)),
    crowdLabel: crowdConsensus > 30 ? 'OLUMLU' : crowdConsensus < -30 ? 'OLUMSUZ' : 'DENGELİ',
    fearGreed: {
      value: fgValue,
      label: fgValue == null ? 'Veri yok' : fearGreedLabel(fgValue),
      score: fgScore,
      trend: fgTrend,
      history: fgHistory.slice(0, 7).map((h) => ({
        date: new Date(parseInt(h.timestamp) * 1000).toISOString().split('T')[0],
        value: parseInt(h.value),
      })),
    },
    trendingCoins,
    volumeLeaders,
    topGainers: topOf(1),
    topLosers: topOf(-1),
    bistCrowd: bistCrowd.slice(0, 12),
    globalStockCrowd,
    metalsCrowd,
    platformSignals,
    assetCrowdScores,
    divergences,
    cryptoGlobal: {
      marketCapChange24h: cryptoGlobal?.market_cap_change_percentage_24h_usd ?? 0,
      btcDominance: cryptoGlobal?.market_cap_percentage?.btc ?? 0,
      totalVolume: cryptoGlobal?.total_volume?.usd ?? 0,
    },
    stats: {
      platformsScanned: CROWD_PLATFORMS.length,
      cryptoAssetsTracked: volumeLeaders.length,
      bistStocksTracked: bistCrowd.length,
      globalStocksTracked: globalStockCrowd.length,
      metalsTracked: metalsCrowd.length,
      trendingCount: trendingCoins.length,
    },
  };
}

export function getAssetCrowdScore(assetId, crowdData) {
  const scores = crowdData?.assetCrowdScores || {};
  return Math.max(-100, Math.min(100, Math.round(scores[assetId] || 0)));
}
