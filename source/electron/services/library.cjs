"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const MAX_LIBRARY_ITEMS = 2500;
const MAX_DIRECTORY_DEPTH = 8;
const IMAGE_TYPES = new Map([
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".gif", "image/gif"],
  [".webp", "image/webp"],
  [".bmp", "image/bmp"],
]);
const VIDEO_EXTENSIONS = new Set([".mp4", ".mov", ".m4v", ".webm", ".avi", ".mkv"]);
const AUDIO_EXTENSIONS = new Set([".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac"]);
const DOCUMENT_EXTENSIONS = new Set([
  ".pdf", ".doc", ".docx", ".odt", ".rtf", ".txt", ".md",
  ".ppt", ".pptx", ".xls", ".xlsx", ".csv",
]);

function classifyFile(filePath) {
  const extension = path.extname(filePath).toLowerCase();
  if (IMAGE_TYPES.has(extension)) return "images";
  if (VIDEO_EXTENSIONS.has(extension)) return "videos";
  if (AUDIO_EXTENSIONS.has(extension)) return "audio";
  if (DOCUMENT_EXTENSIONS.has(extension)) return "documents";
  return "other";
}

function imageMimeType(filePath) {
  return IMAGE_TYPES.get(path.extname(filePath).toLowerCase()) || null;
}

function isPathInside(directory, target) {
  const relativePath = path.relative(directory, target);
  return relativePath === ""
    || (!relativePath.startsWith(`..${path.sep}`)
      && relativePath !== ".."
      && !path.isAbsolute(relativePath));
}

async function scanLibraryDirectory(directory) {
  const root = await fs.realpath(directory);
  const items = [];
  const pending = [{ directory: root, depth: 0 }];

  while (pending.length && items.length < MAX_LIBRARY_ITEMS) {
    const current = pending.pop();
    const entries = await fs.readdir(current.directory, { withFileTypes: true });
    for (const entry of entries) {
      if (items.length >= MAX_LIBRARY_ITEMS) break;
      if (entry.isSymbolicLink()) continue;

      const filePath = path.join(current.directory, entry.name);
      if (entry.isDirectory()) {
        if (current.depth < MAX_DIRECTORY_DEPTH) {
          pending.push({ directory: filePath, depth: current.depth + 1 });
        }
        continue;
      }
      if (!entry.isFile()) continue;

      const stats = await fs.stat(filePath);
      items.push({
        id: randomUUID(),
        name: entry.name,
        extension: path.extname(entry.name).slice(1).toLowerCase(),
        category: classifyFile(entry.name),
        size: stats.size,
        modifiedAt: stats.mtime.toISOString(),
        path: filePath,
      });
    }
  }

  return {
    root,
    items: items.sort((left, right) =>
      right.modifiedAt.localeCompare(left.modifiedAt) || left.name.localeCompare(right.name)),
  };
}

function filterLibraryItems(items, filter) {
  const normalizedFilter = String(filter || "all").toLowerCase();
  if (normalizedFilter === "all") return items;
  if (normalizedFilter === "recent") return items.slice(0, 50);
  if (["images", "documents", "videos", "audio", "other"].includes(normalizedFilter)) {
    return items.filter((item) => item.category === normalizedFilter);
  }
  throw new Error("Choose a supported Library filter.");
}

module.exports = {
  MAX_LIBRARY_ITEMS,
  classifyFile,
  filterLibraryItems,
  imageMimeType,
  isPathInside,
  scanLibraryDirectory,
};
