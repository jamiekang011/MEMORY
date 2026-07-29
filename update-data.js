#!/usr/bin/env node
/**
 * 매일 1회 실행되어 data/market.json 을 갱신한다.
 * 의존성 없음 (Node 20+ 내장 fetch 사용).
 *
 * 실패한 종목은 이전 값을 그대로 유지한다 — 일시적 장애로 데이터가 비지 않게.
 */

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'data/market.json');

const TICKERS = [
  { s: 'mu.us',   code: 'MU',    nm: '마이크론' },
  { s: 'sndk.us', code: 'SNDK',  nm: '샌디스크' },
  { s: 'wdc.us',  code: 'WDC',   nm: '웨스턴디지털' },
  { s: 'stx.us',  code: 'STX',   nm: '시게이트' },
  { s: 'smh.us',  code: 'SMH',   nm: '반도체 ETF' },
  { s: '^sox',    code: 'SOX',   nm: '필라델피아 반도체지수' },
  { s: '^kospi',  code: 'KOSPI', nm: '코스피' },
];

const QUERIES = [
  '메모리 반도체 마이크론',
  'SK하이닉스 HBM 주가',
  'AI 반도체 매도 헤지펀드',
];

const UA = { headers: { 'User-Agent': 'Mozilla/5.0 (memory-report daily updater)' } };

async function text(url) {
  const r = await fetch(url, UA);
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r.text();
}

function ymd(d) {
  return d.toISOString().slice(0, 10).replace(/-/g, '');
}

/* ---------- 시세 ---------- */
async function quote(t) {
  const from = new Date();
  from.setFullYear(from.getFullYear() - 1);
  const csv = await text(
    `https://stooq.com/q/d/l/?s=${t.s}&d1=${ymd(from)}&d2=${ymd(new Date())}&i=d`
  );

  const rows = csv
    .trim()
    .split('\n')
    .filter((r) => /^\d{4}-/.test(r))
    .map((r) => {
      const c = r.split(',');
      return { date: c[0], high: +c[2], close: +c[4] };
    })
    .filter((r) => isFinite(r.close));

  if (rows.length < 2) throw new Error(`no rows: ${t.s}`);

  const last = rows[rows.length - 1];
  const prev = rows[rows.length - 2];
  const high52 = Math.max(...rows.map((r) => r.high || r.close));

  const yearStart = String(new Date().getFullYear()) + '-01';
  const firstOfYear = rows.find((r) => r.date >= yearStart) || rows[0];

  return {
    code: t.code,
    nm: t.nm,
    date: last.date,
    price: +last.close.toFixed(2),
    chgPct: +(((last.close - prev.close) / prev.close) * 100).toFixed(2),
    high52: +high52.toFixed(2),
    ddPct: +(((last.close - high52) / high52) * 100).toFixed(1),
    ytdPct: +(((last.close - firstOfYear.close) / firstOfYear.close) * 100).toFixed(1),
  };
}

/* ---------- 뉴스 ---------- */
function tag(block, name) {
  const m = block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
  if (!m) return '';
  return m[1]
    .replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

async function news() {
  const seen = new Set();
  const out = [];

  for (const q of QUERIES) {
    let xml;
    try {
      xml = await text(
        `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=ko&gl=KR&ceid=KR%3Ako`
      );
    } catch (e) {
      console.warn(`news fail: ${q} — ${e.message}`);
      continue;
    }

    for (const block of xml.split('<item>').slice(1)) {
      const title = tag(block, 'title').replace(/ - [^-]+$/, '');
      const link = tag(block, 'link');
      const pub = tag(block, 'pubDate');
      const source = tag(block, 'source');
      const key = title.slice(0, 30);
      if (!title || seen.has(key)) continue;
      seen.add(key);
      out.push({ title, link, pub: new Date(pub).toISOString(), source });
    }
  }

  out.sort((a, b) => new Date(b.pub) - new Date(a.pub));
  return out.slice(0, 15);
}

/* ---------- main ---------- */
let prev = { quotes: [], news: [] };
try {
  prev = JSON.parse(readFileSync(OUT, 'utf-8'));
} catch {
  /* 최초 실행 */
}

const quotes = [];
for (const t of TICKERS) {
  try {
    quotes.push(await quote(t));
    console.log(`ok   ${t.code}`);
  } catch (e) {
    const old = (prev.quotes || []).find((q) => q.code === t.code);
    if (old) {
      quotes.push({ ...old, stale: true });
      console.warn(`keep ${t.code} (이전 값 유지) — ${e.message}`);
    } else {
      console.warn(`skip ${t.code} — ${e.message}`);
    }
  }
}

let items = [];
try {
  items = await news();
} catch (e) {
  items = prev.news || [];
  console.warn(`news fallback — ${e.message}`);
}

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(
  OUT,
  JSON.stringify(
    {
      updated: new Date().toISOString(),
      quotes,
      news: items.length ? items : prev.news || [],
    },
    null,
    2
  ) + '\n'
);

console.log(`\nwrote ${OUT} — 시세 ${quotes.length}건, 뉴스 ${items.length}건`);
