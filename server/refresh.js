require("dotenv/config");

const path = require("path");
const { config } = require("dotenv");

const { formatDateKey, loadLatestDigest, saveDigest } = require("./digestStore");
const { fetchNewsApi, normalizeNewsApiArticle } = require("./newsapiClient");
const { fetchHnCandidates } = require("./hnClient");
const { withTags } = require("./tagging");
const { stripTrackingParams, getDomain } = require("./urlUtils");
const { chooseFinalDigest } = require("./ranking");

function requireEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var: ${name}`);
  return v;
}

function nowIso() {
  return new Date().toISOString();
}

function dateKeyToRangeTs(dateKey, { endInclusive = true } = {}) {
  // JS Date uses local timezone; for a local-only setup this keeps behavior predictable.
  const start = new Date(`${dateKey}T00:00:00`);
  const end = new Date(`${dateKey}T00:00:00`);
  end.setDate(end.getDate() + 1);
  const startTs = start.getTime();
  const endTs = endInclusive ? end.getTime() - 1 : end.getTime();
  return { startTs, endTs };
}

async function refreshForDateKey(dateKey) {
  // Load .env if present (for local dev)
  config();

  const rootDir = path.resolve(__dirname, "..");
  const latest = loadLatestDigest(rootDir);

  const { startTs, endTs } = dateKeyToRangeTs(dateKey);
  const nowTs = endTs; // scores recency relative to the selected day end
  const todayKey = formatDateKey(new Date());
  const isBackfill = dateKey !== todayKey;

  const NEWSAPI_KEY = requireEnv("NEWSAPI_KEY");
  const DIGEST_SIZE = Number(process.env.DIGEST_SIZE || 20);
  const HN_LOOKUP_LIMIT = Number(process.env.HN_LOOKUP_LIMIT || 40);
  const HN_LOOKUP_LIMIT_BACKFILL = Number(
    process.env.HN_LOOKUP_LIMIT_BACKFILL || HN_LOOKUP_LIMIT
  );
  const NEWS_TARGET = Number(process.env.NEWS_TARGET || 12);
  const HN_TARGET = Number(process.env.HN_TARGET || 8);

  // Optional: keep language filter off by default to avoid free-tier constraints.
  const NEWSAPI_LANGUAGE = process.env.NEWSAPI_LANGUAGE || undefined;

  const fromIso = new Date(startTs).toISOString();
  const toIso = new Date(endTs).toISOString();

  const [rawNews, hnItems] = await Promise.all([
    fetchNewsApi({
      apiKey: NEWSAPI_KEY,
      pageSize: 100,
      language: NEWSAPI_LANGUAGE,
      from: fromIso,
      to: toIso,
      maxPages: isBackfill ? 2 : 1,
    }).catch((err) => {
      console.error(`[refresh:${dateKey}] NewsAPI failed:`, err.message);
      return [];
    }),
    fetchHnCandidates({
      nowTs,
      lookupLimit: isBackfill ? HN_LOOKUP_LIMIT_BACKFILL : HN_LOOKUP_LIMIT,
      type: "topstories",
      fromTs: startTs,
      toTs: endTs,
    }).catch((err) => {
      console.error(`[refresh:${dateKey}] HN failed:`, err.message);
      return [];
    }),
  ]);

  const newsItems = rawNews
    .map((a) => normalizeNewsApiArticle(a, { nowTs }))
    .filter((it) => Boolean(it.url && it.title))
    .filter(
      (it) => typeof it._publishedTs === "number" && it._publishedTs >= startTs && it._publishedTs <= endTs
    )
    .map((it) => ({
      ...it,
      url: stripTrackingParams(it.url),
    }));

  const hnNormalized = hnItems
    .map((it) => ({
      ...it,
      url: stripTrackingParams(it.url),
      tags: it.tags || [],
    }))
    .filter((it) => Boolean(it.url && it.title));

  // Tag extraction for both sources.
  const newsTagged = withTags(newsItems, (it) => `${it.title}\n${it.summary}`);
  const hnTagged = withTags(hnNormalized, (it) => `${it.title}\n${it.author}`);

  const final = chooseFinalDigest({
    nowTs,
    newsItems: newsTagged,
    hnItems: hnTagged,
    digestSize: DIGEST_SIZE,
    newsTarget: NEWS_TARGET,
    hnTarget: HN_TARGET,
  });

  // Guarantee fixed digest size:
  // If candidates were insufficient, backfill from latest digest items (dedup by URL).
  let fixedFinal = final;
  if (fixedFinal.length < DIGEST_SIZE && latest && Array.isArray(latest.items)) {
    const already = new Set(fixedFinal.map((x) => x.url));
    for (const prev of latest.items) {
      if (fixedFinal.length >= DIGEST_SIZE) break;
      if (!prev || !prev.url) continue;
      if (already.has(prev.url)) continue;
      fixedFinal.push(prev);
      already.add(prev.url);
    }
  }

  const digest = {
    date: dateKey,
    generatedAt: nowIso(),
    digestSize: fixedFinal.length,
    items: fixedFinal.map((it) => ({
      id:
        it.source === "hn"
          ? `hn-${it.hnId}-${String(it.url).length}`
          : `newsapi-${String(it.url).length}`,
      source: it.source,
      title: it.title,
      url: it.url,
      publishedAt: it.publishedAt,
      summary: it.summary || "",
      author: it.author || "",
      tags: Array.isArray(it.tags) ? it.tags : [],
      imageUrl: it.imageUrl || "",
      rankScore: it.rankScore,
      domain: getDomain(it.url),
    })),
  };

  saveDigest(rootDir, dateKey, digest);
  return digest;
}

async function refreshOnce() {
  return refreshForDateKey(formatDateKey(new Date()));
}

async function refreshOrFallback() {
  const rootDir = path.resolve(__dirname, "..");
  const dateKey = formatDateKey(new Date());
  const latest = loadLatestDigest(rootDir);

  try {
    return await refreshOnce();
  } catch (err) {
    console.error("[refresh] refresh failed, fallback to latest:", err.message);
    if (latest) return latest;
    // Last-resort: throw so API returns meaningful error
    throw err;
  }
}

module.exports = {
  refreshForDateKey,
  refreshOnce,
  refreshOrFallback,
};

