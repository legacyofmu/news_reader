function relTime(isoOrNull) {
  if (!isoOrNull) return "";
  const d = new Date(isoOrNull);
  const diffMs = Date.now() - d.getTime();
  const diffH = Math.floor(diffMs / (1000 * 60 * 60));
  if (diffH < 1) {
    const diffM = Math.floor(diffMs / (1000 * 60));
    return `${Math.max(1, diffM)}분 전`;
  }
  if (diffH < 24) return `${diffH}시간 전`;
  const diffD = Math.floor(diffH / 24);
  return `${diffD}일 전`;
}

function escapeHtml(s) {
  return String(s || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function apiToday() {
  const res = await fetch("/api/today", { headers: { Accept: "application/json" } });
  return res.json();
}

async function apiRefresh(token) {
  const res = await fetch("/api/refresh", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ token: token || "" }),
  });
  return res.json();
}

function render(digest, isStale) {
  const grid = document.getElementById("grid");
  const meta = document.getElementById("meta");
  grid.innerHTML = "";

  const dateStr = digest?.date || "";
  const gen = digest?.generatedAt || "";
  meta.textContent = `집계 기준: ${dateStr} | ${gen ? `마지막 갱신: ${new Date(gen).toLocaleString()}` : ""}${isStale ? " (이전 데이터)" : ""}`;

  const items = Array.isArray(digest?.items) ? digest.items : [];
  for (const it of items) {
    const source = it.source === "hn" ? "hn" : "newsapi";
    const badgeClass = source;
    const time = relTime(it.publishedAt);
    const summary = it.summary ? escapeHtml(it.summary) : "";

    const tags = Array.isArray(it.tags) ? it.tags.slice(0, 5) : [];
    const tagsHtml =
      tags.length > 0
        ? `<div class="tags">${tags.map((t) => `<span class="tag">${escapeHtml(t)}</span>`).join("")}</div>`
        : "";

    grid.insertAdjacentHTML(
      "beforeend",
      `
      <article class="card">
        <h2 class="cardTitle">
          <a href="${escapeHtml(it.url)}" target="_blank" rel="noreferrer noopener">${escapeHtml(it.title)}</a>
        </h2>
        <div class="cardMeta">
          <span class="badge ${badgeClass}">${source === "hn" ? "Hacker News" : "NewsAPI"}</span>
          <span class="badge">${escapeHtml(it.domain || "")}</span>
          <span class="badge">${time || ""}</span>
        </div>
        ${summary ? `<div class="summary">${summary}</div>` : `<div class="summary">요약 정보가 없습니다.</div>`}
        ${tagsHtml}
      </article>
    `.trim()
    );
  }
}

async function load() {
  const grid = document.getElementById("grid");
  grid.innerHTML = `<div class="notice">로딩 중...</div>`;

  const json = await apiToday();
  if (!json.ok) {
    grid.innerHTML = `<div class="notice error">${escapeHtml(json.message || "데이터를 불러오지 못했습니다.")}</div>`;
    return;
  }

  render(json.digest, json.isStale);
}

async function refreshNow() {
  const btn = document.getElementById("refreshBtn");
  const token = document.getElementById("token").value;

  btn.disabled = true;
  btn.textContent = "갱신 중...";

  try {
    const json = await apiRefresh(token);
    if (!json.ok) {
      document.getElementById("grid").innerHTML = `<div class="notice error">${escapeHtml(json.message || "갱신 실패")}</div>`;
      return;
    }
    // Update UI with latest.
    const latest = await apiToday();
    if (latest.ok) render(latest.digest, latest.isStale);
  } finally {
    btn.disabled = false;
    btn.textContent = "지금 새로고침";
  }
}

document.getElementById("refreshBtn").addEventListener("click", async () => {
  await refreshNow();
});

load();

