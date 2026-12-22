import { createHash } from 'node:crypto';
import Parser from 'rss-parser';
import { fetchText } from './upstream.js';

const parser = new Parser();

/** Feeds are untrusted: only http(s) links may reach the page. */
export function safeUrl(raw) {
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch { return null; }
}

export const stripHtml = (s) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

function toItem(item, feed) {
  const url = safeUrl(item.link);
  const title = stripHtml(item.title);
  if (!url || !title) return null;
  const date = new Date(item.isoDate || item.pubDate || NaN);
  return {
    id: createHash('sha1').update(url).digest('hex').slice(0, 16),
    title,
    description: stripHtml(item.contentSnippet || item.summary || item.content).slice(0, 300),
    url,
    source: feed.source,
    category: feed.category || 'genel',
    region: feed.region,
    date: Number.isNaN(date.getTime()) ? null : date.toISOString(),
    image: safeUrl(item.enclosure?.url),
  };
}

/** Fetches all feeds in parallel; a dead feed only loses its own items. */
export async function fetchNews(feeds, perFeed = 12) {
  const results = await Promise.allSettled(feeds.map(async (feed) => {
    const parsed = await parser.parseString(await fetchText(feed.url, { timeoutMs: 7000 }));
    return parsed.items.slice(0, perFeed).map((i) => toItem(i, feed)).filter(Boolean);
  }));
  const byId = new Map();
  for (const r of results) if (r.status === 'fulfilled') r.value.forEach((n) => byId.set(n.id, n));
  return [...byId.values()].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

/** Turkish-aware lower-casing: `İş` and `iş` must match. */
export const fold = (s) => String(s || '')
  .toLocaleLowerCase('tr')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/ı/g, 'i');
