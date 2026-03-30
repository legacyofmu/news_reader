require("dotenv/config");

const path = require("path");
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cron = require("node-cron");

const {
  formatDateKey,
  loadLatestDigest,
  loadDigestByDateKey,
} = require("./digestStore");
const { refreshOrFallback, refreshOnce } = require("./refresh");

const app = express();
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: "1mb" }));

const rootDir = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(rootDir, "public");

app.use(express.static(PUBLIC_DIR));

let refreshing = false;
async function runRefresh({ force = false } = {}) {
  if (refreshing) return { ok: false, skipped: true };
  refreshing = true;
  try {
    if (force) {
      const digest = await refreshOnce();
      return { ok: true, digest };
    }

    // Prefer refreshOrFallback behavior (will create digest if possible).
    const digest = await refreshOrFallback();
    return { ok: true, digest };
  } catch (err) {
    return { ok: false, message: err.message || "refresh failed" };
  } finally {
    refreshing = false;
  }
}

app.get("/api/today", async (req, res) => {
  try {
    const dateKey = formatDateKey(new Date());
    const digestToday = loadDigestByDateKey(rootDir, dateKey);
    const latest = loadLatestDigest(rootDir);

    const digest = digestToday || latest;
    if (!digest) {
      return res.status(503).json({
        ok: false,
        message: "Digest not ready yet. Please wait or call refresh.",
      });
    }

    return res.json({
      ok: true,
      digest,
      isStale: digestToday ? false : true,
      dateKey,
    });
  } catch (err) {
    return res.status(500).json({ ok: false, message: err.message || "Unknown error" });
  }
});

app.post("/api/refresh", async (req, res) => {
  try {
    const token = req.body?.token || "";
    const expected = process.env.ADMIN_TOKEN || "";
    if (!expected) {
      // If user didn't set token, allow locally but warn.
      // (This is for local-only use; for public hosting you must set ADMIN_TOKEN.)
      console.warn("[refresh] ADMIN_TOKEN not set; allowing refresh without auth.");
    } else if (!token || token !== expected) {
      return res.status(401).json({ ok: false, message: "Unauthorized" });
    }

    const result = await runRefresh({ force: true });
    if (!result.ok) return res.status(202).json(result);
    return res.json({ ok: true, digest: result.digest });
  } catch (err) {
    return res.status(500).json({ ok: false, message: err.message || "Unknown error" });
  }
});

function startCron() {
  const tz = process.env.TZ || "Asia/Seoul";
  // Minute Hour Day Month DayOfWeek
  cron.schedule("0 9 * * *", async () => {
    console.log(`[cron] refresh triggered (tz=${tz})`);
    const result = await runRefresh({ force: true });
    if (!result.ok) console.warn("[cron] refresh failed:", result.message);
  }, { timezone: tz });
}

async function ensureStartupDigest() {
  const dateKey = formatDateKey(new Date());
  const digestToday = loadDigestByDateKey(rootDir, dateKey);
  if (digestToday) return;

  console.log("[startup] No digest for today; generating now...");
  const result = await runRefresh({ force: true });
  if (!result.ok) {
    console.warn("[startup] initial refresh failed:", result.message);
  }
}

const port = Number(process.env.PORT || 3000);
app.listen(port, async () => {
  console.log(`Server running on http://localhost:${port}`);
  startCron();
  await ensureStartupDigest();
});

