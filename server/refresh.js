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

async function refreshOnce() {
  // Load .env if present (for local dev)
  config();

  const rootDir = path.resolve(__dirname, "..");
  const latest = loadLatestDigest(rootDir);
  const dateKey = formatDateKey(new Date());
  const nowTs = Date.now();

  const NEWSAPI_KEY = requireEnv("NEWSAPI_KEY");
  const DIGEST_SIZE = Number(process.env.DIGEST_SIZE || 20);
  const HN_LOOKUP_LIMIT = Number(process.env.HN_LOOKUP_LIMIT || 40);
  const NEWS_TARGET = Number(process.env.NEWS_TARGET || 12);
  const HN_TARGET = Number(process.env.HN_TARGET || 8);

  // Optional: keep language filter off by default to avoid free-tier constraints.
  const NEWSAPI_LANGUAGE = process.env.NEWSAPI_LANGUAGE || undefined;

  const [rawNews, hnItems] = await Promise.all([
    fetchNewsApi({
      apiKey: NEWSAPI_KEY,
      pageSize: 100,
      language: NEWSAPI_LANGUAGE,
    }).catch((err) => {
      console.error("[refresh] NewsAPI failed:", err.message);
      return [];
    }),
    fetchHnCandidates({
      nowTs,
      lookupLimit: HN_LOOKUP_LIMIT,
      type: "topstories",
    }).catch((err) => {
      console.error("[refresh] HN failed:", err.message);
      return [];
    }),
  ]);

  const newsItems = rawNews
    .map((a) => normalizeNewsApiArticle(a, { nowTs }))
    .filter((it) => Boolean(it.url && it.title))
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
  refreshOnce,
  refreshOrFallback,
};

