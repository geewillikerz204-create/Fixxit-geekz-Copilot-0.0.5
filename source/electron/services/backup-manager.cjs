const nodeFs = process.versions.electron ? require("original-fs") : require("node:fs");
const fs = nodeFs.promises;
const path = require("node:path");
const { validateRelativePath } = require("./paths.cjs");

const MANIFEST_NAME = "install-manifest.json";
const BACKUPS_DIR = "Backups";

async function copyTree(source, destination) {
  await fs.mkdir(destination, { recursive: true });
  const entries = await fs.readdir(source, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === BACKUPS_DIR) continue;
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isSymbolicLink()) {
      throw new Error(`Backup stopped: symbolic links are not allowed in application files (${entry.name}).`);
    }
    if (entry.isDirectory()) {
      await copyTree(from, to);
    } else if (entry.isFile()) {
      await fs.mkdir(path.dirname(to), { recursive: true });
      await fs.copyFile(from, to);
    }
  }
}

async function createBackup(installPath, label = "rollback") {
  const stamp = new Date().toISOString().replaceAll(":", "-");
  const backupPath = path.join(installPath, BACKUPS_DIR, `${stamp}-${label}`);
  await copyTree(installPath, path.join(backupPath, "files"));
  const manifestPath = path.join(installPath, MANIFEST_NAME);
  try {
    await fs.copyFile(manifestPath, path.join(backupPath, MANIFEST_NAME));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const userDataPath = path.join(
    process.env.APPDATA || path.join(require("node:os").homedir(), "AppData", "Roaming"),
    "Fixxit-Geekz Copilot",
  );
  try {
    await fs.cp(userDataPath, path.join(backupPath, "user-data"), { recursive: true, errorOnExist: true });
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  return backupPath;
}

async function restoreBackup(installPath, backupPath) {
  const filesPath = path.join(backupPath, "files");
  await fs.access(filesPath);
  const entries = await fs.readdir(installPath, { withFileTypes: true }).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  for (const entry of entries) {
    if (entry.name === BACKUPS_DIR) continue;
    await fs.rm(path.join(installPath, entry.name), { recursive: true, force: true });
  }
  await copyTree(filesPath, installPath);
  const backupManifest = path.join(backupPath, MANIFEST_NAME);
  try {
    await fs.copyFile(backupManifest, path.join(installPath, MANIFEST_NAME));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

async function createRepairPayload(installPath, files) {
  const stage = path.join(installPath, BACKUPS_DIR, `repair-payload.${process.pid}.tmp`);
  const destination = path.join(installPath, BACKUPS_DIR, "repair-payload");
  const previous = `${destination}.previous`;
  await fs.rm(stage, { recursive: true, force: true });
  for (const file of files) {
    const relative = validateRelativePath(file.path);
    const source = path.resolve(installPath, ...relative.split("/"));
    const target = path.resolve(stage, ...relative.split("/"));
    if (!target.startsWith(`${path.resolve(stage)}${path.sep}`)) {
      throw new Error(`Repair payload path escapes its staging directory: ${file.path}`);
    }
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.copyFile(source, target);
  }
  await fs.rm(previous, { recursive: true, force: true });
  const hadPrevious = await fs.rename(destination, previous).then(() => true).catch((error) => {
    if (error.code === "ENOENT") return false;
    throw error;
  });
  try {
    await fs.rename(stage, destination);
  } catch (error) {
    if (hadPrevious) await fs.rename(previous, destination).catch(() => {});
    throw error;
  }
  await fs.rm(previous, { recursive: true, force: true });
}

module.exports = { BACKUPS_DIR, MANIFEST_NAME, createBackup, createRepairPayload, restoreBackup };
