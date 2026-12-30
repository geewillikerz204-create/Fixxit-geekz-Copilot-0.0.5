const path = require("node:path");

const RESERVED_PATHS = [
  process.env.SystemRoot,
  process.env.ProgramData,
].filter(Boolean).map((value) => path.resolve(value).toLowerCase());

function validateRelativePath(value) {
  if (typeof value !== "string" || !value || value.length > 240) {
    throw new Error("Package file path is missing or too long.");
  }
  const normalized = value.replaceAll("\\", "/");
  if (
    normalized.startsWith("/") ||
    /^[a-zA-Z]:/.test(normalized) ||
    normalized.includes(":") ||
    normalized.split("/").some((part) => part === ".." || part === "." || !part)
  ) {
    throw new Error(`Unsafe package path: ${value}`);
  }
  return normalized;
}

function resolveInside(root, relativePath) {
  const safeRelative = validateRelativePath(relativePath);
  const target = path.resolve(root, ...safeRelative.split("/"));
  const relative = path.relative(path.resolve(root), target);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new Error(`Package path escapes its root: ${relativePath}`);
  }
  return target;
}

function validateInstallDirectory(value) {
  if (typeof value !== "string" || !value.trim() || value.length > 240) {
    throw new Error("Choose a valid installation folder.");
  }
  const destination = path.resolve(value.trim());
  const parsed = path.parse(destination);
  if (destination === parsed.root || destination.split(path.sep).filter(Boolean).length < 2) {
    throw new Error("The installation path is too broad. Choose a dedicated application folder.");
  }
  const lower = destination.toLowerCase();
  if (RESERVED_PATHS.some((reserved) => lower === reserved || lower.startsWith(`${reserved}${path.sep}`))) {
    throw new Error("The installation path cannot be a Windows system or shared program folder. Use a per-user folder.");
  }
  return destination;
}

module.exports = { resolveInside, validateInstallDirectory, validateRelativePath };
