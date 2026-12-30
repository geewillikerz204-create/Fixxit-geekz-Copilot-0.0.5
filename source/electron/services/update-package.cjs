const crypto = require("node:crypto");
const nodeFs = process.versions.electron ? require("original-fs") : require("node:fs");
const fs = nodeFs.promises;
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { compareVersions, parseVersion } = require("./versions.cjs");
const { resolveInside, validateRelativePath } = require("./paths.cjs");
const { MANIFEST_NAME, createBackup, createRepairPayload, restoreBackup } = require("./backup-manager.cjs");

const UPDATE_MANIFEST = "update.json";
const MAX_UPDATE_FILES = 20000;
const MAX_UPDATE_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_COMPRESSED_BYTES = 2 * 1024 * 1024 * 1024;
const ACTIONS = new Set(["add", "replace", "delete"]);

function parseUpdateManifest(value) {
  if (!value || value.schemaVersion !== 1 || value.productId !== "com.fixxitgeekz.copilot") {
    throw new Error("Unsupported update package schema.");
  }
  parseVersion(value.version);
  if (value.baseVersion) parseVersion(value.baseVersion);
  if (!Array.isArray(value.files) || value.files.length > MAX_UPDATE_FILES) {
    throw new Error("Update manifest has an invalid files list.");
  }

  let totalSize = 0;
  const paths = new Set();
  const files = value.files.map((file) => {
    const relativePath = validateRelativePath(file.path);
    if (relativePath.toLowerCase() === MANIFEST_NAME.toLowerCase() ||
        relativePath.toLowerCase() === UPDATE_MANIFEST.toLowerCase()) {
      throw new Error("Update files cannot replace update-control manifests.");
    }
    const key = relativePath.toLowerCase();
    if (paths.has(key)) throw new Error(`Duplicate update path: ${relativePath}`);
    paths.add(key);
    if (/^(backups|logs|data|userdata|aiData)(\/|$)/i.test(relativePath)) {
      throw new Error(`Update packages cannot modify user data or rollback folders: ${relativePath}`);
    }
    if (!ACTIONS.has(file.action)) throw new Error(`Unsupported update action: ${file.action}`);
    if (file.action !== "delete") {
      if (!/^[a-f0-9]{64}$/i.test(file.sha256) || !Number.isSafeInteger(file.size) || file.size < 0) {
        throw new Error(`Invalid file hash or size for ${relativePath}.`);
      }
      totalSize += file.size;
      if (totalSize > MAX_UPDATE_BYTES) throw new Error("Update package exceeds the 2 GB limit.");
    }
    return { ...file, path: relativePath };
  });

  const migrations = Array.isArray(value.migrations) ? value.migrations : [];
  const migrationIds = new Set();
  for (const migration of migrations) {
    if (!migration || typeof migration.id !== "string" || !migration.id.trim() ||
        !["json-set", "json-delete-key", "json-rename-key"].includes(migration.type)) {
      throw new Error("Unsupported or invalid user-data migration.");
    }
    if (migrationIds.has(migration.id)) throw new Error(`Duplicate migration id: ${migration.id}`);
    migrationIds.add(migration.id);
    validateRelativePath(migration.file);
    if (!migration.file.toLowerCase().endsWith(".json")) {
      throw new Error("Only JSON settings and data migrations are supported by this release.");
    }
  }

  return {
    ...value,
    files,
    releaseNotes: {
      summary: String(value.releaseNotes?.summary || "").slice(0, 4000),
      added: Array.isArray(value.releaseNotes?.added) ? value.releaseNotes.added.map(String).slice(0, 100) : [],
      removed: Array.isArray(value.releaseNotes?.removed) ? value.releaseNotes.removed.map(String).slice(0, 100) : [],
      bugFixes: Array.isArray(value.releaseNotes?.bugFixes) ? value.releaseNotes.bugFixes.map(String).slice(0, 100) : [],
      securityFixes: Array.isArray(value.releaseNotes?.securityFixes) ? value.releaseNotes.securityFixes.map(String).slice(0, 100) : [],
    },
    migrations,
  };
}

function runPowerShell(script) {
  const encoded = Buffer.from(`$ErrorActionPreference='Stop';${script}`, "utf16le").toString("base64");
  return new Promise((resolve, reject) => {
    const child = spawn("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk.toString(); });
    child.stderr.on("data", (chunk) => { output += chunk.toString(); });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve(output);
      else reject(new Error(`Windows archive operation failed: ${output.trim().slice(-1200)}`));
    });
  });
}

