const { URL } = require("url");

function buildNewsApiQuery() {
  // Program dev + AI + programming languages (Python/Go/Rust)
  // NewsAPI "q" supports simple boolean-ish keywords.
  return {
    q:
      '(AI OR "artificial intelligence" OR "machine learning" OR LLM OR Python OR Go OR Rust OR "programming language" OR "software development")',
    sortBy: "publishedAt",
  };
}

async function fetchNewsApi({
  apiKey,
  pageSize = 100,
  language = undefined,
  from,
  to,
  maxPages = 1,
}) {
  const query = buildNewsApiQuery();

  const endpoint = new URL("https://newsapi.org/v2/everything");
  endpoint.searchParams.set("apiKey", apiKey);
  endpoint.searchParams.set("q", query.q);
  endpoint.searchParams.set("sortBy", query.sortBy);
  endpoint.searchParams.set("pageSize", String(pageSize));

  // Optional: keep it undefined to avoid over-filtering when free tier is limited.
  if (language) endpoint.searchParams.set("language", language);

  if (from) endpoint.searchParams.set("from", from);
  if (to) endpoint.searchParams.set("to", to);

  const all = [];
  for (let page = 1; page <= maxPages; page++) {
    endpoint.searchParams.set("page", String(page));

    const res = await fetch(endpoint.toString(), {
      headers: {
        Accept: "application/json",
      },
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const err = new Error(`NewsAPI request failed: ${res.status} ${text.slice(0, 200)}`);
      err.status = res.status;
      throw err;
    }

    const json = await res.json();
    if (json.status !== "ok") {
      throw new Error(`NewsAPI response not ok: ${JSON.stringify(json).slice(0, 300)}`);
    }

    const articles = Array.isArray(json.articles) ? json.articles : [];
    all.push(...articles);

    // If we got less than pageSize, likely no more results.
    if (articles.length < pageSize) break;
  }

  return all;
}

function normalizeNewsApiArticle(a, { nowTs }) {
  const publishedAt = a.publishedAt ? new Date(a.publishedAt) : null;
  const publishedTs = publishedAt ? publishedAt.getTime() : null;
  const ageHours = publishedTs ? (nowTs - publishedTs) / (1000 * 60 * 60) : 9999;

  return {
    source: "newsapi",
    title: a.title || "",
    url: a.url || "",
    publishedAt: a.publishedAt || null,
    _publishedTs: publishedTs,
    summary: a.description || "",
    author: a.author || "",
    imageUrl: a.urlToImage || "",
    tags: [],
    _ageHours: ageHours,
  };
}

module.exports = {
  fetchNewsApi,
  normalizeNewsApiArticle,
};

