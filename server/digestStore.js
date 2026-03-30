const fs = require("fs");
const path = require("path");

function ensureDirSync(dirPath) {
  if (!fs.existsSync(dirPath)) fs.mkdirSync(dirPath, { recursive: true });
}

function getDataDir(rootDir) {
  return path.join(rootDir, "data");
}

function getDigestsDir(rootDir) {
  return path.join(getDataDir(rootDir), "digests");
}

function formatDateKey(d) {
  // Local time key (consistent with node-cron schedule)
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function digestFilePath(rootDir, dateKey) {
  return path.join(getDigestsDir(rootDir), `digest-${dateKey}.json`);
}

function latestFilePath(rootDir) {
  return path.join(getDataDir(rootDir), "digest-latest.json");
}

function readJsonIfExists(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function writeJsonAtomic(filePath, data) {
  ensureDirSync(path.dirname(filePath));
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmpPath, filePath);
}

function loadLatestDigest(rootDir) {
  return readJsonIfExists(latestFilePath(rootDir));
}

function loadDigestByDateKey(rootDir, dateKey) {
  return readJsonIfExists(digestFilePath(rootDir, dateKey));
}

function listAvailableDigestDateKeys(rootDir) {
  const dir = getDigestsDir(rootDir);
  if (!fs.existsSync(dir)) return [];

  const keys = [];
  const files = fs.readdirSync(dir);
  for (const f of files) {
    // digest-YYYY-MM-DD.json
    if (!f.startsWith("digest-") || !f.endsWith(".json")) continue;
    const dateKey = f.slice("digest-".length, f.length - ".json".length);
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) keys.push(dateKey);
  }

  // Sort newest first
  keys.sort((a, b) => (a < b ? 1 : -1));
  return keys;
}

function saveDigest(rootDir, dateKey, digest) {
  const filePath = digestFilePath(rootDir, dateKey);
  writeJsonAtomic(filePath, digest);

  // Also update latest pointer file for easier reads.
  const latest = {
    ...digest,
    date: dateKey,
  };
  writeJsonAtomic(latestFilePath(rootDir), latest);
}

module.exports = {
  getDataDir,
  getDigestsDir,
  formatDateKey,
  loadLatestDigest,
  loadDigestByDateKey,
  listAvailableDigestDateKeys,
  saveDigest,
};

