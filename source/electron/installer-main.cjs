const { app, BrowserWindow, dialog, ipcMain } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { fileURLToPath } = require("node:url");
const {
  COMPONENTS,
  getInstallState,
  getUpdateHistory,
  installFromPayload,
  listBackups,
  modifyInstallation,
  moveInstallation,
  repairInstallation,
  rollbackInstallation,
  uninstallApplication,
  verifyInstallation,
} = require("./services/install-manager.cjs");
const {
  applyUpdate,
  previewUpdate,
  readInstalledManifest,
} = require("./services/update-package.cjs");
const { createBackup } = require("./services/backup-manager.cjs");
const { validateInstallDirectory } = require("./services/paths.cjs");
const { compareVersions } = require("./services/versions.cjs");

const PRODUCT_NAME = "Fixxit-Geekz Installer";
const APP_VERSION = require("../package.json").version;
const DEFAULT_INSTALL = path.join(
  process.env.LOCALAPPDATA || path.join(app.getPath("home"), "AppData", "Local"),
  "Programs",
  "Fixxit-Geekz",
);
const AUTO_PACKAGE = process.argv.find((argument) => argument.startsWith("--package="))?.slice(10);
const AUTO_PATH = process.argv.find((argument) => argument.startsWith("--install-path="))?.slice(15);
let windowRef;
let currentInstallPath = AUTO_PATH || DEFAULT_INSTALL;

app.setName(PRODUCT_NAME);

function payloadPath() {
  const bundled = path.join(process.resourcesPath, "payload");
  return app.isPackaged
    ? bundled
    : path.resolve(__dirname, "..", "release", "0.0.5", "app", "win-unpacked");
}

function sendProgress(status, text, progress) {
  if (!windowRef || windowRef.isDestroyed()) return;
  windowRef.webContents.send("installer:progress", {
    status,
    text,
    progress: Math.max(0, Math.min(100, Math.round(progress || 0))),
    at: new Date().toISOString(),
  });
}

function progressLogger(status, base = 0, span = 100) {
  return ({ current, total, path: file }) => {
    const progress = total ? base + (current / total) * span : base;
    sendProgress(status, `${current}/${total} · ${file}`, progress);
  };
}

function createWindow() {
  windowRef = new BrowserWindow({
    width: 1100,
    height: 790,
    minWidth: 900,
    minHeight: 660,
    title: PRODUCT_NAME,
    backgroundColor: "#0a0a0a",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload-installer.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  windowRef.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  windowRef.webContents.on("will-navigate", (event, url) => {
    const rendererFile = path.resolve(__dirname, "installer", "index.html");
    let targetFile = "";
    try { targetFile = fileURLToPath(url); } catch {}
    if (targetFile !== rendererFile) event.preventDefault();
  });
  windowRef.loadFile(path.join(__dirname, "installer", "index.html"));
  windowRef.on("closed", () => { windowRef = null; });
}

async function operation(status, action) {
  sendProgress(status, `${status}…`, 0);
  try {
    const result = await action();
    sendProgress("Complete", "Operation completed successfully.", 100);
    return result;
  } catch (error) {
    sendProgress("Failed", error.message, 0);
    throw error;
  }
}

ipcMain.handle("installer:initial-state", async () => {
  const installed = await readInstalledManifest(currentInstallPath).catch((error) => {
    if (error.code === "ENOENT") return null;
    throw error;
  });
  return {
    version: APP_VERSION,
    build: `Windows x64 · Electron ${process.versions.electron}`,
    defaultPath: currentInstallPath,
    components: COMPONENTS,
    installPath: currentInstallPath,
    installed,
    payloadAvailable: await fs.stat(payloadPath()).then((stat) => stat.isDirectory()).catch(() => false),
  };
});

ipcMain.handle("installer:choose-path", async (_event, current = currentInstallPath) => {
  const answer = await dialog.showOpenDialog(windowRef, {
    title: "Choose an installation folder",
    defaultPath: current,
    properties: ["openDirectory", "createDirectory"],
  });
  return answer.canceled ? null : validateInstallDirectory(answer.filePaths[0]);
});

ipcMain.handle("installer:choose-package", async () => {
  const answer = await dialog.showOpenDialog(windowRef, {
    title: "Select a Fixxit-Geekz update package",
    properties: ["openFile"],
    filters: [{ name: "Fixxit update package", extensions: ["fgupdate", "zip"] }],
  });
  return answer.canceled ? null : answer.filePaths[0];
});

ipcMain.handle("installer:state", async (_event, folder) => {
  currentInstallPath = validateInstallDirectory(folder || currentInstallPath);
  return getInstallState(currentInstallPath, payloadPath());
});

ipcMain.handle("installer:preview-update", async (_event, packagePath, folder) => {
  const destination = validateInstallDirectory(folder || currentInstallPath);
  return previewUpdate(destination, packagePath);
});

ipcMain.handle("installer:execute", async (_event, request) => {
  const destination = validateInstallDirectory(request?.installPath || currentInstallPath);
  currentInstallPath = destination;
  const action = request?.action;
  const options = request?.options || {};

  return operation(
    ({ install: "Installing", update: "Updating", repair: "Repairing", modify: "Modifying", uninstall: "Removing", rollback: "Rolling back", backup: "Preparing backup", verify: "Verifying" })[action] || "Working",
    async () => {
      if (action === "install") {
        return installFromPayload(destination, payloadPath(), {
          confirmOverwrite: options.confirmOverwrite === true,
          components: options.components,
          version: APP_VERSION,
          managerExecutable: app.isPackaged ? process.execPath : null,
        }, progressLogger("Installing"));
      }
      if (action === "update") {
        if (typeof request.packagePath !== "string") throw new Error("Select an update package first.");
        const preview = await previewUpdate(destination, request.packagePath);
        if (options.approved !== true) throw new Error("Review and approve the update summary before applying it.");
        if (compareVersions(preview.version, preview.installedVersion) <= 0) throw new Error("The selected package is not newer.");
        return applyUpdate(destination, request.packagePath, progressLogger("Updating"));
      }
      if (action === "verify") return verifyInstallation(destination);
      if (action === "repair") {
        return repairInstallation(destination, payloadPath(), progressLogger("Repairing"));
      }
      if (action === "modify") {
        const moved = options.newInstallPath
          ? await moveInstallation(destination, options.newInstallPath)
          : null;
        const target = options.newInstallPath ? validateInstallDirectory(options.newInstallPath) : destination;
        const result = await modifyInstallation(target, payloadPath(), {
          components: options.components,
          repair: options.repair === true,
        });
        return { moved, ...result };
      }
      if (action === "backup") {
        const installed = await readInstalledManifest(destination);
        if (!installed) throw new Error("No installation was found at this location.");
        return { backupPath: await createBackup(destination, "manual") };
      }
      if (action === "rollback") {
        if (typeof options.backupPath !== "string") throw new Error("Select a rollback point.");
        return rollbackInstallation(destination, options.backupPath);
      }
      if (action === "history") return getUpdateHistory(destination);
      if (action === "uninstall") {
        if (options.confirm !== true) throw new Error("Confirm application removal before continuing.");
        return uninstallApplication(destination, options);
      }
      throw new Error("Choose a supported installer operation.");
    },
  );
});

app.whenReady().then(async () => {
  createWindow();
  if (AUTO_PACKAGE) {
    windowRef.webContents.once("did-finish-load", () => {
      windowRef.webContents.send("installer:auto-update", {
        installPath: currentInstallPath,
        packagePath: AUTO_PACKAGE,
      });
    });
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
