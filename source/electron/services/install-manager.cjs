const crypto = require("node:crypto");
const nodeFs = process.versions.electron ? require("original-fs") : require("node:fs");
const fs = nodeFs.promises;
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { validateInstallDirectory, resolveInside } = require("./paths.cjs");
const { BACKUPS_DIR, MANIFEST_NAME, createBackup, createRepairPayload, restoreBackup } = require("./backup-manager.cjs");
const { readInstalledManifest, readUpdateHistory } = require("./update-package.cjs");

const PRODUCT_ID = "com.fixxitgeekz.copilot";
const UNINSTALL_KEY = `HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\${PRODUCT_ID}`;
const COMPONENTS = ["core", "local-ai", "remote-providers", "chat-history"];

function hashFile(filePath) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash("sha256");
    const stream = nodeFs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.once("error", reject);
    stream.once("end", () => resolve(hash.digest("hex")));
  });
}

async function collectFiles(root, current = root, output = []) {
  for (const entry of await fs.readdir(current, { withFileTypes: true })) {
    if (
      entry.name === BACKUPS_DIR ||
      entry.name === "logs" ||
      entry.name === MANIFEST_NAME ||
      entry.name === "update-history.json"
    ) continue;
    const absolute = path.join(current, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Payload may not contain symbolic links: ${absolute}`);
    if (entry.isDirectory()) await collectFiles(root, absolute, output);
    else if (entry.isFile()) {
      const relative = path.relative(root, absolute).replaceAll("\\", "/");
      output.push({ path: relative, size: (await fs.stat(absolute)).size, sha256: await hashFile(absolute) });
    }
  }
  return output;
}

function runFile(executable, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk.toString(); });
    child.stderr.on("data", (chunk) => { output += chunk.toString(); });
    child.once("error", reject);
    child.once("close", (code) => code === 0 ? resolve(output) : reject(new Error(output.trim().slice(-1000))));
  });
}

function psLiteral(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}

function buildUninstallCommand(installPath) {
  const managerPath = path.join(installPath, "resources", "Fixxit-Geekz Installer.exe");
  return `"${managerPath}" --install-path="${installPath}"`;
}

async function createShortcuts(installPath, executablePath) {
  if (process.platform !== "win32") return;
  const startMenu = path.join(process.env.APPDATA, "Microsoft", "Windows", "Start Menu", "Programs", "Fixxit-Geekz");
  const desktop = path.join(os.homedir(), "Desktop");
  const script = [
    `$shell=New-Object -ComObject WScript.Shell`,
    `$paths=@(${psLiteral(path.join(startMenu, "Fixxit-Geekz Copilot.lnk"))},${psLiteral(path.join(desktop, "Fixxit-Geekz Copilot.lnk"))})`,
    `foreach($p in $paths){New-Item -ItemType Directory -Force -Path (Split-Path -Parent $p)|Out-Null;$s=$shell.CreateShortcut($p);$s.TargetPath=${psLiteral(executablePath)};$s.WorkingDirectory=${psLiteral(installPath)};$s.Save()}`,
  ].join(";");
  const encoded = Buffer.from(`$ErrorActionPreference='Stop';${script}`, "utf16le").toString("base64");
  await runFile("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded]);
}

async function writeUninstallRecord(manifest, installPath, executablePath) {
  if (process.platform !== "win32") return;
  const values = {
    DisplayName: "Fixxit-Geekz Copilot",
    DisplayVersion: manifest.version,
    Publisher: "Fixxit-Geekz",
    InstallLocation: installPath,
    UninstallString: buildUninstallCommand(installPath),
    DisplayIcon: executablePath,
    InstallDate: new Date().toISOString().slice(0, 10).replaceAll("-", ""),
    NoModify: "0",
    NoRepair: "0",
  };
  await runFile("reg.exe", ["add", UNINSTALL_KEY, "/f"]);
  for (const [name, value] of Object.entries(values)) {
    await runFile("reg.exe", ["add", UNINSTALL_KEY, "/v", name, "/t", "REG_SZ", "/d", String(value), "/f"]);
  }
}

async function removeUninstallRecord() {
  if (process.platform !== "win32") return;
  await runFile("reg.exe", ["delete", UNINSTALL_KEY, "/f"]).catch((error) => {
    if (!/unable to find|cannot find/i.test(error.message)) throw error;
  });
}

async function getInstallState(installPath, payloadPath) {
  const destination = validateInstallDirectory(installPath);
  const manifest = await readInstalledManifest(destination);
  const payloadExists = Boolean(payloadPath && await fs.stat(payloadPath).then((s) => s.isDirectory()).catch(() => false));
  return {
    installPath: destination,
    installed: Boolean(manifest),
    version: manifest?.version || null,
    components: manifest?.components || [],
    payloadAvailable: payloadExists,
    backups: await listBackups(destination),
  };
}

async function listBackups(installPath) {
  try {
    const root = path.join(installPath, BACKUPS_DIR, "rollback-points");
    const files = await fs.readdir(root);
    const points = [];
    for (const file of files) {
      if (!file.endsWith(".json")) continue;
      points.push(JSON.parse(await fs.readFile(path.join(root, file), "utf8")));
    }
    return points.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function installFromPayload(installPath, payloadPath, options = {}, onProgress = () => {}) {
  const destination = validateInstallDirectory(installPath);
  const payload = path.resolve(payloadPath);
  const entries = await fs.readdir(payload, { withFileTypes: true });
  if (!entries.some((entry) => entry.name.toLowerCase() === "resources")) {
    throw new Error("The installation payload is incomplete (resources folder missing).");
  }
  const existing = await readInstalledManifest(destination);
  if (existing && options.confirmOverwrite !== true) {
    throw new Error(`Version ${existing.version} is already installed here. Confirm overwrite before continuing.`);
  }
  if (!existing) {
    const destinationEntries = await fs.readdir(destination, { withFileTypes: true }).catch((error) => {
      if (error.code === "ENOENT") return [];
      throw error;
    });
    if (destinationEntries.length > 0) {
      throw new Error("The installation folder is not empty and has no valid install manifest. Choose an empty, dedicated folder.");
    }
  }
  if (existing) await createBackup(destination, `before-install-${Date.now()}`);
  const payloadFiles = await collectFiles(payload);
  const payloadSet = new Set(payloadFiles.map((file) => file.path.toLowerCase()));
  for (const previous of existing?.files || []) {
    if (!payloadSet.has(String(previous.path).toLowerCase())) {
      await fs.rm(resolveInside(destination, previous.path), { force: true });
    }
  }
  await fs.mkdir(destination, { recursive: true });
  const copyItems = await fs.readdir(payload, { withFileTypes: true });
  for (let index = 0; index < copyItems.length; index += 1) {
    const entry = copyItems[index];
    if (entry.name === BACKUPS_DIR || entry.isSymbolicLink()) continue;
    const source = path.join(payload, entry.name);
    const target = resolveInside(destination, entry.name);
    if (entry.isDirectory()) await fs.cp(source, target, { recursive: true, force: true });
    else if (entry.isFile()) await fs.copyFile(source, target);
    onProgress({ current: index + 1, total: copyItems.length, path: entry.name });
  }

  const managerSource = options.managerExecutable;
  if (typeof managerSource === "string" && await fs.stat(managerSource).then((stat) => stat.isFile()).catch(() => false)) {
    const managerDirectory = path.join(destination, "resources");
    await fs.mkdir(managerDirectory, { recursive: true });
    await fs.copyFile(managerSource, path.join(managerDirectory, "Fixxit-Geekz Installer.exe"));
  }

  const executableName = "Fixxit-Geekz Copilot.exe";
  const executablePath = path.join(destination, executableName);
  await fs.access(executablePath);
  const components = Array.isArray(options.components)
    ? [...new Set(options.components.filter((component) => COMPONENTS.includes(component)))]
    : COMPONENTS;
  if (!components.includes("core")) components.unshift("core");
  const files = await collectFiles(destination);
  const manifest = {
    schemaVersion: 1,
    productId: PRODUCT_ID,
    productName: "Fixxit-Geekz Copilot",
    version: options.version || appVersion(),
    installedAt: existing?.installedAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    installLocation: destination,
    components,
    modules: [],
    plugins: [],
    files,
    rollbackPoints: existing?.rollbackPoints || [],
  };
  await fs.mkdir(path.join(destination, "data"), { recursive: true });
  await fs.mkdir(path.join(destination, "logs"), { recursive: true });
  await fs.mkdir(path.join(destination, BACKUPS_DIR, "rollback-points"), { recursive: true });
  await fs.writeFile(path.join(destination, MANIFEST_NAME), JSON.stringify(manifest, null, 2));
  await createRepairPayload(destination, files);
  await createShortcuts(destination, executablePath);
  await writeUninstallRecord(manifest, destination, executablePath);
  return manifest;
}

function appVersion() {
  try {
    return require("../../package.json").version;
  } catch {
    return "0.0.5";
  }
}

async function verifyInstallation(installPath) {
  const destination = validateInstallDirectory(installPath);
  const manifest = await readInstalledManifest(destination);
  if (!manifest || !Array.isArray(manifest.files)) {
    throw new Error("No usable install manifest exists. Install or update this application first.");
  }
  const results = [];
  for (const file of manifest.files) {
    const target = resolveInside(destination, file.path);
    try {
      const actual = await hashFile(target);
      results.push({ path: file.path, status: actual === file.sha256 ? "ok" : "modified" });
    } catch (error) {
      if (error.code === "ENOENT") results.push({ path: file.path, status: "missing" });
      else throw error;
    }
  }
  return { manifest, results };
}

async function repairInstallation(installPath, payloadPath, onProgress = () => {}) {
  const destination = validateInstallDirectory(installPath);
  const payload = path.resolve(payloadPath);
  const verification = await verifyInstallation(destination);
  const repairable = verification.results.filter((item) => item.status !== "ok");
  if (repairable.length === 0) return { repaired: 0, missing: [], modified: [] };
  const cachedPayload = path.join(destination, BACKUPS_DIR, "repair-payload");
  for (let index = 0; index < repairable.length; index += 1) {
    const item = repairable[index];
    const target = resolveInside(destination, item.path);
    const expected = verification.manifest.files.find((file) => file.path === item.path);
    if (!expected) throw new Error(`The installed manifest does not contain ${item.path}.`);
    let source = resolveInside(payload, item.path);
    if (await hashFile(source).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    }) !== expected.sha256) {
      source = resolveInside(cachedPayload, item.path);
    }
    if (await hashFile(source).catch((error) => {
      if (error.code === "ENOENT") return null;
      throw error;
    }) !== expected.sha256) {
      throw new Error(`No verified repair copy is available for ${item.path}. Reinstall or update from a trusted package.`);
    }
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.copyFile(source, target);
    if (await hashFile(target) !== expected.sha256) {
      throw new Error(`Repair verification failed after restoring ${item.path}.`);
    }
    onProgress({ current: index + 1, total: repairable.length, path: item.path });
  }
  await writeUninstallRecord(verification.manifest, destination, path.join(destination, "Fixxit-Geekz Copilot.exe"));
  return {
    repaired: repairable.length,
    missing: repairable.filter((item) => item.status === "missing").map((item) => item.path),
    modified: repairable.filter((item) => item.status === "modified").map((item) => item.path),
  };
}

async function modifyInstallation(installPath, payloadPath, options = {}) {
  const destination = validateInstallDirectory(installPath);
  const manifest = await readInstalledManifest(destination);
  if (!manifest) throw new Error("No installation was found at this location.");
  const components = [...new Set((options.components || manifest.components || ["core"])
    .filter((component) => COMPONENTS.includes(component)))];
  if (!components.includes("core")) components.unshift("core");
  manifest.components = components;
  manifest.updatedAt = new Date().toISOString();
  await fs.writeFile(path.join(destination, MANIFEST_NAME), JSON.stringify(manifest, null, 2));
  if (options.repair === true) {
    return { manifest, repair: await repairInstallation(destination, payloadPath) };
  }
  return { manifest };
}

async function moveInstallation(sourcePath, targetPath) {
  const source = validateInstallDirectory(sourcePath);
  const destination = validateInstallDirectory(targetPath);
  if (source.toLowerCase() === destination.toLowerCase()) {
    throw new Error("Choose a different destination folder.");
  }
  const manifest = await readInstalledManifest(source);
  if (!manifest) throw new Error("No installation was found at the current location.");
  if (await fs.stat(destination).then(() => true).catch((error) => {
    if (error.code === "ENOENT") return false;
    throw error;
  })) {
    throw new Error("The new installation folder already exists. Choose an empty, dedicated folder.");
  }
  await fs.mkdir(path.dirname(destination), { recursive: true });
  try {
    await fs.rename(source, destination);
  } catch (error) {
    if (!["EXDEV", "EPERM", "EACCES"].includes(error.code)) throw error;
    await fs.cp(source, destination, { recursive: true, errorOnExist: true });
    await fs.rm(source, { recursive: true, force: true });
  }
  manifest.installLocation = destination;
  manifest.updatedAt = new Date().toISOString();
  await fs.writeFile(path.join(destination, MANIFEST_NAME), JSON.stringify(manifest, null, 2));
  const executablePath = path.join(destination, "Fixxit-Geekz Copilot.exe");
  await createShortcuts(destination, executablePath);
  await writeUninstallRecord(manifest, destination, executablePath);
  return manifest;
}

async function rollbackInstallation(installPath, backupPath) {
  const destination = validateInstallDirectory(installPath);
  const resolvedBackup = path.resolve(backupPath);
  const expectedRoot = path.resolve(destination, BACKUPS_DIR);
  if (!resolvedBackup.toLowerCase().startsWith(`${expectedRoot.toLowerCase()}${path.sep}`)) {
    throw new Error("Rollback point must be inside this installation's Backups folder.");
  }
  const userDataBackup = path.join(resolvedBackup, "user-data");
  const userDataRoot = path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "Fixxit-Geekz Copilot");
  const recoveryPath = await createBackup(destination, "before-rollback");
  try {
    await restoreBackup(destination, resolvedBackup);
    if (await fs.stat(userDataBackup).then((value) => value.isDirectory()).catch((error) => {
      if (error.code === "ENOENT") return false;
      throw error;
    })) {
      await fs.rm(userDataRoot, { recursive: true, force: true });
      await fs.cp(userDataBackup, userDataRoot, { recursive: true });
    }
  } catch (error) {
    await restoreBackup(destination, recoveryPath).catch((restoreError) => {
      throw new Error(`${error.message} Current version recovery failed too: ${restoreError.message}. Backup is at ${recoveryPath}`);
    });
    const recoveryUserData = path.join(recoveryPath, "user-data");
    if (await fs.stat(recoveryUserData).then((value) => value.isDirectory()).catch(() => false)) {
      await fs.rm(userDataRoot, { recursive: true, force: true });
      await fs.cp(recoveryUserData, userDataRoot, { recursive: true });
    }
    throw error;
  }
  const manifest = await readInstalledManifest(destination);
  if (!manifest) throw new Error("Rollback restored files but no install manifest was found.");
  await createRepairPayload(destination, manifest.files || []);
  await writeUninstallRecord(manifest, destination, path.join(destination, "Fixxit-Geekz Copilot.exe"));
  return manifest;
}

async function uninstallApplication(installPath, options = {}) {
  const destination = validateInstallDirectory(installPath);
  const manifest = await readInstalledManifest(destination);
  if (!manifest) throw new Error("No installation was found at this location.");
  if (options.confirm !== true) throw new Error("Uninstall confirmation is required.");
  const report = {
    product: "Fixxit-Geekz Copilot",
    version: manifest.version,
    installLocation: destination,
    components: manifest.components || [],
    removedAt: new Date().toISOString(),
    options: {
      removeUserSettings: options.removeUserSettings === true,
      removeCachedFiles: options.removeCachedFiles === true,
      removeLogs: options.removeLogs === true,
      removeBackups: options.removeBackups === true,
      removeDatabases: options.removeDatabases === true,
    },
    preservedUserData: true,
  };
  const reportPath = path.join(os.tmpdir(), `Fixxit-Geekz-uninstall-${Date.now()}.json`);
  await fs.writeFile(reportPath, JSON.stringify(report, null, 2));
  const localDataPath = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "Fixxit-Geekz");
  const userDataPath = path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), "Fixxit-Geekz Copilot");
  const keptBackupPath = path.join(localDataPath, "Backups", new Date().toISOString().replaceAll(":", "-"));
  if (options.removeBackups !== true) {
    const installBackups = path.join(destination, BACKUPS_DIR);
    if (await fs.stat(installBackups).then(() => true).catch((error) => {
      if (error.code === "ENOENT") return false;
      throw error;
    })) {
      await fs.mkdir(path.dirname(keptBackupPath), { recursive: true });
      await fs.cp(installBackups, keptBackupPath, { recursive: true });
    }
  }
  if (options.removeLogs !== true) {
    const installLogs = path.join(destination, "logs");
    if (await fs.stat(installLogs).then(() => true).catch((error) => {
      if (error.code === "ENOENT") return false;
      throw error;
    })) {
      const savedLogs = path.join(userDataPath, "logs");
      await fs.mkdir(savedLogs, { recursive: true });
      await fs.cp(installLogs, savedLogs, { recursive: true });
    }
  }
  await removeUninstallRecord();
  await removeShortcuts();
  await fs.rm(destination, { recursive: true, force: true });
  if (options.removeCachedFiles === true) await fs.rm(path.join(localDataPath, "Cache"), { recursive: true, force: true });
  if (options.removeDatabases === true) await fs.rm(path.join(userDataPath, "AIData"), { recursive: true, force: true });
  if (options.removeLogs === true) {
    await fs.rm(path.join(userDataPath, "logs"), { recursive: true, force: true });
    await fs.rm(path.join(localDataPath, "Logs"), { recursive: true, force: true });
  }
  if (options.removeBackups === true) {
    await fs.rm(path.join(userDataPath, "Backups"), { recursive: true, force: true });
    await fs.rm(path.join(localDataPath, "Backups"), { recursive: true, force: true });
  }
  if (options.removeUserSettings === true) await fs.rm(userDataPath, { recursive: true, force: true });
  await fs.mkdir(path.dirname(reportPath), { recursive: true });
  await fs.writeFile(reportPath, JSON.stringify({
    ...report,
    preservedBackups: options.removeBackups === true ? null : keptBackupPath,
    completed: true,
  }, null, 2));
  return { reportPath, userDataPath, ...report };
}

async function removeShortcuts() {
  if (process.platform !== "win32") return;
  const startMenu = path.join(process.env.APPDATA, "Microsoft", "Windows", "Start Menu", "Programs", "Fixxit-Geekz");
  const desktopShortcut = path.join(os.homedir(), "Desktop", "Fixxit-Geekz Copilot.lnk");
  const encoded = Buffer.from(
    `$ErrorActionPreference='Stop';Remove-Item -LiteralPath ${psLiteral(startMenu)} -Recurse -Force -ErrorAction SilentlyContinue;Remove-Item -LiteralPath ${psLiteral(desktopShortcut)} -Force -ErrorAction SilentlyContinue`,
    "utf16le",
  ).toString("base64");
  await runFile("powershell.exe", ["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand", encoded]);
}

async function getUpdateHistory(installPath) {
  return readUpdateHistory(validateInstallDirectory(installPath));
}

module.exports = {
  buildUninstallCommand,
  COMPONENTS,
  getInstallState,
  getUpdateHistory,
  installFromPayload,
  listBackups,
  moveInstallation,
  modifyInstallation,
  repairInstallation,
  rollbackInstallation,
  uninstallApplication,
  verifyInstallation,
};