function psLiteral(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

async function hashFile(filePath) {
  const hash = crypto.createHash("sha256");
  const stream = nodeFs.createReadStream(filePath);
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest("hex");
}

async function collectInstalledFiles(root, current = root, output = []) {
  for (const entry of await fs.readdir(current, { withFileTypes: true })) {
    if (["Backups", "logs", MANIFEST_NAME, "update-history.json"].includes(entry.name)) continue;
    const absolute = path.join(current, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Installed app contains a symbolic link: ${absolute}`);
    if (entry.isDirectory()) await collectInstalledFiles(root, absolute, output);
    else if (entry.isFile()) {
      const relative = path.relative(root, absolute).replaceAll("\\", "/");
      output.push({ path: relative, size: (await fs.stat(absolute)).size, sha256: await hashFile(absolute) });
    }
  }
  return output;
}

async function inspectZipDirectory(zipPath) {
  const stat = await fs.stat(zipPath);
  if (!stat.isFile() || stat.size < 22 || stat.size > MAX_COMPRESSED_BYTES) {
    throw new Error("Update package is empty or exceeds the 2 GB compressed size limit.");
  }
  const handle = await fs.open(zipPath, "r");
  try {
    const tailLength = Math.min(stat.size, 65557);
    const tail = Buffer.alloc(tailLength);
    await handle.read(tail, 0, tailLength, stat.size - tailLength);
    let eocd = -1;
    for (let index = tail.length - 22; index >= 0; index -= 1) {
      if (tail.readUInt32LE(index) === 0x06054b50) {
        eocd = index;
        break;
      }
    }
    if (eocd < 0 || eocd + 22 > tail.length) throw new Error("Update package has an invalid ZIP directory.");
    if (tail.readUInt16LE(eocd + 4) !== 0 || tail.readUInt16LE(eocd + 6) !== 0) {
      throw new Error("Multi-disk update packages are not supported.");
    }
    const entries = tail.readUInt16LE(eocd + 10);
    const centralSize = tail.readUInt32LE(eocd + 12);
    const centralOffset = tail.readUInt32LE(eocd + 16);
    const absoluteEocd = stat.size - tailLength + eocd;
    if (entries > MAX_UPDATE_FILES + 1 || centralOffset + centralSize > absoluteEocd) {
      throw new Error("Update package directory exceeds supported limits.");
    }

    const directory = Buffer.alloc(centralSize);
    await handle.read(directory, 0, centralSize, centralOffset);
    const archiveEntries = [];
    let offset = 0;
    let totalUncompressed = 0;
    for (let index = 0; index < entries; index += 1) {
      if (offset + 46 > directory.length || directory.readUInt32LE(offset) !== 0x02014b50) {
        throw new Error("Update package contains a malformed ZIP entry.");
      }
      const flags = directory.readUInt16LE(offset + 8);
      const method = directory.readUInt16LE(offset + 10);
      const compressed = directory.readUInt32LE(offset + 20);
      const uncompressed = directory.readUInt32LE(offset + 24);
      const nameLength = directory.readUInt16LE(offset + 28);
      const extraLength = directory.readUInt16LE(offset + 30);
      const commentLength = directory.readUInt16LE(offset + 32);
      const externalAttributes = directory.readUInt32LE(offset + 38);
      const recordLength = 46 + nameLength + extraLength + commentLength;
      if (offset + recordLength > directory.length || (flags & 1) !== 0 || ![0, 8].includes(method)) {
        throw new Error("Update package entry uses an unsupported or encrypted ZIP format.");
      }
      const name = directory.subarray(offset + 46, offset + 46 + nameLength).toString("utf8").replaceAll("\\", "/");
      if (name.includes("\0")) throw new Error("Update package contains an invalid entry name.");
      if (!name.endsWith("/")) validateRelativePath(name);
      const unixMode = externalAttributes >>> 16;
      const unixType = unixMode & 0o170000;
      if (unixType === 0o120000) throw new Error(`Update package may not contain symbolic links: ${name}`);
      if (!name.endsWith("/")) {
        totalUncompressed += uncompressed;
        if (totalUncompressed > MAX_UPDATE_BYTES || (uncompressed > 1024 * 1024 && uncompressed / Math.max(compressed, 1) > 200)) {
          throw new Error("Update package exceeds decompression safety limits.");
        }
        archiveEntries.push(name);
      }
      offset += recordLength;
    }
    if (offset !== directory.length) throw new Error("Update package has an invalid central directory length.");
    return archiveEntries;
  } finally {
    await handle.close();
  }
}

async function readInstalledManifest(installPath) {
  const manifestPath = path.join(installPath, MANIFEST_NAME);
  try {
    const manifest = JSON.parse(await fs.readFile(manifestPath, "utf8"));
    parseVersion(manifest.version);
    return manifest;
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw new Error(`Installed manifest is invalid: ${error.message}`);
  }
}

async function inspectPackage(packagePath, tempRoot) {
  const zipEntries = await inspectZipDirectory(packagePath);
  const extraction = path.join(tempRoot, "package");
  await fs.mkdir(extraction, { recursive: true });
  await runPowerShell(`Expand-Archive -LiteralPath ${psLiteral(packagePath)} -DestinationPath ${psLiteral(extraction)} -Force`);
  const manifest = parseUpdateManifest(JSON.parse(await fs.readFile(path.join(extraction, UPDATE_MANIFEST), "utf8")));

  const declared = new Set(manifest.files.filter((file) => file.action !== "delete").map((file) => file.path.toLowerCase()));
  const archiveFiles = [];
  async function visit(directory, prefix = "") {
    for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isSymbolicLink()) throw new Error(`Update package contains a symbolic link: ${relative}`);
      if (entry.isDirectory()) await visit(path.join(directory, entry.name), relative);
      else if (entry.isFile()) archiveFiles.push(relative);
    }
  }
  await visit(extraction);

  const expectedArchive = new Set([UPDATE_MANIFEST.toLowerCase(), ...declared]);
  if (zipEntries.length !== expectedArchive.size ||
      zipEntries.some((entry) => !expectedArchive.has(entry.toLowerCase()))) {
    throw new Error("Update archive entries do not match the declared manifest.");
  }
  for (const archiveFile of archiveFiles) {
    if (!expectedArchive.has(archiveFile.toLowerCase())) {
      throw new Error(`Update archive contains an undeclared file: ${archiveFile}`);
    }
  }
  for (const relativePath of declared) {
    if (!archiveFiles.some((file) => file.toLowerCase() === relativePath)) {
      throw new Error(`Update archive is missing declared file: ${relativePath}`);
    }
  }
  for (const file of manifest.files) {
    if (file.action === "delete") continue;
    const sourcePath = resolveInside(extraction, file.path);
    const stat = await fs.stat(sourcePath);
    if (!stat.isFile() || stat.size !== file.size) throw new Error(`Size mismatch for ${file.path}.`);
    const actualHash = await hashFile(sourcePath);
    if (actualHash.toLowerCase() !== file.sha256.toLowerCase()) {
      throw new Error(`SHA-256 verification failed for ${file.path}.`);
    }
  }

  return { extraction, manifest };
}

async function previewUpdate(installPath, packagePath) {
  const installed = await readInstalledManifest(installPath);
  if (!installed) throw new Error("Fixxit-Geekz is not installed at the selected location.");
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "fixxit-update-preview-"));
  try {
    const { manifest } = await inspectPackage(packagePath, tempRoot);
    const comparison = compareVersions(manifest.version, installed.version);
    if (comparison <= 0) throw new Error("The update package must be newer than the installed version.");
    if (manifest.baseVersion && compareVersions(installed.version, manifest.baseVersion) !== 0) {
      throw new Error(`This package requires version ${manifest.baseVersion}; installed version is ${installed.version}.`);
    }
    return {
      installedVersion: installed.version,
      ...manifest,
      changedFiles: manifest.files.map((file) => ({ path: file.path, action: file.action })),
    };
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
}

async function applyUpdate(installPath, packagePath, onProgress = () => {}) {
  const root = path.resolve(installPath);
  const tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), "fixxit-update-"));
  let backupPath;
  try {
    const { extraction, manifest } = await inspectPackage(packagePath, tempRoot);
    const current = await readInstalledManifest(root);
    if (!current) throw new Error("Fixxit-Geekz is not installed at the selected location.");
    if (compareVersions(manifest.version, current.version) <= 0) {
      throw new Error("The update package must be newer than the installed version.");
    }
    if (manifest.baseVersion && compareVersions(current.version, manifest.baseVersion) !== 0) {
      throw new Error(`This package requires version ${manifest.baseVersion}; installed version is ${current.version}.`);
    }
    const previousFiles = new Set((current.files || []).map((file) => file.path.toLowerCase()));
    for (const file of manifest.files) {
      const exists = previousFiles.has(file.path.toLowerCase());
      if (file.action === "add" && exists) throw new Error(`File marked as new already exists: ${file.path}`);
      if (file.action === "replace" && !exists) throw new Error(`Replacement file is not tracked in the installed version: ${file.path}`);
    }

    backupPath = await createBackup(root, `before-${manifest.version}`);
    const userDataRoot = path.join(process.env.APPDATA || path.join(require("node:os").homedir(), "AppData", "Roaming"), "Fixxit-Geekz Copilot");
    const rollbackManifest = {
      schemaVersion: 1,
      version: current.version,
      createdAt: new Date().toISOString(),
      path: path.relative(root, backupPath).replaceAll("\\", "/"),
      reason: `Before update to ${manifest.version}`,
    };
    const rollbackRoot = path.join(root, "Backups", "rollback-points");
    await fs.mkdir(rollbackRoot, { recursive: true });
    await fs.writeFile(path.join(rollbackRoot, `${Date.now()}.json`), JSON.stringify(rollbackManifest, null, 2));
    const files = manifest.files;
    for (let index = 0; index < files.length; index += 1) {
      const file = files[index];
      const destination = resolveInside(root, file.path);
      if (file.action === "delete") {
        await fs.rm(destination, { recursive: true, force: true });
      } else {
        const source = resolveInside(extraction, file.path);
        await fs.mkdir(path.dirname(destination), { recursive: true });
        const temporary = `${destination}.${process.pid}.update`;
        await fs.copyFile(source, temporary);
        await fs.rename(temporary, destination);
      }

      onProgress({ current: index + 1, total: files.length, path: file.path });
    }

    if (manifest.migrations.length) {
      const { applyJsonMigrations } = require("./migration-manager.cjs");
      await applyJsonMigrations(manifest.migrations, userDataRoot, path.join(backupPath, "migration-backups"));
    }

    const historyPath = path.join(root, "update-history.json");
    let history = [];
    try {
      history = JSON.parse(await fs.readFile(historyPath, "utf8"));
      if (!Array.isArray(history)) history = [];
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    history.unshift({
      fromVersion: current.version,
      toVersion: manifest.version,
      installedAt: new Date().toISOString(),
      releaseDate: manifest.releaseDate || null,
      summary: manifest.releaseNotes.summary,
      added: manifest.releaseNotes.added,
      removed: manifest.releaseNotes.removed,
      bugFixes: manifest.releaseNotes.bugFixes,
      securityFixes: manifest.releaseNotes.securityFixes,
      backupPath: path.relative(root, backupPath).replaceAll("\\", "/"),
    });
    await fs.writeFile(historyPath, JSON.stringify(history.slice(0, 500), null, 2));

    const newManifest = {
      ...current,
      schemaVersion: 1,
      version: manifest.version,
      updatedAt: new Date().toISOString(),
      components: current.components || ["core"],
      files: await collectInstalledFiles(root),
    };
    await fs.writeFile(path.join(root, MANIFEST_NAME), JSON.stringify(newManifest, null, 2));
    await createRepairPayload(root, newManifest.files);
    return { version: manifest.version, backupPath };
  } catch (error) {
    if (backupPath) {
      try {
        await restoreBackup(root, backupPath);
        const userDataBackup = path.join(backupPath, "user-data");
        if (await fs.stat(userDataBackup).then((value) => value.isDirectory()).catch((restoreError) => {
          if (restoreError.code === "ENOENT") return false;
          throw restoreError;
        })) {
          const userDataRoot = path.join(process.env.APPDATA || path.join(require("node:os").homedir(), "AppData", "Roaming"), "Fixxit-Geekz Copilot");
          await fs.rm(userDataRoot, { recursive: true, force: true });
          await fs.cp(userDataBackup, userDataRoot, { recursive: true });
        }
      } catch (restoreError) {
        throw new Error(`${error.message} Rollback failed too: ${restoreError.message}. Backup is at ${backupPath}`);
      }
    }
    throw error;
  } finally {
    await fs.rm(tempRoot, { recursive: true, force: true });
  }
}

async function readUpdateHistory(installPath) {
  try {
    const history = JSON.parse(await fs.readFile(path.join(installPath, "update-history.json"), "utf8"));
    if (!Array.isArray(history)) throw new Error("Update history is not an array.");
    return history.slice(0, 500);
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

module.exports = {
  applyUpdate,
  parseUpdateManifest,
  previewUpdate,
  readInstalledManifest,
  readUpdateHistory,
};
