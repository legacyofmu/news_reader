function stripTrackingParams(urlStr) {
  if (!urlStr) return urlStr;
  try {
    const u = new URL(urlStr);
    const toDelete = [
      "utm_source",
      "utm_medium",
      "utm_campaign",
      "utm_term",
      "utm_content",
      "fbclid",
      "gclid",
    ];
    for (const k of toDelete) u.searchParams.delete(k);
    // normalize trailing slash
    let pathname = u.pathname || "";
    if (pathname.length > 1 && pathname.endsWith("/")) pathname = pathname.slice(0, -1);
    u.pathname = pathname;
    return u.toString();
  } catch {
    return urlStr;
  }
}

function getDomain(urlStr) {
  if (!urlStr) return "";
  try {
    const u = new URL(urlStr);
    return u.hostname || "";
  } catch {
    return "";
  }
}

module.exports = {
  stripTrackingParams,
  getDomain,
};

