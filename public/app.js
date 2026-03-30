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

async function apiDigests(range) {
  const res = await fetch(`/api/digests?range=${encodeURIComponent(range)}`, {
    headers: { Accept: "application/json" },
  });
  return res.json();
}

async function apiDigest(dateKey) {
  const res = await fetch(`/api/digest/${encodeURIComponent(dateKey)}`, {
    headers: { Accept: "application/json" },
  });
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
  const titleSub = document.getElementById("titleSub");
  grid.innerHTML = "";

  const dateStr = digest?.date || "";
  const gen = digest?.generatedAt || "";
  if (titleSub) titleSub.textContent = dateStr ? `(${dateStr})` : "";
  meta.textContent = `집계 기준: ${dateStr} | ${gen ? `마지막 갱신: ${new Date(gen).toLocaleString()}` : ""}${isStale ? " (이전 데이터)" : ""}`;

  const items = Array.isArray(digest?.items) ? digest.items : [];
  for (const it of items) {
    const source = it.source === "hn" ? "hn" : "newsapi";
    const badgeClass = source;
    const time = relTime(it.publishedAt);
    const summary = it.summary ? escapeHtml(it.summary) : "";

    let tags = [];
    if (Array.isArray(it.tags)) tags = it.tags;
    else if (typeof it.tags === "string") tags = it.tags.split(/\s+/).filter(Boolean);
    tags = tags.slice(0, 5);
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

let currentRange = "month";
let currentDateKey = null;

function setArchiveActive(range) {
  const buttons = document.querySelectorAll(".archiveBtn");
  for (const b of buttons) {
    if (b.dataset.range === range) b.classList.add("active");
    else b.classList.remove("active");
  }
}

function setArchiveHint(text) {
  const el = document.getElementById("archiveHint");
  if (el) el.textContent = text || "";
}

async function loadAndRenderDigestByDateKey(dateKey) {
  if (!dateKey) return;
  const grid = document.getElementById("grid");
  if (grid) grid.innerHTML = `<div class="notice">선택한 날짜 다이제스트를 불러오는 중...</div>`;

  const json = await apiDigest(dateKey);
  if (!json.ok) {
    document.getElementById("grid").innerHTML = `<div class="notice error">${escapeHtml(json.message || "데이터를 불러오지 못했습니다.")}</div>`;
    return;
  }
  currentDateKey = dateKey;
  render(json.digest, false);
}

async function loadArchiveDates(range, preferDateKey) {
  currentRange = range;
  setArchiveActive(range);
  setArchiveHint("");

  const select = document.getElementById("dateSelect");
  if (!select) return;

  const json = await apiDigests(range);
  if (!json.ok) {
    setArchiveHint("날짜 목록을 불러오지 못했습니다.");
    select.innerHTML = "";
    return;
  }

  const dateKeys = Array.isArray(json.available) ? json.available : [];
  const hasDigestByDateKey = json.hasDigestByDateKey || {};
  select.innerHTML = "";

  if (dateKeys.length === 0) {
    setArchiveHint("아카이브 데이터가 아직 없습니다. 먼저 `지금 새로고침`을 실행해 주세요.");
    return;
  }

  // Prefer showing "today" digest if it exists in the range.
  let selected = dateKeys[0];
  if (preferDateKey && dateKeys.includes(preferDateKey)) selected = preferDateKey;

  for (const k of dateKeys) {
    const opt = document.createElement("option");
    opt.value = k;
    const has = Boolean(hasDigestByDateKey[k]);
    opt.textContent = has ? `${k} (생성됨)` : k;
    select.appendChild(opt);
  }
  select.value = selected;

  await loadAndRenderDigestByDateKey(selected);
}

async function load() {
  const grid = document.getElementById("grid");
  grid.innerHTML = `<div class="notice">로딩 중...</div>`;

  const json = await apiToday();
  if (!json.ok) {
    grid.innerHTML = `<div class="notice error">${escapeHtml(json.message || "데이터를 불러오지 못했습니다.")}</div>`;
    return;
  }

  currentDateKey = json.dateKey || null;
  render(json.digest, json.isStale);

  // Populate archive dropdown after initial render.
  await loadArchiveDates("month", currentDateKey);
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

    // Update UI with the currently selected date digest (or fallback to today).
    const selected = document.getElementById("dateSelect")?.value;
    const dateKey = selected || currentDateKey;
    if (dateKey) {
      await loadAndRenderDigestByDateKey(dateKey);
    } else {
      const latest = await apiToday();
      if (latest.ok) render(latest.digest, latest.isStale);
    }
  } finally {
    btn.disabled = false;
    btn.textContent = "지금 새로고침";
  }
}

document.getElementById("refreshBtn").addEventListener("click", async () => {
  await refreshNow();
});

// Archive range buttons
for (const btn of document.querySelectorAll(".archiveBtn")) {
  btn.addEventListener("click", async () => {
    const range = btn.dataset.range;
    await loadArchiveDates(range, currentDateKey);
  });
}

// Date selection
const dateSelect = document.getElementById("dateSelect");
dateSelect.addEventListener("change", async () => {
  const dk = dateSelect.value;
  await loadAndRenderDigestByDateKey(dk);
});

load();

