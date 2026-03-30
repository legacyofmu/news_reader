async function hnFetchJson(url) {
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`HN request failed: ${res.status} ${text.slice(0, 200)}`);
  }
  return res.json();
}

async function fetchTopOrNewIds(type, limit) {
  // type: "topstories" | "newstories"
  const url = `https://hacker-news.firebaseio.com/v0/${type}.json`;
  const ids = await hnFetchJson(url);
  if (!Array.isArray(ids)) return [];
  return ids.slice(0, limit);
}

async function fetchItem(id) {
  const url = `https://hacker-news.firebaseio.com/v0/item/${id}.json`;
  return hnFetchJson(url);
}

function normalizeHnItem(item, { nowTs }) {
  const publishedAt = item.time ? new Date(item.time * 1000).toISOString() : null;
  const publishedTs = item.time ? item.time * 1000 : null;
  const ageHours = publishedTs ? (nowTs - publishedTs) / (1000 * 60 * 60) : 9999;

  return {
    source: "hn",
    hnId: item.id,
    title: item.title || "",
    url: item.url || "",
    publishedAt,
    _publishedTs: publishedTs,
    summary: "",
    author: item.by || "",
    imageUrl: "",
    tags: [],
    score: typeof item.score === "number" ? item.score : 0,
    descendants: typeof item.descendants === "number" ? item.descendants : 0,
    _ageHours: ageHours,
  };
}

async function fetchHnCandidates({ nowTs, lookupLimit = 40, type = "topstories", fromTs, toTs }) {
  const ids = await fetchTopOrNewIds(type, lookupLimit);

  // Fetch item details. Keep it simple: sequential to reduce burst / get fewer failures.
  const items = [];
  for (const id of ids) {
    const item = await fetchItem(id).catch(() => null);
    if (!item) continue;
    if (item.type !== "story") continue;
    const normalized = normalizeHnItem(item, { nowTs });
    // Many HN items are "ask" posts or without url; skip those for this digest.
    if (!normalized.url) continue;

    if (typeof fromTs === "number" && typeof toTs === "number") {
      const pt = normalized._publishedTs;
      if (typeof pt !== "number" || pt < fromTs || pt > toTs) continue;
    }
    items.push(normalized);
  }
  return items;
}

module.exports = {
  fetchHnCandidates,
};

