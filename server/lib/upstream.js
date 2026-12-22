/** Every outbound call goes through here: timeouts, user agent, test seam. */
import YahooFinance from 'yahoo-finance2';

const USER_AGENT = process.env.USER_AGENT || 'SphereXMarkets/2.0';
export const COINGECKO = 'https://api.coingecko.com/api/v3';

const yahoo = new YahooFinance();
try { yahoo.suppressNotices(['yahooSurvey']); } catch { /* not supported by this version */ }

/** Tests replace these two functions. */
export const upstream = {
  fetch: (url, init) => globalThis.fetch(url, init),
  yahooQuotes: (symbols) => yahoo.quote(symbols, {}, { validateResult: false }),
};

export function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`zaman aşımı (${ms} ms)`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function request(url, { timeoutMs = 8000, headers = {}, ...init } = {}) {
  const res = await upstream.fetch(url, {
    ...init,
    headers: { 'User-Agent': USER_AGENT, ...headers },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`${new URL(url).host} HTTP ${res.status}`);
  return res;
}

export async function fetchJSON(url, options = {}) {
  const headers = { Accept: 'application/json', ...options.headers };
  if (process.env.COINGECKO_API_KEY && new URL(url).host === 'api.coingecko.com') {
    headers['x-cg-demo-api-key'] = process.env.COINGECKO_API_KEY;
  }
  return (await request(url, { ...options, headers })).json();
}

export async function fetchText(url, options) {
  return (await request(url, options)).text();
}
