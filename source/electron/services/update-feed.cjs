const { parseVersion } = require("./versions.cjs");

const MAX_FEED_BYTES = 512 * 1024;
const MAX_UPDATE_PACKAGE_BYTES = 2 * 1024 * 1024 * 1024;

function validateFeedUrl(value) {
  if (!value) return "";
  const trimmed = String(value).trim();
  if (/^[a-zA-Z]:[\\/]/.test(trimmed) || trimmed.startsWith("\\\\") || trimmed.startsWith("file://")) {
    return trimmed.replace(/^file:\/\/\//i, "").replaceAll("/", "\\");
  }
  let url;
  try { url = new URL(trimmed); } catch {
    throw new Error("Enter an HTTPS update URL or a Windows folder/package path.");
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.hash ||
    ["localhost", "127.0.0.1", "::1"].includes(url.hostname)
  ) {
    throw new Error("Update feeds must use a public HTTPS URL without embedded credentials.");
  }
  return url.href;
}

function validateUpdateFeed(value, feedUrl) {
  if (!value || value.schemaVersion !== 1 || value.productId !== "com.fixxitgeekz.copilot") {
    throw new Error("The update feed is not a valid Fixxit-Geekz feed.");
  }
  parseVersion(value.latestVersion);
  const packageSource = String(value.packageUrl || "");
  let packageUrl;
  if (/^[a-zA-Z]:[\\/]/.test(packageSource) || packageSource.startsWith("\\\\")) {
    packageUrl = packageSource;
  } else if (packageSource.startsWith("file://")) {
    packageUrl = packageSource;
  } else {
    packageUrl = new URL(packageSource);
    const feedOrigin = new URL(feedUrl).origin;
    if (packageUrl.protocol !== "https:" || packageUrl.origin !== feedOrigin || packageUrl.username || packageUrl.password) {
      throw new Error("The update package must use HTTPS on the same origin as the configured feed.");
    }
    packageUrl = packageUrl.href;
  }
  if (
    !Number.isSafeInteger(value.packageSize) ||
    value.packageSize < 1 ||
    value.packageSize > MAX_UPDATE_PACKAGE_BYTES
  ) {
    throw new Error("The feed reports an invalid update package size.");
  }
  const notes = value.releaseNotes || {};
  return {
    schemaVersion: 1,
    productId: value.productId,
    latestVersion: value.latestVersion,
    releaseDate: String(value.releaseDate || ""),
    packageUrl,
    packageSize: value.packageSize,
    releaseNotes: {
      summary: String(notes.summary || "").slice(0, 4000),
      added: Array.isArray(notes.added) ? notes.added.map(String).slice(0, 100) : [],
      removed: Array.isArray(notes.removed) ? notes.removed.map(String).slice(0, 100) : [],
      bugFixes: Array.isArray(notes.bugFixes) ? notes.bugFixes.map(String).slice(0, 100) : [],
      securityFixes: Array.isArray(notes.securityFixes) ? notes.securityFixes.map(String).slice(0, 100) : [],
    },
  };
}

module.exports = {
  MAX_FEED_BYTES,
  MAX_UPDATE_PACKAGE_BYTES,
  validateFeedUrl,
  validateUpdateFeed,
};
