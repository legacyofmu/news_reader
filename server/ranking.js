const { getDomain } = require("./urlUtils");

function recencyScoreHours(ageHours, maxWindowHours = 72) {
  // 0..1
  const t = Math.max(0, Math.min(maxWindowHours, maxWindowHours - ageHours));
  return t / maxWindowHours;
}

function uniqueByUrl(items) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    const urlKey = it.url || "";
    if (!urlKey) continue;
    if (seen.has(urlKey)) continue;
    seen.add(urlKey);
    out.push(it);
  }
  return out;
}

function diversityKey(it) {
  // Used lightly for similarity/punish.
  const tags = Array.isArray(it.tags) ? it.tags : [];
  const primaryTag = tags[0] || "";
  return `${it.source}:${primaryTag}:${getDomain(it.url)}`;
}

function pickWithDiversity({ candidates, size, getBaseScore, maxPerSource, maxPerTag }) {
  const sorted = [...candidates].sort((a, b) => getBaseScore(b) - getBaseScore(a));

  const selected = [];
  const perSource = new Map();
  const perTag = new Map();
  const chosenKeys = new Set();

  const inc = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  const getCount = (map, key) => map.get(key) || 0;

  for (const it of sorted) {
    if (selected.length >= size) break;

    const urlKey = it.url || "";
    const key = `${it.source}:${urlKey}`;
    if (chosenKeys.has(key)) continue;

    const source = it.source || "";
    const tags = Array.isArray(it.tags) ? it.tags : [];
    const primaryTag = tags[0] || "";

    if (maxPerSource && getCount(perSource, source) >= maxPerSource) continue;
    if (maxPerTag && primaryTag) {
      if (getCount(perTag, primaryTag) >= maxPerTag) continue;
    }

    // Very light diversity check: avoid same source+primary tag repeated too often.
    const dkey = diversityKey(it);
    if (chosenKeys.has(dkey)) continue;

    chosenKeys.add(dkey);
    inc(perSource, source);
    if (primaryTag) inc(perTag, primaryTag);
    selected.push(it);
  }

  return selected;
}

function scoreNewsItem(it, { nowTs }) {
  // NewsAPI items have _ageHours and no intrinsic points.
  const ageHours = typeof it._ageHours === "number" ? it._ageHours : 9999;
  const rec = recencyScoreHours(ageHours);
  const tagMatch = Array.isArray(it.tags) ? it.tags.length : 0;
  const base = rec * 100 + tagMatch * 8;
  return base;
}

function scoreHnItem(it, { nowTs }) {
  const ageHours = typeof it._ageHours === "number" ? it._ageHours : 9999;
  const rec = recencyScoreHours(ageHours);
  const points = typeof it.score === "number" ? it.score : 0;
  const descendants = typeof it.descendants === "number" ? it.descendants : 0;
  // Bias towards higher points and engagement; keep recency moderate.
  const base = points + descendants * 0.18 + rec * 100;
  return base;
}

function chooseFinalDigest({ nowTs, newsItems, hnItems, digestSize, newsTarget, hnTarget }) {
  // Dedup across both by URL (already normalized upstream, but keep safety).
  const dedupNews = uniqueByUrl(newsItems);
  const dedupHn = uniqueByUrl(hnItems);

  const newsCandidates = dedupNews;
  const hnCandidates = dedupHn;

  const maxPerSource = 6; // within each list
  const maxPerTag = 3;

  const pickedNews = pickWithDiversity({
    candidates: newsCandidates,
    size: Math.min(newsTarget, digestSize),
    getBaseScore: (it) => scoreNewsItem(it, { nowTs }),
    maxPerSource,
    maxPerTag,
  });

  const remaining = digestSize - pickedNews.length;
  const pickedHn = pickWithDiversity({
    candidates: hnCandidates,
    size: Math.min(hnTarget, remaining),
    getBaseScore: (it) => scoreHnItem(it, { nowTs }),
    maxPerSource,
    maxPerTag,
  });

  let final = [...pickedNews, ...pickedHn];

  // Backfill if one side couldn't reach its quota.
  if (final.length < digestSize) {
    const already = new Set(final.map((x) => x.url));
    const need = digestSize - final.length;
    const allCandidates = [
      ...newsCandidates.filter((x) => !already.has(x.url)),
      ...hnCandidates.filter((x) => !already.has(x.url)),
    ];

    allCandidates.sort((a, b) => {
      const sb = (a.source === "hn" ? scoreHnItem(a, { nowTs }) : scoreNewsItem(a, { nowTs })) -
        (b.source === "hn" ? scoreHnItem(b, { nowTs }) : scoreNewsItem(b, { nowTs }));
      return -sb;
    });

    for (const it of allCandidates) {
      if (final.length >= digestSize) break;
      if (!it.url) continue;
      if (already.has(it.url)) continue;
      final.push(it);
      already.add(it.url);
    }
  }

  // Final ranking: mix by computed score, not by source ordering.
  final = final
    .map((it) => ({
      ...it,
      rankScore:
        it.source === "hn" ? scoreHnItem(it, { nowTs }) : scoreNewsItem(it, { nowTs }),
    }))
    .sort((a, b) => b.rankScore - a.rankScore);

  return final.slice(0, digestSize);
}

module.exports = {
  chooseFinalDigest,
};

